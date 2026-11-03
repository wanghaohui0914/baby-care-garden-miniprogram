#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""宝宝带娃工作台 · 记录级增量同步服务（babysync）

为什么需要这一层
----------------
原后端（liran-manager.jar）的同步接口粒度是「一个 key 存一整个数组」，
任何一端一保存就得整体覆盖这个数组。多设备 / 多页面（手机 + 电脑 + 后台标签页）
并发时必然互相抹掉记录：A 刚录一条还没推上去就点了刷新，云端旧快照会把这条冲掉；
之后 A 再录新记录时又把「缺了一条的数组」整体推上云，云端也跟着丢。

本服务的做法（标准的前后端增量同步）
------------------------------------
* 存储：一行一条记录，主键 (family, kkey, rid)。写入只影响被改的那一条，不存在整表覆盖。
* 上报：客户端只发「变化的记录」——upsert / delete 操作（ops），不再发整个数组。
* 合并：服务端按 (key, id) 落库；删除写墓碑（del=1），数据里不再出现。
* 拉取：版本号游标。每个 family 维护单调递增的 ver，每条记录带自己的 ver；
  GET /api/sync2/changes?since=<ver> 只返回 ver 之后的变更，一次同步只传真正改了的东西。
* 首次 / 游标失效：GET /api/sync2/snapshot 取全量快照。

三类数据键（按最小冲突粒度同步）
--------------------------------
* rec —— 值是数组，每条记录有唯一标识（feeds / careLogs … 用 id，vaccineStatus 用 key）
* map —— 值是"字段 → 值"的映射（motorCheck），按字段同步，两台设备勾不同项不会互相覆盖
* kv  —— 整体设置（baby 资料），改动少，最后一次写入生效

为什么还要兼容旧的 /api/sync/push
---------------------------------
线上可能还有没刷新页面的旧客户端在跑（它只会整体推数组）。这个入口被本服务接管后
只做「并集补入」——旧客户端数组里没有的记录绝不删除，只把云端缺的补进来；
旧客户端上报的 tombs 墓碑也会被吸收。这样旧客户端再也不可能弄丢数据。
同时每次写入后会把合并结果回写一份（镜像）到原 jar，旧客户端拉到的仍是完整数据。
"""

import json
import os
import sqlite3
import sys
import threading
import time
import traceback
import urllib.request

# 知识库上下文聚合（只读）。独立模块，导入失败也不影响同步主链路。
try:
    import kb
except Exception as _kb_err:      # pragma: no cover
    kb = None
    sys.stderr.write("kb import failed: %s\n" % _kb_err)

from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import urlparse, parse_qs

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("BABYSYNC_DB", os.path.join(BASE, "data", "sync.db"))
JAR_BASE = os.environ.get("BABYSYNC_JAR", "http://127.0.0.1:18080")
PORT = int(os.environ.get("BABYSYNC_PORT", "18081"))
MIRROR = os.environ.get("BABYSYNC_MIRROR", "1") != "0"
LOG_PATH = os.environ.get("BABYSYNC_LOG", "/var/log/babysync.log")

# 数据模型：key → (模式, 标识字段)
#   rec：数组，每条记录用 idField 作唯一标识，data = 整条记录对象
#   map：{字段: 值}，一条记录 = 一个字段，rid = 字段名，data = 该字段的值
#   kv ：整体对象，rid = '_'，data = 整个对象
KEY_MODEL = {
    "feeds": ("rec", "id"),
    "careLogs": ("rec", "id"),
    "suppLogs": ("rec", "id"),
    "growth": ("rec", "id"),
    "foodRecs": ("rec", "id"),
    "careItems": ("rec", "id"),
    "suppItems": ("rec", "id"),
    "vaccineStatus": ("rec", "key"),
    "motorCheck": ("map", ""),
    "baby": ("kv", ""),
    # ---- 补齐小程序端此前只存本地的数据 ----
    # 疫苗方案（scheme/custom/dates）：整体设置，改动少 → kv
    "vaccinePlan": ("kv", ""),
    # 护理/补剂打卡的本地状态（含补剂间隔 freq 与 lastDone）
    "checks": ("kv", ""),
    # 家庭偏好（喂养间隔等），后面接大模型时还要放提醒时间、语气偏好
    "settings": ("kv", ""),
    # 随手记/观察（喂养反应、体温、便便性状等自由文本），一条一个 id
    "notes": ("rec", "id"),
}
ALL_KEYS = list(KEY_MODEL.keys())

LEGACY_TOMB_KEY = "tombs"      # 旧客户端用它记录删除
KV_RID = "_"
MAX_OPS = 2000
MAX_ITEMS = 500
MAX_CHANGES = 800

WRITE_LOCK = threading.Lock()
_log_lock = threading.Lock()
# 当前写入来源（ops / import / legacy），供 events.src 标注，不需要层层传参
_WRITE_CTX = threading.local()


def now_ms():
    return int(time.time() * 1000)


def log(msg):
    line = "%s  %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg)
    try:
        with _log_lock:
            with open(LOG_PATH, "a", encoding="utf-8") as f:
                f.write(line)
    except Exception:
        pass
    try:
        sys.stderr.write(line)
    except Exception:
        pass


def db():
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    d = os.path.dirname(DB_PATH)
    if d and not os.path.isdir(d):
        os.makedirs(d)
    conn = db()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS records(
          family TEXT NOT NULL,
          kkey   TEXT NOT NULL,
          rid    TEXT NOT NULL,
          data   TEXT,
          del    INTEGER NOT NULL DEFAULT 0,
          ver    INTEGER NOT NULL,
          upd    INTEGER NOT NULL,
          PRIMARY KEY(family, kkey, rid)
        );
        CREATE INDEX IF NOT EXISTS idx_rec_ver ON records(family, ver);
        CREATE TABLE IF NOT EXISTS meta(
          family   TEXT PRIMARY KEY,
          ver      INTEGER NOT NULL DEFAULT 0,
          imported INTEGER NOT NULL DEFAULT 0,
          upd      INTEGER NOT NULL DEFAULT 0
        );
        -- 变更历史：每一次写入都留一条，永不被覆盖。
        -- 作用：① 误删/误改可追溯；② 大模型能拿到「这条记录被改过几次」；
        --       ③ 将来做向量化时不必重放快照。
        CREATE TABLE IF NOT EXISTS events(
          eid    INTEGER PRIMARY KEY AUTOINCREMENT,
          family TEXT NOT NULL,
          kkey   TEXT NOT NULL,
          rid    TEXT NOT NULL,
          op     TEXT NOT NULL,
          data   TEXT,
          prev   TEXT,
          ver    INTEGER NOT NULL,
          ts     INTEGER NOT NULL,
          src    TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_ev_family_ts ON events(family, ts);
        CREATE INDEX IF NOT EXISTS idx_ev_family_key ON events(family, kkey, rid);
        -- 问答历史：接大模型后，用户的问题与回答都留一份。
        -- 用途：① 用户回看；② 下一轮做「相似问题」检索；③ 评估回答质量。
        CREATE TABLE IF NOT EXISTS qa(
          id       INTEGER PRIMARY KEY AUTOINCREMENT,
          family   TEXT NOT NULL,
          question TEXT NOT NULL,
          answer   TEXT,
          model    TEXT,
          ver      INTEGER,
          ts       INTEGER NOT NULL,
          meta     TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_qa_family_ts ON qa(family, ts);
        """
    )
    conn.commit()
    conn.close()


# ---------------------------------------------------------------- 基础读写

def get_meta(conn, family):
    row = conn.execute("SELECT ver FROM meta WHERE family=?", (family,)).fetchone()
    if row:
        return int(row["ver"])
    # 新家庭：两个并发请求同时进来时，先到的插入、后到的不能再抛 UNIQUE 错误。
    # 用 INSERT OR IGNORE + 回读，读路径也能安全地「顺手建行」。
    try:
        conn.execute(
            "INSERT OR IGNORE INTO meta(family, ver, imported, upd) VALUES(?, 0, 0, ?)",
            (family, now_ms()),
        )
        if not getattr(conn, "in_transaction", False):
            conn.commit()
    except Exception as e:
        log("meta insert failed: %s" % e)
    row = conn.execute("SELECT ver FROM meta WHERE family=?", (family,)).fetchone()
    return int(row["ver"]) if row else 0


def set_meta(conn, family, ver, imported=None):
    if imported is None:
        conn.execute("UPDATE meta SET ver=?, upd=? WHERE family=?",
                     (ver, now_ms(), family))
    else:
        conn.execute("UPDATE meta SET ver=?, imported=?, upd=? WHERE family=?",
                     (ver, imported, now_ms(), family))


def put_row(conn, family, key, rid, data, is_del, ver, src=None):
    """UPSERT 一行记录（INSERT OR REPLACE，兼容老版本 sqlite，不依赖新语法）。

    同时往 events 追加一条变更历史：写之前先取旧值，写之后落 (prev, data)。
    历史表只增不改，所以「被覆盖掉的内容」也不会丢。
    """
    src = src or getattr(_WRITE_CTX, "src", "ops")
    prev_row = conn.execute(
        "SELECT data, del FROM records WHERE family=? AND kkey=? AND rid=?",
        (family, key, rid)).fetchone()
    conn.execute(
        "INSERT OR REPLACE INTO records(family, kkey, rid, data, del, ver, upd)"
        " VALUES(?,?,?,?,?,?,?)",
        (family, key, rid, data, 1 if is_del else 0, ver, now_ms()),
    )
    try:
        mode = KEY_MODEL.get(key, ("rec", "id"))[0]
        op = "delete" if is_del else ("set" if mode == "kv" else "upsert")
        prev = None
        if prev_row is not None and not prev_row["del"]:
            prev = prev_row["data"]
        conn.execute(
            "INSERT INTO events(family, kkey, rid, op, data, prev, ver, ts, src)"
            " VALUES(?,?,?,?,?,?,?,?,?)",
            (family, key, rid, op, data, prev, ver, now_ms(), src),
        )
    except Exception as e:
        # 历史写失败不能影响主写入
        log("event log failed: %s" % e)


def rid_from_record(key, data):
    """按数据模型取出这条记录的标识。"""
    mode, idf = KEY_MODEL.get(key, ("rec", "id"))
    if mode != "rec" or not isinstance(data, dict):
        return ""
    rid = data.get(idf)
    return "" if rid is None else str(rid)


def normalise(key, data):
    """写入前的规范化：rec 模式把标识字段补齐。返回 None 表示这条数据不合法。"""
    mode, idf = KEY_MODEL.get(key, ("rec", "id"))
    if mode == "rec":
        if not isinstance(data, dict):
            return None
        rid = data.get(idf)
        if rid is None:
            return None
        out = dict(data)
        out[idf] = str(rid)
        return out
    if mode == "map":
        # 字段值：允许字符串/数字/布尔/null 这类标量
        if isinstance(data, (dict, list)):
            return None
        return data
    # kv
    if not isinstance(data, dict) or len(data) == 0:
        return None
    return data


# ---------------------------------------------------------------- 记录级写入

def apply_ops(family, ops):
    """应用客户端上报的记录级操作。返回 (新版本号, 实际生效条数)。"""
    _WRITE_CTX.src = "ops"
    touched = set()
    applied = 0
    if not isinstance(ops, list):
        ops = []
    with WRITE_LOCK:
        conn = db()
        try:
            conn.execute("BEGIN IMMEDIATE")
            ver = get_meta(conn, family)
            for op in ops[:MAX_OPS]:
                if not isinstance(op, dict):
                    continue
                key = (op.get("key") or "").strip()
                if key not in KEY_MODEL:
                    continue
                mode, idf = KEY_MODEL[key]
                kind = (op.get("op") or "upsert").lower()

                if mode == "kv":
                    if kind == "delete":
                        ver += 1
                        put_row(conn, family, key, KV_RID, None, True, ver)
                        touched.add(key)
                        applied += 1
                    else:
                        val = normalise(key, op.get("data"))
                        if val is None:
                            continue
                        ver += 1
                        put_row(conn, family, key, KV_RID,
                                json.dumps(val, ensure_ascii=False), False, ver)
                        touched.add(key)
                        applied += 1
                    continue

                if mode == "map":
                    rid = str(op.get("id") or "").strip()
                    if not rid:
                        continue
                    if kind == "delete":
                        ver += 1
                        put_row(conn, family, key, rid, None, True, ver)
                    else:
                        val = normalise(key, op.get("data"))
                        if val is None:
                            continue
                        ver += 1
                        put_row(conn, family, key, rid,
                                json.dumps(val, ensure_ascii=False), False, ver)
                    touched.add(key)
                    applied += 1
                    continue

                # rec
                rid = str(op.get("id") or "").strip()
                if not rid:
                    continue
                if kind == "delete":
                    ver += 1
                    put_row(conn, family, key, rid, None, True, ver)
                    touched.add(key)
                    applied += 1
                else:
                    val = normalise(key, op.get("data"))
                    if val is None:
                        continue
                    ver += 1
                    put_row(conn, family, key, rid,
                            json.dumps(val, ensure_ascii=False), False, ver)
                    touched.add(key)
                    applied += 1
            set_meta(conn, family, ver)
            conn.commit()
        except Exception:
            conn.rollback()
            conn.close()
            raise
        conn.close()
    if touched and MIRROR:
        try:
            mirror_to_jar(family, touched)
        except Exception as e:
            log("mirror failed: %s" % e)
    return ver, applied


def _existing_rids(conn, family, key):
    return set(r["rid"] for r in conn.execute(
        "SELECT rid FROM records WHERE family=? AND kkey=?", (family, key)))


def import_items(family, items):
    """一次性把原 jar 的 blob 数据导入（幂等：已存在的记录不覆盖）。"""
    _WRITE_CTX.src = "import"
    added = 0
    with WRITE_LOCK:
        conn = db()
        try:
            conn.execute("BEGIN IMMEDIATE")
            ver = get_meta(conn, family)
            for it in items:
                if not isinstance(it, dict):
                    continue
                key = (it.get("key") or "").strip()
                raw = it.get("value")
                if key not in KEY_MODEL or not raw:
                    continue
                try:
                    val = json.loads(raw)
                except Exception:
                    continue
                mode, idf = KEY_MODEL[key]
                if mode == "kv":
                    cur = conn.execute(
                        "SELECT del FROM records WHERE family=? AND kkey=? AND rid=?",
                        (family, key, KV_RID)).fetchone()
                    if cur and not cur["del"]:
                        continue
                    v = normalise(key, val)
                    if v is None:
                        continue
                    ver += 1
                    put_row(conn, family, key, KV_RID,
                            json.dumps(v, ensure_ascii=False), False, ver)
                    added += 1
                    continue
                if mode == "map":
                    if not isinstance(val, dict):
                        continue
                    have = _existing_rids(conn, family, key)
                    for f, fv in val.items():
                        if f in have:
                            continue
                        v = normalise(key, fv)
                        if v is None:
                            continue
                        ver += 1
                        put_row(conn, family, key, str(f),
                                json.dumps(v, ensure_ascii=False), False, ver)
                        have.add(str(f))
                        added += 1
                    continue
                # rec
                if not isinstance(val, list):
                    continue
                have = _existing_rids(conn, family, key)
                for rec in val:
                    rid = rid_from_record(key, rec)
                    if not rid or rid in have:
                        continue
                    ver += 1
                    put_row(conn, family, key, rid,
                            json.dumps(rec, ensure_ascii=False), False, ver)
                    have.add(rid)
                    added += 1
            set_meta(conn, family, ver, imported=1)
            conn.commit()
        except Exception:
            conn.rollback()
            conn.close()
            raise
        conn.close()
    return ver, added


def legacy_push(family, items):
    """旧客户端（整体数组）推送：只并集补入，绝不删除。"""
    _WRITE_CTX.src = "legacy"
    touched = set()
    added = 0
    with WRITE_LOCK:
        conn = db()
        try:
            conn.execute("BEGIN IMMEDIATE")
            ver = get_meta(conn, family)
            for it in items[:MAX_ITEMS]:
                if not isinstance(it, dict):
                    continue
                key = (it.get("key") or "").strip()
                raw = it.get("value")

                # 旧客户端的删除墓碑 → 吸收成服务端墓碑，防止被并集合并复活
                if key == LEGACY_TOMB_KEY:
                    try:
                        arr = json.loads(raw)
                    except Exception:
                        continue
                    if not isinstance(arr, list):
                        continue
                    for t in arr:
                        if not isinstance(t, dict):
                            continue
                        k = t.get("k")
                        rid = str(t.get("id") or "").strip()
                        if k in KEY_MODEL and rid and KEY_MODEL[k][0] != "kv":
                            ver += 1
                            put_row(conn, family, k, rid, None, True, ver)
                            touched.add(k)
                    continue

                if key not in KEY_MODEL:
                    continue
                mode, idf = KEY_MODEL[key]
                try:
                    val = json.loads(raw)
                except Exception:
                    continue

                if mode == "rec":
                    if not isinstance(val, list):
                        continue
                    have = _existing_rids(conn, family, key)
                    for rec in val:
                        rid = rid_from_record(key, rec)
                        if not rid or rid in have:
                            continue          # 已存在（含墓碑）→ 一律不动
                        ver += 1
                        put_row(conn, family, key, rid,
                                json.dumps(rec, ensure_ascii=False), False, ver)
                        have.add(rid)
                        added += 1
                        touched.add(key)
                    continue

                if mode == "map":
                    if not isinstance(val, dict):
                        continue
                    have = _existing_rids(conn, family, key)
                    for f, fv in val.items():
                        if str(f) in have:
                            continue
                        v = normalise(key, fv)
                        if v is None:
                            continue
                        ver += 1
                        put_row(conn, family, key, str(f),
                                json.dumps(v, ensure_ascii=False), False, ver)
                        have.add(str(f))
                        added += 1
                        touched.add(key)
                    continue

                # kv：整体设置，非空才采纳（最后一次写入生效）
                v = normalise(key, val)
                if v is None:
                    continue
                if key == "baby" and not v.get("birth") and \
                   (not v.get("name") or v.get("name") == "宝宝"):
                    continue              # 默认空设置不采纳
                ver += 1
                put_row(conn, family, key, KV_RID,
                        json.dumps(v, ensure_ascii=False), False, ver)
                touched.add(key)
                added += 1
            if added:
                set_meta(conn, family, ver)
            conn.commit()
        except Exception:
            conn.rollback()
            conn.close()
            raise
        conn.close()
    if touched and MIRROR:
        try:
            mirror_to_jar(family, touched)
        except Exception as e:
            log("mirror(legacy) failed: %s" % e)
    return ver, added


# ---------------------------------------------------------------- 读取

def _row_to_change(key, rid, data, is_del, ver):
    mode = KEY_MODEL[key][0]
    op = "delete"
    if not is_del:
        op = "set" if mode == "kv" else "upsert"
    return {
        "key": key,
        "id": rid,
        "op": op,
        "data": None if is_del else json.loads(data),
        "ver": int(ver),
    }


def get_changes(family, since, limit=MAX_CHANGES):
    conn = db()
    ver = get_meta(conn, family)
    rows = conn.execute(
        "SELECT kkey, rid, data, del, ver FROM records"
        " WHERE family=? AND ver>? ORDER BY ver ASC LIMIT ?",
        (family, int(since), int(limit) + 1),
    ).fetchall()
    more = len(rows) > limit
    rows = rows[:limit]        # 多取的那一条要截掉：rows[-1] 必须是"最后一条被返回的变更"
    out = [_row_to_change(r["kkey"], r["rid"], r["data"], bool(r["del"]), r["ver"])
           for r in rows]
    conn.close()
    # cursor = 客户端下次该传的 since。
    # 还有更多变更时必须用"最后一条的 ver"，否则会跳过中间没取回的变更；
    # 已取完时才推进到家庭最新版本号。
    cursor = int(rows[-1]["ver"]) if (more and rows) else int(ver)
    return {"ver": ver, "cursor": cursor, "more": more, "changes": out}


def get_snapshot(family):
    conn = db()
    ver = get_meta(conn, family)
    rows = conn.execute(
        "SELECT kkey, rid, data FROM records WHERE family=? AND del=0", (family,)
    ).fetchall()
    data = {}
    for r in rows:
        key, rid = r["kkey"], r["rid"]
        mode = KEY_MODEL.get(key, ("rec", "id"))[0]
        if mode == "kv":
            data[key] = json.loads(r["data"])
        elif mode == "map":
            data.setdefault(key, {})[rid] = json.loads(r["data"])
        else:
            data.setdefault(key, []).append(json.loads(r["data"]))
    conn.close()
    return {"ver": ver, "data": data}


def stats(family):
    conn = db()
    rows = conn.execute(
        "SELECT kkey, SUM(CASE WHEN del=0 THEN 1 ELSE 0 END) AS live,"
        " SUM(CASE WHEN del=1 THEN 1 ELSE 0 END) AS dead"
        " FROM records WHERE family=? GROUP BY kkey", (family,)
    ).fetchall()
    out = {r["kkey"]: {"live": int(r["live"] or 0), "deleted": int(r["dead"] or 0)}
           for r in rows}
    ver = get_meta(conn, family)
    conn.close()
    return {"ver": ver, "keys": out}


# ---------------------------------------------------------------- 历史 / 时间线 / 导出

def get_events(family, key=None, rid=None, limit=200):
    """变更历史（新→旧）。可按 key / rid 过滤，用于追溯「谁在什么时候改了什么」。"""
    limit = max(1, min(2000, int(limit or 200)))
    sql = "SELECT eid, kkey, rid, op, data, prev, ver, ts, src FROM events WHERE family=?"
    args = [family]
    if key:
        sql += " AND kkey=?"
        args.append(key)
    if rid:
        sql += " AND rid=?"
        args.append(str(rid))
    sql += " ORDER BY eid DESC LIMIT ?"
    args.append(limit)
    conn = db()
    rows = conn.execute(sql, args).fetchall()
    conn.close()
    out = []
    for r in rows:
        def _j(v):
            if not v:
                return None
            try:
                return json.loads(v)
            except Exception:
                return None
        out.append({"id": r["eid"], "key": r["kkey"], "rid": r["rid"], "op": r["op"],
                    "data": _j(r["data"]), "prev": _j(r["prev"]), "ver": r["ver"],
                    "ts": r["ts"], "src": r["src"]})
    return out


def get_timeline(family, frm="", to="", limit=300):
    """把各 key 的记录合成一条按时间排序的时间线，给大模型看「一天发生了什么」。"""
    limit = max(1, min(1000, int(limit or 300)))
    snap = get_snapshot(family)
    data = snap["data"]
    items = []

    def day(r):
        ts = r.get("ts")
        try:
            ts = int(ts)
        except Exception:
            ts = 0
        if ts > 100000000000:
            t = time.localtime(ts / 1000.0)
            return "%04d-%02d-%02d" % (t.tm_year, t.tm_mon, t.tm_mday), ts
        d = (r.get("date") or "")[:10]
        return d, ts

    for r in (data.get("feeds") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "feed", "type": r.get("type"),
                      "id": r.get("id"), "data": r})
    for r in (data.get("foodRecs") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "food", "id": r.get("id"), "data": r})
    for r in (data.get("careLogs") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "care", "id": r.get("id"), "data": r})
    for r in (data.get("suppLogs") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "supp", "id": r.get("id"), "data": r})
    for r in (data.get("growth") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "growth", "id": r.get("id"), "data": r})
    for r in (data.get("notes") or []):
        d, ts = day(r)
        items.append({"date": d, "ts": ts, "kind": "note", "id": r.get("id"), "data": r})

    if frm:
        items = [x for x in items if x["date"] >= frm]
    if to:
        items = [x for x in items if x["date"] <= to]
    items.sort(key=lambda x: (x["date"], x["ts"]), reverse=True)
    return items[:limit]


def export_family(family, include_history=True, limit_history=500):
    """整家族导出：当前数据 + 统计 + 最近变更历史 + 问答历史。换端/备份/建知识库都用它。"""
    snap = get_snapshot(family)
    return {
        "family": family,
        "ver": snap["ver"],
        "exportedAt": now_ms(),
        "data": snap["data"],
        "stats": stats(family),
        "history": get_events(family, limit=limit_history) if include_history else [],
        "qa": list_qa(family, 20),
    }


# ---------------------------------------------------------------- 问答历史

def save_qa(family, question, answer, model="", ver=0, meta=None):
    question = (question or "").strip()
    if not question:
        return 0
    conn = db()
    cur = conn.execute(
        "INSERT INTO qa(family, question, answer, model, ver, ts, meta) VALUES(?,?,?,?,?,?,?)",
        (family, question[:4000], (answer or "")[:20000], (model or "")[:60],
         int(ver or 0), now_ms(),
         json.dumps(meta, ensure_ascii=False) if meta else None),
    )
    conn.commit()
    qid = cur.lastrowid
    conn.close()
    return qid


def list_qa(family, limit=50):
    limit = max(1, min(200, int(limit or 50)))
    conn = db()
    rows = conn.execute(
        "SELECT id, question, answer, model, ver, ts FROM qa WHERE family=?"
        " ORDER BY id DESC LIMIT ?", (family, limit)
    ).fetchall()
    conn.close()
    return [{"id": r["id"], "question": r["question"], "answer": r["answer"],
             "model": r["model"], "ver": r["ver"], "ts": r["ts"]} for r in rows]


# ---------------------------------------------------------------- 镜像回写原 jar

def mirror_to_jar(family, keys):
    """把合并后的结果回写一份到原 jar，让尚未刷新页面的旧客户端也能看到完整数据。"""
    items = []
    conn = db()
    try:
        for k in sorted(set(keys)):
            if k not in KEY_MODEL:
                continue
            mode = KEY_MODEL[k][0]
            if mode == "kv":
                r = conn.execute(
                    "SELECT data, del FROM records WHERE family=? AND kkey=? AND rid=?",
                    (family, k, KV_RID)).fetchone()
                if r and not r["del"] and r["data"]:
                    items.append({"key": k, "value": r["data"]})
            elif mode == "map":
                rows = conn.execute(
                    "SELECT rid, data FROM records WHERE family=? AND kkey=? AND del=0",
                    (family, k)).fetchall()
                items.append({"key": k, "value": json.dumps(
                    {x["rid"]: json.loads(x["data"]) for x in rows},
                    ensure_ascii=False)})
            else:
                rows = conn.execute(
                    "SELECT data FROM records WHERE family=? AND kkey=? AND del=0",
                    (family, k)).fetchall()
                arr = [json.loads(x["data"]) for x in rows]
                arr.sort(key=lambda o: o.get("ts") or 0, reverse=True)
                items.append({"key": k, "value": json.dumps(arr, ensure_ascii=False)})
        # 墓碑镜像：旧客户端靠 tombs 判断"哪些记录被删了"，不回写它就会把删除的记录复活
        trs = conn.execute(
            "SELECT kkey, rid, upd FROM records WHERE family=? AND del=1", (family,)
        ).fetchall()
        if trs:
            tombs = [{"k": t["kkey"], "id": t["rid"], "ts": int(t["upd"])} for t in trs]
            if len(tombs) <= 5000:
                items.append({"key": LEGACY_TOMB_KEY,
                              "value": json.dumps(tombs, ensure_ascii=False)})
    finally:
        conn.close()
    if not items:
        return
    body = json.dumps({"code": family, "items": items}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        JAR_BASE + "/api/sync/push", data=body,
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as resp:
        resp.read()


# ---------------------------------------------------------------- HTTP

def ok_family(code):
    if not code or len(code) > 32:
        return False
    for ch in code:
        if not (ch.isalnum() or ch in "_-"):
            return False
    return True


class Handler(BaseHTTPRequestHandler):
    server_version = "babysync/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    def _send(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            pass

    def do_OPTIONS(self):
        self._send({"ok": True})

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > 16 * 1024 * 1024:
            return None
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        p = u.path
        try:
            if p in ("/api/sync2/health", "/api/health2"):
                code = q.get("code", [""])[0]
                self._send({"ok": True, "service": "babysync", "port": PORT,
                            "jar": JAR_BASE, "mirror": MIRROR,
                            "stats": stats(code) if ok_family(code) else None,
                            "keys": ALL_KEYS, "serverTime": now_ms()})
                return
            code = q.get("code", [""])[0]
            if not ok_family(code):
                self._send({"ok": False, "error": "参数错误：家庭码不合法"}, 400)
                return
            if p == "/api/sync2/snapshot":
                r = get_snapshot(code)
                self._send({"ok": True, "ver": r["ver"], "full": True,
                            "data": r["data"], "serverTime": now_ms()})
                return
            if p == "/api/sync2/changes":
                since = int(q.get("since", ["0"])[0] or 0)
                try:
                    limit = max(1, min(MAX_CHANGES, int(q.get("limit", [str(MAX_CHANGES)])[0])))
                except Exception:
                    limit = MAX_CHANGES
                r = get_changes(code, since, limit)
                self._send({"ok": True, "ver": r["ver"], "cursor": r["cursor"],
                            "more": r["more"], "snapshot": False,
                            "changes": r["changes"], "serverTime": now_ms()})
                return
            if p == "/api/sync2/stats":
                r = stats(code)
                self._send({"ok": True, "ver": r["ver"], "keys": r["keys"],
                            "serverTime": now_ms()})
                return

            # ---- 导出 / 历史 / 时间线：给备份和知识库用 ----
            if p in ("/api/sync2/export", "/api/kb/export"):
                hist = q.get("history", ["1"])[0] not in ("0", "false", "no")
                try:
                    hl = int(q.get("limit", ["500"])[0])
                except Exception:
                    hl = 500
                r = export_family(code, include_history=hist, limit_history=hl)
                self._send(dict(r, ok=True))
                return
            if p in ("/api/sync2/history", "/api/kb/history"):
                key = q.get("key", [""])[0] or None
                rid = q.get("id", [""])[0] or None
                try:
                    limit = int(q.get("limit", ["200"])[0])
                except Exception:
                    limit = 200
                self._send({"ok": True, "key": key, "id": rid,
                            "events": get_events(code, key, rid, limit),
                            "serverTime": now_ms()})
                return
            if p in ("/api/sync2/timeline", "/api/kb/timeline"):
                try:
                    limit = int(q.get("limit", ["300"])[0])
                except Exception:
                    limit = 300
                items = get_timeline(code, q.get("from", [""])[0], q.get("to", [""])[0], limit)
                self._send({"ok": True, "count": len(items), "items": items,
                            "serverTime": now_ms()})
                return

            # ---- 大模型上下文：一次取回「事实 + 聚合 + 最近明细」 ----
            if p in ("/api/sync2/kb/context", "/api/kb/context"):
                if not kb:
                    self._send({"ok": False, "error": "kb 模块不可用"}, 503)
                    return
                try:
                    days = int(q.get("days", ["14"])[0])
                except Exception:
                    days = 14
                snap = get_snapshot(code)
                ctx = kb.build_context(code, snap["data"], days=days,
                                      question=q.get("q", [""])[0], now_ms=now_ms())
                ctx["ok"] = True
                ctx["ver"] = snap["ver"]
                self._send(ctx)
                return
            if p in ("/api/sync2/kb/daily", "/api/kb/daily"):
                if not kb:
                    self._send({"ok": False, "error": "kb 模块不可用"}, 503)
                    return
                try:
                    days = int(q.get("days", ["30"])[0])
                except Exception:
                    days = 30
                snap = get_snapshot(code)
                daily = kb.build_daily(snap["data"], days, now_ms())
                self._send({"ok": True, "ver": snap["ver"], "days": days,
                            "summary": kb.summarize_daily(daily), "daily": daily,
                            "serverTime": now_ms()})
                return
            if p in ("/api/sync2/kb/facts", "/api/kb/facts"):
                if not kb:
                    self._send({"ok": False, "error": "kb 模块不可用"}, 503)
                    return
                snap = get_snapshot(code)
                self._send({"ok": True, "ver": snap["ver"],
                            "facts": kb.build_facts(snap["data"], now_ms()),
                            "serverTime": now_ms()})
                return

            if p in ("/api/sync2/qa", "/api/kb/qa"):
                try:
                    limit = int(q.get("limit", ["50"])[0])
                except Exception:
                    limit = 50
                self._send({"ok": True, "items": list_qa(code, limit),
                            "serverTime": now_ms()})
                return

            self._send({"ok": False, "error": "未知接口"}, 404)
        except Exception as e:
            log("GET %s error: %s\n%s" % (p, e, traceback.format_exc()))
            self._send({"ok": False, "error": str(e)}, 500)

    def do_POST(self):
        p = urlparse(self.path).path
        try:
            body = self._body()
            if not isinstance(body, dict):
                self._send({"ok": False, "error": "请求体不合法"}, 400)
                return
            code = (body.get("code") or "").strip()
            if not ok_family(code):
                self._send({"ok": False, "error": "参数错误：家庭码不合法"}, 400)
                return

            if p == "/api/sync2/ops":
                ops = body.get("ops")
                if not isinstance(ops, list):
                    self._send({"ok": False, "error": "参数错误：ops 必须是数组"}, 400)
                    return
                ver, applied = apply_ops(code, ops)
                self._send({"ok": True, "ver": ver, "applied": applied})
                return

            if p == "/api/sync2/import":
                items = body.get("items")
                if not isinstance(items, list):
                    self._send({"ok": False, "error": "参数错误：items 必须是数组"}, 400)
                    return
                ver, added = import_items(code, items)
                self._send({"ok": True, "ver": ver, "added": added})
                return

            if p == "/api/sync/push":
                items = body.get("items")
                if not isinstance(items, list):
                    self._send({"ok": False, "error": "参数错误：items 必须是数组"}, 400)
                    return
                ver, added = legacy_push(code, items)
                self._send({"ok": True, "ver": ver, "added": added, "merged": True})
                return

            if p in ("/api/sync2/qa", "/api/kb/qa"):
                qid = save_qa(code, body.get("question"), body.get("answer"),
                              body.get("model") or "", body.get("ver") or 0,
                              body.get("meta"))
                if not qid:
                    self._send({"ok": False, "error": "参数错误：question 不能为空"}, 400)
                    return
                self._send({"ok": True, "id": qid, "serverTime": now_ms()})
                return

            self._send({"ok": False, "error": "未知接口"}, 404)
        except Exception as e:
            log("POST %s error: %s\n%s" % (p, e, traceback.format_exc()))
            self._send({"ok": False, "error": str(e)}, 500)


class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    init_db()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    log("babysync 启动：127.0.0.1:%d  db=%s  jar=%s  mirror=%s"
        % (PORT, DB_PATH, JAR_BASE, MIRROR))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

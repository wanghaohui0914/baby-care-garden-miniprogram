#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""kb.py — 把家庭数据整理成「大模型可直接用」的知识库上下文。

设计原则
--------
1. 只读：本模块不写库，输入是 get_snapshot() 的结果（key -> 值）。
2. 有损但可控：给大模型的是「事实 + 聚合 + 最近明细」，不是全量原始数据，
   天数/条数可调，避免把几千条记录塞进 prompt。
3. 两种形态：
   * structured —— 给程序用的 JSON（daily / growth / vaccine / motor …）
   * text       —— 给模型用的紧凑中文段落（facts 逐条 + 明细），可直接拼进 system prompt
4. 口径与小程序一致：奶量 ml、睡眠分钟、尿布次数、月龄按 30.4375 天折月。

对外函数：
    build_context(family, data, days=14, question='', now_ms=None) -> dict
    build_daily(data, days, now_ms=None) -> list
    build_facts(data, now_ms=None) -> list
"""

import time

import who

# ---------------------------------------------------------------- 目录数据

# 疫苗目录：id -> (名称, 是否免费, [(剂次 key, 应种月龄, 剂次说明)])
VACCINE_CATALOG = {
    "hepb": ("乙肝疫苗", True, [("hepb-1", 0, "第 1 剂"), ("hepb-2", 1, "第 2 剂"), ("hepb-3", 6, "第 3 剂")]),
    "bcg": ("卡介苗", True, [("bcg-1", 0, "单剂")]),
    "ipv": ("脊灰疫苗", True, [("ipv-1", 2, "第 1 剂"), ("ipv-2", 3, "第 2 剂"),
                              ("ipv-3", 4, "第 3 剂（口服）"), ("ipv-4", 48, "第 4 剂（4 岁·口服）")]),
    "dtap": ("百白破疫苗", True, [("dtap-1", 3, "第 1 剂"), ("dtap-2", 4, "第 2 剂"),
                                 ("dtap-3", 5, "第 3 剂"), ("dtap-4", 18, "第 4 剂（加强）")]),
    "mpsv-a": ("A 群流脑多糖疫苗", True, [("mpsv-a-1", 6, "第 1 剂"), ("mpsv-a-2", 9, "第 2 剂")]),
    "mmr": ("麻腮风疫苗", True, [("mmr-1", 8, "第 1 剂"), ("mmr-2", 18, "第 2 剂")]),
    "je": ("乙脑减毒活疫苗", True, [("je-1", 8, "第 1 剂"), ("je-2", 24, "第 2 剂")]),
    "hepa-live": ("甲肝减毒活疫苗", True, [("hepa-live-1", 18, "单剂")]),
    "mpsv-ac": ("A+C 群流脑多糖疫苗", True, [("mpsv-ac-1", 36, "第 1 剂（3 岁）")]),
    "penta": ("五联疫苗（百白破+脊灰+Hib）", False, [("penta-1", 2, "第 1 剂"), ("penta-2", 3, "第 2 剂"),
                                                   ("penta-3", 4, "第 3 剂"), ("penta-4", 18, "第 4 剂（加强）")]),
    "pcv13": ("13 价肺炎结合疫苗", False, [("pcv13-1", 2, "第 1 剂"), ("pcv13-2", 4, "第 2 剂"),
                                          ("pcv13-3", 6, "第 3 剂"), ("pcv13-4", 12, "第 4 剂（加强）")]),
    "rv": ("轮状病毒疫苗", False, [("rv-1", 2, "第 1 剂（口服）"), ("rv-2", 3, "第 2 剂（口服）"),
                                   ("rv-3", 4, "第 3 剂（口服）")]),
    "hib": ("Hib 疫苗", False, [("hib-1", 2, "第 1 剂"), ("hib-2", 3, "第 2 剂"),
                                ("hib-3", 4, "第 3 剂"), ("hib-4", 18, "第 4 剂（加强）")]),
    "var": ("水痘疫苗", False, [("var-1", 12, "第 1 剂"), ("var-2", 24, "第 2 剂")]),
    "ev71": ("EV71 手足口疫苗", False, [("ev71-1", 6, "第 1 剂"), ("ev71-2", 7, "第 2 剂")]),
    "hepa-inact": ("甲肝灭活疫苗", False, [("hepa-inact-1", 18, "第 1 剂"), ("hepa-inact-2", 24, "第 2 剂")]),
    "flu": ("流感疫苗（每年）", False, [("flu-1", 6, "每年接种")]),
    "ppv23": ("23 价肺炎多糖疫苗", False, [("ppv23-1", 24, "单剂（2 岁后）")]),
}

SCHEME_PRODUCTS = {
    "free": ["hepb", "bcg", "ipv", "dtap", "mpsv-a", "mmr", "je", "hepa-live", "mpsv-ac"],
    "few": ["hepb", "bcg", "penta", "ipv", "mpsv-a", "mmr", "je", "hepa-live", "mpsv-ac"],
    "max": ["hepb", "bcg", "penta", "ipv", "mpsv-a", "mmr", "je", "hepa-inact", "mpsv-ac",
            "pcv13", "rv", "var", "ev71", "flu", "ppv23"],
}

MOTOR_MILESTONES = [
    ("m1", "抬头稳", 2, "大运动"), ("m2", "翻身", 4, "大运动"), ("m3", "独坐", 6, "大运动"),
    ("m4", "匍匐爬行", 8, "大运动"), ("m5", "扶站", 9, "大运动"), ("m6", "独站", 11, "大运动"),
    ("m7", "独走", 12, "大运动"), ("m8", "跑", 18, "大运动"), ("m9", "双脚跳", 24, "大运动"),
    ("f1", "抓握玩具", 2, "精细运动"), ("f2", "双手传递", 5, "精细运动"), ("f3", "拇指食指捏", 8, "精细运动"),
    ("f4", "用勺子（辅助）", 10, "精细运动"), ("f5", "搭2块积木", 12, "精细运动"),
    ("f6", "翻书页", 12, "精细运动"), ("f7", "画线条", 18, "精细运动"), ("f8", "搭6块积木", 24, "精细运动"),
]

# H5 版用 v1..v18 这种自增 key 记剂次，小程序用 hepb-1 这种语义 key。
# 服务端统一折算成语义 key，避免同一针被算成「打过」又「逾期」。
LEGACY_VACCINE = {
    "v1": "hepb-1", "v2": "bcg-1", "v3": "hepb-2", "v4": "ipv-1", "v5": "hepb-3",
    "v6": "penta-1", "v7": "penta-2", "v8": "penta-3", "v9": "mpsv-a-1",
    "v10": "mpsv-a-2", "v11": "mmr-1", "v12": "je-1", "v13": "mmr-2",
    "v14": "dtap-4", "v15": "hepa-live-1", "v16": "je-2", "v17": "mpsv-ac-1",
    "v18": "ipv-4",
}

FEED_TYPES = ("breast", "bottle", "formula", "pump", "out")


# ---------------------------------------------------------------- 时间工具

def _pad2(n):
    return ("0%d" % n) if n < 10 else str(n)


def today_str(now_ms=None):
    t = time.localtime((now_ms / 1000.0) if now_ms else time.time())
    return "%04d-%02d-%02d" % (t.tm_year, t.tm_mon, t.tm_mday)


def day_of(rec):
    """记录归属日期：优先 ts（真实发生时间），否则用记录自带的 date。"""
    if not isinstance(rec, dict):
        return ""
    ts = rec.get("ts")
    try:
        ts = int(ts)
    except Exception:
        ts = 0
    if ts > 0:
        # 兼容秒级时间戳
        if ts < 100000000000:
            ts = ts * 1000
        t = time.localtime(ts / 1000.0)
        return "%04d-%02d-%02d" % (t.tm_year, t.tm_mon, t.tm_mday)
    return (rec.get("date") or "")[:10]


def hhmm_of(rec):
    try:
        ts = int(rec.get("ts"))
    except Exception:
        return ""
    if ts < 100000000000:
        ts = ts * 1000
    t = time.localtime(ts / 1000.0)
    return "%02d:%02d" % (t.tm_hour, t.tm_min)


def add_days(date_str, n):
    y, m, d = int(date_str[0:4]), int(date_str[5:7]), int(date_str[8:10])
    import datetime
    dt = datetime.date(y, m, d) + datetime.timedelta(days=n)
    return "%04d-%02d-%02d" % (dt.year, dt.month, dt.day)


def add_months(date_str, months):
    y, m, d = int(date_str[0:4]), int(date_str[5:7]), int(date_str[8:10])
    m2 = m + months
    y += (m2 - 1) // 12
    m2 = (m2 - 1) % 12 + 1
    import calendar
    last = calendar.monthrange(y, m2)[1]
    return "%04d-%02d-%02d" % (y, m2, min(d, last))


def age_text(birth, ref=None):
    """→ ('2 个月 12 天', 73)。"""
    if not birth:
        return "", None
    days = who.days_between(birth, ref or today_str())
    if days is None or days < 0:
        return "", days
    if days < 31:
        return "%d 天" % days, days
    months = days // 30
    rest = days - months * 30
    if months < 12:
        return ("%d 个月 %d 天" % (months, rest)) if rest else ("%d 个月" % months), days
    return "%d 岁 %d 个月" % (months // 12, months % 12), days


# ---------------------------------------------------------------- 单条记录 → 结构化

def norm_feed(r):
    """把 feeds 里的一条记录规范成统一字段，便于聚合。"""
    t = (r.get("type") or "").lower()
    out = {"id": r.get("id"), "type": t, "date": day_of(r), "time": hhmm_of(r),
           "note": (r.get("note") or "").strip()}
    if t == "breast":
        out["dur"] = int(r.get("dur") or (int(r.get("durL") or 0) + int(r.get("durR") or 0)))
        out["durL"] = int(r.get("durL") or 0)
        out["durR"] = int(r.get("durR") or 0)
    elif t in ("bottle", "formula"):
        out["amount"] = int(r.get("amount") or 0)
    elif t == "pump":
        out["amount"] = int(r.get("amount") or 0)
        out["dur"] = int(r.get("dur") or 0)
    elif t == "sleep":
        out["dur"] = int(r.get("dur") or 0)
    elif t == "out":
        out["dur"] = int(r.get("dur") or 0)
    elif t in ("diaper", "pee", "poop"):
        out["type"] = "diaper"
        out["pee"] = 1 if (r.get("pee") or t == "pee") else 0
        out["poop"] = 1 if (r.get("poop") or t == "poop") else 0
    return out


def feed_label(x):
    t = x.get("type")
    if t == "breast":
        side = ""
        if x.get("durL") and x.get("durR"):
            side = "双侧 "
        elif x.get("durR"):
            side = "右侧 "
        elif x.get("durL"):
            side = "左侧 "
        return "母乳 %s%d 分钟" % (side, x.get("dur") or 0)
    if t == "bottle":
        return "母乳瓶喂 %d ml" % (x.get("amount") or 0)
    if t == "formula":
        return "配方奶 %d ml" % (x.get("amount") or 0)
    if t == "pump":
        return "吸奶 %d 分钟 %d ml" % (x.get("dur") or 0, x.get("amount") or 0)
    if t == "sleep":
        return "睡眠 %d 分钟" % (x.get("dur") or 0)
    if t == "out":
        return "外出 %d 分钟" % (x.get("dur") or 0)
    if t == "diaper":
        s = []
        if x.get("pee"):
            s.append("尿")
        if x.get("poop"):
            s.append("便")
        return "尿布 " + ("+".join(s) if s else "更换")
    return t or "记录"


# ---------------------------------------------------------------- 聚合

def build_daily(data, days=14, now_ms=None):
    """按天聚合最近 N 天。返回 [{date, ...}]，按日期升序，含今天（即使为空）。"""
    days = max(1, min(90, int(days or 14)))
    today = today_str(now_ms)
    start = add_days(today, -(days - 1))
    rows = {}

    def slot(d):
        if not d or d < start or d > today:
            return None
        if d not in rows:
            rows[d] = {"date": d, "feedCount": 0, "breastMin": 0, "bottleMl": 0,
                       "formulaMl": 0, "pumpMl": 0, "milkMl": 0, "sleepMin": 0,
                       "sleepCount": 0, "diaperCount": 0, "peeCount": 0, "poopCount": 0,
                       "foodCount": 0, "careCount": 0, "suppCount": 0, "outMin": 0}
        return rows[d]

    for r in (data.get("feeds") or []):
        x = norm_feed(r)
        row = slot(x["date"])
        if not row:
            continue
        t = x["type"]
        if t == "breast":
            row["feedCount"] += 1
            row["breastMin"] += x.get("dur") or 0
        elif t in ("bottle", "formula"):
            row["feedCount"] += 1
            row["milkMl"] += x.get("amount") or 0
            if t == "bottle":
                row["bottleMl"] += x.get("amount") or 0
            else:
                row["formulaMl"] += x.get("amount") or 0
        elif t == "pump":
            row["pumpMl"] += x.get("amount") or 0
            row["milkMl"] += x.get("amount") or 0
        elif t == "sleep":
            row["sleepCount"] += 1
            row["sleepMin"] += x.get("dur") or 0
        elif t == "diaper":
            row["diaperCount"] += 1
            row["peeCount"] += 1 if x.get("pee") else 0
            row["poopCount"] += 1 if x.get("poop") else 0
        elif t == "out":
            row["outMin"] += x.get("dur") or 0

    for r in (data.get("foodRecs") or []):
        row = slot(day_of(r))
        if row:
            row["foodCount"] += 1

    for r in (data.get("careLogs") or []):
        row = slot(day_of(r))
        if row:
            row["careCount"] += 1

    for r in (data.get("suppLogs") or []):
        row = slot(day_of(r))
        if row:
            row["suppCount"] += 1

    out = []
    for i in range(days):
        d = add_days(start, i)
        out.append(rows.get(d) or {"date": d, "feedCount": 0, "breastMin": 0, "bottleMl": 0,
                                   "formulaMl": 0, "pumpMl": 0, "milkMl": 0, "sleepMin": 0,
                                   "sleepCount": 0, "diaperCount": 0, "peeCount": 0,
                                   "poopCount": 0, "foodCount": 0, "careCount": 0,
                                   "suppCount": 0, "outMin": 0})
    return out


def summarize_daily(daily):
    n = len(daily) or 1
    tot = {"days": len(daily), "feedCount": 0, "milkMl": 0, "breastMin": 0, "sleepMin": 0,
           "sleepCount": 0, "diaperCount": 0, "peeCount": 0, "poopCount": 0, "foodCount": 0,
           "pumpMl": 0, "outMin": 0}
    for d in daily:
        for k in tot:
            if k == "days":
                continue
            tot[k] += int(d.get(k) or 0)
    tot["avgFeedPerDay"] = round(tot["feedCount"] / float(n), 1)
    tot["avgMilkPerDay"] = round(tot["milkMl"] / float(n), 1)
    tot["avgSleepHourPerDay"] = round(tot["sleepMin"] / 60.0 / n, 1)
    days_with = sum(1 for d in daily if d.get("feedCount") or d.get("sleepCount") or d.get("diaperCount"))
    tot["daysWithData"] = days_with
    return tot


# ---------------------------------------------------------------- 结构块

def build_profile(baby, now_ms=None):
    baby = baby or {}
    birth = (baby.get("birth") or "")[:10]
    today = today_str(now_ms)
    txt, days = age_text(birth, today) if birth else ("", None)
    months = round(days / 30.4375, 2) if isinstance(days, int) else None
    gest = baby.get("gestWeeks") or ""
    corr_weeks = who.corrected_weeks_of(gest)
    corr_days, corr_txt, corr_months = None, "", None
    if isinstance(days, int):
        # 早产矫正：<37 周按 40 周补足，2 岁以后不再校正
        corr_days = days - corr_weeks * 7 if (corr_weeks and days <= 730) else days
        corr_txt = age_text_days(corr_days)
        corr_months = round(corr_days / 30.4375, 2)
    return {
        "name": baby.get("name") or "",
        "gender": baby.get("gender") or "",
        "birth": birth,
        "ageDays": days,
        "ageMonths": months,
        "ageText": txt,
        "gestWeeks": gest,
        "preterm": bool(corr_weeks),
        "correctedWeeks": corr_weeks,
        "correctedAgeDays": corr_days,
        "correctedAgeMonths": corr_months,
        "correctedAgeText": corr_txt,
        "birthWeight": baby.get("birthW") or "",
        "birthHeight": baby.get("birthH") or "",
    }


def age_text_days(days):
    if days is None or days < 0:
        return ""
    if days < 31:
        return "%d 天" % days
    months = int(days // 30)
    rest = int(days - months * 30)
    if months < 12:
        return ("%d 个月 %d 天" % (months, rest)) if rest else ("%d 个月" % months)
    return "%d 岁 %d 个月" % (months // 12, months % 12)


def build_growth(data, baby):
    birth = ((baby or {}).get("birth") or "")[:10]
    sex = (baby or {}).get("gender") or ""
    gest = (baby or {}).get("gestWeeks") or ""
    recs = [r for r in (data.get("growth") or []) if isinstance(r, dict)]
    series, latest = {}, {}
    for metric in ("weight", "height", "head"):
        pts = []
        for r in recs:
            v = r.get(metric)
            if v in (None, "", 0):
                continue
            date = day_of(r)
            pct = who.growth_pct(birth, date, v, metric, sex, gest) if birth and date else None
            pts.append({"date": date, "value": float(v),
                        "percentile": (pct or {}).get("label"),
                        "band": (pct or {}).get("band"),
                        "ageM": (pct or {}).get("ageM")})
        pts.sort(key=lambda x: x["date"])
        series[metric] = pts
        if pts:
            latest[metric] = dict(pts[-1], unit=who.METRIC_UNIT.get(metric, ""),
                                  label=who.METRIC_LABEL.get(metric, metric))

    # BMI 与体重-身长/身高：只有「同一条记录里同时有体重和身高」才算得出来
    bmi_pts, wfl_pts = [], []
    for r in recs:
        w, h = r.get("weight"), r.get("height")
        if w in (None, "", 0) or h in (None, "", 0):
            continue
        date = day_of(r)
        v = who.bmi_of(w, h)
        if v is None:
            continue
        age_m = who.age_months_corrected(birth, date, gest) if birth and date else None
        pct = who.growth_pct(birth, date, v, "bmi", sex, gest) if birth and date else None
        bmi_pts.append({"date": date, "value": v,
                        "percentile": (pct or {}).get("label"),
                        "band": (pct or {}).get("band"),
                        "ageM": (pct or {}).get("ageM")})
        rel = who.wfl_pct(sex, h, w, age_m)
        if rel:
            wfl_pts.append({"date": date, "weight": float(w), "height": float(h),
                            "percentile": rel["label"], "band": rel["band"],
                            "type": rel["type"], "p": rel["p"]})
    bmi_pts.sort(key=lambda x: x["date"])
    wfl_pts.sort(key=lambda x: x["date"])
    series["bmi"] = bmi_pts
    if bmi_pts:
        latest["bmi"] = dict(bmi_pts[-1], unit=who.METRIC_UNIT.get("bmi", ""),
                             label=who.METRIC_LABEL.get("bmi", "BMI"))
    return {"birth": birth, "series": series, "latest": latest,
            "wfl": (wfl_pts[-1] if wfl_pts else None), "wflSeries": wfl_pts}


def _plan_products(plan):
    """方案 → 疫苗产品 id 列表（custom 直接取用户选的）。"""
    plan = plan or {}
    scheme = plan.get("scheme") or "free"
    if scheme == "custom":
        return [i for i in (plan.get("custom") or []) if i in VACCINE_CATALOG]
    return list(SCHEME_PRODUCTS.get(scheme, SCHEME_PRODUCTS["free"]))


def build_vaccine(data, baby):
    """已种 / 待种。待种按应种日期排序，能算出逾期。

    兼容旧版（H5）用 v1/v2 这类自增 key 记录的剂次：认不出来的 key 不丢，
    放进 legacyDone，避免把「其实打过」显示成「逾期未种」。
    """
    birth = ((baby or {}).get("birth") or "")[:10]
    done_map = {}
    for r in (data.get("vaccineStatus") or []):
        if not isinstance(r, dict):
            continue
        k = r.get("key") or r.get("id")
        if not k:
            continue
        # 旧编码折算成语义 key；同一剂次可能新旧两条都在，取「打过」且日期最早的那条
        k = LEGACY_VACCINE.get(str(k), str(k))
        date = (r.get("date") or "")[:10]
        cur = done_map.get(k)
        new = {"done": bool(r.get("done")), "date": date}
        if cur is None:
            done_map[k] = new
        elif new["done"] and not cur["done"]:
            done_map[k] = new
        elif new["done"] and cur["done"] and new["date"] and \
                (not cur["date"] or new["date"] < cur["date"]):
            done_map[k] = new
    plan = data.get("vaccinePlan") or {}
    products = _plan_products(plan)
    done, pending, legacy = [], [], []
    today = today_str()
    known = set()
    for pid in products:
        name, free, doses = VACCINE_CATALOG[pid]
        for key, month, label in doses:
            known.add(key)
            st = done_map.get(key) or {}
            if st.get("done"):
                done.append({"key": key, "product": name, "label": label,
                             "month": month, "date": st.get("date") or ""})
            else:
                due = add_months(birth, month) if birth else ""
                pending.append({"key": key, "product": name, "label": label, "month": month,
                                "due": due, "free": free,
                                "overdue": bool(due and due < today)})
    for k, st in done_map.items():
        if k in known or not st.get("done"):
            continue
        legacy.append({"key": k, "date": st.get("date") or ""})
    pending.sort(key=lambda x: (x["due"] or "9999", x["month"]))
    done.sort(key=lambda x: (x["date"] or "9999"))
    legacy.sort(key=lambda x: x["date"])
    return {"scheme": plan.get("scheme") or "free", "doneCount": len(done),
            "done": done, "upcoming": pending[:8], "pendingCount": len(pending),
            "legacyDone": legacy}


def build_motor(data, baby):
    done = data.get("motorCheck") or {}
    if not isinstance(done, dict):
        done = {}
    birth = ((baby or {}).get("birth") or "")[:10]
    today = today_str()
    age_m = who.age_months(birth, today) if birth else None
    items, reached, pending = [], [], []
    for key, name, month, group in MOTOR_MILESTONES:
        date = (done.get(key) or "")
        if isinstance(date, dict):
            date = date.get("date") or ""
        row = {"key": key, "name": name, "month": month, "group": group, "date": date or ""}
        items.append(row)
        if date:
            reached.append(row)
        else:
            row["expectAgeM"] = month
            row["due"] = bool(age_m is not None and age_m >= month)
            pending.append(row)
    return {"doneCount": len(reached), "done": reached, "pending": pending,
            "ageMonths": round(age_m, 2) if age_m is not None else None}


def build_recent(data, days=14, now_ms=None):
    today = today_str(now_ms)
    start = add_days(today, -(days - 1))
    feeds, foods, notes = [], [], []
    for r in (data.get("feeds") or []):
        x = norm_feed(r)
        if x["date"] and start <= x["date"] <= today:
            feeds.append(x)
    feeds.sort(key=lambda x: (x["date"], x["time"]), reverse=True)
    for r in (data.get("foodRecs") or []):
        d = day_of(r)
        if d and start <= d <= today:
            foods.append({"date": d, "name": r.get("name") or "",
                          "reaction": r.get("reaction") or ""})
    foods.sort(key=lambda x: x["date"], reverse=True)
    for r in (data.get("notes") or []):
        d = day_of(r)
        notes.append({"date": d, "text": r.get("text") or r.get("note") or ""})
    return {"feeds": feeds[:30], "foods": foods[:20], "notes": notes[:20]}


def build_care(data, days=14, now_ms=None):
    items = []
    for r in (data.get("careItems") or []):
        if isinstance(r, dict) and r.get("id"):
            items.append({"id": str(r["id"]), "name": r.get("name") or ""})
    # 小程序把护理清单放在 checks 整体状态里（不写 careItems，避免和 H5 的 id 命名空间冲突）
    checks = data.get("checks") or {}
    if isinstance(checks, dict):
        for it in (checks.get("care") or []):
            if not isinstance(it, dict) or not it.get("id"):
                continue
            row = {"id": str(it["id"]), "name": it.get("name") or "", "done": bool(it.get("done"))}
            hit = [x for x in items if x["id"] == row["id"]]
            if hit:
                if row["name"]:
                    hit[0]["name"] = row["name"]
                hit[0]["done"] = row["done"]
            else:
                items.append(row)
    today = today_str(now_ms)
    start = add_days(today, -(days - 1))
    logs = []
    for r in (data.get("careLogs") or []):
        d = day_of(r)
        if d and d >= start:
            logs.append({"date": d, "careId": str(r.get("careId") or ""),
                         "name": r.get("name") or ""})
    logs.sort(key=lambda x: x["date"], reverse=True)
    return {"items": items, "recentLogs": logs[:40], "itemsCount": len(items)}


def build_supp(data, days=30, now_ms=None):
    items = []
    for r in (data.get("suppItems") or []):
        if isinstance(r, dict) and r.get("id"):
            items.append({"id": str(r["id"]), "name": r.get("name") or "",
                          "freq": r.get("freq") or 1, "lastDone": r.get("lastDone") or ""})
    checks = data.get("checks") or {}
    if isinstance(checks, dict):
        for it in (checks.get("supp") or []):
            if not isinstance(it, dict):
                continue
            hit = [x for x in items if x["id"] == str(it.get("id"))]
            row = {"id": str(it.get("id") or ""), "name": it.get("name") or "",
                   "freq": int(it.get("freq") or 1), "lastDone": it.get("lastDone") or ""}
            if hit:
                hit[0].update(row)
            else:
                items.append(row)
    today = today_str(now_ms)
    start = add_days(today, -(days - 1))
    logs = []
    for r in (data.get("suppLogs") or []):
        d = day_of(r)
        if d and d >= start:
            logs.append({"date": d, "suppId": str(r.get("suppId") or "")})
    logs.sort(key=lambda x: x["date"], reverse=True)
    return {"items": items, "recentLogs": logs[:40]}


# ---------------------------------------------------------------- 自然语言事实

def build_facts(data, now_ms=None):
    """把关键事实写成一句句中文，模型直接读，避免它自己算错。"""
    baby = data.get("baby") or {}
    profile = build_profile(baby, now_ms)
    facts = []

    if profile["birth"]:
        g = profile["gender"] or "宝宝"
        facts.append("%s，%s出生，今天 %s（%.2f 月龄）"
                     % (profile["name"] or "宝宝", profile["birth"], profile["ageText"] or "-",
                        profile["ageMonths"] or 0))
        if profile["birthWeight"]:
            facts.append("出生体重 %s kg，出生身长 %s cm"
                         % (profile["birthWeight"], profile["birthHeight"] or "-"))

    if profile["birth"] and profile.get("preterm"):
        facts.append("早产 %s 周出生，按矫正月龄 %s 评估生长（2 岁后不再校正）"
                     % (profile.get("gestWeeks"), profile.get("correctedAgeText") or "-"))

    growth = build_growth(data, baby)
    latest_growth = growth.get("latest") or {}
    for metric in ("weight", "height", "head"):
        p = latest_growth.get(metric)
        if p:
            facts.append("最近%s %.2f %s（%s，%s%s）"
                         % (who.METRIC_LABEL[metric], p["value"], p["unit"], p["date"],
                            p.get("percentile") or "-",
                            ("·" + p["band"]) if p.get("band") else ""))
    bmi = latest_growth.get("bmi")
    if bmi:
        facts.append("BMI %.1f kg/m²（%s，%s%s）"
                     % (bmi["value"], bmi["date"], bmi.get("percentile") or "-",
                        ("·" + bmi["band"]) if bmi.get("band") else ""))
    rel = growth.get("wfl")
    if rel:
        facts.append("按%s %.0fcm 看，体重 %.1f kg 属 %s（%s）"
                     % ("身高" if rel["type"] == "wfh" else "身长",
                        rel["height"], rel["weight"], rel["percentile"], rel["band"]))

    daily = build_daily(data, 7, now_ms)
    tot = summarize_daily(daily)
    if tot["daysWithData"]:
        facts.append("近 7 天：喂养 %d 次、奶量 %d ml；睡眠 %.1f 小时；尿布 %d 片（大便 %d 次）；辅食 %d 次"
                     % (tot["feedCount"], tot["milkMl"], tot["sleepMin"] / 60.0,
                        tot["diaperCount"], tot["poopCount"], tot["foodCount"]))

    recent = build_recent(data, 3, now_ms)
    if recent["feeds"]:
        x = recent["feeds"][0]
        facts.append("最近一次记录：%s %s %s" % (x["date"], x["time"], feed_label(x)))
    if recent["foods"]:
        x = recent["foods"][0]
        facts.append("最近辅食：%s %s%s" % (x["date"], x["name"],
                                        ("（反应：" + x["reaction"] + "）") if x["reaction"] else ""))

    vac = build_vaccine(data, baby)
    if vac["pendingCount"]:
        nxt = vac["upcoming"][0]
        facts.append("疫苗：已种 %d 剂；下一针 %s %s，应种 %s%s"
                     % (vac["doneCount"], nxt["product"], nxt["label"], nxt["due"] or "-",
                        "（已逾期）" if nxt["overdue"] else ""))
    elif vac["doneCount"]:
        facts.append("疫苗：方案内 %d 剂已全部完成" % vac["doneCount"])
    if vac["legacyDone"]:
        facts.append("另有 %d 条旧版接种记录（剂次键 %s），未纳入方案排期"
                     % (len(vac["legacyDone"]),
                        "、".join(x["key"] for x in vac["legacyDone"][:5])))

    motor = build_motor(data, baby)
    if motor["done"]:
        latest_m = motor["done"][-1]
        facts.append("运动发育：已达成 %d 项，最近「%s」%s"
                     % (motor["doneCount"], latest_m["name"], latest_m["date"]))
    if motor["pending"]:
        nxt = [x for x in motor["pending"] if x.get("due")]
        if nxt:
            facts.append("按当前月龄还可关注：%s" % "、".join(x["name"] for x in nxt[:3]))

    supp = build_supp(data)
    if supp["items"]:
        bits = []
        for it in supp["items"][:4]:
            bits.append("%s（%s，上次 %s）" % (it["name"], freq_text(it["freq"]),
                                             it["lastDone"] or "未记录"))
        facts.append("补剂：" + "；".join(bits))

    return facts


def freq_text(f):
    try:
        f = int(f or 1)
    except Exception:
        f = 1
    if f <= 1:
        return "每天"
    if f == 2:
        return "隔天"
    if f == 7:
        return "每周"
    return "每 %d 天" % f


# ---------------------------------------------------------------- 汇总入口

def build_context(family, data, days=14, question="", now_ms=None):
    data = data or {}
    days = max(1, min(90, int(days or 14)))
    baby = data.get("baby") or {}
    daily = build_daily(data, days, now_ms)
    profile = build_profile(baby, now_ms)
    growth = build_growth(data, baby)
    vaccine = build_vaccine(data, baby)
    motor = build_motor(data, baby)
    recent = build_recent(data, days, now_ms)
    care = build_care(data, days, now_ms)
    supp = build_supp(data, max(30, days), now_ms)
    facts = build_facts(data, now_ms)
    totals = summarize_daily(daily)

    counts = {}
    for k in ("feeds", "foodRecs", "growth", "careLogs", "suppLogs", "careItems",
              "suppItems", "vaccineStatus", "notes"):
        v = data.get(k)
        counts[k] = len(v) if isinstance(v, list) else 0
    counts["motorCheck"] = len(data.get("motorCheck") or {}) if isinstance(data.get("motorCheck"), dict) else 0

    ctx = {
        "family": family,
        "generatedAt": now_ms or int(time.time() * 1000),
        "question": question or "",
        "windowDays": days,
        "profile": profile,
        "counts": counts,
        "totals": totals,
        "daily": daily,
        "facts": facts,
        "growth": growth,
        "vaccine": vaccine,
        "motor": motor,
        "care": care,
        "supp": supp,
        "recent": recent,
        "disclaimer": "以上为家庭自记录数据与一般性科普口径，不构成医疗诊断；异常情况请就医。",
    }
    ctx["text"] = render_text(ctx)
    return ctx


def render_text(ctx):
    """把结构化上下文压成一段中文，直接拼到 system prompt 里。"""
    lines = ["【宝宝概况】"]
    p = ctx["profile"]
    if p.get("birth"):
        lines.append("- %s，%s，%s出生，今天 %s（%.2f 月龄）"
                     % (p["name"] or "宝宝", p["gender"] or "-", p["birth"],
                        p["ageText"] or "-", p["ageMonths"] or 0))
        if p.get("birthWeight"):
            lines.append("- 出生：%s kg / %s cm" % (p["birthWeight"], p["birthHeight"] or "-"))
        if p.get("preterm") and p.get("correctedAgeText"):
            lines.append("- 早产 %s 周，矫正月龄 %s（生长百分位按矫正月龄算，2 岁后不再校正）"
                         % (p.get("gestWeeks"), p.get("correctedAgeText")))
    else:
        lines.append("- 尚未填写宝宝资料")

    lines.append("【关键事实】")
    skip_profile_fact = False
    for i, f in enumerate(ctx["facts"]):
        # facts[0] 与【宝宝概况】重复，正文里省略
        if i == 0 and p.get("birth") and "出生，今天" in f:
            skip_profile_fact = True
            continue
        lines.append("- " + f)
    if skip_profile_fact and len(lines) == 3:
        lines.append("- 暂无更多统计")

    lines.append("【近 %d 天每日数据】" % ctx["windowDays"])
    lines.append("日期 | 喂养次数 | 奶量ml | 亲喂min | 睡眠min | 尿布(尿/便) | 辅食 | 护理 | 补剂")
    for d in ctx["daily"]:
        if not (d["feedCount"] or d["sleepMin"] or d["diaperCount"] or d["foodCount"]):
            continue
        lines.append("%s | %d | %d | %d | %d | %d(%d/%d) | %d | %d | %d"
                     % (d["date"][5:], d["feedCount"], d["milkMl"], d["breastMin"],
                        d["sleepMin"], d["diaperCount"], d["peeCount"], d["poopCount"],
                        d["foodCount"], d["careCount"], d["suppCount"]))

    g = ctx["growth"]
    if any(g["series"].get(k) for k in ("weight", "height", "head")):
        lines.append("【生长记录】（百分位按 WHO 男女童 0–5 岁标准，%s）"
                     % ("男童" if who.sex_key(ctx["profile"].get("gender")) == "male" else "女童"))
        for metric in ("weight", "height", "head", "bmi"):
            pts = g["series"].get(metric) or []
            if not pts:
                continue
            seg = "，".join("%s %.2f%s%s" % (x["date"][5:], x["value"],
                                            who.METRIC_UNIT[metric],
                                            ("(" + x["percentile"] + ")") if x.get("percentile") else "")
                           for x in pts[-6:])
            lines.append("- %s：%s" % (who.METRIC_LABEL[metric], seg))
        if g.get("wfl"):
            w = g["wfl"]
            lines.append("- 体重-%s：%s %.0fcm / %.1fkg，%s（%s）"
                         % ("身高" if w["type"] == "wfh" else "身长",
                            "身高" if w["type"] == "wfh" else "身长",
                            w["height"], w["weight"], w["percentile"], w["band"]))

    v = ctx["vaccine"]
    if v["doneCount"] or v["pendingCount"]:
        lines.append("【疫苗】方案 %s，已完成 %d 剂" % (v["scheme"], v["doneCount"]))
        if v["upcoming"]:
            lines.append("- 待种：" + "；".join(
                "%s %s（%s%s）" % (x["product"], x["label"], x["due"] or "-",
                                   "，逾期" if x["overdue"] else "")
                for x in v["upcoming"][:5]))

    m = ctx["motor"]
    if m["done"]:
        lines.append("【运动发育】已达成：" + "、".join(
            "%s(%s)" % (x["name"], x["date"]) for x in m["done"][:10]))

    r = ctx["recent"]
    if r["feeds"]:
        lines.append("【最近记录】")
        for x in r["feeds"][:10]:
            lines.append("- %s %s %s%s" % (x["date"][5:], x["time"], feed_label(x),
                                          ("（" + x["note"] + "）") if x["note"] else ""))
    if r["foods"]:
        lines.append("【辅食】" + "；".join("%s %s" % (x["date"][5:], x["name"]) for x in r["foods"][:8]))
    if r["notes"]:
        lines.append("【手记】" + "；".join("%s %s" % (x["date"][5:], x["text"]) for x in r["notes"][:8]))

    lines.append("【口径】" + ctx["disclaimer"])
    return "\n".join(lines)

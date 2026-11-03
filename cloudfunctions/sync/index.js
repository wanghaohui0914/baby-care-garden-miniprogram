// 云开发同步函数：数据结构与服务端 babysync 完全一致
//
// 集合：
//   sync_records  { _id, family, kkey, rid, data, del, ver, upd }
//   sync_meta     { _id: family, ver, imported, upd }
//
// 接口（action）：
//   snapshot  {family}                 → {ok, ver, full:true, data:{key: ...}}
//   changes   {family, since, limit}   → {ok, ver, cursor, more, changes:[{key,id,op,data,ver}]}
//   push      {family, ops:[{key,id,op,data}]} → {ok, ver}
//   migrate   {}                       → 分批把 data/wanghh.json 导入 MIGRATE_FAMILY 家庭（env.local.js 配置）
//
// 与 server.py 的 KEY_MODEL 保持一致：rec（数组）/ map（字段）/ kv（整体）。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const REC = 'sync_records';
const META = 'sync_meta';
const MAX_OPS = 100;
const PAGE = 100;
const MIGRATE_BATCH = 150;

// 部署类真值从 env.local.js 读取（不入库：复制 env.example.js 为 env.local.js 并填真值）。
const ENV_LOCAL = (function () { try { return require('./env.local.js'); } catch (e) { return {}; } })();
// 历史数据迁移的目标家庭码：不再写死在代码里，由部署本函数的人在 env.local.js 配置
const MIGRATE_FAMILY = String(ENV_LOCAL.MIGRATE_FAMILY || '').trim().toUpperCase();

const KEY_MODEL = {
  feeds: ['rec', 'id'],
  careLogs: ['rec', 'id'],
  suppLogs: ['rec', 'id'],
  growth: ['rec', 'id'],
  foodRecs: ['rec', 'id'],
  careItems: ['rec', 'id'],
  suppItems: ['rec', 'id'],
  vaccineStatus: ['rec', 'key'],
  motorCheck: ['map', ''],
  baby: ['kv', ''],
  vaccinePlan: ['kv', ''],
  checks: ['kv', ''],
  settings: ['kv', ''],
  notes: ['rec', 'id']
};
const KV_RID = '_';

function okFamily(f) {
  return typeof f === 'string' && /^[A-Za-z0-9]{4,16}$/.test(f);
}

function ridOf(key, op) {
  const mode = KEY_MODEL[key][0];
  if (mode === 'kv') return KV_RID;
  if (mode === 'map') return String(op.id || op.rid || '');
  return String(op.id || op.rid || '');
}

// _id 不能含 "." / "$"，rid 用 base64url 编码后再拼
function safeId(v) {
  return Buffer.from(String(v), 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function docId(family, key, rid) {
  return family + '|' + key + '|' + safeId(rid);
}

async function getMeta(family) {
  try {
    const r = await db.collection(META).doc(family).get();
    if (r && r.data) return r.data;
  } catch (e) {}
  // 兜底：META 不可用时，用记录里的最大 ver
  try {
    const r2 = await db.collection(REC).where({ family }).orderBy('ver', 'desc').limit(1).get();
    const row = (r2.data || [])[0];
    return { ver: row ? Number(row.ver) || 0 : 0 };
  } catch (e2) {
    return { ver: 0 };
  }
}

async function setMeta(family, patch) {
  const cur = await getMeta(family);
  const next = Object.assign({ ver: 0, upd: Date.now() }, cur, patch, { _id: family });
  try {
    await db.collection(META).doc(family).set({ data: next });
  } catch (e) {
    await db.collection(META).add({ data: next });
  }
  return next;
}

// 分页取全量（云函数端单次上限 1000，这里按 100 取，稳一点）
async function allDocs(where, orderField) {
  let out = [];
  for (let i = 0; ; i += PAGE) {
    let q = db.collection(REC).where(where);
    if (orderField) q = q.orderBy(orderField, 'asc');
    const r = await q.skip(i).limit(PAGE).get();
    out = out.concat(r.data || []);
    if (!r.data || r.data.length < PAGE) break;
  }
  return out;
}

async function snapshot(family) {
  // ⚠️ 这两个 await 的顺序不能调换：必须先取 ver（游标）再取数据。
  // 先取数据后取 ver 时，中间若有新写入，返回的 ver 会比 data 新（游标比数据新），
  // 客户端会把这段「已记在 ver 上但没拿到」的记录永远跳过 —— 真丢数据。
  const meta = await getMeta(family);
  const rows = await allDocs({ family, del: _.neq(1) });
  const data = {};
  rows.forEach(function (r) {
    const model = KEY_MODEL[r.kkey];
    if (!model) return;
    const mode = model[0];
    if (mode === 'kv') {
      data[r.kkey] = r.data;
    } else if (mode === 'map') {
      if (!data[r.kkey]) data[r.kkey] = {};
      data[r.kkey][r.rid] = r.data;
    } else {
      if (!data[r.kkey]) data[r.kkey] = [];
      data[r.kkey].push(r.data);
    }
  });
  return { ok: true, ver: meta.ver || 0, full: true, data: data, serverTime: Date.now() };
}

async function changes(family, since, limit) {
  const meta = await getMeta(family);
  const cap = Math.max(1, Math.min(limit || 200, 500));
  const r = await db.collection(REC)
    .where({ family, ver: _.gt(Number(since) || 0) })
    .orderBy('ver', 'asc')
    .limit(cap + 1)
    .get();
  let rows = r.data || [];
  const more = rows.length > cap;
  rows = rows.slice(0, cap);
  const out = rows.map(function (row) {
    return {
      key: row.kkey,
      id: row.rid,
      op: row.del ? 'delete' : 'upsert',
      data: row.del ? null : row.data,
      ver: row.ver
    };
  });
  const cursor = more && rows.length ? rows[rows.length - 1].ver : (meta.ver || 0);
  return { ok: true, ver: meta.ver || 0, cursor: cursor, more: more, snapshot: false, changes: out, serverTime: Date.now() };
}

async function push(family, ops) {
  const list = Array.isArray(ops) ? ops.slice(0, MAX_OPS) : [];
  const meta = await getMeta(family);
  let ver = Number(meta.ver) || 0;
  let applied = 0;
  for (const op of list) {
    const key = String(op && op.key || '').trim();
    if (!KEY_MODEL[key]) continue;
    const kind = String((op && op.op) || 'upsert').toLowerCase();
    const rid = ridOf(key, op);
    const id = docId(family, key, rid);
    ver += 1;
    const row = {
      family: family,
      kkey: key,
      rid: rid,
      del: kind === 'delete' ? 1 : 0,
      data: kind === 'delete' ? null : (op.data === undefined ? null : op.data),
      ver: ver,
      upd: Date.now()
    };
    try {
      await db.collection(REC).doc(id).set({ data: row });
      applied += 1;
    } catch (e) {
      // 单条失败不影响其它记录
    }
  }
  if (applied > 0) await setMeta(family, { ver: ver, upd: Date.now() });
  return { ok: true, ver: ver, applied: applied };
}

// 把 MIGRATE_FAMILY 最新数据导入云库：先清空该家庭旧数据，再分批写入（版本变了会自动重来一遍）
const PAYLOAD_VERSION = '2026-10-28-live';
const STATE_DOC = '__migrate__|' + MIGRATE_FAMILY + '|state';

async function readMigrateState() {
  try {
    const r = await db.collection(REC).doc(STATE_DOC).get();
    return (r.data && r.data.data) || {};
  } catch (e) { return {}; }
}

async function writeMigrateState(st) {
  try {
    await db.collection(REC).doc(STATE_DOC).set({
      data: { family: '__migrate__', kkey: MIGRATE_FAMILY, rid: 'state', data: st, del: 1, ver: 0, upd: Date.now() }
    });
  } catch (e) {}
}

async function migrate() {
  if (!MIGRATE_FAMILY) return { ok: false, error: '未配置迁移家庭码：请复制 env.example.js 为 env.local.js 并填写 MIGRATE_FAMILY' };
  let payload = [];
  try {
    payload = require('./wanghh-data.js');
  } catch (e) {
    try {
      payload = JSON.parse(require('fs').readFileSync(__dirname + '/wanghh-data.json', 'utf8'));
    } catch (e2) {
      return { ok: false, error: '读取数据失败：' + String((e2 && e2.message) || e2).slice(0, 80) };
    }
  }
  if (!Array.isArray(payload) || payload.length === 0) return { ok: false, error: '数据为空' };

  // 探针：先确认可写，避免清空后写不进去
  const probeId = '__migrate__|probe|probe';
  try {
    await db.collection(REC).doc(probeId).set({ data: { family: '__migrate__', kkey: 'probe', rid: 'probe', del: 1, ver: 0, upd: Date.now() } });
    await db.collection(REC).doc(probeId).remove();
  } catch (e) {
    return { ok: false, error: '云数据库不可写：' + String((e && e.message) || e).slice(0, 100) };
  }

  let st = await readMigrateState();
  if (st.version !== PAYLOAD_VERSION) st = { version: PAYLOAD_VERSION, phase: 'clear', offset: 0, imported: 0, done: false };

  if (st.phase === 'clear') {
    try {
      await db.collection(REC).where({ family: MIGRATE_FAMILY }).remove();
    } catch (e) {
      return { ok: false, error: '清空旧数据失败：' + String((e && e.message) || e).slice(0, 100) };
    }
    st.phase = 'import';
    st.offset = 0;
    st.imported = 0;
    await writeMigrateState(st);
  }

  const batch = payload.slice(st.offset || 0, (st.offset || 0) + MIGRATE_BATCH);
  let failed = 0;
  const errors = [];
  let maxVer = 0;
  let imported = st.imported || 0;

  for (let i = 0; i < batch.length; i += 20) {
    const chunk = batch.slice(i, i + 20);
    await Promise.all(chunk.map(async function (row) {
      maxVer = Math.max(maxVer, Number(row.ver) || 0);
      try {
        await db.collection(REC).doc(docId(MIGRATE_FAMILY, row.kkey, row.rid)).set({
          data: {
            family: MIGRATE_FAMILY, kkey: row.kkey, rid: row.rid,
            data: row.data, del: row.del ? 1 : 0,
            ver: Number(row.ver) || 0, upd: row.upd || Date.now()
          }
        });
        imported += 1;
      } catch (e) {
        failed += 1;
        if (errors.length < 3) errors.push(String((e && e.message) || e).slice(0, 90));
      }
    }));
  }

  st.offset = (st.offset || 0) + batch.length;
  st.imported = imported;
  st.done = st.offset >= payload.length;
  await writeMigrateState(st);

  if (st.done) {
    const meta = await getMeta(MIGRATE_FAMILY);
    await setMeta(MIGRATE_FAMILY, { ver: Math.max(Number(meta.ver) || 0, maxVer, 2900), imported: 1, upd: Date.now() });
  }

  return {
    ok: true, done: st.done, imported: imported, total: payload.length,
    failed: failed, errors: errors, version: PAYLOAD_VERSION,
    phase: st.phase, offset: st.offset
  };
}

// ============ 切换家庭时的数据同步 ============
// 1) 云库已有数据 → 直接用云库
// 2) 云库为空 → 从旧阿里云服务器 18080 拉取该家庭最新数据，分批导入云库
// 旧服务器地址不入库：从 env.local.js 读取（复制 env.example.js 为 env.local.js 并填真值）
const LEGACY_BASE = String(ENV_LOCAL.LEGACY_BASE || '');

const REC_ID = { feeds: 'id', careLogs: 'id', suppLogs: 'id', growth: 'id', foodRecs: 'id', careItems: 'id', suppItems: 'id', notes: 'id', vaccineStatus: 'key' };
const KV_KEYS = { baby: 1, vaccinePlan: 1, checks: 1, settings: 1 };
const MAP_KEYS = { motorCheck: 1 };

function transformLegacy(items) {
  const rows = [];
  let idx = 0;
  items.forEach(function (it) {
    const key = it && it.key;
    let val = it && it.value;
    const ts = (it && it.ts) || Date.now();
    if (typeof val === 'string') {
      try { val = JSON.parse(val); } catch (e) { return; }
    }
    if (KV_KEYS[key]) {
      idx += 1;
      rows.push({ kkey: key, rid: '_', data: val, del: 0, ver: 5000 + idx, upd: ts });
    } else if (MAP_KEYS[key]) {
      if (val && typeof val === 'object') {
        Object.keys(val).forEach(function (k) {
          idx += 1;
          rows.push({ kkey: key, rid: String(k), data: val[k], del: 0, ver: 5000 + idx, upd: ts });
        });
      }
    } else if (REC_ID[key]) {
      const idf = REC_ID[key];
      if (Array.isArray(val)) {
        val.forEach(function (rec) {
          const rid = rec && rec[idf];
          if (!rid) return;
          idx += 1;
          rows.push({ kkey: key, rid: String(rid), data: rec, del: 0, ver: 5000 + idx, upd: ts });
        });
      }
    }
  });
  return rows;
}

function fetchLegacy(family) {
  return new Promise(function (resolve, reject) {
    const lib = LEGACY_BASE.indexOf('https:') === 0 ? require('https') : require('http');
    const req = lib.get(LEGACY_BASE + encodeURIComponent(family), { timeout: 8000 }, function (res) {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', function (d) { buf += d; });
      res.on('end', function () {
        try {
          const obj = JSON.parse(buf);
          resolve(Array.isArray(obj.items) ? obj.items : []);
        } catch (e) { reject(new Error('旧服务器返回格式异常')); }
      });
    });
    req.on('timeout', function () { req.destroy(new Error('旧服务器超时')); });
    req.on('error', reject);
  });
}

async function countFamily(family) {
  try {
    const r = await db.collection(REC).where({ family: family, del: _.neq(1) }).count();
    return r.total || 0;
  } catch (e) { return 0; }
}

async function syncFamily(family) {
  const stateId = '__sync__|' + family + '|state';
  let st = null;
  try {
    const r = await db.collection(REC).doc(stateId).get();
    st = (r.data && r.data.data) || null;
  } catch (e) {}

  if (!st) {
    const live = await countFamily(family);
    if (live > 0) return { ok: true, source: 'cloud', done: true, imported: live };

    let items = [];
    if (!LEGACY_BASE) return { ok: false, error: '未配置旧服务器地址：请复制 env.example.js 为 env.local.js 并填写 LEGACY_BASE' };
    try {
      items = await fetchLegacy(family);
    } catch (e) {
      return { ok: false, error: '旧服务器不可达：' + String((e && e.message) || e).slice(0, 80) };
    }
    const rows = transformLegacy(items);
    if (!rows.length) return { ok: true, source: 'empty', done: true, imported: 0 };

    // 云库为空：先清掉可能的墓碑，再存导入状态
    try { await db.collection(REC).where({ family: family }).remove(); } catch (e) {}
    st = { phase: 'import', offset: 0, imported: 0, total: rows.length, rows: rows.slice(0, 900) };
    await db.collection(REC).doc(stateId).set({
      data: { family: '__sync__', kkey: family, rid: 'state', data: st, del: 1, ver: 0, upd: Date.now() }
    });
    return { ok: true, source: 'legacy', done: false, imported: 0, total: st.total };
  }

  let imported = st.imported || 0;
  const batch = (st.rows || []).slice(st.offset, st.offset + 200);
  for (let i = 0; i < batch.length; i += 20) {
    await Promise.all(batch.slice(i, i + 20).map(async function (row) {
      try {
        await db.collection(REC).doc(docId(family, row.kkey, row.rid)).set({
          data: {
            family: family, kkey: row.kkey, rid: row.rid, data: row.data,
            del: row.del ? 1 : 0, ver: Number(row.ver) || 0, upd: row.upd || Date.now()
          }
        });
        imported += 1;
      } catch (e) {}
    }));
  }
  const offset = (st.offset || 0) + batch.length;
  const done = offset >= st.total;
  const next = { phase: done ? 'done' : 'import', offset: offset, imported: imported, total: st.total, rows: done ? [] : st.rows };
  await db.collection(REC).doc(stateId).set({
    data: { family: '__sync__', kkey: family, rid: 'state', data: next, del: 1, ver: 0, upd: Date.now() }
  });
  if (done) {
    const meta = await getMeta(family);
    await setMeta(family, { ver: Math.max(Number(meta.ver) || 0, 5000 + st.total), imported: 1, upd: Date.now() });
  }
  return { ok: true, source: 'legacy', done: done, imported: imported, total: st.total };
}

async function ensureCollections() {
  const errors = [];
  for (const name of [REC, META]) {
    try {
      await db.createCollection(name);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (!/exist/i.test(msg)) errors.push(name + ': ' + msg.slice(0, 80));
    }
  }
  await new Promise(function (r) { setTimeout(r, 300); });
  return errors;
}

exports.main = async function (event) {
  const action = event && event.action;
  const family = String((event && event.family) || '').toUpperCase();
  let _collErrors = [];
  try {
    _collErrors = await ensureCollections();
    if (action === 'syncFamily') return await syncFamily(family);
    if (action === 'migrate') {
      const r = await migrate();
      if (_collErrors.length) r.collectionErrors = _collErrors;
      return r;
    }
    if (!okFamily(family)) return { ok: false, error: '参数错误：家庭码不合法' };
    if (action === 'stats') {
      const total = await db.collection(REC).where({ family }).count();
      const live = await db.collection(REC).where({ family, del: _.neq(1) }).count();
      const meta = await getMeta(family);
      return { ok: true, family, total: total.total, live: live.total, ver: meta.ver || 0 };
    }
    if (action === 'diag') {
      const out = { ok: true };
      try { out.records = (await db.collection(REC).count()).total; } catch (e) { out.recordsError = String((e && e.message) || e).slice(0, 100); }
      try { out.meta = (await db.collection(META).count()).total; } catch (e) { out.metaError = String((e && e.message) || e).slice(0, 100); }
      try { out.migrateFamily = MIGRATE_FAMILY ? (await db.collection(REC).where({ family: MIGRATE_FAMILY }).count()).total : 0; } catch (e) { out.migrateFamilyError = String((e && e.message) || e).slice(0, 100); }
      return out;
    }
    if (action === 'snapshot') return await snapshot(family);
    if (action === 'changes') return await changes(family, event.since, event.limit);
    if (action === 'push') return await push(family, event.ops);
    return { ok: false, error: 'unknown action' };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
};

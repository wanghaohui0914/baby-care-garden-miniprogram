// 本地数据结构 <-> 云端 babysync 记录的映射
//
// 为什么要单独一层：本地为了渲染方便，把生长数据存成「按指标的点集」
// （weight.pts = [[出生后第几天, 值], ...]），而云端是「一条记录 = 一次测量」。
// 这一层负责两边互转，并把「增删改」折算成记录级 ops，避免整表覆盖。
//
// 云端 key 与 H5 版保持一致（见 /opt/babysync/server.py KEY_MODEL）：
//   baby/growth/vaccineStatus/vaccinePlan/motorCheck/careItems/suppItems/checks/settings
var DAY = 86400000;

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dayMs(s) {
  if (!s) return 0;
  var t = new Date(String(s).slice(0, 10) + 'T00:00:00').getTime();
  return isFinite(t) ? t : 0;
}
function offsetOf(birth, date) {
  var b = dayMs(birth), d = dayMs(date);
  if (!b || !d) return null;
  return Math.round((d - b) / DAY);
}
function dateOf(birth, off) {
  var b = dayMs(birth);
  if (!b) return '';
  return ymd(new Date(b + Number(off) * DAY));
}

/* ============================ 生长 ============================ */

// 生长点集 → { 天数偏移: {weight, height, head} }
function collectGrowth(growth) {
  var map = {};
  ['weight', 'height', 'head'].forEach(function (k) {
    var meta = growth && growth[k];
    var pts = (meta && meta.pts) || [];
    pts.forEach(function (p) {
      if (!p || p.length < 2) return;
      var off = Math.round(Number(p[0]));
      var v = Number(p[1]);
      if (!isFinite(off) || off < 0 || !isFinite(v) || v <= 0) return;
      if (!map[off]) map[off] = {};
      map[off][k] = v;
    });
  });
  return map;
}

function growthToOps(prev, next, birth) {
  var a = collectGrowth(prev), b = collectGrowth(next), ops = [];
  Object.keys(b).forEach(function (off) {
    var date = dateOf(birth, off);
    if (!date) return;
    var rec = { id: 'g' + off, date: date, ts: dayMs(date) };
    var v = b[off];
    if (v.weight != null) rec.weight = v.weight;
    if (v.height != null) rec.height = v.height;
    if (v.head != null) rec.head = v.head;
    ops.push({ key: 'growth', id: rec.id, op: 'upsert', data: rec });
  });
  Object.keys(a).forEach(function (off) {
    if (!b[off]) ops.push({ key: 'growth', id: 'g' + off, op: 'delete', data: null });
  });
  return ops;
}

// 云端记录 → 生长点集（按偏移合并同一日期的多项指标）
function growthFromRecords(list, birth) {
  var out = { weight: { label: '体重', unit: 'kg', pts: [] },
              height: { label: '身高', unit: 'cm', pts: [] },
              head: { label: '头围', unit: 'cm', pts: [] } };
  (list || []).forEach(function (r) {
    if (!r) return;
    var date = (r.date || '').slice(0, 10);
    var off = offsetOf(birth, date);
    if (off === null) return;
    ['weight', 'height', 'head'].forEach(function (k) {
      var v = Number(r[k]);
      if (isFinite(v) && v > 0) out[k].pts.push([off, v]);
    });
  });
  ['weight', 'height', 'head'].forEach(function (k) {
    out[k].pts.sort(function (x, y) { return x[0] - y[0]; });
  });
  return out;
}

// 合并（带冲突明细）：
// - keepLocal 里的天（离线队列还没推上去的本地修改）：本地赢，云端值记入 conflicts
// - 其余同日冲突：云端赢（与 H5 口径一致），本地值记入 conflicts 留档，不直接丢
// 返回 { merged: 生长点集, conflicts: [{kind, off, won, lost, src}] }，src = 被覆盖方的来源
function mergeGrowthEx(local, server, keepLocal) {
  var out = { weight: { label: '体重', unit: 'kg', pts: [] },
              height: { label: '身高', unit: 'cm', pts: [] },
              head: { label: '头围', unit: 'cm', pts: [] } };
  var keep = keepLocal || {};
  var conflicts = [];
  ['weight', 'height', 'head'].forEach(function (k) {
    var idx = {};
    var src = ((server && server[k]) || {}).pts || [];
    src.forEach(function (p) { idx[p[0]] = p[1]; });
    var loc = ((local && local[k]) || {}).pts || [];
    loc.forEach(function (p) {
      if (idx[p[0]] == null) { idx[p[0]] = p[1]; return; }
      if (keep[p[0]]) {
        if (idx[p[0]] !== p[1]) {
          conflicts.push({ kind: k, off: p[0], won: p[1], lost: idx[p[0]], src: 'server' });
        }
        idx[p[0]] = p[1];
      } else if (idx[p[0]] !== p[1]) {
        conflicts.push({ kind: k, off: p[0], won: idx[p[0]], lost: p[1], src: 'local' });
      }
    });
    out[k].pts = Object.keys(idx).map(function (o) { return [Number(o), idx[o]]; })
      .sort(function (x, y) { return x[0] - y[0]; });
  });
  return { merged: out, conflicts: conflicts };
}

// 合并：同一天以云端为准，本地独有的点补上（兼容旧调用）
function mergeGrowth(local, server) {
  return mergeGrowthEx(local, server, null).merged;
}

/* ============================ 疫苗 ============================ */

// 一剂记录归一化：老数据是 'YYYY-MM-DD'，1.11.0 起可能是 {date, clinic, batch, note}
function doseOf(v) {
  if (!v) return { date: '', clinic: '', batch: '', note: '' };
  if (typeof v === 'string') return { date: v.slice(0, 10), clinic: '', batch: '', note: '' };
  return {
    date: String(v.date || v.doneDate || '').slice(0, 10),
    clinic: v.clinic || '', batch: v.batch || '', note: v.note || ''
  };
}

// 本地 {剂次key: 'YYYY-MM-DD' | {date,clinic,batch,note}} → 记录（key 作主键）
function vaccineToOps(prev, next) {
  var a = prev || {}, b = next || {}, ops = [];
  Object.keys(b).forEach(function (k) {
    var d = doseOf(b[k]);
    if (!d.date) return;
    var data = { key: k, done: true, date: d.date };
    if (d.clinic) data.clinic = d.clinic;
    if (d.batch) data.batch = d.batch;
    if (d.note) data.note = d.note;
    ops.push({ key: 'vaccineStatus', id: k, op: 'upsert', data: data });
  });
  Object.keys(a).forEach(function (k) {
    if (!b[k]) ops.push({ key: 'vaccineStatus', id: k, op: 'delete', data: null });
  });
  return ops;
}

// 云端记录 → 本地。带门诊/批号/反应的值存成对象，只有日期的仍存字符串（与老版本互通）
function vaccineFromRecords(list) {
  var out = {};
  (list || []).forEach(function (r) {
    if (!r) return;
    var k = r.key || r.id;
    if (!k || !r.done) return;
    var d = doseOf(r);
    if (!d.date) return;
    out[k] = (d.clinic || d.batch || d.note)
      ? { date: d.date, clinic: d.clinic, batch: d.batch, note: d.note }
      : d.date;
  });
  return out;
}

/* ============================ 运动里程碑 ============================ */

function motorToOps(prev, next) {
  var a = prev || {}, b = next || {}, ops = [];
  Object.keys(b).forEach(function (k) {
    var v = b[k];
    if (!v) return;
    ops.push({ key: 'motorCheck', id: k, op: 'upsert', data: v });
  });
  Object.keys(a).forEach(function (k) {
    if (!b[k]) ops.push({ key: 'motorCheck', id: k, op: 'delete', data: null });
  });
  return ops;
}

function motorFromRecords(obj) {
  return obj && typeof obj === 'object' ? obj : {};
}

/* ============================ 清单类（护理项 / 补剂项） ============================ */

function itemsToOps(key, prev, next) {
  var a = {}, b = {}, ops = [];
  (prev || []).forEach(function (it) { if (it && it.id) a[it.id] = it; });
  (next || []).forEach(function (it) { if (it && it.id) b[it.id] = it; });
  Object.keys(b).forEach(function (id) {
    ops.push({ key: key, id: id, op: 'upsert', data: b[id] });
  });
  Object.keys(a).forEach(function (id) {
    if (!b[id]) ops.push({ key: key, id: id, op: 'delete', data: null });
  });
  return ops;
}

function itemsFromRecords(list) {
  return (list || []).filter(function (x) { return x && (x.id || x.key); })
    .map(function (x) {
      var o = {};
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      if (!o.id && x.key) o.id = x.key;
      return o;
    });
}

/* ============================ 补剂服用记录（有日期，才有历史） ============================ */

// 补剂条目 {id,name,freq,lastDone} → suppLogs 记录：一次服用一条，id 稳定可覆盖
function suppLogOps(prevItems, nextItems) {
  var ops = [];
  function logsOf(items) {
    var m = {};
    (items || []).forEach(function (it) {
      if (!it || !it.id || !it.lastDone) return;
      var date = String(it.lastDone).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var ts = Number(it.lastDoneTs) || 0;
      if (ts) {
        var td = new Date(ts);
        var ds = td.getFullYear() + '-' + ('0' + (td.getMonth() + 1)).slice(-2) + '-' + ('0' + td.getDate()).slice(-2);
        if (ds !== date) ts = 0;
      }
      if (!ts) ts = dayMs(date);
      m[it.id + '@' + date] = { id: it.id + '@' + date, suppId: it.id,
                                date: date, ts: ts };
    });
    return m;
  }
  var a = logsOf(prevItems), b = logsOf(nextItems);
  Object.keys(b).forEach(function (id) {
    ops.push({ key: 'suppLogs', id: id, op: 'upsert', data: b[id] });
  });
  Object.keys(a).forEach(function (id) {
    if (!b[id]) ops.push({ key: 'suppLogs', id: id, op: 'delete', data: null });
  });
  return ops;
}

/* ============================ 单项设置 ============================ */

function kvOp(key, value) {
  return { key: key, id: '_', op: 'set', data: value };
}

module.exports = {
  DAY: DAY,
  ymd: ymd,
  dayMs: dayMs,
  offsetOf: offsetOf,
  dateOf: dateOf,
  collectGrowth: collectGrowth,
  growthToOps: growthToOps,
  growthFromRecords: growthFromRecords,
  mergeGrowth: mergeGrowth,
  mergeGrowthEx: mergeGrowthEx,
  vaccineToOps: vaccineToOps,
  vaccineFromRecords: vaccineFromRecords,
  motorToOps: motorToOps,
  motorFromRecords: motorFromRecords,
  itemsToOps: itemsToOps,
  itemsFromRecords: itemsFromRecords,
  suppLogOps: suppLogOps,
  kvOp: kvOp
};

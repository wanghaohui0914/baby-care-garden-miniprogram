// 数据层：偏好（本地 storage）+ 记录（babysync 云端 + 本地双轨兜底）
// 记录读写直连阿里云 babysync（/api/sync2/*），与 H5 版共用同一份数据；
// 云端不可达（无网/未配域名）时回退本地 storage，保证单机可用。
var uid = require('./util').uid;
var util = require('./util');
var babysync = require('./babysync');
var mapper = require('./mapper');

var _cloudOk = false; // 最近一次云端请求是否成功

function init() {
  // 惰性：首次数据操作时才真正发起网络请求
}

function cloudReady() { return _cloudOk; }

/* ============ 偏好（本地 storage，与 H5 一致） ============ */
function getTheme() { return wx.getStorageSync('bbg_theme') || 'spring'; }
function setTheme(k) { wx.setStorageSync('bbg_theme', k); }
function getDark() { return wx.getStorageSync('bbg_dark') === '1'; }
function setDark(on) { wx.setStorageSync('bbg_dark', on ? '1' : '0'); }

function getFeedInterval() {
  var v = parseFloat(wx.getStorageSync('bbg_feedInterval'));
  return (isFinite(v) && v > 0) ? v : 3;
}
function setFeedInterval(v) { wx.setStorageSync('bbg_feedInterval', String(v)); }

function getLastFeedAt() {
  var v = parseInt(wx.getStorageSync('bbg_lastFeedAt'), 10);
  if (isFinite(v) && v > 0) return v;
  var d = Date.now() - 2 * 3600 * 1000 - 18 * 60 * 1000; // 首次默认：2h18m 前
  setLastFeedAt(d);
  return d;
}
function setLastFeedAt(ts) { wx.setStorageSync('bbg_lastFeedAt', String(ts)); }

/* ============ 宝宝资料 / 生长数据 / 打卡（本地，后续接 babysync 对应键） ============ */
function getBaby() {
  return wx.getStorageSync('bbg_baby') || { name: '王苡茉', birth: '2026-08-14', gender: '女', birthW: '3.2', birthH: '51' };
}
function setBaby(b) { wx.setStorageSync('bbg_baby', b); }

function getGrowth() {
  return wx.getStorageSync('bbg_growth') || {
    weight: { label: '体重', unit: 'kg', pts: [[0, 3.2], [11, 3.8], [22, 4.3], [32, 4.8], [42, 5.3], [52, 5.8], [62, 6.2], [68, 6.4]] },
    height: { label: '身高', unit: 'cm', pts: [[0, 51], [11, 54.5], [22, 57], [32, 59], [42, 60.5], [52, 62], [62, 63.5], [68, 64.5]] },
    head: { label: '头围', unit: 'cm', pts: [[0, 34.5], [11, 36], [22, 37.2], [32, 38], [42, 38.6], [52, 39.2], [62, 39.8], [68, 40.2]] }
  };
}
function setGrowth(g) { wx.setStorageSync('bbg_growth', g); }

function getChecks(kind) {
  var all = wx.getStorageSync('bbg_checks') || {};
  return all[kind] || null;
}
function setChecks(kind, items) {
  var all = wx.getStorageSync('bbg_checks') || {};
  all[kind] = items;
  wx.setStorageSync('bbg_checks', all);
}

/* ============ 疫苗 / 运动发育（本地，key -> 接种/达成日期） ============ */
function getVaccine() { return wx.getStorageSync('bbg_vaccine') || {}; }
function setVaccine(map) { wx.setStorageSync('bbg_vaccine', map); }
function getMotor() { return wx.getStorageSync('bbg_motor') || {}; }
function setMotor(map) { wx.setStorageSync('bbg_motor', map); }

/* ============ 记录（babysync 云端 + 本地双轨） ============ */
function _localRecords() { return wx.getStorageSync('bbg_records') || []; }
function _saveLocalRecords(list) { wx.setStorageSync('bbg_records', list); }
// 切换家庭码时清空本机记录缓存（缓存属于旧房间，避免与新房间数据混排）
function clearRecords() { _saveLocalRecords([]); }

// 把 babysync 全量数据转成小程序记录列表（按时间倒序）
function _recordsFromCloud(data) {
  var out = [];
  (data.feeds || []).forEach(function (r) {
    var m = mapper.fromSync('feeds', r);
    if (m) out.push(m);
  });
  (data.foodRecs || []).forEach(function (r) {
    var m = mapper.fromSync('foodRecs', r);
    if (m) out.push(m);
  });
  out.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  return out;
}

async function listRecords() {
  try {
    var all = await babysync.pullAll();
    var synced = _recordsFromCloud(all.data || {});
    _cloudOk = true;
    if (synced.length) {
      _saveLocalRecords(synced);
      return synced;
    }
  } catch (e) {
    console.warn('babysync 拉取失败，回退本地', e);
    _cloudOk = false;
  }
  return _localRecords();
}

async function addRecord(rec) {
  rec.id = rec.id || uid();
  rec.t = rec.t || Date.now();
  rec.date = rec.date || util.todayStr();
  if (!rec.title || !rec.sub) {
    var bs = mapper.buildTitleSub(rec);
    rec.title = bs.title; rec.sub = bs.sub;
  }
  var local = _localRecords();
  local.unshift(rec);
  _saveLocalRecords(local);
  try {
    var m = mapper.toSync(rec);
    await babysync.pushOps([{ key: m.key, id: rec.id, op: 'upsert', data: m.rec }]);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 写入失败', e);
    _cloudOk = false;
  }
  return rec;
}

async function removeRecord(id) {
  var removed = null;
  var local = _localRecords();
  var idx = -1;
  local.forEach(function (r, i) { if (r.id === id) idx = i; });
  if (idx >= 0) {
    removed = local.splice(idx, 1)[0];
    _saveLocalRecords(local);
  }
  try {
    // delete 只需 key + id；拿不到原记录时按 feeds 处理（绝大多数记录都在 feeds）
    var m = removed ? mapper.toSync(removed) : { key: 'feeds', rec: null };
    await babysync.pushOps([{ key: m.key, id: id, op: 'delete', data: null }]);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 删除失败', e);
    _cloudOk = false;
  }
  return removed;
}

// 清空全部记录（喂养/睡眠/尿布/辅食），保留宝宝资料/生长/打卡；返回删除条数
async function clearAllRecords() {
  var list = await listRecords();
  _saveLocalRecords([]);
  try {
    var ops = list.map(function (r) {
      var m = mapper.toSync(r);
      return { key: m.key, id: r.id, op: 'delete', data: null };
    });
    if (ops.length) await babysync.pushOps(ops);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 清空失败', e);
    _cloudOk = false;
  }
  return list.length;
}

module.exports = {
  init: init,
  cloudReady: cloudReady,
  getTheme: getTheme, setTheme: setTheme,
  getDark: getDark, setDark: setDark,
  getFeedInterval: getFeedInterval, setFeedInterval: setFeedInterval,
  getLastFeedAt: getLastFeedAt, setLastFeedAt: setLastFeedAt,
  getBaby: getBaby, setBaby: setBaby,
  getGrowth: getGrowth, setGrowth: setGrowth,
  getChecks: getChecks, setChecks: setChecks,
  getVaccine: getVaccine, setVaccine: setVaccine,
  getMotor: getMotor, setMotor: setMotor,
  listRecords: listRecords, addRecord: addRecord, removeRecord: removeRecord,
  clearRecords: clearRecords, clearAllRecords: clearAllRecords
};

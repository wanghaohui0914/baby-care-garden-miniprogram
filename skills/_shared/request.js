// babysync 请求层（自 utils/babysync.js 迁移）
// 独立分包唯一网络入口：所有原子接口都经此发请求，鉴权参数 code 统一注入。
// GET  /api/sync2/snapshot?code=<family>        全量快照
// GET  /api/sync2/changes?code=<family>&since=N  增量变更
// POST /api/sync2/ops  body {code, ops:[...]}    提交增删改（本分包只读，不调用）
//
// 家庭码（code）即多端同步的“房间号”，与 H5 版同一套机制。
// 服务器地址/接口前缀/超时来自 ./config.js（由 utils/config.js 生成，勿手改）。

var config = require('./config.js');
var BASE = config.BASE_URL;
var API = config.API_PREFIX;
var TIMEOUT = config.REQUEST_TIMEOUT;

var FAMILY_KEY = 'bbg_family';
// 测试隔离用：自动化测试设置该 key 后，所有同步请求强制走独立房间，
// 避免污染真实家庭的云端数据。
var TEST_FAMILY_KEY = 'bbg_test_family';
var FAMILY = '';

function _randCode() {
  // 大写字母数字（去掉易混淆的 0/O/1/I），长度见 config.FAMILY_CODE_LENGTH
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var len = config.FAMILY_CODE_LENGTH || 8;
  var s = '';
  for (var i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function _loadFamily() {
  // 测试隔离优先：bbg_test_family 存在时强制使用该房间（覆盖已缓存的 FAMILY）
  var test = wx.getStorageSync(TEST_FAMILY_KEY);
  if (test && typeof test === 'string' && test.trim()) {
    return test.trim().toUpperCase();
  }
  if (FAMILY) return FAMILY;
  var saved = wx.getStorageSync(FAMILY_KEY);
  if (saved && typeof saved === 'string' && saved.trim()) {
    FAMILY = saved.trim().toUpperCase();
    return FAMILY;
  }
  // 首次初始化：本机没有任何家庭码 → 统一生成独立随机码
  FAMILY = _randCode();
  wx.setStorageSync(FAMILY_KEY, FAMILY);
  return FAMILY;
}

function getFamily() { return _loadFamily(); }

var VER_KEY = 'bbg_sync_ver'; // 本地版本游标

function req(method, path, body) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: BASE + path,
      method: method,
      data: body || undefined,
      header: { 'Content-Type': 'application/json' },
      timeout: TIMEOUT,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok) {
          resolve(res.data);
        } else {
          var msg = (res.data && res.data.error) || ('HTTP ' + res.statusCode);
          reject(new Error(msg));
        }
      },
      fail: function (e) {
        reject(new Error(e.errMsg || '网络错误'));
      }
    });
  });
}

// 全量快照：{ok, ver, full, data:{key: ...}, serverTime}
function snapshot() {
  return req('GET', API + '/snapshot?code=' + encodeURIComponent(_loadFamily()));
}

// 增量变更：{ok, ver, cursor, more, changes:[...]}
function changes(since) {
  return req('GET', API + '/changes?code=' + encodeURIComponent(_loadFamily()) + '&since=' + (since || 0));
}

// 提交变更：ops = [{key, id, op('upsert'|'set'|'delete'), data}]
function pushOps(ops) {
  return req('POST', API + '/ops', { code: _loadFamily(), ops: ops });
}

function getVer() {
  var v = parseInt(wx.getStorageSync(VER_KEY), 10);
  return isFinite(v) && v >= 0 ? v : 0;
}
function setVer(v) {
  wx.setStorageSync(VER_KEY, String(v));
}

// 拉取全量合并后的数据：{ver, data:{feeds:[...], foodRecs:[...]}}
async function pullAll() {
  var snap = await snapshot();
  setVer(snap.ver || 0);
  return { ver: snap.ver, data: snap.data || {} };
}

module.exports = {
  BASE: BASE,
  getFamily: getFamily,
  snapshot: snapshot,
  changes: changes,
  pushOps: pushOps,
  pullAll: pullAll,
  getVer: getVer,
  setVer: setVer
};

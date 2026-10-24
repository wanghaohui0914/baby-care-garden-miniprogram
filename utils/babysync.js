// babysync 客户端：直连阿里云服务器上的记录级增量同步服务
// 接口见 /opt/babysync/server.py：
//   GET  /api/sync2/snapshot?code=<family>        全量快照
//   GET  /api/sync2/changes?code=<family>&since=N  增量变更（版本游标）
//   POST /api/sync2/ops  body {code, ops:[{key,id,op,data}]}  提交增删改
//
// 家庭码（code）即多端同步的"房间号"，与 H5 版同一套机制。

// 正式接口地址（HTTPS 已配置，Let's Encrypt 证书）
var BASE = 'https://www.wanghaohui.top';

// 家庭码：多端同步的"房间号"，与 H5 版同一套机制。
// 持久化在本地 storage（bbg_family）：
//   老用户（升级前已有数据）自动迁移为 WANGHH，保持与 H5 同房间；
//   新用户首次启动自动生成独立随机码，避免多人共用同一数据房间。
var FAMILY_KEY = 'bbg_family';
// 测试隔离用：自动化测试设置该 key 后，所有同步请求强制走独立房间，
// 避免污染真实家庭（如 WANGHH）的云端数据。
var TEST_FAMILY_KEY = 'bbg_test_family';
var LEGACY_FAMILY = 'WANGHH';
var FAMILY = '';

function _randCode() {
  // 8 位大写字母数字（去掉易混淆的 0/O/1/I），碰撞空间足够家庭场景使用
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var s = '';
  for (var i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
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
  // 首次初始化：升级前已有本地数据的老用户沿用 WANGHH；全新用户生成独立码
  var isLegacy = (wx.getStorageSync('bbg_sync_ver') || wx.getStorageSync('bbg_records') || '').toString() !== '';
  FAMILY = isLegacy ? LEGACY_FAMILY : _randCode();
  wx.setStorageSync(FAMILY_KEY, FAMILY);
  return FAMILY;
}

function getFamily() { return _loadFamily(); }

function validateFamily(code) {
  code = (code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return '';
  return code;
}

function setFamily(code) {
  var c = validateFamily(code);
  if (!c) return '';
  FAMILY = c;
  wx.setStorageSync(FAMILY_KEY, c);
  // 换家庭码时游标失效，需重新走全量快照
  setVer(0);
  return c;
}

function newFamilyCode() { return _randCode(); }

var VER_KEY = 'bbg_sync_ver'; // 本地版本游标

function req(method, path, body) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: BASE + path,
      method: method,
      data: body || undefined,
      header: { 'Content-Type': 'application/json' },
      timeout: 15000,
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
  return req('GET', '/api/sync2/snapshot?code=' + encodeURIComponent(_loadFamily()));
}

// 增量变更：{ok, ver, cursor, more, changes:[{key,id,op,data,ver}]}
function changes(since) {
  return req('GET', '/api/sync2/changes?code=' + encodeURIComponent(_loadFamily()) + '&since=' + (since || 0));
}

// 提交变更：ops = [{key, id, op('upsert'|'set'|'delete'), data}]
// 返回 {ok, ver, applied}
function pushOps(ops) {
  return req('POST', '/api/sync2/ops', { code: _loadFamily(), ops: ops });
}

// 本地版本游标
function getVer() {
  var v = parseInt(wx.getStorageSync(VER_KEY), 10);
  return isFinite(v) && v >= 0 ? v : 0;
}
function setVer(v) {
  wx.setStorageSync(VER_KEY, String(v));
}

// 拉取全量合并后的数据：{ver, data:{feeds:[...], growth:[...], ...}}
async function pullAll() {
  var snap = await snapshot();
  setVer(snap.ver || 0);
  return { ver: snap.ver, data: snap.data || {} };
}

module.exports = {
  BASE: BASE,
  getFamily: getFamily,
  setFamily: setFamily,
  validateFamily: validateFamily,
  newFamilyCode: newFamilyCode,
  snapshot: snapshot,
  changes: changes,
  pushOps: pushOps,
  pullAll: pullAll,
  getVer: getVer,
  setVer: setVer
};

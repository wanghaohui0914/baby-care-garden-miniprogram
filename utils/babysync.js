// babysync 客户端：直连阿里云服务器上的记录级增量同步服务
// 接口见 /opt/babysync/server.py：
//   GET  /api/sync2/snapshot?code=<family>        全量快照
//   GET  /api/sync2/changes?code=<family>&since=N  增量变更（版本游标）
//   POST /api/sync2/ops  body {code, ops:[{key,id,op,data}]}  提交增删改
//
// 家庭码（code）即多端同步的"房间号"，与 H5 版同一套机制。
// 服务器地址/接口前缀/超时统一来自 utils/config.js（唯一真源，勿在此硬编码域名）。

var config = require('./config.js');
var cloudsync = require('./cloudsync.js');
var BASE = config.BASE_URL;
var API = config.API_PREFIX;
var TIMEOUT = config.REQUEST_TIMEOUT;

// 家庭码：多端同步的"房间号"，与 H5 版同一套机制。
// 持久化在本地 storage（bbg_family）：首次启动自动生成独立随机码，避免多人共用同一数据房间。
// 代码里不再有历史默认家庭码：老用户升级前已把家庭码写入本机缓存，只有重装/换机
// 才需要手动输入原家庭码（入口：我的 → 家庭码）。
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

function validateFamily(code) {
  code = (code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return '';
  return code;
}

function setFamily(code) {
  var c = validateFamily(code);
  if (!c) return '';
  // 用户显式切换家庭码时，清掉自动化测试用的覆盖键：
  // 否则 bbg_test_family 会一直优先于 bbg_family，切换后仍读测试房间（表现为“切了家庭却没数据”）。
  try { wx.removeStorageSync(TEST_FAMILY_KEY); } catch (e) {}
  _lastError = '';
  FAMILY = c;
  wx.setStorageSync(FAMILY_KEY, c);
  // 换家庭码时游标失效，需重新走全量快照
  setVer(0);
  return c;
}

function newFamilyCode() { return _randCode(); }

var VER_KEY = 'bbg_sync_ver'; // 本地版本游标
var _lastError = '';          // 最近一次请求失败原因（供「我的-数据备份」展示）

// 云同步是否启用（SYNC_MODE='off' 时纯本地运行）
function enabled() { return config.SYNC_MODE !== 'off'; }

function req(method, path, body) {
  return new Promise(function (resolve, reject) {
    if (!enabled()) {
      _lastError = '本地模式（未开通云同步）';
      reject(new Error(_lastError));
      return;
    }
    if (config.SYNC_MODE === 'cloud') {
      _lastError = '云开发模式不应走 HTTP 请求';
      reject(new Error(_lastError));
      return;
    }
    wx.request({
      url: BASE + path,
      method: method,
      data: body || undefined,
      header: { 'Content-Type': 'application/json' },
      timeout: TIMEOUT,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok) {
          _lastError = '';
          resolve(res.data);
        } else {
          var msg = (res.data && res.data.error) || ('HTTP ' + res.statusCode);
          _lastError = msg;
          reject(new Error(msg));
        }
      },
      fail: function (e) {
        var m = (e && e.errMsg) || '网络错误';
        _lastError = m;
        reject(new Error(m));
      }
    });
  });
}

// 全量快照：{ok, ver, full, data:{key: ...}, serverTime}
function snapshot() {
  if (config.SYNC_MODE === 'cloud') return cloudsync.snapshot(_loadFamily());
  return req('GET', API + '/snapshot?code=' + encodeURIComponent(_loadFamily()));
}

// 增量变更：{ok, ver, cursor, more, changes:[{key,id,op,data,ver}]}
function changes(since) {
  if (config.SYNC_MODE === 'cloud') return cloudsync.changes(_loadFamily(), since);
  return req('GET', API + '/changes?code=' + encodeURIComponent(_loadFamily()) + '&since=' + (since || 0));
}

// 提交变更：ops = [{key, id, op('upsert'|'set'|'delete'), data}]
// 返回 {ok, ver, applied}
function pushOps(ops) {
  if (config.SYNC_MODE === 'cloud') return cloudsync.pushOps(_loadFamily(), ops);
  return req('POST', API + '/ops', { code: _loadFamily(), ops: ops });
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

// 首页公告：公开只读，不需要家庭码；带本地缓存，版本没变就不重绘
var ANN_KEY = 'bbg_announcement';
var ANN_VER_KEY = 'bbg_announcement_ver';

function announcement() {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: BASE + '/api/sync2/announcement',
      method: 'GET',
      header: { 'Content-Type': 'application/json' },
      timeout: TIMEOUT,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok) {
          var cached = null;
          try { cached = wx.getStorageSync(ANN_KEY) || null; } catch (e) {}
          var localVer = parseInt(wx.getStorageSync(ANN_VER_KEY), 10) || 0;
          var data = res.data;
          if (data.ver !== localVer || !cached) {
            try {
              wx.setStorageSync(ANN_KEY, JSON.stringify(data));
              wx.setStorageSync(ANN_VER_KEY, String(data.ver || 0));
            } catch (e) {}
          }
          resolve(data);
        } else {
          reject(new Error((res.data && res.data.error) || ('HTTP ' + res.statusCode)));
        }
      },
      fail: function (e) {
        // 网络失败时回退缓存，不打扰用户
        var cached = null;
        try { cached = JSON.parse(wx.getStorageSync(ANN_KEY) || 'null'); } catch (e2) {}
        resolve(cached || { ok: false, show: false });
      }
    });
  });
}

// 仅从本地缓存读（首屏秒显，不等网络）
function announcementCached() {
  try { return JSON.parse(wx.getStorageSync(ANN_KEY) || 'null'); } catch (e) { return null; }
}

module.exports = {
  BASE: BASE,
  enabled: enabled,
  announcement: announcement,
  announcementCached: announcementCached,
  getFamily: getFamily,
  setFamily: setFamily,
  validateFamily: validateFamily,
  newFamilyCode: newFamilyCode,
  snapshot: snapshot,
  changes: changes,
  pushOps: pushOps,
  pullAll: pullAll,
  getVer: getVer,
  setVer: setVer,
  lastError: function () { return _lastError; }
};

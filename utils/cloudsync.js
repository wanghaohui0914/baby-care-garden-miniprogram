// 云开发传输层：与 babysync（HTTP 版）同接口，便于以后切回自己的服务器
//
// 云函数 `sync` 的数据结构、action 与 server.py 完全一致：
//   snapshot {family} / changes {family, since} / push {family, ops}
// 切回自建服务器：把 utils/config.js 的 SYNC_MODE 改回 'http' 即可，业务代码不用动。

var config = require('./config.js');

var _inited = false;
var _lastMigrate = null;

function init() {
  if (_inited) return;
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    throw new Error('当前基础库不支持云开发');
  }
  wx.cloud.init({ env: config.CLOUD_ENV, traceUser: true });
  _inited = true;
}

function call(action, payload) {
  return new Promise(function (resolve, reject) {
    try { init(); } catch (e) { reject(e); return; }
    wx.cloud.callFunction({
      name: 'sync',
      data: Object.assign({ action: action }, payload || {}),
      success: function (res) {
        var r = (res && res.result) || {};
        if (r.ok === false) reject(new Error(r.error || '云同步失败'));
        else resolve(r);
      },
      fail: function (e) {
        reject(new Error((e && e.errMsg) || '云函数调用失败'));
      }
    });
  });
}

function snapshot(family) {
  return call('snapshot', { family: family });
}

function changes(family, since) {
  return call('changes', { family: family, since: Number(since) || 0 });
}

function pushOps(family, ops) {
  return call('push', { family: family, ops: ops || [] });
}

// 历史数据导入云库（目标家庭 = 云函数 env.local.js 的 MIGRATE_FAMILY）：循环到 done；连续两轮没进展就停，避免死循环
function migrate() {
  var rounds = 0;
  var lastImported = -1;
  function step() {
    rounds += 1;
    return call('migrate', {}).then(function (r) {
      _lastMigrate = r;
      var imported = Number(r.imported) || 0;
      var stalled = rounds > 2 && imported <= lastImported;
      lastImported = imported;
      if (r.done || stalled || rounds >= 40) return r;
      return step();
    });
  }
  return step();
}

// 切换家庭：云库有数据就直接用；没有就从旧服务器拉取并导入
function ensureFamilyData(family, onProgress) {
  var rounds = 0;
  function step() {
    rounds += 1;
    return call('syncFamily', { family: family }).then(function (r) {
      if (onProgress) { try { onProgress(r); } catch (e) {} }
      if (r.done || rounds >= 12) return r;
      return step();
    });
  }
  return step();
}

function stats(family) {
  return call('stats', { family: family });
}

function lastMigrate() {
  return _lastMigrate;
}

module.exports = {
  snapshot: snapshot,
  stats: stats,
  ensureFamilyData: ensureFamilyData,
  lastMigrate: lastMigrate,
  changes: changes,
  pushOps: pushOps,
  migrate: migrate,
  call: call
};

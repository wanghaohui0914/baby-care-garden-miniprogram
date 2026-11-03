// 记录读取层（自 utils/store.js 的 listRecords 逐字迁移，只读）
// 云端 babysync 优先；云端不可达时回退本地 bbg_records，与主包行为一致。
var babysync = require('./request');
var mapper = require('./mapper');

function _localRecords() { return wx.getStorageSync('bbg_records') || []; }
function _saveLocalRecords(list) { wx.setStorageSync('bbg_records', list); }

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
    if (synced.length) {
      _saveLocalRecords(synced);
      return synced;
    }
  } catch (e) {
    console.warn('[ai-mode] babysync 拉取失败，回退本地', e && e.message);
  }
  return _localRecords();
}

// 今日 0 点时间戳（主包 home.js / garden.js 同口径）
function todayStart() {
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

module.exports = { listRecords: listRecords, todayStart: todayStart };

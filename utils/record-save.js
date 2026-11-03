/**
 * 录入面板保存逻辑（首页 pages/home 与记录页 pages/log 共用）
 *
 * 目的：两套录入面板的保存行为必须一致——
 *   1) 防重复提交：saveState 不是 idle 时直接拦下（连点只存一条）
 *   2) 成功：按钮走动画 → 关面板 → toast（时长与 save-feedback 动画一致）
 *   3) 失败：按钮变红抖动 + toast，面板不关，用户可直接重试
 *   4) 日期时间口径统一：nowHM / dateOf / resolveTs 只有这一份实现
 *
 * 用法：页面 data 里必须有 saveState 字段，保存按钮用 components/save-feedback。
 */
var util = require('./util.js');

var SUCCESS_DELAY = 680; // 与 save-feedback 成功动画时长一致
var ERROR_RESET = 900;

function nowHM() {
  var d = new Date();
  return util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes());
}

function dateOf(ts) {
  var d = new Date(ts || Date.now());
  return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

// 日期 + 时间 → 时间戳。日期由用户明确选定，不再靠「晚于现在就算昨天」猜，
// 所以前天、上周的记录都能补录。
function resolveTs(dateStr, hm) {
  var parts = String(hm || nowHM()).split(':');
  var hh = parseInt(parts[0], 10); if (isNaN(hh)) hh = new Date().getHours();
  var mm = parseInt(parts[1], 10); if (isNaN(mm)) mm = new Date().getMinutes();
  var d = new Date((dateStr || util.todayStr()) + 'T00:00:00');
  if (isNaN(d.getTime())) d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.getTime();
}

// 防重复提交：loading / success 期间再点无效
function busy(page) {
  var s = page.data && page.data.saveState;
  return !!(s && s !== 'idle');
}

// 成功：动画 → 关面板 → 刷新数据 → toast
function success(page, msg, after) {
  var that = page;
  page.setData({ saveState: 'success' });
  if (wx.vibrateShort) {
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
  }
  setTimeout(function () {
    that.setData({ sheetType: '', saveState: 'idle', editing: false });
    if (typeof after === 'function') after.call(that);
    if (msg) that.toast(msg);
  }, SUCCESS_DELAY);
}

// 失败：面板不关，提示后可原地重试
function fail(page, err) {
  var that = page;
  console.warn('[record-save] 保存失败', err);
  page.setData({ saveState: 'error' });
  setTimeout(function () { that.setData({ saveState: 'idle' }); }, ERROR_RESET);
  page.toast('保存失败，请重试');
}

/**
 * 统一保存流程（可选）：校验 → 写入 → 成功/失败，全都走上面的同一套状态机
 * @param {Object} page   页面实例
 * @param {Object} opts.validate 校验并组装记录，返回 null 表示已自行提示、中止保存
 * @param {Object} opts.persist  写入（新增或更新），返回 Promise
 * @param {Object} opts.ok       成功文案 (saved, editing) => string
 * @param {Object} opts.after    成功后刷新页面数据（可选）
 * @param {Object} opts.afterId  需要在成功后清掉 _editId 时传 true（默认清）
 */
async function submit(page, opts) {
  if (busy(page)) return false;
  var rec = opts.validate.call(page);
  if (rec === null || rec === undefined) return false;
  var editing = !!page._editId;
  page.setData({ saveState: 'loading' });
  try {
    var saved = await opts.persist.call(page, rec);
    var msg = opts.ok ? opts.ok.call(page, saved, editing) : (editing ? '已更新' : '已记录');
    var after = opts.after;
    success(page, msg, function () {
      if (opts.afterId !== false) page._editId = '';
      if (typeof after === 'function') after.call(page);
    });
    return true;
  } catch (err) {
    fail(page, err);
    return false;
  }
}

module.exports = {
  nowHM: nowHM,
  dateOf: dateOf,
  resolveTs: resolveTs,
  busy: busy,
  success: success,
  fail: fail,
  submit: submit
};

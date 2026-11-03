// 删除撤销条：误删兜底。
// 不用二次确认弹窗（单手操作时太烦），改成「先软删 + 底部 5 秒撤销条」：
//   remove() —— 列表里先隐藏，底部弹撤销条，5 秒后才真正落库删除；
//   undo()   —— 点「撤销」直接把记录放回，连云端操作都不用发；
//   flush()  —— 到期 / 离页 / 下一条删除前调用，真正执行删除。
var KEEP_MS = 5000;

function create(page, opts) {
  opts = opts || {};
  var commit = opts.commit || function () {};      // 真正删除：(rec) => store.removeRecord(rec.id)
  var render = opts.render || function () {};      // 重画列表
  var toast = opts.toast || function () {};
  var api = {};
  var rec = null;
  var timer = null;

  function clear() {
    if (timer) { clearTimeout(timer); timer = null; }
    rec = null;
    if (page && page.setData) page.setData({ undoShow: false, undoText: '' });
  }

  // 真正落库删除（撤销期已过 / 页面离开 / 又删了一条）
  api.flush = function () {
    if (!rec) return;
    var cur = rec;
    clear();
    try { commit(cur); } catch (e) { console.warn('[undo] 删除失败', e); }
    render();
  };

  // 软删：先从列表里消失，底部给 5 秒反悔
  api.remove = function (r) {
    if (!r) return;
    if (rec) api.flush();  // 上一条先落定，避免连删时只留最后一条
    rec = r;
    if (page && page.setData) {
      page.setData({
        undoShow: true,
        undoText: '已删除「' + ((r && r.title) || '这条记录') + '」'
      });
    }
    render();
    timer = setTimeout(function () { api.flush(); }, KEEP_MS);
  };

  api.undo = function () {
    if (!rec) return;
    clear();
    render();
    toast('已恢复');
  };

  // 正在「待删除」的 id：渲染列表时过滤掉
  api.hiddenId = function () { return rec ? rec.id : ''; };

  return api;
}

module.exports = { create: create, KEEP_MS: KEEP_MS };

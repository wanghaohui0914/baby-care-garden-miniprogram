// 最近记录明细（喂养/睡眠/尿布/辅食统一列表）
// 列表映射口径对齐主包：pages/log/log.js loadRecent / pages/garden/garden.js openHistory
var recordsSvc = require('../../_shared/records');
var util = require('../../_shared/util');
var result = require('../utils/util');

async function listRecentRecords(params) {
  console.info('[ai-mode] listRecentRecords 入口, params=', JSON.stringify(params || {}));

  var limit = 5;
  if (params && params.limit !== undefined && params.limit !== null && params.limit !== '') {
    var n = Number(params.limit);
    if (isFinite(n) && n >= 1) limit = Math.floor(n);
  }
  if (limit > 20) limit = 20;

  try {
    var list = await recordsSvc.listRecords();
    var all = (list || []).slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var slice = all.slice(0, limit);

    var items = slice.map(function (r) {
      return {
        id: r.id,
        ts: r.t || 0,
        time: r.t ? util.fmtTime(r.t) : '',
        date: r.date || '',
        title: r.title || '',
        sub: r.sub || '',
        note: r.note || ''
      };
    });

    var text = '已取到最近 ' + items.length + ' 条记录（共 ' + all.length + ' 条）' +
      (items.length ? '，最新一条是 ' + items[0].title + ' ' + items[0].sub + '，时间 ' + items[0].time + '。' : '。') +
      '请展示记录卡片。';

    console.info('[ai-mode] listRecentRecords 出口 items=' + items.length + ' total=' + all.length);
    return {
      isError: false,
      content: [{ type: 'text', text: text }],
      structuredContent: {
        items: items,
        total: all.length
      },
      handoff: { query: 'sheet=feed' }
    };
  } catch (err) {
    console.error('[ai-mode] listRecentRecords 出错:', err && err.message);
    return result.errorResult('最近记录获取失败：' + (err && err.message ? err.message : '未知错误'));
  }
}

module.exports = { listRecentRecords: listRecentRecords };

// 生长概览：体重 / 身高 / 头围最新值与 WHO 百分位档位
// 口径对齐主包 pages/grow/grow.js _calcStats + banner
var prefs = require('../../_shared/prefs');
var util = require('../../_shared/util');
var who = require('../../_shared/who');
var result = require('../utils/util');

var LABELS = { weight: '体重', height: '身高', head: '头围' };
var DIMS = ['weight', 'height', 'head'];

async function getGrowthOverview() {
  console.info('[ai-mode] getGrowthOverview 入口');
  try {
    var baby = prefs.getBaby();
    var growth = prefs.getGrowth();
    if (!baby || !baby.birth) {
      return result.errorResult('还没有宝宝的出生日期，无法按 WHO 标准评估生长，请先在「我的 - 宝宝资料」里填写。');
    }

    var stats = [];
    var maxDay = 0;
    DIMS.forEach(function (k) {
      var meta = growth[k];
      if (!meta || !meta.pts || !meta.pts.length) return;
      var last = meta.pts[meta.pts.length - 1];
      var dateStr = util.addDays(baby.birth, last[0]);
      var r = who.growthPct(baby.birth, dateStr, last[1], k, baby.gender);
      var cls = 'good';
      if (r) { if (r.p < 15) cls = 'low'; else if (r.p > 85) cls = 'warn'; }
      if (last[0] > maxDay) maxDay = last[0];
      stats.push({
        key: k,
        label: LABELS[k],
        value: last[1],
        unit: meta.unit,
        band: r ? (who.pctLabel(r.p) + ' · ' + r.band) : '--',
        pctText: r ? who.pctLabel(r.p) : '--',
        cls: cls
      });
    });

    if (!stats.length) {
      return result.errorResult('还没有任何生长记录，请先在「生长」页记录一次体重或身高。');
    }

    var w = null;
    stats.forEach(function (s) { if (s.key === 'weight') w = s; });
    var summary = w ? w.band : '暂无数据';
    var lastDate = maxDay > 0 ? util.addDays(baby.birth, maxDay) : '';
    var ageDays = util.daysBetween(baby.birth, util.todayStr());

    var parts = stats.map(function (s) { return s.label + ' ' + s.value + s.unit + '（' + s.band + '）'; });
    var text = '宝宝现在 ' + ageDays + ' 天，最近一次测量 ' + lastDate + '：' + parts.join('，') +
      '。体重百分位 ' + summary + '。请展示生长概览卡片。';

    console.info('[ai-mode] getGrowthOverview 出口 stats=' + stats.length + ' lastDate=' + lastDate);
    return {
      isError: false,
      content: [{ type: 'text', text: text }],
      structuredContent: {
        ageDays: ageDays,
        lastDate: lastDate,
        stats: stats,
        summary: summary
      },
      handoff: { query: 'sheet=growth' }
    };
  } catch (err) {
    console.error('[ai-mode] getGrowthOverview 出错:', err && err.message);
    return result.errorResult('生长概览获取失败：' + (err && err.message ? err.message : '未知错误'));
  }
}

module.exports = { getGrowthOverview: getGrowthOverview };

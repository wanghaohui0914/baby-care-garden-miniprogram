// 某天的小结 + 文献参考解读
// 口径对齐主包：pages/garden/garden.js openSummary + utils/daily_interpret.js interpret
var recordsSvc = require('../../_shared/records');
var prefs = require('../../_shared/prefs');
var util = require('../../_shared/util');
var dailyInterp = require('../../_shared/daily_interpret');
var result = require('../utils/util');

// YYYY-MM-DD → 当天 0 点时间戳；非法值回退今天
function _dayStart(dateStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  var d = new Date();
  if (m) d.setFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  else d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function _dayStr(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

async function getDailySummary(params) {
  var date = (params && params.date) ? String(params.date).trim() : '';
  console.info('[ai-mode] getDailySummary 入口, date=', date || '(today)');

  try {
    var t0 = _dayStart(date);
    var day = date ? _dayStr(t0) : util.todayStr();
    var baby = prefs.getBaby();
    var ageDays = baby && baby.birth ? util.daysBetween(baby.birth, day) : 0;

    var list = await recordsSvc.listRecords();
    var sumFeed = 0, sumDiaper = 0, sleepMs = 0;
    (list || []).forEach(function (r) {
      var t = r.t || 0;
      if (t < t0 || t >= t0 + 86400000) return; // 只统计目标日
      if (r.type === 'feed') sumFeed++;
      else if (r.type === 'diaper') sumDiaper++;
      else if (r.type === 'sleep') sleepMs += (r.dur || 0) * 60000;
    });

    var sleepMinutes = Math.round(sleepMs / 60000);
    var sleepText = sleepMs > 0 ? util.nextLabel(sleepMs) : '--';
    var interp = dailyInterp.interpret({
      ageDays: ageDays,
      feedCount: sumFeed,
      sleepMinutes: sleepMinutes,
      diaperCount: sumDiaper
    });

    var text = day + '：喂奶 ' + sumFeed + ' 次，睡眠 ' + sleepText + '，尿布 ' + sumDiaper + ' 次。' + interp.summary + '请展示每日小结卡片。';

    console.info('[ai-mode] getDailySummary 出口 feed=' + sumFeed + ' sleepMin=' + sleepMinutes + ' diaper=' + sumDiaper);
    return {
      isError: false,
      content: [{ type: 'text', text: text }],
      structuredContent: {
        date: day,
        ageDays: ageDays,
        feedCount: sumFeed,
        sleepMinutes: sleepMinutes,
        sleepText: sleepText,
        diaperCount: sumDiaper,
        summary: interp.summary,
        checks: interp.items,
        advice: interp.advice,
        refs: interp.refs,
        disclaimer: interp.disclaimer
      },
      handoff: { query: 'sheet=summary' }
    };
  } catch (err) {
    console.error('[ai-mode] getDailySummary 出错:', err && err.message);
    return result.errorResult('每日小结获取失败：' + (err && err.message ? err.message : '未知错误'));
  }
}

module.exports = { getDailySummary: getDailySummary };

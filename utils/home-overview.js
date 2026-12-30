// 首页的最近记录按实际发生时间选取，不跟随当天统计在零点清空。
var util = require('./util.js');
var timeline = require('./timeline.js');

function dateLabel(ts, now) {
  var d = new Date(ts);
  var today = new Date(now);
  var start = today.setHours(0, 0, 0, 0);
  if (ts >= start) return '';
  if (ts >= today.setDate(today.getDate() - 1)) return '昨天 ';
  var year = d.getFullYear() === new Date(now).getFullYear() ? '' : d.getFullYear() + '/';
  return year + (d.getMonth() + 1) + '/' + d.getDate() + ' ';
}

function feedDetail(r) {
  if (r.kind === 'breast') {
    var minutes = Number(r.dur) || (Number(r.durL) || 0) + (Number(r.durR) || 0);
    return minutes > 0 ? '亲喂 ' + timeline.gapText(minutes * 60000) : '亲喂';
  }
  var label = r.kind === 'formula' ? '配方奶' : '母乳瓶喂';
  return r.amount > 0 ? label + ' ' + Number(r.amount) + ' ml' : label;
}

function diaperDetail(r) {
  if (r.pee > 0 && r.poop > 0) return '小便 + 大便';
  if (r.poop > 0) return '大便';
  if (r.pee > 0) return '小便';
  return '已更换';
}

function describe(r, now) {
  if (!r) return { time: '', detail: '暂无记录' };
  var start = Number(r.t);
  var time = dateLabel(start, now) + util.fmtTime(start);
  if (r.type === 'feed') return { time: time, detail: feedDetail(r) };
  if (r.type === 'diaper') return { time: time, detail: diaperDetail(r) };
  if (!(r.dur > 0)) return { time: time, detail: '待补醒来时间' };

  // 保留整段入睡和醒来的时间；只有今日统计按零点拆分。
  var end = start + r.dur * 60000;
  if (new Date(start).toDateString() !== new Date(end).toDateString()) {
    time = time.replace('昨天 ', '昨 ') + '–' + (dateLabel(end, now) || '今 ');
  } else {
    time += '–';
  }
  return { time: time + util.fmtTime(end), detail: timeline.gapText(r.dur * 60000) };
}

function latest(records, now) {
  var last = {};
  records.forEach(function (r) {
    if (!r || !(r.t > 0 && r.t <= now)) return;
    if (r.type === 'feed') {
      if (r.kind !== 'breast' && r.kind !== 'bottle' && r.kind !== 'formula') return;
    } else if (r.type !== 'sleep' && r.type !== 'diaper') return;
    var prev = last[r.type];
    if (!prev || Number(r.t) > Number(prev.t)) last[r.type] = r;
  });
  return {
    feed: describe(last.feed, now),
    sleep: describe(last.sleep, now),
    diaper: describe(last.diaper, now)
  };
}

module.exports = { latest: latest };

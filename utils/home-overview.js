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

// 按首页可见的 HH:mm 计算，避免记录里隐藏的秒数让间隔少一分钟。
function elapsedText(ts, now) {
  var minutes = Math.floor(now / 60000) - Math.floor(ts / 60000);
  if (minutes < 1) return '';
  if (minutes >= 1440) return Math.floor(minutes / 1440) + '天';
  return timeline.gapText(minutes * 60000);
}

function ago(ts, now) {
  var text = elapsedText(ts, now);
  return text ? text + '前' : '刚刚';
}

function describe(r, now, timing) {
  if (!r) return { time: '', detail: '', elapsed: '暂无记录' };
  var start = Number(r.t);
  var time = dateLabel(start, now) + util.fmtTime(start);
  if (r.type !== 'sleep') {
    return {
      time: time,
      detail: r.type === 'feed' ? feedDetail(r) : diaperDetail(r),
      elapsed: ago(start, now)
    };
  }

  // 本机计时与手动记录的「还在睡」都从入睡时间开始算。
  if (!(r.dur > 0) || !isFinite(r.dur)) {
    var asleep = elapsedText(start, now);
    return {
      time: time + ' 入睡',
      detail: timing ? '计时中' : '待补醒来时间',
      elapsed: asleep ? '已睡 ' + asleep : '刚入睡',
      active: true
    };
  }
  // 保留整段入睡和醒来的时间，只有今日统计按零点拆分。
  var end = start + r.dur * 60000;
  if (new Date(start).toDateString() !== new Date(end).toDateString()) {
    time = time.replace('昨天 ', '昨 ') + '–' + (dateLabel(end, now) || '今 ');
  } else {
    time += '–';
  }
  var awake = elapsedText(end, now);
  return {
    time: time + util.fmtTime(end),
    detail: '睡了 ' + timeline.gapText(r.dur * 60000),
    elapsed: awake ? '已醒 ' + awake : '刚刚醒来'
  };
}

// 只在记录变动时查找，分钟刷新可以直接用选出的三条记录。
function pick(records, now) {
  var last = {};
  records.forEach(function (r) {
    if (!r || !(r.t > 0 && r.t <= now)) return;
    if (r.type === 'feed') {
      if (r.kind !== 'breast' && r.kind !== 'bottle' && r.kind !== 'formula') return;
    } else if (r.type !== 'sleep' && r.type !== 'diaper') return;
    var prev = last[r.type];
    if (!prev || Number(r.t) > Number(prev.t)) last[r.type] = r;
  });
  return last;
}

function latest(last, now, sleepStart) {
  var sleep = sleepStart ? { type: 'sleep', t: sleepStart } : last.sleep;
  return {
    feed: describe(last.feed, now),
    sleep: describe(sleep, now, sleepStart),
    diaper: describe(last.diaper, now)
  };
}

function todoStatus(todo, now) {
  if (!todo || !todo.total) return { time: '', elapsed: '暂无待办' };
  var ts = todo.lastCheckAt;
  if (!ts) return { time: '', elapsed: '尚未打卡' };
  // 旧版只有打卡日期，迁移时用当地零点占位，不展示虚构的精确时间。
  if (ts === new Date(now).setHours(0, 0, 0, 0) || ts > now) {
    return { time: '', elapsed: '今日已打卡' };
  }
  return { time: util.fmtTime(ts), elapsed: ago(ts, now) + '打卡' };
}

module.exports = { pick: pick, latest: latest, todoStatus: todoStatus };

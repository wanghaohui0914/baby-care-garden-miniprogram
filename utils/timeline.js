// 记录时间轴 + 喂养倒计时（纯函数，便于单测）
//
// 记录结构来自 store.listRecords()：{ id, type, title, sub, t, date }
// type: feed | sleep | diaper | food | care
var poop = require('./poop.js');

var TYPE_LABELS = {
  feed: '喂养',
  sleep: '睡眠',
  diaper: '尿片',
  food: '辅食',
  care: '护理'
};

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function dayStr(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function fmtTime(ts) {
  var d = new Date(ts);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

// 时间戳 → 「2小时18分前」「刚刚」
function agoText(ts, now) {
  var diff = (now || Date.now()) - ts;
  if (diff < 60000) return '刚刚';
  var m = Math.floor(diff / 60000);
  if (m < 60) return m + '分钟前';
  var h = Math.floor(m / 60);
  var rest = m % 60;
  if (h < 24) return h + '小时' + (rest ? rest + '分' : '') + '前';
  var d = Math.floor(h / 24);
  return d + '天' + (h % 24 ? (h % 24) + '小时' : '') + '前';
}

// 两个时间戳之间的间隔文案：2小时18分
function gapText(ms) {
  if (!ms) return '';
  if (ms < 60000) return '不到 1 分钟';
  var m = Math.round(ms / 60000);
  if (m < 60) return m + '分钟';
  var h = Math.floor(m / 60);
  var rest = m % 60;
  return h + '小时' + (rest ? rest + '分' : '');
}

/* ============================ 睡眠跨夜拆分 ============================ */
// 一条睡眠记录只存「开始时间 t + 时长 dur(分钟)」。23:00 睡到次日 6:30 时，
// 整段时长不能全算在某一天：这里按 0 点把整段切成「当晚段 + 次日段」，
// 每段归属自己那天的日期，小结统计按拆段后的实际时长算。
function dayStartMs(ts) {
  var d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function nextDayStartMs(ts) {
  var d = new Date(dayStartMs(ts));
  d.setDate(d.getDate() + 1);
  return d.getTime();
}
function sleepSegments(rec) {
  var start = Number(rec && rec.t) || 0;
  var min = Number(rec && rec.dur) || 0;
  if (!start || !isFinite(min) || min <= 0) return [];
  var end = start + min * 60000;
  var segs = [];
  var cur = start;
  var guard = 0;
  while (cur < end && guard < 10) {
    guard++;
    var segEnd = Math.min(end, nextDayStartMs(cur));
    var segMin = Math.round((segEnd - cur) / 60000);
    if (segMin > 0) segs.push({ date: dayStr(cur), start: cur, end: segEnd, min: segMin });
    cur = segEnd;
  }
  if (!segs.length) segs.push({ date: dayStr(start), start: start, end: end, min: Math.round(min) });
  return segs;
}
// 某一天的睡眠分钟数（跨夜的按那一天实际落在当天的分钟算）
function daySleepMinutes(list, dateStr) {
  var total = 0;
  (list || []).forEach(function (r) {
    if (!r || r.type !== 'sleep') return;
    sleepSegments(r).forEach(function (s) { if (s.date === dateStr) total += s.min; });
  });
  return total;
}
// 跨夜说明文案：「当晚 1 小时 + 次日 6 小时30分」
function sleepSplitText(rec) {
  var segs = sleepSegments(rec);
  if (segs.length < 2) return '';
  return segs.map(function (s, i) {
    return (i === 0 ? '当晚 ' : '次日 ') + gapText(s.min * 60000);
  }).join(' + ');
}

// 日期标签：今天 / 昨天 / 10月26日 周日
function dayLabel(ds, today) {
  if (ds === today) return '今天';
  var d = new Date(ds + 'T00:00:00');
  var t = new Date(today + 'T00:00:00');
  var diff = Math.round((t - d) / 86400000);
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  var wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + wd;
}

// 过滤：{ types: [], range: 'today'|'yesterday'|'7d'|'all' }
// 记录的「展示类型」：feed 里还要按 kind 区分 喂奶 / 吸奶 / 外出
function kindOf(r) {
  if (r.type !== 'feed') return r.type;
  var k = r.kind || '';
  if (k === 'pump') return 'pump';
  if (k === 'out') return 'out';
  return 'feed'; // breast / bottle / formula / 未知
}

function matchTypes(r, types) {
  if (!types.length) return true;
  var k = kindOf(r);
  return types.indexOf(k) >= 0;
}

function filterRecords(list, opt, today) {
  opt = opt || {};
  var types = opt.types || [];
  var range = opt.range || '7d';
  var t0 = 0;
  var base = new Date(today + 'T00:00:00').getTime();
  if (range === 'today') t0 = base;
  else if (range === 'yesterday') t0 = base - 86400000;
  else if (range === '7d') t0 = base - 6 * 86400000;
  var t1 = range === 'yesterday' ? base : Infinity;

  return (list || []).filter(function (r) {
    var ts = Number(r.t) || 0;
    if (ts < t0 || ts >= t1) return false;
    if (!matchTypes(r, types)) return false;
    return true;
  }).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
}

// 分组时间轴：按天分组，组内倒序；附带「距上一条」间隔
function buildTimeline(list, today) {
  var groups = [];
  var index = {};
  (list || []).forEach(function (r) {
    var ds = r.date || dayStr(r.t || 0);
    if (!index[ds]) {
      index[ds] = { date: ds, label: dayLabel(ds, today), items: [] };
      groups.push(index[ds]);
    }
    index[ds].items.push(r);
  });
  var prevGroupOldest = 0;
  groups.forEach(function (g) {
    g.items.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var rows = g.items.map(function (r) { return r.t || 0; });
    g.items = g.items.map(function (r, i) {
      // gap = 与「上一条更新的记录」之间的间隔（时间顺序上的上一条，不是列表视觉上的上一条）
      var gap = '';
      if (i > 0) gap = gapText((rows[i - 1] || 0) - (r.t || 0));
      // 跨夜睡眠：列表里直接写明拆段，避免「昨晚的觉算进今天」看不出来
      var sub = r.sub || '';
      if (r.type === 'sleep') {
        var split = sleepSplitText(r);
        if (split) sub = sub ? (sub + ' · 跨夜 ' + split) : ('跨夜 ' + split);
      }
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        sub: sub,
        time: r.allDay ? '全天' : fmtTime(r.t || 0),
        ago: agoText(r.t || 0),
        gap: gap
      };
    });
    // 跨天：上一天最后一条 → 这一天最新一条
    g.dayGap = prevGroupOldest ? gapText(prevGroupOldest - (rows[0] || 0)) : '';
    g.count = g.items.length;
    prevGroupOldest = rows.length ? rows[rows.length - 1] : prevGroupOldest;
  });
  return groups;
}

// 当日汇总：喂养/睡眠/尿片/辅食（对应 H5 的「当日汇总」）
// ⚠️ 睡眠不能先按 r.date 预过滤：跨夜记录的 r.date 是入睡那天，
// 预过滤会把「次日在今天的那一段」整段丢掉（昨天 1 小时、今天 0 小时）。
// 正确口径：睡眠一律拆段后按「段落所在日期」归属，其余类型仍按 r.date 归属。
function daySummary(list, dateStr) {
  var s = { breastMin: 0, breastCnt: 0, bottleMl: 0, formulaMl: 0, pumpMl: 0, pumpCnt: 0, sleepMin: 0, diaper: 0, pee: 0, poop: 0, foodCnt: 0, outMin: 0, poopDetail: {} };
  var total = 0;
  (list || []).forEach(function (r) {
    if (!r) return;
    var rDay = r.date || dayStr(r.t || 0);
    if (r.type === 'sleep') {
      // 睡眠按「拆段后落在这一天的分钟」算：昨晚 23:00 睡到今早 6:30，
      // 昨天只算当晚那 1 小时，今天只算次日那 6 小时 30 分。
      sleepSegments(r).forEach(function (seg) {
        if (seg.date === dateStr) s.sleepMin += seg.min;
      });
      // 记录总数仍按 r.date 归属（进行中的睡眠也要能出现在当天条数里）
      if (rDay === dateStr) total++;
      return;
    }
    if (rDay !== dateStr) return;
    total++;
    if (r.type === 'feed') {
      var k = r.kind || '';
      if (k === 'breast') { s.breastMin += Number(r.dur) || 0; s.breastCnt++; }
      else if (k === 'bottle') s.bottleMl += Number(r.amount) || 0;
      else if (k === 'formula') s.formulaMl += Number(r.amount) || 0;
      else if (k === 'pump') { s.pumpCnt++; s.pumpMl += Number(r.amount) || 0; }
      else if (k === 'out') s.outMin += Number(r.dur) || 0;
    } else if (r.type === 'diaper') {
      s.diaper++;
      if (r.pee) s.pee++;
      if (r.poop) {
        s.poop++;
        var pt = poop.textOf(r);
        if (pt) s.poopDetail[pt] = (s.poopDetail[pt] || 0) + 1;
      }
    } else if (r.type === 'food') {
      s.foodCnt++;
    }
  });
  var rows = [];
  if (s.breastCnt) rows.push({ k: 'breast', label: '母乳亲喂', value: s.breastMin + ' 分钟 · ' + s.breastCnt + ' 次' });
  if (s.bottleMl) rows.push({ k: 'bottle', label: '母乳瓶喂', value: s.bottleMl + ' ml' });
  if (s.formulaMl) rows.push({ k: 'formula', label: '奶粉', value: s.formulaMl + ' ml' });
  if (s.pumpCnt) rows.push({ k: 'pump', label: '吸奶', value: (s.pumpMl ? s.pumpMl + ' ml · ' : '') + s.pumpCnt + ' 次' });
  if (s.diaper) {
    var det = [];
    if (s.pee) det.push('小' + s.pee);
    if (s.poop) det.push('大' + s.poop);
    rows.push({ k: 'diaper', label: '尿片', value: s.diaper + ' 次' + (det.length ? '（' + det.join(' ') + '）' : '') });
  }
  // 便便性状 / 颜色（记了才出现）
  var pk = Object.keys(s.poopDetail || {});
  if (pk.length) {
    rows.push({
      k: 'poop',
      label: '便便',
      value: pk.map(function (k) { return k + ' ' + s.poopDetail[k] + ' 次'; }).join('、')
    });
  }
  if (s.sleepMin) rows.push({ k: 'sleep', label: '睡眠', value: gapText(s.sleepMin * 60000) });
  if (s.foodCnt) rows.push({ k: 'food', label: '辅食', value: s.foodCnt + ' 次' });
  if (s.outMin) rows.push({ k: 'out', label: '外出', value: s.outMin + ' 分钟' });
  // empty 按「有无内容行」算：某天只有跨夜睡眠的次日段时，total=0 但有睡眠行，不算空
  return { date: dateStr, rows: rows, total: total, empty: rows.length === 0 };
}

// 倒计时：距下次喂奶还有多久（基于上次喂养 + 间隔）
function feedCountdown(list, intervalHours, now) {
  now = now || Date.now();
  var feeds = (list || []).filter(function (r) {
    return kindOf(r) === 'feed' && Number(r.t) > 0;
  }).sort(function (a, b) { return b.t - a.t; });
  if (!feeds.length) {
    return { show: false, text: '', sub: '还没有喂养记录', over: false, badge: '', lastT: 0 };
  }
  var last = feeds[0];
  var interval = (Number(intervalHours) || 3) * 3600000;
  var due = last.t + interval;
  var diff = due - now;
  var lastText = fmtTime(last.t) + ' · ' + agoText(last.t, now);
  if (diff > 0) {
    var m = Math.ceil(diff / 60000);
    return {
      show: true,
      text: gapText(diff),
      badge: '正常区间',
      over: false,
      lastT: last.t,
      sub: '上次 ' + lastText + '，预计 ' + fmtTime(due) + ' 再喂'
    };
  }
  return {
    show: true,
    text: '已超过 ' + gapText(-diff),
    badge: '该喂了',
    over: true,
    lastT: last.t,
    sub: '上次 ' + lastText + '，建议间隔 ' + (Number(intervalHours) || 3) + ' 小时'
  };
}

module.exports = {
  TYPE_LABELS: TYPE_LABELS,
  kindOf: kindOf,
  filterRecords: filterRecords,
  buildTimeline: buildTimeline,
  feedCountdown: feedCountdown,
  daySummary: daySummary,
  sleepSegments: sleepSegments,
  daySleepMinutes: daySleepMinutes,
  sleepSplitText: sleepSplitText,
  agoText: agoText,
  gapText: gapText,
  dayLabel: dayLabel,
  fmtTime: fmtTime
};

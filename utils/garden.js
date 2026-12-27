// 花园页计算层：本周节奏、类型分布、连续天数、纪念日、月报
// 纯函数，不碰 wx API，可在 node 里直接跑（见 work/garden_selftest.js）。
var util = require('./util');

/* ============================ 日期工具 ============================ */
function dayKeyOf(ts) {
  var d = new Date(ts);
  if (!d || !d.getTime()) return '';
  return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

// 一条记录归属的日期：优先用时间戳（真实发生时间），否则用记录自带的 date
function recDay(r) {
  if (!r) return '';
  if (r.t) return dayKeyOf(r.t);
  return r.date || '';
}

function startOfToday() {
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/* ============================ 连续记录 / 本周 / 分布 ============================ */
function streakOf(records) {
  var set = {};
  (records || []).forEach(function (r) {
    var d = recDay(r);
    if (d) set[d] = 1;
  });
  var today = util.todayStr();
  // 今天还没记时从昨天往回数，连续天数不因“今天还没顾上记”而断
  var cur = set[today] ? today : util.addDays(today, -1);
  var n = 0;
  while (set[cur]) {
    n++;
    cur = util.addDays(cur, -1);
  }
  return n;
}

function weekOf(records, days) {
  days = days || 7;
  var byDay = {};
  (records || []).forEach(function (r) {
    var d = recDay(r);
    if (d) byDay[d] = (byDay[d] || 0) + 1;
  });
  var bars = [];
  var total = 0;
  var max = 1;
  var t0 = startOfToday();
  for (var i = days - 1; i >= 0; i--) {
    var d = new Date(t0 - i * 86400000);
    var key = d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
    var n = byDay[key] || 0;
    if (n > max) max = n;
    total += n;
    bars.push({ d: key, w: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()], n: n, h: 4 });
  }
  bars.forEach(function (b) {
    b.h = b.n > 0 ? Math.max(12, Math.round(b.n / max * 100)) : 4;
  });
  return { bars: bars, total: total };
}

var TYPE_META = [
  { k: 'feed', name: '喂养', c: 'leaf' },
  { k: 'sleep', name: '睡眠', c: 'sky' },
  { k: 'diaper', name: '尿布', c: 'blossom' },
  { k: 'food', name: '辅食', c: 'clay' }
];

// 近 N 天的记录类型占比（只返回有数据的类型，百分比之和修正到 100）
function distribution(records, days) {
  days = days || 7;
  var from = startOfToday() - (days - 1) * 86400000;
  var count = {};
  (records || []).forEach(function (r) {
    if (!r || (r.t || 0) < from) return;
    count[r.type] = (count[r.type] || 0) + 1;
  });
  var list = [];
  var total = 0;
  TYPE_META.forEach(function (m) {
    var n = count[m.k] || 0;
    if (!n) return;
    total += n;
    list.push({ k: m.k, name: m.name, c: m.c, n: n, pct: 0 });
  });
  if (total) {
    var sum = 0;
    var maxItem = list[0];
    list.forEach(function (item) {
      item.pct = Math.round(item.n / total * 100);
      sum += item.pct;
      if (item.n > maxItem.n) maxItem = item;
    });
    // 四舍五入后总和可能不是 100，把差额补给占比最大的一项
    if (sum !== 100) maxItem.pct += (100 - sum);
  }
  return { list: list, total: total };
}

/* ============================ 纪念日 ============================ */
function anniversaries(birth, today) {
  if (!birth) return null;
  today = today || util.todayStr();
  // 出生当天算第 1 天
  var days = util.dayOfLife(birth, today);

  // 百天 = 出生当天算第 1 天，第 100 天是 birth + 99 天
  var left = util.daysBetween(today, util.addDays(birth, 99));
  var hundred;
  if (left > 0) hundred = { k: '距百天', v: String(left), u: '天' };
  else if (left === 0) hundred = { k: '今天百天', v: '100', u: '天' };
  else hundred = { k: '百天已过', v: String(-left), u: '天' };

  // 下一个生日
  var by = parseInt(birth.slice(0, 4), 10);
  var md = birth.slice(5);
  var ty = parseInt(today.slice(0, 4), 10);
  var next = ty + '-' + md;
  if (next < today) next = (ty + 1) + '-' + md;
  var bLeft = util.daysBetween(today, next);
  var bAge = parseInt(next.slice(0, 4), 10) - by;

  return {
    days: { k: '出生', v: String(days), u: '天' },
    hundred: hundred,
    birthday: { k: bAge + ' 岁生日', v: String(bLeft), u: '天' },
    ageYears: bAge
  };
}

/* ============================ 每日小结：奶量 / 喂奶间隔 ============================ */
// 真正喝进去的奶：瓶喂 + 配方奶（亲喂没有 ml，吸奶是吸出的、不算摄入）
function isIntakeFeed(r) {
  if (!r || r.type !== 'feed') return false;
  var k = r.kind || '';
  return k === 'bottle' || k === 'formula';
}
// 算「一次喂养」的间隔时，吸奶和外出不算
function isFeeding(r) {
  if (!r || r.type !== 'feed') return false;
  var k = r.kind || '';
  return k !== 'pump' && k !== 'out';
}

// 某一天真正的喂养次数：亲喂 / 瓶喂 / 配方奶
// 与首页喂奶倒计时（timeline.feedCountdown）同一口径：吸奶和外出都不算一次「喂」
// ⚠️ 页面小结的「喂奶次数」必须走这里，不要自己写 type === 'feed' 去数，
//    否则会把 pump/out 数进去，跟首页倒计时、跟下面的「喂奶间隔」两处数字打架
function feedCountOfDay(records, day) {
  var n = 0;
  (records || []).forEach(function (r) {
    if (!isFeeding(r)) return;
    if (recDay(r) !== day) return;
    n++;
  });
  return n;
}

// 某一天的总奶量（ml，四舍五入到整数）；没有瓶喂/配方记录返回 0
// 口径：只算宝宝实际喝进去的（瓶喂 + 配方奶）。吸奶是「吸出」，不是摄入，不计入
function milkOfDay(records, day) {
  var ml = 0;
  (records || []).forEach(function (r) {
    if (!isIntakeFeed(r)) return;
    if (recDay(r) !== day) return;
    ml += Number(r.amount) || 0;
  });
  return Math.round(ml);
}

// 某一天相邻两次喂养的间隔：{ n: 当天喂养次数, max: 最长(ms), min: 最短(ms) }
// 不足两次 → max/min 都是 0（页面据此显示「—」）
function feedGapsOfDay(records, day) {
  var ts = [];
  (records || []).forEach(function (r) {
    if (!isFeeding(r)) return;
    if (recDay(r) !== day) return;
    var t = Number(r.t) || 0;
    if (t) ts.push(t);
  });
  ts.sort(function (a, b) { return a - b; });
  var gaps = [];
  for (var i = 1; i < ts.length; i++) {
    var g = ts[i] - ts[i - 1];
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return { n: ts.length, max: 0, min: 0 };
  return { n: ts.length, max: Math.max.apply(null, gaps), min: Math.min.apply(null, gaps) };
}

/* ============================ 月报趋势（近 N 天） ============================ */
// 每天的总奶量 + 睡眠时长（睡眠按跨夜拆段后的实际时长算），供月报画折线
function trendOf(records, days) {
  days = days || 30;
  var tl = require('./timeline.js');
  var milkByDay = {};
  var sleepByDay = {};
  (records || []).forEach(function (r) {
    if (!r) return;
    if (r.type === 'feed' && isIntakeFeed(r)) {
      var d = recDay(r);
      if (d) milkByDay[d] = (milkByDay[d] || 0) + (Number(r.amount) || 0);
    } else if (r.type === 'sleep') {
      tl.sleepSegments(r).forEach(function (seg) {
        sleepByDay[seg.date] = (sleepByDay[seg.date] || 0) + seg.min;
      });
    }
  });
  var t0 = startOfToday();
  var list = [];
  var milkMax = 0, sleepMax = 0, milkSum = 0, sleepSum = 0, milkDays = 0, sleepDays = 0;
  for (var i = days - 1; i >= 0; i--) {
    var d = new Date(t0 - i * 86400000);
    var key = d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
    var milk = Math.round(milkByDay[key] || 0);
    var sleep = Math.round(sleepByDay[key] || 0);
    if (milk > milkMax) milkMax = milk;
    if (sleep > sleepMax) sleepMax = sleep;
    if (milk > 0) { milkSum += milk; milkDays++; }
    if (sleep > 0) { sleepSum += sleep; sleepDays++; }
    list.push({ d: key, milk: milk, sleepMin: sleep });
  }
  return {
    days: list,
    milkMax: milkMax,
    sleepMax: sleepMax,
    milkDays: milkDays,
    sleepDays: sleepDays,
    milkAvg: milkDays ? Math.round(milkSum / milkDays) : 0,
    sleepAvg: sleepDays ? Math.round(sleepSum / sleepDays) : 0,
    hasData: (milkDays + sleepDays) > 0
  };
}

/* ============================ 花园月报 ============================ */
function reportOf(records, days, ctx) {
  days = days || 30;
  ctx = ctx || {};
  var from = startOfToday() - (days - 1) * 86400000;
  var byDay = {};
  var total = 0;
  (records || []).forEach(function (r) {
    if (!r || (r.t || 0) < from) return;
    var d = recDay(r);
    if (!d) return;
    total++;
    byDay[d] = (byDay[d] || 0) + 1;
  });
  var activeDays = 0;
  var busiest = null;
  Object.keys(byDay).forEach(function (d) {
    activeDays++;
    if (!busiest || byDay[d] > busiest.n) busiest = { d: d, n: byDay[d] };
  });
  var dist = distribution(records, days);
  return {
    days: days,
    total: total,
    activeDays: activeDays,
    avg: activeDays ? (total / activeDays).toFixed(1) : '0',
    busiest: busiest ? { label: busyLabel(busiest.d), n: busiest.n } : null,
    dist: dist.list,
    distTotal: dist.total,
    streak: ctx.streak || 0
  };
}

function busyLabel(d) {
  var parts = d.split('-');
  if (parts.length !== 3) return d;
  return parseInt(parts[1], 10) + ' 月 ' + parseInt(parts[2], 10) + ' 日';
}

module.exports = {
  streakOf: streakOf,
  weekOf: weekOf,
  distribution: distribution,
  anniversaries: anniversaries,
  reportOf: reportOf,
  milkOfDay: milkOfDay,
  feedCountOfDay: feedCountOfDay,
  feedGapsOfDay: feedGapsOfDay,
  trendOf: trendOf,
  // 口径判定一并导出：问一问「结合我的记录分析」（utils/insight.js）复用同一套
  // 「什么算一次喂养」规则，保证与首页倒计时、花园月报数字一致（不许各写各的）
  isFeeding: isFeeding,
  isIntakeFeed: isIntakeFeed
};

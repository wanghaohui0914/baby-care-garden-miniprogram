// 花园页计算层：把记录数据换算成「小树阶段 / 连续天数 / 类型分布 / 徽章 / 第一次 / 纪念日 / 亲子任务 / 月报」
// 纯函数，不碰 wx API，方便在开发者工具控制台与单测里直接复用。
var util = require('./util');

/* ============================ 小树成长 ============================ */
// 阶段门槛：按累计照顾记录条数推进（0 → 1 → 10 → 30 → 80 → 200）
var STAGES = [
  { key: 'seed',   name: '种子', title: '等待发芽', need: 0 },
  { key: 'sprout', name: '发芽', title: '破土发芽', need: 1 },
  { key: 'leaf',   name: '幼苗', title: '抽出新叶', need: 10 },
  { key: 'branch', name: '小树', title: '长成小树', need: 30 },
  { key: 'bloom',  name: '开花', title: '开出花朵', need: 80 },
  { key: 'fruit',  name: '结果', title: '结出果实', need: 200 }
];

function stageOf(total) {
  total = Math.max(0, parseInt(total, 10) || 0);
  var i = 0;
  for (var k = 0; k < STAGES.length; k++) {
    if (total >= STAGES[k].need) i = k;
  }
  var cur = STAGES[i];
  var next = STAGES[i + 1] || null;
  var pct = 100;
  var remain = 0;
  var tip;
  if (next) {
    remain = next.need - total;
    pct = Math.round((total - cur.need) / (next.need - cur.need) * 100);
    pct = Math.max(0, Math.min(100, pct));
    tip = '再记录 ' + remain + ' 次，就能' + next.title;
  } else {
    tip = '照顾已是日常，继续陪宝宝慢慢长大';
  }
  if (total === 0) tip = '记录第一次照顾，种子就会醒来';
  return {
    key: cur.key,
    name: cur.name,
    title: cur.title,
    pct: pct,
    remain: remain,
    nextName: next ? next.name : '',
    total: total,
    tip: tip
  };
}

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

/* ============================ 连续记录 / 本周节奏 / 类型分布 ============================ */
function streakOf(records) {
  var set = {};
  (records || []).forEach(function (r) {
    var d = recDay(r);
    if (d) set[d] = 1;
  });
  var today = util.todayStr();
  // 今天还没记录时，从昨天往回数，连续天数不因「今天还没顾上记」而断掉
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
  { k: 'feed',   name: '喂养', c: 'leaf' },
  { k: 'sleep',  name: '睡眠', c: 'sky' },
  { k: 'diaper', name: '尿布', c: 'blossom' },
  { k: 'food',   name: '辅食', c: 'clay' }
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

/* ============================ 成就徽章 ============================ */
// get(ctx) 返回当前进度值，target 为点亮门槛
var BADGE_DEFS = [
  { key: 'first', name: '第一滴水', ico: 'sprout',  tone: 'leaf',    desc: '完成第一次照顾记录', target: 1,   get: function (c) { return c.total; } },
  { key: 'd3',    name: '三日不辍', ico: 'sun',     tone: 'sun',     desc: '连续记录 3 天',       target: 3,   get: function (c) { return c.streak; } },
  { key: 'd7',    name: '七日花园', ico: 'star',    tone: 'sun',     desc: '连续记录 7 天',       target: 7,   get: function (c) { return c.streak; } },
  { key: 'n50',   name: '五十次浇灌', ico: 'care',  tone: 'leaf',    desc: '累计 50 条照顾记录',  target: 50,  get: function (c) { return c.total; } },
  { key: 'n200',  name: '花园常客', ico: 'trophy',  tone: 'clay',    desc: '累计 200 条照顾记录', target: 200, get: function (c) { return c.total; } },
  { key: 'feed',  name: '喂养管家', ico: 'feed',    tone: 'leaf',    desc: '累计 60 次喂养记录',  target: 60,  get: function (c) { return c.feed; } },
  { key: 'sleep', name: '守夜人',   ico: 'sleep',   tone: 'sky',     desc: '累计 40 次睡眠记录',  target: 40,  get: function (c) { return c.sleep; } },
  { key: 'grow',  name: '量一量',   ico: 'growth',  tone: 'blossom', desc: '记录 3 次生长数据',   target: 3,   get: function (c) { return c.growth; } },
  { key: 'vac',   name: '疫苗卫士', ico: 'vaccine', tone: 'sky',     desc: '完成 3 针疫苗接种',   target: 3,   get: function (c) { return c.vaccine; } },
  { key: 'motor', name: '小小运动家', ico: 'motor', tone: 'clay',    desc: '达成 3 个运动里程碑', target: 3,   get: function (c) { return c.motor; } }
];

function badgeList(ctx) {
  ctx = ctx || {};
  return BADGE_DEFS.map(function (b) {
    var n = Math.max(0, b.get(ctx) || 0);
    var on = n >= b.target;
    var pct = Math.min(100, Math.round(n / b.target * 100));
    return {
      key: b.key, name: b.name, ico: b.ico, tone: b.tone, desc: b.desc,
      target: b.target, n: n, on: on, pct: pct,
      prog: on ? '已点亮' : Math.min(n, b.target) + '/' + b.target
    };
  });
}

/* ============================ 第一次 ============================ */
var FIRSTS = [
  { key: 'smile', name: '第一次微笑', ico: 'heart',  month: 1 },
  { key: 'hold',  name: '第一次抬头', ico: 'motor',  month: 2 },
  { key: 'roll',  name: '第一次翻身', ico: 'motor',  month: 4 },
  { key: 'sit',   name: '第一次独坐', ico: 'motor',  month: 6 },
  { key: 'tooth', name: '第一颗小牙', ico: 'star',   month: 6 },
  { key: 'food',  name: '第一口辅食', ico: 'food',   month: 6 },
  { key: 'crawl', name: '第一次爬行', ico: 'motor',  month: 8 },
  { key: 'mama',  name: '第一次叫爸妈', ico: 'family', month: 10 },
  { key: 'stand', name: '第一次站立', ico: 'motor',  month: 10 },
  { key: 'walk',  name: '第一次走路', ico: 'motor',  month: 12 }
];

// saved: { key: 'YYYY-MM-DD' }
function firstsList(saved) {
  saved = saved || {};
  return FIRSTS.map(function (f) {
    var date = saved[f.key] || '';
    return {
      key: f.key, name: f.name, ico: f.ico, month: f.month,
      date: date, done: !!date,
      dateText: date ? date.replace(/-/g, '.') : '',
      sub: date ? date.replace(/-/g, '.') : ('约 ' + f.month + ' 月龄 · 待记录')
    };
  });
}

// 首页只展示 4 条：已记录的按时间倒序在前，再补最近的待记录项
function firstsPreview(list, limit) {
  limit = limit || 4;
  var done = list.filter(function (x) { return x.done; });
  done.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var pending = list.filter(function (x) { return !x.done; });
  var out = done.slice(0, 2).concat(pending.slice(0, limit - Math.min(done.length, 2)));
  if (out.length < limit) {
    // 待记录不够时，用其余已记录的补满
    var used = {};
    out.forEach(function (x) { used[x.key] = 1; });
    done.forEach(function (x) { if (out.length < limit && !used[x.key]) out.push(x); });
  }
  return out;
}

/* ============================ 纪念日 ============================ */
function anniversaries(birth, today) {
  if (!birth) return null;
  today = today || util.todayStr();
  var days = util.daysBetween(birth, today);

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

/* ============================ 今日亲子时光 ============================ */
// 按月龄挑一组小任务，再按日期轮换出 3 条（同一天固定，跨天自动换）
var TASK_POOLS = [
  { max: 3, items: [
    '俯卧抬头：清醒时练 2-3 分钟',
    '黑白卡追视：左右缓慢移动 1 分钟',
    '抚触按摩：洗完澡后 5 分钟',
    '回应咿呀：宝宝发声时看着他回应'
  ] },
  { max: 6, items: [
    '翻身引导：用玩具在侧前方逗引',
    '抓握练习：把摇铃放进手心',
    '亲子共读：布书 5 分钟',
    '儿歌互动：边唱边拍手打节奏'
  ] },
  { max: 12, items: [
    '辅食尝试：一种新食材少量试吃',
    '爬行追逐：玩具在前方引路',
    '挥手再见：出门时教宝宝挥手',
    '亲子共读：绘本 5 分钟'
  ] },
  { max: 24, items: [
    '积木叠高：一起搭 3 层再推倒',
    '指认身体：眼睛鼻子在哪里',
    '户外散步：20 分钟晒太阳',
    '涂鸦时间：给纸和蜡笔自由画'
  ] },
  { max: 999, items: [
    '颜色分类：把玩具按颜色分堆',
    '亲子共读：绘本 10 分钟',
    '户外跑跳：20 分钟大运动',
    '小帮手：请宝宝递一件东西'
  ] }
];

function tasksFor(ageMonths, today) {
  ageMonths = Math.max(0, parseInt(ageMonths, 10) || 0);
  var pool = TASK_POOLS[TASK_POOLS.length - 1].items;
  for (var i = 0; i < TASK_POOLS.length; i++) {
    if (ageMonths <= TASK_POOLS[i].max) { pool = TASK_POOLS[i].items; break; }
  }
  var d = new Date((today || util.todayStr()) + 'T00:00:00');
  if (!d.getTime()) d = new Date();
  var doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  var start = doy % pool.length;
  var out = [];
  for (var j = 0; j < 3; j++) out.push(pool[(start + j) % pool.length]);
  return out;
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
    streak: ctx.streak || 0,
    stageName: ctx.stageName || ''
  };
}

function busyLabel(d) {
  var parts = d.split('-');
  if (parts.length !== 3) return d;
  return parseInt(parts[1], 10) + ' 月 ' + parseInt(parts[2], 10) + ' 日';
}

module.exports = {
  STAGES: STAGES,
  FIRSTS: FIRSTS,
  stageOf: stageOf,
  streakOf: streakOf,
  weekOf: weekOf,
  distribution: distribution,
  badgeList: badgeList,
  firstsList: firstsList,
  firstsPreview: firstsPreview,
  anniversaries: anniversaries,
  tasksFor: tasksFor,
  reportOf: reportOf
};

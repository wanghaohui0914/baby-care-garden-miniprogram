// 问一问「结合我的记录分析」：近 7 天纯规则洞察
//
// ★ 合规约束（审核红线）：个人主体小程序不接任何 AI/模型/网络——
//   所有结论文案都是本文件里写死的静态模板，命中规则后只填数字，不自由拼句。
//
// 数据口径（与首页 / 花园月报同一套，不许各写各的）：
//  - 「一次喂养」复用 utils/garden.js 的 isFeeding：亲喂/瓶喂/配方奶算，吸奶(pump)与外出(out)不算
//  - 奶量(ml) 复用 isIntakeFeed：瓶喂 + 配方奶，吸奶不计入
//  - 睡眠按记录 dur（分钟）在 7 天窗口内直接求和 / 7（任务口径）
//  - 尿布/便便：diaper 记录计数，r.poop 为真即一次便便
//
// 纯函数、不碰 wx API，可在 node 里直接跑（自检见 work/insight_selftest.js）。
var util = require('./util');
var garden = require('./garden');

var DAY = 86400000;
// 月均天数：月龄 = 天数 / 30.4375（365.25/12），保留 1 位小数
// 已知取舍（QA-03，本轮不修）：30.4375 为近似值，整月当天可能提前约 1 天换档
var DAYS_PER_MONTH = 30.4375;

function dayKeyOf(ts) {
  var d = new Date(ts);
  if (!d || !d.getTime()) return '';
  return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

// 一条记录归属的日期：优先时间戳，否则用记录自带 date（与 garden.js 同规则）
function recDay(r) {
  if (!r) return '';
  if (r.t) return dayKeyOf(r.t);
  return r.date || '';
}

function r1(x) { return Math.round(x * 10) / 10; }
function fmt1(x) { return r1(x).toFixed(1); }

// 月龄分档：B1 <1 月 / B2 1-3 月 / B3 3-6 月 / B4 6-12 月 / B5 ≥12 月
function bucketOf(m) {
  return m < 1 ? 'B1' : m < 3 ? 'B2' : m < 6 ? 'B3' : m < 12 ? 'B4' : 'B5';
}

// 月龄描述：「3 个月 12 天」/「出生 25 天」（不足 1 月只说天数，出生当天算第 1 天）
function ageDesc(birth, now) {
  var day = dayKeyOf(now);
  var parts = util.monthAgeParts(birth, day);
  if (!day || parts.months < 0) return '';
  if (parts.months === 0) return '出生 ' + util.dayOfLife(birth, day) + ' 天';
  return parts.months + ' 个月' + (parts.days ? ' ' + parts.days + ' 天' : '');
}

/* ============================ 来源（静态） ============================ */
var SRC = {
  feed: '《中国居民膳食指南（2022）》',
  sleep: 'AAP 睡眠建议',
  diaper: '《儿科学》第 9 版',
  who: 'WHO 生长标准'
};

/* ============================ 规则文案（全部静态模板，{}为数字） ============================ */
// ⚠️ 文案口径来自需求规则表：不许更严重、不许出现诊断词（诊断/治疗/用药/剂量/必须/一定）
var T = {
  thin: {
    id: 'data-thin', level: 'info', title: '记录还比较少',
    text: '只有 {days} 天记录，先多记几天，规律才看得出来',
    tips: ['连续记上 3-7 天，这份分析会更有参考价值'], src: ''
  },
  feedLow: {
    id: 'feed-low', level: 'warn', title: '喂养次数偏少',
    text: '近 7 天平均每天喂 {feedPerDay} 次，低于这个月龄常见的 {min}+ 次',
    tips: ['可先观察宝宝尿量和精神状态，按需喂养', '持续偏少可儿保时和医生聊聊'], src: SRC.feed
  },
  feedOk: {
    id: 'feed-ok', level: 'ok', title: '喂养次数正常',
    text: '近 7 天平均每天喂 {feedPerDay} 次，在常见范围内',
    tips: ['继续保持按需喂养就好'], src: SRC.feed
  },
  feedHigh: {
    id: 'feed-high', level: 'info', title: '喂养次数偏多',
    text: '平均每天 {feedPerDay} 次，比常见区间偏多，注意别过度喂养',
    tips: ['可以看看是不是把安抚性吸吮也记成了喂奶', '宝宝吃饱会自己松口，不用硬喂'], src: SRC.feed
  },
  mlLow: {
    id: 'ml-low', level: 'warn', title: '瓶喂量偏少',
    text: '瓶喂单次约 {mlPerFeed} ml，比这个月龄常见量偏少',
    tips: ['可留意喂奶时是否容易分心、没喝完就停', '持续偏少可儿保时问问医生'], src: SRC.feed
  },
  nightHigh: {
    id: 'night-high', level: 'info', title: '夜奶偏多',
    text: '近 7 天平均每晚 {n} 次夜奶，这个月龄多数已降到 3 次以内',
    tips: ['可观察宝宝夜里是真饿还是习惯性吸吮', '白天吃饱有助于慢慢拉长夜里间隔'], src: SRC.feed
  },
  diaperLow: {
    id: 'diaper-low', level: 'warn', title: '尿布偏少',
    text: '日均尿布 {n} 次，偏少；尿量是判断吃够没的重要参考，可留意',
    tips: ['可以数一数每天湿透的尿布片数', '持续偏少或尿色很深，建议就医看看'], src: SRC.diaper
  },
  poop: {
    id: 'poop', level: 'info', title: '便便次数异常',
    text: '近 7 天日均便便 {n} 次，若伴随性状异常（水样/带血/发白）请就医',
    tips: ['性状比次数更值得留意'], src: SRC.diaper
  },
  sleepLow: {
    id: 'sleep-low', level: 'info', title: '睡眠偏少',
    text: '日均睡眠 {h} 小时，比这个月龄常见时长偏少',
    tips: ['可留意白天小睡是否太碎', '宝宝精神好、吃得好，少量差异不用太担心'], src: SRC.sleep
  },
  weightSlow: {
    id: 'weight-slow', level: 'warn', title: '体重增速偏慢',
    text: '近段体重每周约增 {g} g，低于常见增速，建议儿保时问问医生',
    tips: ['结合身长和精神状态看趋势，单次称量会有波动'], src: SRC.who
  },
  lastFeed: {
    id: 'last-feed', level: 'info', title: '距上次喂养较久',
    text: '距上次喂养已 {h} 小时 {m} 分，可以看看宝宝是不是饿了',
    tips: ['月龄小的宝宝一般 2-4 小时就会饿一次'], src: SRC.feed
  },
  allOk: {
    id: 'all-ok', level: 'ok', title: '整体不错',
    text: '各项指标都在常见范围内',
    tips: ['继续保持现在的节奏'], src: ''
  }
};

// 级别排序权重：warn → info → ok（同级别按上表顺序，构建顺序即表序）
var RANK = { warn: 0, info: 1, ok: 2 };

function fill(tpl, map) {
  return tpl.replace(/\{(\w+)\}/g, function (_, k) { return map[k] != null ? String(map[k]) : ''; });
}

function makeInsight(tpl, map, order) {
  return {
    id: tpl.id, level: tpl.level, title: tpl.title,
    text: fill(tpl.text, map),
    tips: tpl.tips, src: tpl.src, _o: order
  };
}

/* ============================ 指标计算 ============================ */
// 近 7 天（含今天）窗口内的记录，按本地自然日归属
function recordsInWindow(records, now) {
  var todayKey = dayKeyOf(now);
  var fromKey = util.addDays(todayKey, -6);
  var win = [];
  var daySet = {};
  (records || []).forEach(function (r) {
    var d = recDay(r);
    if (!d || d < fromKey || d > todayKey) return;
    win.push(r);
    daySet[d] = 1;
  });
  return { win: win, days: Object.keys(daySet).length };
}

// 体重：growth.weight.pts 是 [出生第 N 天, kg]（与 pages/grow 同结构）
// 最新体重(g)；有 ≥2 条相隔 ≥7 天的记录时给 weightGainPerWeek(g/周)
function weightMetrics(growth) {
  var out = { weightLatest: null, weightGainPerWeek: null };
  var pts = (growth && growth.weight && Array.isArray(growth.weight.pts))
    ? growth.weight.pts.filter(function (p) { return Array.isArray(p) && p.length >= 2 && p[1] > 0; })
    : [];
  if (!pts.length) return out;
  pts = pts.slice().sort(function (a, b) { return a[0] - b[0]; });
  var last = pts[pts.length - 1];
  out.weightLatest = Math.round(last[1] * 1000); // kg → g
  if (pts.length >= 2) {
    var gap = Number(pts[pts.length - 1][0]) - Number(pts[0][0]);
    if (gap >= 7 && last[1] > pts[0][1]) {
      out.weightGainPerWeek = Math.round((last[1] - pts[0][1]) * 1000 / (gap / 7));
    }
  }
  return out;
}

function metricsOf(win, records, now, growth, days) {
  var feedCnt = 0, intakeMl = 0, intakeCnt = 0, breastMin = 0, nightCnt = 0;
  var sleepCnt = 0, sleepMin = 0, diaperCnt = 0, poopCnt = 0, lastFeedT = 0;

  win.forEach(function (r) {
    if (garden.isFeeding(r)) {
      feedCnt++;
      var t = Number(r.t) || 0;
      if (t) {
        var h = new Date(t).getHours();
        // 夜奶窗口：22:00-06:00（跨零点；23:30 和 05:30 都算，22 点前的睡前奶不算）
        if (h >= 22 || h < 6) nightCnt++;
      }
      if (r.kind === 'breast') breastMin += Number(r.dur) || 0;
    }
    if (garden.isIntakeFeed(r)) {
      intakeMl += Number(r.amount) || 0;
      intakeCnt++;
    }
    if (r.type === 'sleep') { sleepCnt++; sleepMin += Number(r.dur) || 0; }
    if (r.type === 'diaper') {
      diaperCnt++;
      if (r.poop) poopCnt++;
    }
  });

  // 距上次喂养：看全量记录（不限 7 天窗口），否则久未喂会被窗口切掉
  (records || []).forEach(function (r) {
    if (!garden.isFeeding(r)) return;
    var t = Number(r.t) || 0;
    if (t > lastFeedT) lastFeedT = t;
  });

  // 日均分母 = 窗口内有记录的自然日数（与副标题「近 N 天有记录」同口径），不是固定 7 天
  var den = days > 0 ? days : 1;
  // ★ 缺失 ≠ 0：窗口内该类别一条记录都没有 → 指标给 null（规则跳过、指标卡显「—」）
  var m = {
    feedPerDay: feedCnt ? r1(feedCnt / den) : null,
    mlPerDay: intakeCnt ? Math.round(intakeMl / den) : null,
    mlPerFeed: intakeCnt ? Math.round(intakeMl / intakeCnt) : 0,
    breastMinPerDay: feedCnt ? Math.round(breastMin / den) : null,
    nightFeedPerDay: feedCnt ? r1(nightCnt / den) : null,
    sleepHoursPerDay: sleepCnt ? r1(sleepMin / den / 60) : null,
    diaperPerDay: diaperCnt ? r1(diaperCnt / den) : null,
    poopPerDay: diaperCnt ? r1(poopCnt / den) : null,
    lastFeedAgoMin: lastFeedT ? Math.max(0, Math.round((now - lastFeedT) / 60000)) : null,
    weightLatest: null,
    weightGainPerWeek: null
  };
  var w = weightMetrics(growth);
  m.weightLatest = w.weightLatest;
  m.weightGainPerWeek = w.weightGainPerWeek;
  return m;
}

/* ============================ 规则表 ============================ */
// 喂养次数常见区间下限/上限（B5 无既定阈值 → 归入「正常」）
var FEED_LOW = { B1: 8, B2: 7, B3: 5, B4: 4 };
var FEED_HIGH = { B1: 12, B2: 10, B3: 8, B4: 6 };
// 睡眠常见时长下限（小时）
var SLEEP_LOW = { B1: 14, B2: 13, B3: 12, B4: 11 };

function buildInsights(days, bucket, m) {
  var list = [];
  var order = 0;
  function push(tpl, map) { list.push(makeInsight(tpl, map, order++)); }

  // 数据不足：只给这一条，别的指标不可信
  if (days <= 2) {
    push(T.thin, { days: days });
    return list;
  }

  var m1 = bucket === 'B1', m2 = bucket === 'B2', m3 = bucket === 'B3';
  var m4 = bucket === 'B4', m5 = bucket === 'B5';

  // 喂养次数：偏少(warn) / 正常(ok) / 偏多(info)；窗口内无喂养记录 → 整组跳过（缺失≠0）
  var low = FEED_LOW[bucket], high = FEED_HIGH[bucket];
  if (m.feedPerDay != null) {
    if (low != null && m.feedPerDay < low) {
      push(T.feedLow, { feedPerDay: fmt1(m.feedPerDay), min: low });
    } else if (high != null && m.feedPerDay > high) {
      push(T.feedHigh, { feedPerDay: fmt1(m.feedPerDay) });
    } else {
      push(T.feedOk, { feedPerDay: fmt1(m.feedPerDay) });
    }
  }

  // 瓶喂单次量：B2 <60ml / B4 <120ml（无瓶喂/配方记录 → 跳过）
  if (m.mlPerDay != null && m.mlPerDay > 0 && m.mlPerFeed > 0) {
    if ((m2 && m.mlPerFeed < 60) || (m4 && m.mlPerFeed < 120)) {
      push(T.mlLow, { mlPerFeed: m.mlPerFeed });
    }
  }

  // 夜奶偏多：B3 及以上（无喂养记录 → 跳过）
  if (m.nightFeedPerDay != null && (m3 || m4 || m5) && m.nightFeedPerDay > 3) {
    push(T.nightHigh, { n: fmt1(m.nightFeedPerDay) });
  }

  // 尿布偏少：B1-B2（窗口内无尿布记录 → 跳过）
  if (m.diaperPerDay != null && (m1 || m2) && m.diaperPerDay < 6) {
    push(T.diaperLow, { n: fmt1(m.diaperPerDay) });
  }

  // 便便异常（无尿布记录 → 跳过）
  if (m.poopPerDay != null && (m.poopPerDay > 5 || ((m4 || m5) && m.poopPerDay < 0.3))) {
    push(T.poop, { n: fmt1(m.poopPerDay) });
  }

  // 睡眠偏少（窗口内无睡眠记录 → 跳过）
  var sl = SLEEP_LOW[bucket];
  if (sl != null && m.sleepHoursPerDay != null && m.sleepHoursPerDay < sl) {
    push(T.sleepLow, { h: fmt1(m.sleepHoursPerDay) });
  }

  // 体重增速：B1-B2 且 <125g/周
  if (m.weightGainPerWeek != null && m.weightGainPerWeek < 125 && (m1 || m2)) {
    push(T.weightSlow, { g: m.weightGainPerWeek });
  }

  // 距上次喂养间隔过长
  if (m.lastFeedAgoMin != null && m.lastFeedAgoMin > (m1 || m2 ? 300 : 360)) {
    push(T.lastFeed, { h: Math.floor(m.lastFeedAgoMin / 60), m: Math.round(m.lastFeedAgoMin % 60) });
  }

  // 一条都没命中 → 兜底一条正常
  if (!list.length) push(T.allOk, {});

  // 排序：warn → info → ok，同级按表序（显式带 _o，不依赖引擎排序稳定性）
  list.sort(function (a, b) {
    return (RANK[a.level] - RANK[b.level]) || (a._o - b._o);
  });
  // 最多 8 条
  if (list.length > 8) list = list.slice(0, 8);
  // 摘掉内部排序标记，不把 _o 带进 setData
  return list.map(function (x) {
    return { id: x.id, level: x.level, title: x.title, text: x.text, tips: x.tips, src: x.src };
  });
}

/* ============================ 对外入口 ============================ */
// analyze({ records, baby, growth, now })
// → { ok, days, ageMonths, ageBucket, ageDesc, metrics, insights }
// 无 birth → { ok:false, reason:'no_birth', ... }
function analyze(input) {
  input = input || {};
  var records = Array.isArray(input.records) ? input.records : [];
  var baby = input.baby || null;
  var growth = input.growth || null;
  var now = input.now || Date.now();

  var w = recordsInWindow(records, now);
  var days = w.days;

  if (!baby || !baby.birth) {
    return { ok: false, reason: 'no_birth', days: days, ageMonths: null, ageBucket: null, ageDesc: '', metrics: null, insights: [] };
  }

  var ageDays = util.daysBetween(baby.birth, dayKeyOf(now));
  if (!isFinite(ageDays) || ageDays < 0) ageDays = 0;
  // 分档用未取整的月龄（29 天是 0.95 月 → B1，取整成 1.0 就错档了）
  var ageMonthsRaw = ageDays / DAYS_PER_MONTH;
  var bucket = bucketOf(ageMonthsRaw);
  var m = metricsOf(w.win, records, now, growth, days);
  var insights = buildInsights(days, bucket, m);

  return {
    ok: true,
    days: days,
    ageMonths: r1(ageMonthsRaw),
    ageBucket: bucket,
    ageDesc: ageDesc(baby.birth, now),
    metrics: m,
    insights: insights
  };
}

module.exports = {
  analyze: analyze,
  // 供自检用：分档与文案模板不进页面，但测试要能对表核对
  bucketOf: bucketOf,
  ageDesc: ageDesc,
  templates: T,
  forbiddenWords: ['诊断', '治疗', '用药', '剂量', '必须', '一定']
};

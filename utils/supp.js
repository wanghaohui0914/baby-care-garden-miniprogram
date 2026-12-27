// 补剂管理：名称 + 服用间隔（每天 / 隔天 / 间隔几天 / 每周）+ 每天几次，按「上次服用日」算今天该不该吃
//
// 存储沿用 bbg_checks.supp，条目结构：
//   { id, name, freq, lastDone, lastDoneTs, start, perDay, dayTimes }
//   freq：间隔天数，1 = 每天，2 = 隔天，3 = 间隔 2 天……
//   perDay：每天吃几次（1~6，默认 1）。一天多次时靠 dayTimes 记每次的时间点
//   dayTimes：{ 'YYYY-MM-DD': [时间戳, ...] }，只留最近 120 天，避免越存越大
//   lastDone：最近一次服用的日期（YYYY-MM-DD），间隔判断仍以它为准
//   start：开始日期（YYYY-MM-DD），没吃过时按「从这天起每 freq 天一次」推算
// 旧数据只有 { id, name, done }，读取时自动迁移：done=true 视为今天吃过一次、间隔记 1 天。
var util = require('./util');

var FREQ_OPTIONS = [
  { v: 1, label: '每天', short: '每天' },
  { v: 2, label: '隔天（间隔 1 天）', short: '隔天' },
  { v: 3, label: '间隔 2 天', short: '隔 2 天' },
  { v: 4, label: '间隔 3 天', short: '隔 3 天' },
  { v: 7, label: '每周', short: '每周' }
];

// 每天次数（一天多次的补剂：益生菌、铁剂等）
var PER_DAY_OPTIONS = [1, 2, 3, 4, 6];

var KEEP_DAYS = 120;

var DEFAULTS = [
  { id: 's1', name: '维生素AD', freq: 1 },
  { id: 's2', name: '维生素D3', freq: 1 },
  { id: 's3', name: '益生菌', freq: 1 }
];

function freqOption(freq) {
  var f = parseInt(freq, 10);
  for (var i = 0; i < FREQ_OPTIONS.length; i++) {
    if (FREQ_OPTIONS[i].v === f) return FREQ_OPTIONS[i];
  }
  return FREQ_OPTIONS[0];
}

function freqIndex(freq) {
  var opt = freqOption(freq);
  for (var i = 0; i < FREQ_OPTIONS.length; i++) {
    if (FREQ_OPTIONS[i].v === opt.v) return i;
  }
  return 0;
}

function dayMs(dateStr) {
  var t = new Date(dateStr + 'T00:00:00').getTime();
  return isFinite(t) ? t : Date.now();
}

// 每天次数：夹在 1~6，非法值按 1 次
function normPerDay(n) {
  var v = parseInt(n, 10);
  if (!isFinite(v) || v < 1) return 1;
  return v > 6 ? 6 : v;
}

function perDayIndex(n) {
  var v = normPerDay(n);
  var idx = PER_DAY_OPTIONS.indexOf(v);
  return idx < 0 ? 0 : idx;
}

// dayTimes 清洗：只留合法日期 + 数字时间戳，并按最近 120 天裁剪
function normTimes(raw, today) {
  var out = {};
  if (!raw || typeof raw !== 'object') return out;
  var limit = util.addDays(today || util.todayStr(), -KEEP_DAYS);
  Object.keys(raw).forEach(function (d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < limit) return;
    var arr = raw[d];
    if (!Array.isArray(arr)) return;
    var times = arr.map(function (t) { return Number(t) || 0; })
      .filter(function (t) { return t > 0; })
      .sort(function (a, b) { return a - b; });
    if (times.length) out[d] = times;
  });
  return out;
}

function latestDate(times) {
  var keys = Object.keys(times || {});
  if (!keys.length) return '';
  return keys.sort()[keys.length - 1];
}

// 迁移 + 补默认值
function migrate(items) {
  // 只有「从未初始化」（null/undefined）才给默认项；显式空数组表示用户删光了，不能再塞回来
  var list = (items === null || items === undefined) ? DEFAULTS : items;
  var today = util.todayStr();
  return list.map(function (it) {
    var freq = parseInt(it.freq, 10);
    if (!isFinite(freq) || freq < 1) freq = 1;
    var lastDone = it.lastDone || '';
    if (!lastDone && it.done) lastDone = today; // 旧勾选数据当作今天吃过
    var dayTimes = normTimes(it.dayTimes, today);
    // 老数据（只有上次日期、没有逐次记录）：补一条当天记录，多端读到的次数才对得上
    if (lastDone && !dayTimes[lastDone]) {
      dayTimes[lastDone] = [Number(it.lastDoneTs) || dayMs(lastDone)];
    }
    if (!lastDone) lastDone = latestDate(dayTimes);
    var times = dayTimes[lastDone] || [];
    var lastTs = Number(it.lastDoneTs) || (times.length ? times[times.length - 1] : 0);
    return {
      id: it.id || util.uid(),
      name: it.name || '补剂',
      freq: freq,
      perDay: normPerDay(it.perDay),
      lastDone: lastDone,
      lastDoneTs: lastTs,
      start: it.start || '',
      dayTimes: dayTimes
    };
  });
}

// 单条 → 展示/判断用的字段
function decorate(item, today) {
  today = today || util.todayStr();
  var opt = freqOption(item.freq);
  var perDay = normPerDay(item.perDay);
  var start = item.start || '';
  var times = (item.dayTimes && item.dayTimes[today]) || [];
  var todayCount = times.length;
  var nextDate = '';
  var due = true;
  if (item.lastDone) {
    nextDate = util.addDays(item.lastDone, item.freq);
    due = nextDate <= today;
  } else if (start) {
    var diff = util.daysBetween(start, today);
    if (diff < 0) {
      // 还没到开始日期
      nextDate = start;
      due = false;
    } else {
      var period = util.addDays(start, Math.floor(diff / item.freq) * item.freq);
      nextDate = period;
      due = true; // 到了周期起点（含错过后的补吃）
    }
  }
  // 一天多次：今天已经吃过但还没吃够次数，仍然算「该吃」
  if (perDay > 1 && todayCount > 0 && todayCount < perDay) due = true;
  var doneToday = todayCount > 0;
  // done = 今天的目标次数已经够了（打卡 UI 打勾用）
  var done = perDay > 1 ? todayCount >= perDay : doneToday;
  var startLabel = '';
  if (start) {
    startLabel = start === today ? '今天起' : (parseInt(start.slice(5, 7), 10) + '/' + parseInt(start.slice(8, 10), 10) + ' 起');
  }
  var countLabel = '';
  if (perDay > 1) countLabel = '今天 ' + todayCount + '/' + perDay + ' 次';
  else if (doneToday) countLabel = '今天已吃';
  return {
    id: item.id,
    name: item.name,
    freq: item.freq,
    perDay: perDay,
    perDayIdx: perDayIndex(perDay),
    perDayLabel: perDay + ' 次',
    freqLabel: opt.short,
    freqText: opt.label,
    freqIdx: freqIndex(item.freq),
    lastDone: item.lastDone,
    // 逐次打卡记录要跟着往下传：页面拿着 decorate 后的数组再打卡时，
    // migrate() 得能接上今天的次数，否则每点一次都从 0 开始（一天多次永远打不满）
    lastDoneTs: item.lastDoneTs || 0,
    dayTimes: item.dayTimes || {},
    lastTime: times.length ? util.fmtTime(times[times.length - 1]) : '',
    todayCount: todayCount,
    countLabel: countLabel,
    start: start,
    startLabel: startLabel,
    nextDate: nextDate,
    doneToday: doneToday,
    done: done,       // 给通用打卡 UI 复用：今天次数够了才算 done
    due: due
  };
}

function list(items, today) {
  return migrate(items).map(function (it) { return decorate(it, today); });
}

function dueList(items, today) {
  return list(items, today).filter(function (x) { return x.due; });
}

// 打卡一次（一天多次时每点一次加一次）
function check(items, id, today, ts) {
  today = today || util.todayStr();
  var arr = migrate(items);
  arr.forEach(function (x) {
    if (x.id !== id) return;
    x.dayTimes[today] = (x.dayTimes[today] || []).concat([Number(ts) || Date.now()]);
    x.lastDone = today;
    x.lastDoneTs = Number(ts) || Date.now();
  });
  return arr;
}

// 撤销今天最近的一次
function uncheck(items, id, today) {
  today = today || util.todayStr();
  var arr = migrate(items);
  arr.forEach(function (x) {
    if (x.id !== id) return;
    var times = x.dayTimes[today] || [];
    times.pop();
    if (times.length) x.dayTimes[today] = times;
    else delete x.dayTimes[today];
    var last = latestDate(x.dayTimes);
    x.lastDone = last;
    var lastTimes = last ? (x.dayTimes[last] || []) : [];
    x.lastDoneTs = lastTimes.length ? lastTimes[lastTimes.length - 1] : 0;
  });
  return arr;
}

// 兼容旧调用：今天没吃过 → 吃一次；吃过 → 撤销最近一次
function toggle(items, id, today) {
  today = today || util.todayStr();
  var arr = migrate(items);
  var hit = null;
  arr.forEach(function (x) { if (x.id === id) hit = x; });
  if (!hit) return arr;
  var times = (hit.dayTimes && hit.dayTimes[today]) || [];
  return times.length ? uncheck(arr, id, today) : check(arr, id, today);
}

function setPerDay(items, id, n) {
  var arr = migrate(items);
  arr.forEach(function (x) { if (x.id === id) x.perDay = normPerDay(n); });
  return arr;
}

function add(items, name, freq, start, perDay) {
  var arr = migrate(items);
  arr.push({
    id: util.uid(), name: (name || '补剂').trim(),
    freq: parseInt(freq, 10) || 1,
    perDay: normPerDay(perDay),
    lastDone: '', lastDoneTs: 0,
    start: start || util.todayStr(),
    dayTimes: {}
  });
  return arr;
}

function setFreq(items, id, freq, start) {
  var arr = migrate(items);
  var f = parseInt(freq, 10) || 1;
  var st = (typeof start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start)) ? start : '';
  arr.forEach(function (x) {
    if (x.id !== id) return;
    if (f !== x.freq) {
      x.freq = f;
      // 改间隔时重置锚点：没给就默认从今天开始算
      x.start = st || util.todayStr();
    } else if (st) {
      x.start = st;
    }
    if (!x.start) x.start = util.todayStr();
  });
  return arr;
}

function remove(items, id) {
  return migrate(items).filter(function (x) { return x.id !== id; });
}

// 给页面用的下拉选项（picker range）
function pickerRange() {
  return FREQ_OPTIONS.map(function (o) { return o.label; });
}

function perDayRange() {
  return PER_DAY_OPTIONS.map(function (n) { return '每天 ' + n + ' 次'; });
}

module.exports = {
  FREQ_OPTIONS: FREQ_OPTIONS,
  PER_DAY_OPTIONS: PER_DAY_OPTIONS,
  DEFAULTS: DEFAULTS,
  migrate: migrate,
  decorate: decorate,
  list: list,
  dueList: dueList,
  check: check,
  uncheck: uncheck,
  toggle: toggle,
  setPerDay: setPerDay,
  add: add,
  setFreq: setFreq,
  remove: remove,
  freqOption: freqOption,
  pickerRange: pickerRange,
  perDayRange: perDayRange
};

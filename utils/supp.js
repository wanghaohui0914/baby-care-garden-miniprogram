// 补剂管理：名称 + 服用间隔（每天 / 隔天 / 间隔几天 / 每周），按「上次服用日」算今天该不该吃
//
// 存储沿用 bbg_checks.supp，条目结构：{ id, name, freq, lastDone, start }
//   freq：间隔天数，1 = 每天，2 = 隔天，3 = 间隔 2 天……
//   lastDone：最近一次服用的日期（YYYY-MM-DD）
//   start：开始日期（YYYY-MM-DD），没吃过时按「从这天起每 freq 天一次」推算
// 旧数据只有 { id, name, done }，读取时自动迁移：done=true 视为今天吃过、间隔记 1 天。
var util = require('./util');

var FREQ_OPTIONS = [
  { v: 1, label: '每天', short: '每天' },
  { v: 2, label: '隔天（间隔 1 天）', short: '隔天' },
  { v: 3, label: '间隔 2 天', short: '隔 2 天' },
  { v: 4, label: '间隔 3 天', short: '隔 3 天' },
  { v: 7, label: '每周', short: '每周' }
];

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

// 迁移 + 补默认值
function migrate(items) {
  // 只有「从未初始化」（null/undefined）才给默认项；显式空数组表示用户删光了，不能再塞回来
  var list = (items === null || items === undefined) ? DEFAULTS : items;
  return list.map(function (it) {
    var freq = parseInt(it.freq, 10);
    if (!isFinite(freq) || freq < 1) freq = 1;
    var lastDone = it.lastDone || '';
    if (!lastDone && it.done) lastDone = util.todayStr(); // 旧勾选数据当作今天吃过
    return {
      id: it.id || util.uid(),
      name: it.name || '补剂',
      freq: freq,
      lastDone: lastDone,
      lastDoneTs: it.lastDoneTs || 0,
      start: it.start || ''
    };
  });
}

// 单条 → 展示/判断用的字段
function decorate(item, today) {
  today = today || util.todayStr();
  var opt = freqOption(item.freq);
  var start = item.start || '';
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
  var doneToday = item.lastDone === today;
  var startLabel = '';
  if (start) {
    startLabel = start === today ? '今天起' : (parseInt(start.slice(5, 7), 10) + '/' + parseInt(start.slice(8, 10), 10) + ' 起');
  }
  return {
    id: item.id,
    name: item.name,
    freq: item.freq,
    freqLabel: opt.short,
    freqText: opt.label,
    freqIdx: freqIndex(item.freq),
    lastDone: item.lastDone,
    start: start,
    startLabel: startLabel,
    nextDate: nextDate,
    doneToday: doneToday,
    done: doneToday,      // 给通用打卡 UI 复用
    due: due
  };
}

function list(items, today) {
  return migrate(items).map(function (it) { return decorate(it, today); });
}

function dueList(items, today) {
  return list(items, today).filter(function (x) { return x.due; });
}

// 打卡/取消打卡：把 lastDone 记为今天或清空
function toggle(items, id, today) {
  today = today || util.todayStr();
  var arr = migrate(items);
  var hit = null;
  arr.forEach(function (x) { if (x.id === id) hit = x; });
  if (hit) {
    if (hit.lastDone === today) {
      hit.lastDone = '';
      hit.lastDoneTs = 0;
    } else {
      hit.lastDone = today;
      hit.lastDoneTs = Date.now();
    }
  }
  return arr;
}

function add(items, name, freq, start) {
  var arr = migrate(items);
  arr.push({
    id: util.uid(), name: (name || '补剂').trim(),
    freq: parseInt(freq, 10) || 1, lastDone: '',
    start: start || util.todayStr()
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

module.exports = {
  FREQ_OPTIONS: FREQ_OPTIONS,
  DEFAULTS: DEFAULTS,
  migrate: migrate,
  decorate: decorate,
  list: list,
  dueList: dueList,
  toggle: toggle,
  add: add,
  setFreq: setFreq,
  remove: remove,
  freqOption: freqOption,
  pickerRange: pickerRange
};

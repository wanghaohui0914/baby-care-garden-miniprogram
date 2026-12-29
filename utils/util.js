// 通用工具函数
function pad2(n){ return n < 10 ? '0' + n : '' + n; }

function uid(){ return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function todayStr(){
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function daysBetween(a, b){
  var da = new Date(a + 'T00:00:00');
  var db = new Date(b + 'T00:00:00');
  return Math.round((db - da) / 86400000);
}

// 出生第几天（含出生当天）：出生当天 = 第 1 天，次日起 +1
// ⚠️ 展示「第 N 天」「出生 N 天」必须走这里；daysBetween 只用于间隔/月龄换算
function dayOfLife(birth, day){
  var n = daysBetween(birth, day || todayStr());
  if (!isFinite(n)) return 0;
  return n + 1;
}

// 日历整月龄：{ months, days }（days = 满 months 个月后又过了几天）
// 月末对齐：1-31 出生的宝宝，2-28 算满 1 个月；不会出现「3 个月 -2 天」
function addMonthsClamped(d, m){
  var y = d.getFullYear();
  var mo = d.getMonth() + m;
  y += Math.floor(mo / 12);
  mo = ((mo % 12) + 12) % 12;
  var lastDay = new Date(y, mo + 1, 0).getDate();
  return new Date(y, mo, Math.min(d.getDate(), lastDay));
}

function monthAgeParts(birth, day){
  day = day || todayStr();
  var b = new Date(birth + 'T00:00:00');
  var n = new Date(day + 'T00:00:00');
  if (!b.getTime() || !n.getTime() || n < b) return { months: -1, days: 0 };
  var months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
  if (months < 0) months = 0;
  var anchor = addMonthsClamped(b, months);
  if (anchor > n) { months--; anchor = addMonthsClamped(b, months); }
  return { months: months, days: Math.round((n - anchor) / 86400000) };
}

function addDays(ds, n){
  var d = new Date(ds + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

// 毫秒 → {h, m}
function durParts(ms){
  var s = Math.max(0, Math.floor(ms / 1000));
  return { h: Math.floor(s / 3600), m: Math.floor(s % 3600 / 60) };
}

function nextLabel(ms){
  var d = durParts(ms);
  return (d.h ? d.h + ' 小时 ' : '') + d.m + ' 分钟';
}

// 时间戳 → HH:MM
function fmtTime(ts){
  var d = new Date(ts);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

// 时间戳 → 相对时间（如 2h18m / 刚刚）
function relTime(ts){
  var diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  var m = Math.floor(diff / 60000);
  if (m < 60) return m + 'm';
  var h = Math.floor(m / 60);
  return h + 'h' + (m % 60) + 'm';
}

// 秒 → HH:MM:SS（睡眠计时用）
function fmtHMS(ms){
  var s = Math.max(0, Math.floor(ms / 1000));
  var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  return pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
}

module.exports = {
  pad2: pad2,
  uid: uid,
  todayStr: todayStr,
  daysBetween: daysBetween,
  dayOfLife: dayOfLife,
  monthAgeParts: monthAgeParts,
  addDays: addDays,
  durParts: durParts,
  nextLabel: nextLabel,
  fmtTime: fmtTime,
  relTime: relTime,
  fmtHMS: fmtHMS
};

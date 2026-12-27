// 「开始时间 + 时长」这套记录结构，支持「先记开始、后补结束」。
//
// 睡眠和外出都只存「开始时间 t + 时长 dur(分钟)」。dur 缺失或为 0 = 进行中
// （刚记下开始时间，还没结束）。不额外存 ongoing 标记，是为了让跨端数据
// （H5 / 阿里云 babysync）解析老记录时天然一致，同步协议一个字都不用改。
var util = require('./util.js');

// 只有睡眠和外出有「开始 / 结束」概念（喂养、尿布都是时间点）
function isTimed(rec) {
  if (!rec) return false;
  return rec.type === 'sleep' || (rec.type === 'feed' && rec.kind === 'out');
}

function isOngoing(rec) {
  return isTimed(rec) && !(Number(rec.dur) > 0);
}

// 开始 + 结束 → 分钟数（结束不明或早于开始返回 0）
function durMin(startTs, endTs) {
  var s = Number(startTs) || 0, e = Number(endTs) || 0;
  if (!s || !e || e <= s) return 0;
  return Math.max(1, Math.round((e - s) / 60000));
}

// 记录 → 结束时间戳（进行中返回 0）
function endTs(rec) {
  if (!rec) return 0;
  var s = Number(rec.t) || 0, d = Number(rec.dur) || 0;
  return (s && d > 0) ? s + d * 60000 : 0;
}

// 时长文案：45 分钟 / 2 小时 10 分
function durText(min) {
  var m = Math.round(Number(min) || 0);
  if (m <= 0) return '';
  if (m < 60) return m + ' 分钟';
  var h = Math.floor(m / 60), rest = m % 60;
  return h + ' 小时' + (rest ? ' ' + rest + ' 分' : '');
}

module.exports = {
  isTimed: isTimed,
  isOngoing: isOngoing,
  durMin: durMin,
  endTs: endTs,
  durText: durText
};

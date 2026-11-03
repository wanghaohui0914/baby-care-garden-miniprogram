// 喂养统计口径（AI 技能侧）
//
// ⚠️ 本文件是主包 utils/garden.js 同名逻辑的「同规则副本」，不是另一套逻辑：
//    skills 是独立分包（不能 require ../../utils），所以这里必须把判定条件原样抄一遍。
//    改 utils/garden.js 的任一判定，这里必须同步改 —— 否则 App 显示 3 次、技能答 5 次。
//    自检：node work/p1c_selftest.js（会逐字段比对两侧口径是否还一致）
//
// 口径（客户已定）：「喂奶次数」= 亲喂 / 瓶喂 / 配方奶；吸奶、外出都不是一次「喂」。
var util = require('./util');

/* ============================ 日期工具（与 utils/garden.js 同实现） ============================ */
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

/* ============================ 口径判定（与 utils/garden.js 逐字同规则） ============================ */
// 真正喝进去的奶：瓶喂 + 配方奶（亲喂没有 ml，吸奶是吸出的、不算摄入）
function isIntakeFeed(r) {
  if (!r || r.type !== 'feed') return false;
  var k = r.kind || '';
  return k === 'bottle' || k === 'formula';
}
// 算不算「一次喂养」：吸奶和外出不算
function isFeeding(r) {
  if (!r || r.type !== 'feed') return false;
  var k = r.kind || '';
  return k !== 'pump' && k !== 'out';
}

// 某一天真正的喂养次数：亲喂 / 瓶喂 / 配方奶
function feedCountOfDay(records, day) {
  var n = 0;
  (records || []).forEach(function (r) {
    if (!isFeeding(r)) return;
    if (recDay(r) !== day) return;
    n++;
  });
  return n;
}

// 某一天的总奶量（ml，四舍五入到整数）：只算宝宝实际喝进去的，吸奶不计入
function milkOfDay(records, day) {
  var ml = 0;
  (records || []).forEach(function (r) {
    if (!isIntakeFeed(r)) return;
    if (recDay(r) !== day) return;
    ml += Number(r.amount) || 0;
  });
  return Math.round(ml);
}

module.exports = {
  isFeeding: isFeeding,
  isIntakeFeed: isIntakeFeed,
  feedCountOfDay: feedCountOfDay,
  milkOfDay: milkOfDay
};

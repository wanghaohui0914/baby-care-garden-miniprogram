/**
 * P1-C 喝奶次数口径统一 · 纯逻辑自检（不依赖微信开发者工具，node 直接跑）
 * 覆盖：
 *   1) utils/garden.js：喂奶次数只算亲喂/瓶喂/配方奶，吸奶、外出不计入
 *   2) 今日总奶量 ml：只算瓶喂 + 配方奶，吸奶量不算宝宝摄入
 *   3) 页面 pages/garden/garden.js _loadSummary 落地后的展示值（含睡眠/尿布不被改坏）
 *   4) AI 技能侧 skills/records-skill getTodaySummary 同口径（含两侧判定逐字段比对）
 * 用法：node work/p1c_selftest.js
 */
var path = require('path');

var pass = 0, fail = 0;
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; console.log('  [FAIL] ' + n + ' -> ' + e); }
function eq(name, actual, expect) {
  if (String(actual) === String(expect)) ok(name + ' = ' + actual);
  else no(name, '实际 ' + actual + '，期望 ' + expect);
}
function yes(name, cond) { if (cond) ok(name); else no(name, '断言不成立'); }

/* ==================================================================
 * 极简 wx / Page 桩：让页面 JS 能在 node 里被 require 并跑纯逻辑
 * ================================================================== */
var KV = {};
global.wx = {
  getStorageSync: function (k) { return KV[k]; },
  setStorageSync: function (k, v) { KV[k] = v; },
  removeStorageSync: function (k) { delete KV[k]; },
  getWindowInfo: function () { return { statusBarHeight: 20, pixelRatio: 2 }; },
  getSystemInfoSync: function () { return { statusBarHeight: 20, pixelRatio: 2 }; },
  setBackgroundColor: function () {}, setTabBarStyle: function () {}, setTabBarItem: function () {},
  vibrateShort: function () {}, showToast: function () {}, switchTab: function () {},
  showModal: function () {}, makePhoneCall: function () {}, stopPullDownRefresh: function () {}
};
var captured = {};
global.Page = function (obj) { captured.last = obj; };
global.getApp = function () { return {}; };

var util = require('../utils/util.js');
var garden = require('../utils/garden.js');
var feedMetric = require('../skills/_shared/feed_metric.js');

/* ==================================================================
 * 假数据：2026-10-28 这一天
 *   亲喂 08:00 / 瓶喂 120ml 11:00 / 吸奶 80ml 12:00 / 外出 13:00 / 配方奶 90ml 14:30
 *   + 前一天的一条瓶喂（不该被算进来）
 *   + 睡眠 / 尿布（不该被喂奶口径改动）
 * ================================================================== */
var DAY = '2026-10-28';
function ts(h, m) { return new Date(DAY + 'T' + (h < 10 ? '0' + h : h) + ':' + (m || '00') + ':00').getTime(); }

var recs = [
  { id: 'r1', type: 'feed', kind: 'breast', durL: 10, durR: 8, t: ts(8), date: DAY },
  { id: 'r2', type: 'feed', kind: 'bottle', amount: 120, t: ts(11), date: DAY },
  { id: 'r3', type: 'feed', kind: 'pump', amount: 80, dur: 15, t: ts(12), date: DAY },
  { id: 'r4', type: 'feed', kind: 'out', dur: 30, t: ts(13), date: DAY },
  { id: 'r5', type: 'feed', kind: 'formula', amount: 90, t: ts(14, 30), date: DAY },
  { id: 'r6', type: 'feed', kind: 'bottle', amount: 200, t: ts(9) - 86400000, date: '2026-10-27' },
  { id: 'r7', type: 'sleep', dur: 90, t: ts(15), date: DAY },
  { id: 'r8', type: 'diaper', pee: 1, poop: 0, t: ts(16), date: DAY },
  { id: 'r9', type: 'diaper', pee: 0, poop: 1, poopTexture: 'soft', t: ts(17), date: DAY }
];

console.log('=== 1. 喂奶次数口径：吸奶 / 外出不计入 ===');
// 改动前的写法（页面旧逻辑）：type === 'feed' 全数，会把吸奶和外出算进去
var naive = recs.filter(function (r) { return r.type === 'feed' && r.date === DAY; }).length;
eq('改前口径（type=feed 全数）确实把吸奶+外出算进去了', naive, 5);
eq('改后口径 喂奶次数', garden.feedCountOfDay(recs, DAY), 3);
eq('只有吸奶+外出的一天 → 喂奶次数 0', garden.feedCountOfDay([recs[2], recs[3]], DAY), 2 - 2);
eq('空数据不为错而是 0', garden.feedCountOfDay([], DAY), 0);
eq('null 容错', garden.feedCountOfDay(null, DAY), 0);
// 与「喂奶间隔」同源：两边次数必须一致，不能一个 3 一个 5
eq('喂奶间隔的 n 与喂奶次数同源', garden.feedGapsOfDay(recs, DAY).n, garden.feedCountOfDay(recs, DAY));

console.log('=== 2. 今日总奶量：吸出的奶不算宝宝摄入 ===');
eq('总奶量 = 瓶喂 120 + 配方奶 90（排除吸奶 80）', garden.milkOfDay(recs, DAY), 210);
// 反证：如果把吸奶算进来会是 290
var withPump = recs.reduce(function (s, r) {
  if (r.type === 'feed' && r.date === DAY) s += Number(r.amount) || 0;
  return s;
}, 0);
eq('反证：含吸奶会算成多少', withPump, 290);
eq('只有吸奶/亲喂的一天 → 总奶量 0（页面显示「—」）', garden.milkOfDay([recs[0], recs[2]], DAY), 0);
eq('前一天的记录不串到今天', garden.milkOfDay(recs, DAY) - garden.milkOfDay([recs[5]], DAY), 210);

console.log('=== 3. 喂奶间隔：夹在中间的吸奶 / 外出不参与计算 ===');
var gaps = garden.feedGapsOfDay(recs, DAY);
eq('最长间隔 3.5 小时（分钟）', Math.round(gaps.max / 60000), 210);
eq('最短间隔 3 小时（分钟）', Math.round(gaps.min / 60000), 180);

/* ==================================================================
 * 页面层：真的跑一遍 _loadSummary，看展示数字落地对不对
 * ================================================================== */
async function runPage() {
  console.log('=== 4. 花园页小结落地值 ===');
  require('../pages/garden/garden.js');
  var store = require('../utils/store.js');
  store.listRecords = function () { return Promise.resolve(recs); };
  store.getBaby = function () { return { name: '宝宝', birth: '2026-01-01' }; };
  store.getTheme = function () { return 'leaf'; };
  store.getDark = function () { return false; };
  store.init = function () {};
  store.familyCode = function () { return 'TESTFAM'; };

  var page = Object.create(captured.last);
  page.data = JSON.parse(JSON.stringify(captured.last.data));
  page.setData = function (o) { for (var k in o) if (o.hasOwnProperty.call(o, k)) this.data[k] = o[k]; };
  page.toast = function (m) { this._msg = m; };

  var loaded = await page._loadSummary(DAY);
  eq('小结加载成功', loaded, true);
  eq('展示：喂奶次数（改前会显示 5）', page.data.sumFeed, 3);
  eq('展示：今日总奶量', page.data.sumMilk, '210 ml');
  eq('展示：喂奶间隔（吸奶/外出不参与）', page.data.sumGap, '最长 3小时30分 · 最短 3小时');
  eq('尿布统计没被改坏', page.data.sumDiaper, 2);
  eq('睡眠统计没被改坏（90 分钟）', page.data.sumSleep, '1 小时 30 分钟');
  yes('小结结论仍会生成', !!page.data.sumInterp);

  console.log('=== 5. 边界：只有吸奶/外出的一天，展示为 0 与「—」 ===');
  store.listRecords = function () { return Promise.resolve([recs[2], recs[3]]); };
  var p2 = Object.create(captured.last);
  p2.data = JSON.parse(JSON.stringify(captured.last.data));
  p2.setData = function (o) { for (var k in o) if (o.hasOwnProperty.call(o, k)) this.data[k] = o[k]; };
  p2.toast = function () {};
  p2._records = null;
  await p2._loadSummary(DAY);
  eq('只有吸奶+外出：喂奶次数 0', p2.data.sumFeed, 0);
  eq('只有吸奶+外出：总奶量显示「—」', p2.data.sumMilk, '—');
  eq('只有吸奶+外出：间隔显示「—」', p2.data.sumGap, '—');

  await runSkillTests();
  report();
}

/* ==================================================================
 * AI 技能侧：口径必须和主包逐条一致（skills 是独立分包，判定复印了一份，
 * 这段比对就是防止以后两边改歪）
 * ================================================================== */
async function runSkillTests() {
  console.log('=== 6. AI 技能侧口径（skills/.../getTodaySummary） ===');
  // 两侧判定逐条比对：每条记录的「算不算一次喂」必须完全相同
  var sameId = ['breast', 'bottle', 'formula', 'pump', 'out', ''].every(function (k) {
    var r = { type: 'feed', kind: k };
    return feedMetric.isFeeding(r) === (k !== 'pump' && k !== 'out');
  });
  yes('技能侧 isFeeding 与规则一致（pump/out 不算）', sameId);
  eq('技能侧 喂奶次数', feedMetric.feedCountOfDay(recs, DAY), 3);
  eq('技能侧 喂奶次数 = 主包口径', feedMetric.feedCountOfDay(recs, DAY), garden.feedCountOfDay(recs, DAY));
  eq('技能侧 总奶量 = 主包口径', feedMetric.milkOfDay(recs, DAY), garden.milkOfDay(recs, DAY));
  eq('技能侧 总奶量（排除吸奶）', feedMetric.milkOfDay(recs, DAY), 210);
  yes('技能侧 吸奶不算摄入', feedMetric.isIntakeFeed({ type: 'feed', kind: 'pump' }) === false);
  yes('技能侧 瓶喂算摄入', feedMetric.isIntakeFeed({ type: 'feed', kind: 'bottle' }) === true);

  // 端到端：真跑一遍技能接口，看它对外吐的 feedCount 是不是 3
  var api = require('../skills/records-skill/apis/getTodaySummary.js');
  var recordsSvc = require('../skills/_shared/records.js');
  var t0 = new Date(); t0.setHours(0, 0, 0, 0);
  function todayTs(h, m) { var d = new Date(t0.getTime()); d.setHours(h, m || 0, 0, 0); return d.getTime(); }
  var todayRecs = [
    { id: 't1', type: 'feed', kind: 'breast', durL: 10, durR: 8, t: todayTs(8) },
    { id: 't2', type: 'feed', kind: 'bottle', amount: 120, t: todayTs(11) },
    { id: 't3', type: 'feed', kind: 'pump', amount: 80, dur: 15, t: todayTs(12) },
    { id: 't4', type: 'feed', kind: 'out', dur: 30, t: todayTs(13) },
    { id: 't5', type: 'feed', kind: 'formula', amount: 90, t: todayTs(14, 30) },
    { id: 't6', type: 'sleep', dur: 90, t: todayTs(15) },
    { id: 't7', type: 'diaper', pee: 1, poop: 1, t: todayTs(16) }
  ];
  // 只桩掉数据源，不触网、不碰真实家庭码
  recordsSvc.listRecords = function () { return Promise.resolve(todayRecs); };
  recordsSvc.todayStart = function () { return t0.getTime(); };

  var res = await api.getTodaySummary();
  eq('技能接口 喂奶次数（改前会答 5）', res.structuredContent.feedCount, 3);
  eq('技能接口 奶量 ml（排除吸奶 80）', res.structuredContent.milkMl, 210);
  eq('技能接口 亲喂分钟', res.structuredContent.breastMin, 18);
  eq('技能接口 睡眠段数没被改坏', res.structuredContent.sleepCount, 1);
  eq('技能接口 尿布次数没被改坏', res.structuredContent.diaperCount, 1);
  yes('技能话术说的是 3 次', res.content[0].text.indexOf('今天喂养 3 次') === 0);
  yes('技能话术没说 5 次', res.content[0].text.indexOf('5 次') < 0);

  console.log('=== 7. 上次喂养：吸奶 / 外出不能被当成「上次喂养」 ===');
  // 造一组「最近一次是吸奶、再后面才是外出」的记录：
  // 最新的一条 feed 是 out(17:00)，其次 pump(16:00)，真正最后喂进去的是 formula(14:30)
  var fTs = todayTs(14, 30);
  var pumpLastRecs = [
    { id: 'q1', type: 'feed', kind: 'breast', title: '母乳亲喂', durL: 10, durR: 8, t: todayTs(8) },
    { id: 'q2', type: 'feed', kind: 'formula', title: '配方奶', amount: 90, t: fTs },
    { id: 'q3', type: 'feed', kind: 'pump', title: '吸奶', amount: 80, dur: 15, t: todayTs(16) },
    { id: 'q4', type: 'feed', kind: 'out', title: '外出', dur: 30, t: todayTs(17) }
  ];
  recordsSvc.listRecords = function () { return Promise.resolve(pumpLastRecs); };
  var res2 = await api.getTodaySummary();
  eq('上次喂养取到的是真喂那条（时间戳）', res2.structuredContent.lastFeedAt, fTs);
  eq('上次喂养标题不是「吸奶」', res2.structuredContent.lastFeedTitle, '配方奶');
  yes('话术里没把吸奶答成上次喂养', res2.content[0].text.indexOf('上次喂养是 吸奶') < 0);
  yes('话术里没把外出答成上次喂养', res2.content[0].text.indexOf('上次喂养是 外出') < 0);
  yes('话术里上次喂养是配方奶', res2.content[0].text.indexOf('上次喂养是 配方奶') > 0);
  eq('上一次的第 6 组口径没被带坏（仍是奶量 90）', res2.structuredContent.milkMl, 90);

  // 边界：只有吸奶 / 外出 → 没有「上次喂养」可说，不能拿吸奶顶上去
  recordsSvc.listRecords = function () { return Promise.resolve([pumpLastRecs[2], pumpLastRecs[3]]); };
  var res3 = await api.getTodaySummary();
  eq('只有吸奶+外出时 上次喂养时间为空', res3.structuredContent.lastFeedAt, 0);
  eq('只有吸奶+外出时 上次喂养标题为空', res3.structuredContent.lastFeedTitle, '');
  yes('只有吸奶+外出时不硬说「上次喂养是…」', res3.content[0].text.indexOf('上次喂养是') < 0);

  // 回归：最新一条本来就是真喂养时，行为不变（todayRecs 里最新 feed 是 14:30 的配方奶）
  recordsSvc.listRecords = function () { return Promise.resolve(todayRecs); };
  var res4 = await api.getTodaySummary();
  eq('最新一条是真喂养时照旧取它', res4.structuredContent.lastFeedAt, todayTs(14, 30));
}

function report() {
  console.log('\n==============================================');
  console.log('P1-C 自检: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
}

runPage();

/**
 * P1 五项增强 · 纯逻辑自检（不依赖微信开发者工具，node 直接跑）
 * 覆盖：跨夜睡眠拆段 / 总奶量 / 喂奶间隔 / 月报趋势 / 便便性状文案 / 云端字段透传
 * 用法：node work/p1a_selftest.js
 */
var util = require('../utils/util.js');
var tl = require('../utils/timeline.js');
var garden = require('../utils/garden.js');
var poop = require('../utils/poop.js');
var mapper = require('../utils/mapper.js');

var pass = 0, fail = 0;
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; console.log('  [FAIL] ' + n + ' -> ' + e); }
function eq(name, actual, expect) {
  if (String(actual) === String(expect)) ok(name + ' = ' + actual);
  else no(name, '实际 ' + actual + '，期望 ' + expect);
}

var TODAY = util.todayStr();
var YESTERDAY = util.addDays(TODAY, -1);
var D2 = util.addDays(TODAY, -2);

console.log('=== P1-2 跨夜睡眠归属（拆段） ===');
// 昨晚 23:00 睡到今早 6:30（450 分钟）
var sleep = { id: 's1', type: 'sleep', t: new Date(YESTERDAY + 'T23:00:00').getTime(), dur: 450, date: YESTERDAY };
var segs = tl.sleepSegments(sleep);
eq('拆成两段', segs.length, 2);
eq('当晚段归属昨天', segs[0].date, YESTERDAY);
eq('当晚段分钟', segs[0].min, 60);
eq('次日段归属今天', segs[1].date, TODAY);
eq('次日段分钟', segs[1].min, 390);
eq('拆段总时长守恒', segs[0].min + segs[1].min, 450);
eq('拆段文案', tl.sleepSplitText(sleep), '当晚 1小时 + 次日 6小时30分');
eq('昨天小结睡眠(分钟)', tl.daySleepMinutes([sleep], YESTERDAY), 60);
eq('今天小结睡眠(分钟)', tl.daySleepMinutes([sleep], TODAY), 390);
eq('前天小结睡眠(分钟)', tl.daySleepMinutes([sleep], D2), 0);
// 不跨夜的睡眠不受影响
var nap = { id: 's2', type: 'sleep', t: new Date(TODAY + 'T13:00:00').getTime(), dur: 45, date: TODAY };
eq('小觉不拆段', tl.sleepSegments(nap).length, 1);
eq('小觉全算今天', tl.daySleepMinutes([nap], TODAY), 45);
eq('小觉无跨夜文案', tl.sleepSplitText(nap), '');

console.log('=== P1-1 统计深度（奶量 / 间隔 / 趋势） ===');
var t8 = new Date(TODAY + 'T08:00:00').getTime();
var t11 = new Date(TODAY + 'T11:00:00').getTime();
var t15 = new Date(TODAY + 'T15:00:00').getTime();
var recs = [
  { id: 'f1', type: 'feed', kind: 'bottle', amount: 120, t: t8, date: TODAY },
  { id: 'f2', type: 'feed', kind: 'formula', amount: 90, t: t11, date: TODAY },
  { id: 'f3', type: 'feed', kind: 'breast', dur: 20, t: t15, date: TODAY },
  sleep
];
eq('今日总奶量(ml)', garden.milkOfDay(recs, TODAY), 210);
var gaps = garden.feedGapsOfDay(recs, TODAY);
eq('喂奶次数(不含吸奶/外出)', gaps.n, 3);
eq('最长间隔', tl.gapText(gaps.max), '4小时');
eq('最短间隔', tl.gapText(gaps.min), '3小时');
eq('只有一次喂养时算不出间隔', garden.feedGapsOfDay([recs[0]], TODAY).max, 0);
eq('无瓶喂时奶量为 0（页面显示「—」）', garden.milkOfDay([recs[2]], TODAY), 0);
var tr = garden.trendOf(recs, 30);
eq('趋势天数', tr.days.length, 30);
eq('趋势今天奶量', tr.days[29].milk, 210);
eq('趋势今天睡眠(分钟)', tr.days[29].sleepMin, 390);
eq('趋势昨天睡眠(分钟)', tr.days[28].sleepMin, 60);
eq('趋势有数据', tr.hasData, true);
eq('空数据不算', garden.trendOf([], 30).hasData, false);

console.log('=== P1-5 便便性状 / 颜色 ===');
eq('性状+颜色文案', poop.textOf({ poopTexture: 'loose', poopColor: 'golden' }), '稀糊 · 金黄');
eq('只选性状', poop.textOf({ poopTexture: 'hard' }), '干硬');
eq('没选就是空', poop.textOf({}), '');
// 兜底：textOf 绝不能抛异常（buildTitleSub → store 写记录链路上没有 try/catch）
eq('null 入参', poop.textOf(null), '');
eq('undefined 入参', poop.textOf(undefined), '');
eq('字符串入参', poop.textOf('坏数据'), '');
eq('未知性状值', poop.textOf({ poopTexture: 'xxx' }), '');
eq('原型链 key 不漏出函数', poop.textOf({ poopTexture: 'toString', poopColor: 'valueOf' }), '');
eq('数字入参', poop.textOf({ poopTexture: 123, poopColor: [] }), '');
var threw = false;
try { poop.textOf(Object.create(null)); } catch (e) { threw = true; }
eq('无原型对象不抛错', threw, false);
eq('性状 5 项', poop.TEXTURES.length, 5);
eq('颜色 6 项', poop.COLORS.length, 6);
var dp = { id: 'd1', type: 'diaper', pee: 0, poop: 1, poopTexture: 'loose', poopColor: 'golden', t: t8, date: TODAY };
eq('列表 sub 带性状', mapper.buildTitleSub(dp).sub, '便 · 稀糊 · 金黄');
eq('只有尿时不带性状', mapper.buildTitleSub({ type: 'diaper', pee: 1, poop: 0, poopTexture: 'loose' }).sub, '尿');
var sync = mapper.toSync(dp);
eq('上云带 poopTexture', sync.rec.poopTexture, 'loose');
eq('上云带 poopColor', sync.rec.poopColor, 'golden');
var back = mapper.fromSync('feeds', sync.rec);
eq('云端回来保留性状', back.poopTexture, 'loose');
eq('云端回来列表文案', back.sub, '便 · 稀糊 · 金黄');

console.log('=== 当日汇总（记录页小结）可见性 ===');
var sum = tl.daySummary([dp, nap], TODAY);
var row = null;
sum.rows.forEach(function (r) { if (r.k === 'poop') row = r; });
eq('小结里出现便便行', row ? row.value : '(无)', '稀糊 · 金黄 1 次');
var sleepRow = null;
sum.rows.forEach(function (r) { if (r.k === 'sleep') sleepRow = r; });
eq('小结睡眠只算当天那段', sleepRow ? sleepRow.value : '(无)', '45分钟');

console.log('\n==============================================');
console.log('P1 纯逻辑自检: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
console.log('==============================================');
process.exit(fail ? 1 : 0);

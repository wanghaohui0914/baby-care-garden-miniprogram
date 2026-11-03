const tl = require('../utils/timeline.js');
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok   ' + n); else { fail++; console.log('FAIL ' + n, e === undefined ? '' : JSON.stringify(e)); } };
const eq = (n, g, w) => ok(n, JSON.stringify(g) === JSON.stringify(w), { got: g, want: w });

const now = new Date('2026-10-28T15:00:00').getTime();
const H = 3600000;
const recs = [
  { id: 'a', type: 'feed', title: '母乳亲喂 · 左8分 · 右7分', sub: '', t: now - 1 * H, date: '2026-10-28' },
  { id: 'b', type: 'diaper', title: '尿片 · 小便', sub: '', t: now - 2 * H, date: '2026-10-28' },
  { id: 'c', type: 'sleep', title: '睡眠 2小时', sub: '', t: now - 26 * H, date: '2026-10-27' },
  { id: 'd', type: 'feed', title: '奶粉 90ml', sub: '', t: now - 30 * H, date: '2026-10-27' },
  { id: 'e', type: 'food', title: '辅食 · 米粉', sub: '', t: now - 5 * 24 * H, date: '2026-10-23' }
];

// 过滤
eq('全部：5 条', tl.filterRecords(recs, { types: [], range: 'all' }, '2026-10-28').length, 5);
eq('今天：2 条', tl.filterRecords(recs, { types: [], range: 'today' }, '2026-10-28').length, 2);
eq('昨天：2 条', tl.filterRecords(recs, { types: [], range: 'yesterday' }, '2026-10-28').length, 2);
eq('近7天：5 条', tl.filterRecords(recs, { types: [], range: '7d' }, '2026-10-28').length, 5);
eq('只看喂养：2 条', tl.filterRecords(recs, { types: ['feed'], range: 'all' }, '2026-10-28').length, 2);
eq('喂养+睡眠：3 条', tl.filterRecords(recs, { types: ['feed', 'sleep'], range: 'all' }, '2026-10-28').length, 3);

// 时间轴
const groups = tl.buildTimeline(tl.filterRecords(recs, { types: [], range: 'all' }, '2026-10-28'), '2026-10-28');
eq('分 3 天', groups.length, 3);
eq('今天标签', groups[0].label, '今天');
eq('昨天标签', groups[1].label, '昨天');
ok('组内倒序（最新的在前）', groups[0].items[0].id === 'a');
ok('带时间文案', /^\d{2}:\d{2}$/.test(groups[0].items[0].time), groups[0].items[0].time);
ok('带相对时间', /前|刚刚/.test(groups[0].items[0].ago), groups[0].items[0].ago);
ok('跨条间隔', groups[0].items[1].gap === '1小时', groups[0].items[1].gap);
ok('跨天间隔', !!groups[1].dayGap, groups[1].dayGap);

// 倒计时
const cd1 = tl.feedCountdown(recs, 3, now);
ok('倒计时显示', cd1.show === true);
eq('还有 2 小时', cd1.text, '2小时');
ok('预计时间在副标题', /上次/.test(cd1.sub), cd1.sub);
const cd2 = tl.feedCountdown(recs, 1, now);
ok('超时状态', cd2.over === true && /已超过/.test(cd2.text), cd2);
const cd3 = tl.feedCountdown([], 3, now);
ok('无记录不显示', cd3.show === false);

// 文案工具
eq('间隔 90 分钟', tl.gapText(90 * 60000), '1小时30分');
eq('刚刚', tl.agoText(now - 10000, now), '刚刚');
eq('3小时前', tl.agoText(now - 3 * H, now), '3小时前');


// 当日汇总
const dayRecs = [
  { id: 's1', type: 'feed', kind: 'breast', dur: 8, t: now - 1 * H, date: '2026-10-28' },
  { id: 's2', type: 'feed', kind: 'breast', dur: 7, t: now - 4 * H, date: '2026-10-28' },
  { id: 's3', type: 'feed', kind: 'formula', amount: 90, t: now - 6 * H, date: '2026-10-28' },
  { id: 's4', type: 'diaper', pee: 1, poop: 1, t: now - 2 * H, date: '2026-10-28' },
  { id: 's5', type: 'sleep', dur: 120, t: now - 8 * H, date: '2026-10-28' },
  { id: 's6', type: 'food', name: '米粉', t: now - 9 * H, date: '2026-10-28' }
];
const sum = tl.daySummary(dayRecs, '2026-10-28');
eq('汇总 6 条', sum.total, 6);
ok('母乳 15分钟 2次', sum.rows.some(r => r.k === 'breast' && r.value === '15 分钟 · 2 次'), sum.rows);
ok('奶粉 90ml', sum.rows.some(r => r.k === 'formula' && r.value === '90 ml'), sum.rows);
ok('尿片 1次 小1 大1', sum.rows.some(r => r.k === 'diaper' && r.value === '1 次（小1 大1）'), sum.rows);
ok('睡眠 2小时', sum.rows.some(r => r.k === 'sleep' && r.value === '2小时'), sum.rows);
ok('辅食 1次', sum.rows.some(r => r.k === 'food' && r.value === '1 次'), sum.rows);
const emptySum = tl.daySummary(dayRecs, '2026-10-25');
ok('无记录日为空', emptySum.empty === true && emptySum.rows.length === 0);


// 喂奶 / 吸奶 / 外出 分开
const mixRecs = [
  { id: 'm1', type: 'feed', kind: 'breast', dur: 10, t: now - 1 * H, date: '2026-10-28' },
  { id: 'm2', type: 'feed', kind: 'pump', dur: 15, amount: 80, t: now - 2 * H, date: '2026-10-28' },
  { id: 'm3', type: 'feed', kind: 'out', dur: 30, t: now - 3 * H, date: '2026-10-28' },
  { id: 'm4', type: 'feed', kind: 'bottle', amount: 90, t: now - 4 * H, date: '2026-10-28' }
];
eq('喂奶只含亲喂+瓶喂', tl.filterRecords(mixRecs, { types: ['feed'], range: 'today' }, '2026-10-28').map(r => r.id), ['m1', 'm4']);
eq('吸奶单独一类', tl.filterRecords(mixRecs, { types: ['pump'], range: 'today' }, '2026-10-28').map(r => r.id), ['m2']);
eq('外出单独一类', tl.filterRecords(mixRecs, { types: ['out'], range: 'today' }, '2026-10-28').map(r => r.id), ['m3']);
eq('喂奶+吸奶可多选', tl.filterRecords(mixRecs, { types: ['feed', 'pump'], range: 'today' }, '2026-10-28').length, 3);
eq('kindOf 分类', [tl.kindOf(mixRecs[0]), tl.kindOf(mixRecs[1]), tl.kindOf(mixRecs[2])], ['feed', 'pump', 'out']);
const cdMix = tl.feedCountdown(mixRecs, 3, now);
ok('倒计时只算喂奶（1小时前）', cdMix.text === '2小时', cdMix.text);


const allDayRecs = [
  { id: 'd1', type: 'supp', title: '补剂打卡', sub: '已服用', allDay: true, t: now - 2 * H, date: '2026-10-28' },
  { id: 'd2', type: 'care', title: '护理 · 洗澡', sub: '已打卡', allDay: true, t: now - 5 * H, date: '2026-10-28' }
];
const allDayGroups = tl.buildTimeline(allDayRecs, '2026-10-28');
eq('全天记录显示全天', allDayGroups[0].items.map(function (i) { return i.time; }), ['全天', '全天']);
eq('补剂可单独筛选', tl.filterRecords(allDayRecs, { types: ['supp'], range: 'today' }, '2026-10-28').length, 1);

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);

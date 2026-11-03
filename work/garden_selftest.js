// 花园页数据层自测：garden 计算 + kb 知识库检索 + firstaid 急救步骤（node 直接跑，不依赖 wx）
const garden = require('../utils/garden.js');
const kb = require('../utils/kb.js');
const firstaid = require('../utils/firstaid.js');
const util = require('../utils/util.js');

let fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log('FAIL', name, 'got=', JSON.stringify(got), 'want=', JSON.stringify(want)); }
  else console.log('ok  ', name, JSON.stringify(got));
}
function ok(name, cond, extra) {
  if (cond) console.log('ok  ', name);
  else { fail++; console.log('FAIL', name, JSON.stringify(extra)); }
}

/* ---------- 日期 / 记录 ---------- */
const today = util.todayStr();
const y1 = util.addDays(today, -1);
function rec(day, type) { return { t: new Date(day + 'T10:00:00').getTime(), type: type || 'feed', date: day }; }

/* ---------- 本周节奏 ---------- */
const week = garden.weekOf([rec(today), rec(y1), rec(y1, 'sleep')], 7);
eq('week bars len', week.bars.length, 7);
eq('week total', week.total, 3);

/* ---------- 类型分布 ---------- */
const dist = garden.distribution([rec(today), rec(today, 'sleep'), rec(today, 'diaper'), rec(y1, 'feed')], 7);
eq('dist total', dist.total, 4);
eq('dist pct sum', dist.list.reduce((a, b) => a + b.pct, 0), 100);
ok('dist 只有有数据的类型', dist.list.every(x => x.n > 0));

/* ---------- 连续天数 ---------- */
eq('streak 今天+昨天+前天', garden.streakOf([rec(today), rec(y1), rec(util.addDays(today, -2))]), 3);
eq('streak 仅昨天', garden.streakOf([rec(y1)]), 1);
eq('streak 空', garden.streakOf([]), 0);

/* ---------- 纪念日 ---------- */
const anni = garden.anniversaries('2026-08-14', '2026-10-26');
eq('anni days', anni.days.v, '73');
eq('anni hundred', [anni.hundred.k, anni.hundred.v], ['距百天', '26']);
eq('anni birthday', [anni.birthday.k, anni.birthday.v], ['1 岁生日', '292']);
const anni2 = garden.anniversaries('2025-10-26', '2026-10-26');
eq('anni 周岁当天', [anni2.birthday.k, anni2.birthday.v], ['1 岁生日', '0']);

/* ---------- 月报 ---------- */
const rep = garden.reportOf([rec(today), rec(y1), rec(y1, 'sleep')], 30, { streak: 2 });
eq('report total', rep.total, 3);
eq('report active', rep.activeDays, 2);
eq('report busiest', rep.busiest.n, 2);
eq('report streak', rep.streak, 2);

/* ---------- 知识库 ---------- */
ok('知识库条目 >= 50', kb.count() >= 50, kb.count());
ok('出处数量 >= 5', kb.SOURCES.length >= 5, kb.SOURCES.length);

const cases = [
  ['几个月加辅食', 'feed-01'],
  ['什么时候加辅食', 'feed-01'],
  ['发烧怎么处理', 'health-01'],
  ['湿疹保湿', 'health-06'],
  ['海姆立克', 'safe-02'],
  ['夜里老醒', 'sleep-02'],
  ['补钙', 'feed-12'],
  ['宝宝噎住了怎么办', 'safe-01'],
  ['母乳喂到几岁', 'feed-14'],
  ['食物过敏怎么办', 'feed-15'],
  ['缺铁', 'feed-16'],
  ['加辅食的信号', 'feed-13']
];
cases.forEach(([q, wantId]) => {
  const r = kb.search(q, 3);
  ok('检索「' + q + '」命中 ' + wantId + '（实际 ' + r.map(x => x.id).join(',') + '）',
    r.some(x => x.id === wantId), r.map(x => x.id));
});

ok('无关词返回空', kb.search('asdfghjkl', 3).length === 0);
ok('单字不检索', kb.search('烧', 3).length === 0);
const r0 = kb.search('发烧', 3)[0];
ok('结果字段完整', !!(r0.id && r0.topic && r0.a && r0.src && Array.isArray(r0.tips) && typeof r0.medical === 'boolean'), r0);

/* ---------- 每日小妙招 ---------- */
const pool = kb.tipPool();
ok('妙招池 >= 10', pool.length >= 10, pool.length);
eq('同一天同一妙招', kb.dailyTip('2026-10-26').id, kb.dailyTip('2026-10-26').id);
ok('不同天会轮换', kb.dailyTip('2026-10-26').id !== kb.dailyTip('2026-10-27').id);
ok('妙招都有出处', pool.every(e => !!e.src && !!e.tip));

/* ---------- 急救图解 ---------- */
const c = { ink: '#3C4A3A', accent: '#C0654F' };
const infant = firstaid.stepsFor('infant', c);
const child = firstaid.stepsFor('child', c);
eq('婴儿 4 步', infant.length, 4);
eq('儿童 4 步', child.length, 4);
ok('每步都有标题/说明/图', infant.concat(child).every(s => s.title && s.desc && s.icon.indexOf('data:image/svg+xml') === 0));
ok('婴儿警告提到禁止腹部冲击', firstaid.metaFor('infant').warning.indexOf('腹部冲击') >= 0, firstaid.metaFor('infant').warning);
ok('儿童警告提到就医', firstaid.metaFor('child').warning.indexOf('就医') >= 0, firstaid.metaFor('child').warning);
ok('有免责声明', firstaid.DISCLAIMER.indexOf('120') >= 0);


/* ---------- 急救动作大图 ---------- */
const artI = firstaid.illustrationFor('infant', c);
const artC = firstaid.illustrationFor('child', c);
ok('婴儿大图是本地图片', artI.icon.indexOf('/assets/firstaid/') === 0, artI.icon);
ok('婴儿图注提到前臂', /前臂/.test(artI.caption), artI.caption);
ok('儿童图注提到肚脐', /肚脐/.test(artC.caption), artC.caption);
ok('两张图不同', artI.icon !== artC.icon);

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);

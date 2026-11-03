// 补剂间隔 + 今日待办 自测（node 直接跑）
const supp = require('../utils/supp.js');
const todo = require('../utils/todo.js');
const vaccine = require('../utils/vaccine.js');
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

const TODAY = '2026-10-26';
const YESTERDAY = '2026-10-25';
const TWO_DAYS_AGO = '2026-10-24';

/* ---------- 迁移 ---------- */
const legacy = supp.migrate([{ id: 'a', name: '维生素D3', done: true }]);
eq('旧 done 迁移为今天吃过', legacy[0].lastDone, util.todayStr());
eq('旧数据默认每天', legacy[0].freq, 1);
eq('未初始化给默认 3 项', supp.migrate().length, 3);
 eq('显式空数组保持为空', supp.migrate([]).length, 0);
eq('默认项含 AD/D3/益生菌', supp.migrate().map(x => x.name), ['维生素AD', '维生素D3', '益生菌']);

/* ---------- 间隔判断 ---------- */
// 每天：昨天吃过，今天仍然到期
let l = supp.list([{ id: 'x', name: 'AD', freq: 1, lastDone: YESTERDAY }], TODAY);
eq('每天 · 昨天吃过今天仍到期', [l[0].due, l[0].doneToday], [true, false]);
// 隔天（freq 2）：昨天吃过，下次是明天 → 今天不到期
l = supp.list([{ id: 'x', name: 'AD', freq: 2, lastDone: YESTERDAY }], TODAY);
eq('隔天 · 昨天吃过今天不到期', [l[0].due, l[0].nextDate], [false, '2026-10-27']);
// 隔天：前天吃过，下次是今天 → 到期
l = supp.list([{ id: 'x', name: 'AD', freq: 2, lastDone: TWO_DAYS_AGO }], TODAY);
eq('隔天 · 前天吃过今天到期', [l[0].due, l[0].nextDate], [true, TODAY]);
// 每 3 天：今天刚吃过 → 不到期但 doneToday
l = supp.list([{ id: 'x', name: 'AD', freq: 3, lastDone: TODAY }], TODAY);
eq('今天吃过 · 不到期但已打卡', [l[0].due, l[0].doneToday], [false, true]);
// 从未吃过 → 到期
l = supp.list([{ id: 'x', name: '益生菌', freq: 1, lastDone: '' }], TODAY);
eq('从未吃过 → 到期', [l[0].due, l[0].doneToday], [true, false]);

/* ---------- 打卡 / 取消 ---------- */
let items = [{ id: 'x', name: 'AD', freq: 2, lastDone: TWO_DAYS_AGO }];
let after = supp.toggle(items, 'x', TODAY);
eq('打卡后 lastDone=今天', after[0].lastDone, TODAY);
after = supp.toggle(after, 'x', TODAY);
eq('再点取消打卡', after[0].lastDone, '');
ok('打卡不改变间隔', after[0].freq === 2, after[0].freq);

/* ---------- 增删改 ---------- */
items = supp.add([], '铁剂', 3);
eq('新增补剂', [items.length, items[0].name, items[0].freq], [1, '铁剂', 3]);
items = supp.setFreq(items, items[0].id, 7);
eq('改间隔为每周', items[0].freq, 7);
eq('每周文案', supp.freqOption(7).short, '每周');
items = supp.remove(items, items[0].id);
eq('删除补剂', items.length, 0);
eq('picker 选项 5 个', supp.pickerRange().length, 5);

/* ---------- 今日待办 ---------- */
const suppItems = [
  { id: 's1', name: '维生素AD', freq: 1, lastDone: YESTERDAY },     // 到期
  { id: 's2', name: '维生素D3', freq: 2, lastDone: TODAY },          // 今天已吃
  { id: 's3', name: '益生菌', freq: 7, lastDone: TWO_DAYS_AGO }      // 每周，未到期
];
const sched = vaccine.buildSchedule({
  birth: TODAY, scheme: 'free', custom: [], dates: {}, doneMap: {}, today: TODAY
});
const res = todo.build(suppItems, sched, TODAY);
eq('待办总数 = 2 补剂 + 2 疫苗', res.total, 4);
ok('疫苗排在最前', res.items.slice(0, 2).every(x => x.type === 'vac'), res.items.map(x => x.type));
ok('补剂 D3 已吃保留在列表', res.items.some(x => x.refId === 's2' && x.done === true));
ok('未到期的益生菌不出现', !res.items.some(x => x.refId === 's3'));
ok('疫苗项带「今天接种」', res.items.filter(x => x.type === 'vac').every(x => /今天接种/.test(x.sub)));
ok('补剂项带间隔文案', res.items.some(x => x.type === 'supp' && /每天/.test(x.sub)), res.items.filter(x => x.type === 'supp').map(x => x.sub));

const res2 = todo.build(suppItems, { items: [] }, TODAY);
eq('没有疫苗时只剩补剂', res2.total, 2);
const res3 = todo.build([], { items: [] }, TODAY);
eq('都没有时待办为空', [res3.total, res3.items.length], [0, 0]);


/* ---------- 间隔起始日期 ---------- */
const today = '2026-10-28';
const future = supp.decorate({ id: 'f1', name: 'D3', freq: 2, start: '2026-11-01' }, today);
ok('未到开始日期不算该吃', future.due === false, future);
eq('下一次日期=开始日期', future.nextDate, '2026-11-01');

const started = supp.decorate({ id: 'f2', name: 'D3', freq: 2, start: today }, today);
ok('今天开始、隔日→今天该吃', started.due === true, started);
ok('开始日期文案', started.startLabel === '今天起', started.startLabel);

const takenToday = supp.decorate({ id: 'f3', name: 'D3', freq: 2, start: '2026-10-26', lastDone: today }, today);
ok('今天吃过→今天不再要求', takenToday.due === false, takenToday);
eq('下次=今天+2天', takenToday.nextDate, '2026-10-30');

const missed = supp.decorate({ id: 'f4', name: 'D3', freq: 2, start: '2026-10-26' }, today);
ok('错过周期起点仍算该吃', missed.due === true, missed);

let startItems = supp.migrate([{ id: 'a', name: 'AD', freq: 1, start: '2026-10-20' }]);
startItems = supp.setFreq(startItems, 'a', 2);
eq('改间隔后开始日期变今天', startItems[0].start, today);
startItems = supp.setFreq(startItems, 'a', 2, '2026-10-25');
eq('同间隔可单独改开始日期', startItems[0].start, '2026-10-25');

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);

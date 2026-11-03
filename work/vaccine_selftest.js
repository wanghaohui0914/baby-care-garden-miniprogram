// 疫苗方案引擎自测：目录 / 三套方案统计 / 排期 / 日期覆盖 / 今天到期 / 旧数据迁移 / 自定义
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

/* ---------- 月份日期 ---------- */
eq('出生当天', vaccine.monthDate('2026-08-14', 0), '2026-08-14');
eq('加 1 个月', vaccine.monthDate('2026-08-14', 1), '2026-09-14');
eq('加 6 个月', vaccine.monthDate('2026-08-14', 6), '2027-02-14');
eq('31 号顺延', vaccine.monthDate('2026-01-31', 1), '2026-02-28');
eq('闰年 2 月', vaccine.monthDate('2024-01-31', 1), '2024-02-29');
eq('4 岁', vaccine.monthDate('2026-08-14', 48), '2030-08-14');

/* ---------- 旧数据迁移 ---------- */
const migrated = vaccine.migrateDone({ v1: '2026-08-14', v6: '2026-11-14', 'hepb-2': '2026-09-20' });
eq('迁移 v1', migrated['hepb-1'], '2026-08-14');
eq('迁移 v6', migrated['penta-1'], '2026-11-14');
ok('新 key 保留', migrated['hepb-2'] === '2026-09-20');

/* ---------- 三套方案统计 ---------- */
const sums = vaccine.schemeSummaries('2026-08-14');
const byId = {};
sums.forEach(s => { byId[s.id] = s; });

eq('免费方案 剂次', byId.free.doses, 22);
eq('免费方案 注射/口服', [byId.free.injects, byId.free.orals], [20, 2]);
eq('免费方案 全靠免费', [byId.free.free, byId.free.paid], [22, 0]);
eq('免费方案 防病种', byId.free.diseases, 12);

eq('少打针 剂次', byId.few.doses, 19);
eq('少打针 注射/口服', [byId.few.injects, byId.few.orals], [18, 1]);
eq('少打针 自费剂次', byId.few.paid, 4);
eq('少打针 防病种（多 Hib）', byId.few.diseases, 13);
ok('少打针 比免费少 2 针', byId.few.injects < byId.free.injects, [byId.few.injects, byId.free.injects]);

eq('全覆盖 剂次', byId.max.doses, 43);
eq('全覆盖 注射/口服', [byId.max.injects, byId.max.orals], [36, 7]);
eq('全覆盖 防病种最多', byId.max.diseases, 18);
ok('全覆盖 自费剂次最多', byId.max.paid > byId.few.paid, [byId.max.paid, byId.few.paid]);
ok('三套方案自费递增', byId.free.paid < byId.few.paid && byId.few.paid < byId.max.paid);

/* ---------- 排期 ---------- */
const sched = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'free', custom: [], dates: {}, doneMap: {}, today: '2026-10-26'
});
const first = sched.items[0];
eq('第一剂是乙肝', [first.name, first.dueDate], ['乙肝疫苗', '2026-08-14']);
ok('按日期排序', sched.items.every((x, i, arr) => i === 0 || arr[i - 1].dueDate <= x.dueDate));
eq('全部未完成', sched.stats.done, 0);
ok('有已过期项', sched.items.some(x => x.overdue), sched.items.filter(x => x.overdue).length);
ok('含今天标记项', sched.items.every(x => typeof x.isToday === 'boolean'));

// 日期覆盖
const sched2 = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'free', custom: [],
  dates: { 'hepb-1': '2026-10-01' }, doneMap: {}, today: '2026-10-26'
});
const hepb1 = sched2.items.filter(x => x.key === 'hepb-1')[0];
eq('计划日期覆盖', hepb1.dueDate, '2026-10-01');

// 已完成不进待接种
const sched3 = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'free', custom: [],
  dates: {}, doneMap: { 'hepb-1': '2026-08-15' }, today: '2026-10-26'
});
const h1 = sched3.items.filter(x => x.key === 'hepb-1')[0];
eq('完成状态', [h1.done, h1.doneDate, h1.isToday], [true, '2026-08-15', false]);

/* ---------- 今天该打 ---------- */
const today = util.todayStr();
const sched4 = vaccine.buildSchedule({
  birth: today, scheme: 'free', custom: [], dates: {}, doneMap: {}, today: today
});
const due = vaccine.dueToday(sched4, today);
ok('出生当天有 2 剂到期', due.length === 2, due.map(x => x.name));
ok('到期项未完成', due.every(x => !x.done));
const sched5 = vaccine.buildSchedule({
  birth: today, scheme: 'free', custom: [], dates: {}, doneMap: { 'hepb-1': today }, today: today
});
eq('完成的当天不算到期', vaccine.dueToday(sched5, today).length, 1);

/* ---------- 下一针 ---------- */
const nd = vaccine.nextDose(sched5);
ok('下一针存在且未完成', !!nd && !nd.done, nd && nd.name);

/* ---------- 自定义 ---------- */
const customSched = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'custom', custom: ['pcv13', 'var'], dates: {}, doneMap: {}, today: '2026-10-26'
});
eq('自定义 2 种 = 6 剂', customSched.stats.doses, 6);
ok('自定义包含 13 价', customSched.items.some(x => x.name.indexOf('13 价') >= 0));
ok('自定义包含水痘', customSched.items.some(x => x.name.indexOf('水痘') >= 0));
eq('自定义自费计数', customSched.stats.paid, 6);

const cat = vaccine.customCatalog(['pcv13']);
eq('目录条目数', cat.length, vaccine.CATALOG.length);
ok('目录标记已选', cat.filter(x => x.id === 'pcv13')[0].checked === true);
ok('目录其余未选', cat.filter(x => x.id !== 'pcv13').every(x => x.checked === false));
ok('目录含免费与自费', cat.some(x => x.free) && cat.some(x => !x.free));

/* ---------- 空方案 ---------- */
const empty = vaccine.buildSchedule({ birth: '2026-08-14', scheme: 'custom', custom: [], dates: {}, doneMap: {}, today: today });
eq('空自定义无条目', empty.items.length, 0);
eq('空自定义统计为 0', empty.stats.doses, 0);

/* ---------- 接种后注意事项 ---------- */
const careD = vaccine.aftercareFor('dtap', '第 1 剂');
ok('百白破发热较常见', careD.level === 2 && /常见/.test(careD.fever), careD.fever);
ok('注意事项含 24 小时不沾水', careD.items.some(t => t.indexOf('24 小时') >= 0), careD.items.length);
ok('注意事项含留观', careD.items.some(t => t.indexOf('留观') >= 0));
ok('百白破有局部硬结提示', careD.items.some(t => t.indexOf('硬结') >= 0));
ok('就医红线 3 条', careD.redFlags.length === 3);
ok('免责声明提到门诊', /接种门诊/.test(careD.disclaimer));
ok('疫苗名与剂次带入', careD.vaccine === '百白破疫苗' && careD.dose === '第 1 剂', [careD.vaccine, careD.dose]);

const careB = vaccine.aftercareFor('bcg');
ok('卡介苗提到卡疤', careB.items.some(t => t.indexOf('卡疤') >= 0), careB.items);
ok('卡介苗发热少见', careB.level === 0);

const careM = vaccine.aftercareFor('mmr');
ok('麻腮风提到 5-12 天', careM.items.some(t => t.indexOf('5-12') >= 0));
ok('麻腮风发热较常见', careM.level === 2);

const careR = vaccine.aftercareFor('rv');
ok('轮状提到前后 30 分钟', careR.items.some(t => t.indexOf('30 分钟') >= 0 || t.indexOf('前后') >= 0), careR.items);

const careUnknown = vaccine.aftercareFor('not-exist', '');
ok('未知疫苗走通用条目', careUnknown.items.length >= 3 && careUnknown.vaccine === '疫苗', careUnknown.items.length);
ok('每支疫苗都有注意事项', vaccine.CATALOG.every(p => vaccine.aftercareFor(p.id).items.length >= 3));


/* ---------- 任何方案都能追加疫苗 ---------- */
const freePlus = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'free', custom: ['var', 'ev71'],
  dates: {}, doneMap: {}, today: '2026-10-26'
});
eq('免费方案 + 水痘 + 手足口 = 26 剂', freePlus.stats.doses, 26);
ok('追加后包含水痘与 EV71', freePlus.items.some(x => x.name.indexOf('水痘') >= 0) && freePlus.items.some(x => x.name.indexOf('EV71') >= 0));
eq('追加后自费 4 剂', freePlus.stats.paid, 4);

const fewPlus = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'few', custom: ['pcv13'],
  dates: {}, doneMap: {}, today: '2026-10-26'
});
eq('少打针 + 13 价 = 23 剂', fewPlus.stats.doses, 23);

const customOnly = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'custom', custom: ['var'],
  dates: {}, doneMap: {}, today: '2026-10-26'
});
eq('自定义只算自选 = 2 剂', customOnly.stats.doses, 2);

const emptyBase = vaccine.buildSchedule({
  birth: '2026-08-14', scheme: 'custom', custom: [],
  dates: {}, doneMap: {}, today: '2026-10-26'
});
eq('自定义未选时为空', emptyBase.stats.doses, 0);


/* ---------- 方案内疫苗不再出现在追加列表 ---------- */
const freeBase = vaccine.schemeProductIds('free');
eq('免费方案包含 10 种产品', freeBase.length, 10);
ok('免费方案不含水痘', freeBase.indexOf('var') < 0);
eq('追加列表隐藏免费方案已有（剩 13 种）', vaccine.customCatalog([], freeBase).length, 13);
eq('自定义方案不隐藏（23 种）', vaccine.customCatalog([], vaccine.schemeProductIds('custom')).length, 23);


/* ---------- 剂次间隔 & 推迟顺延 ---------- */
const util2 = require('../utils/util.js');
const BIRTH = '2026-08-14';

// 乙肝：第2剂推迟 → 第3剂从实际接种日 +60 天
const hepB = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: [], dates: {},
  doneMap: { 'hepb-1': BIRTH, 'hepb-2': '2027-01-15' }, today: '2027-01-16'
});
const hep3 = hepB.items.filter(x => x.key === 'hepb-3')[0];
eq('乙肝第3剂 = 第2剂实际日 +60 天', hep3.dueDate, '2027-03-16');

// 百白破：第3剂推迟 → 第4剂 = 第3剂 +183 天（≥6 个月）
const dtap = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: [], dates: {},
  doneMap: { 'dtap-1': '2026-11-20', 'dtap-2': '2026-12-20', 'dtap-3': '2027-09-01' }, today: '2027-09-02'
});
const dtap4 = dtap.items.filter(x => x.key === 'dtap-4')[0];
eq('百白破第4剂 = 第3剂实际日 +183 天', dtap4.dueDate, '2028-03-02');

// 麻腮风：第1剂推迟到很晚 → 第2剂既满足 ≥28 天，也不早于 18 月龄
const mmr = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: [], dates: {},
  doneMap: { 'mmr-1': '2028-01-20' }, today: '2028-01-21'
});
const mmr2 = mmr.items.filter(x => x.key === 'mmr-2')[0];
eq('麻腮风第2剂 = 第1剂 +28 天', mmr2.dueDate, '2028-02-17');

// A 群流脑：两剂间隔 ≥3 个月
const menA = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: [], dates: {},
  doneMap: { 'mpsv-a-1': '2027-03-01' }, today: '2027-03-02'
});
const menA2 = menA.items.filter(x => x.key === 'mpsv-a-2')[0];
eq('A群流脑第2剂 = 第1剂 +90 天', menA2.dueDate, '2027-05-30');

// 未推迟时仍按年龄排（乙肝第3剂 = 6 月龄）
const base = vaccine.buildSchedule({ birth: BIRTH, scheme: 'free', custom: [], dates: {}, doneMap: {}, today: '2026-08-14' });
const baseHep3 = base.items.filter(x => x.key === 'hepb-3')[0];
eq('未推迟按 6 月龄', baseHep3.dueDate, '2027-02-14');

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);


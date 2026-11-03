const motor = require('../utils/motor.js');
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok  ', n); else { fail++; console.log('FAIL', n, JSON.stringify(e)); } };
const eq = (n, g, w) => ok(n, JSON.stringify(g) === JSON.stringify(w), { got: g, want: w });

const list = motor.motorList('2026-08-14', {});
eq('两类里程碑', list.length, 2);
const items = [].concat(...list.map(c => c.items));
eq('共 17 项', items.length, 17);
ok('每项都有怎么练', items.every(i => i.hasHow === true));

const c = { ink: '#3C4A3A', accent: '#E8B13A' };
let stepsOk = true, artOk = true, tipOk = true;
items.forEach(i => {
  const t = motor.trainingFor(i.key, c);
  if (!t) { artOk = false; return; }
  if (t.steps.length < 3) stepsOk = false;
  if (!t.art || t.art.indexOf('/assets/motor/') !== 0) artOk = false;
  if (!t.tip) tipOk = false;
});
ok('每项 3 条以上步骤', stepsOk);
ok('每项有示意图', artOk);
ok('每项有注意事项', tipOk);
ok('未知 key 返回 null', motor.trainingFor('zzz', c) === null);
ok('月龄计算', Math.abs(motor.motorAgeMonths('2026-08-14', '2026-10-26') - 2.39) < 0.1, motor.motorAgeMonths('2026-08-14', '2026-10-26'));

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);

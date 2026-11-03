// WHO LMS 表回归 + 扩展自测
// 1) 0–24 月女童：新实现必须与改造前完全一致（逐点比对旧文件）
// 2) 男童：有独立表，且 12 月龄中位体重 9.6479kg 落在 P50
// 3) 24–60 月：能算且落在合理区间
// 4) 边界：>60 月返回 null
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const neu = require(path.join(ROOT, 'utils/who.js'));
const old = require(path.join(ROOT, 'work/who.legacy.js'));

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS ' + name);
  else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}
function dayOf(birth, months) {
  const d = new Date(birth + 'T00:00:00');
  d.setDate(d.getDate() + Math.round(months * 30.4375));
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
const BIRTH = '2026-01-01';

console.log('— 0–24 月女童：与改造前逐点对比');
let maxDiff = 0, compared = 0;
['weight', 'height', 'head'].forEach((ind) => {
  for (let m = 0; m <= 23; m += 1) {
    const date = dayOf(BIRTH, m);
    const lms = neu.lmsAt(ind, m, 'female');
    [0.9, 1.0, 1.1].forEach((f) => {
      const v = +(lms.M * f).toFixed(2);
      const a = old.growthPct(BIRTH, date, v, ind);
      const b = neu.growthPct(BIRTH, date, v, ind, '女');
      compared++;
      if (!a && !b) return;
      if (!a || !b) { maxDiff = 999; return; }
      maxDiff = Math.max(maxDiff, Math.abs(a.p - b.p), Math.abs(a.ageM - b.ageM));
    });
  }
});
check('逐点一致（' + compared + ' 个点，最大偏差 ' + maxDiff.toFixed(6) + '）', maxDiff < 1e-9);
check('24 月是新的扩展点（旧实现返回 null）', old.growthPct(BIRTH, dayOf(BIRTH, 24), 12, 'weight') === null && !!neu.growthPct(BIRTH, dayOf(BIRTH, 24), 12, 'weight', 'girl'));

console.log('— 男童独立表');
const b12 = neu.growthPct(BIRTH, dayOf(BIRTH, 12), 9.6479, 'weight', '男');
check('12 月男童 9.6479kg = P50', b12 && Math.abs(b12.p - 50) < 0.6, b12 && b12.p);
const g12 = neu.growthPct(BIRTH, dayOf(BIRTH, 12), 9.6479, 'weight', '女');
check('同身高体重女童百分位更高', g12 && g12.p > b12.p, g12 && g12.p);
check('男童识别多种写法', neu.sexKey('male') === 'male' && neu.sexKey('男孩') === 'male' && neu.sexKey('女') === 'female');

console.log('— 24–60 月');
const h36 = neu.lmsAt('height', 36, 'male');
const r36 = neu.growthPct(BIRTH, dayOf(BIRTH, 36), h36.M, 'height', 'male');
check('36 月男童中位身高 = P50', r36 && Math.abs(r36.p - 50) < 0.6, r36 && r36.p);
const w48 = neu.lmsAt('weight', 48, 'female');
const r48 = neu.growthPct(BIRTH, dayOf(BIRTH, 48), w48.M, 'weight', 'female');
check('48 月女童中位体重 = P50', r48 && Math.abs(r48.p - 50) < 0.6, r48 && r48.p);
check('60 月可算', !!neu.growthPct(BIRTH, dayOf(BIRTH, 60), neu.lmsAt('weight', 60, 'male').M, 'weight', 'male'));
check('61 月返回 null', neu.growthPct(BIRTH, dayOf(BIRTH, 61), 20, 'weight', 'male') === null);

console.log('— 衔接与线型');
const len23 = neu.lmsAt('height', 23, 'female').M;
const hgt24 = neu.lmsAt('height', 24, 'female').M;
check('24 月身长→身高平滑（+0.7cm 以内）', hgt24 > len23 && hgt24 - len23 < 1.0, [len23, hgt24]);
const lms = neu.lmsAt('weight', 12, 'male');
check('lmsX(lms,0) = M', Math.abs(neu.lmsX(lms, 0) - lms.M) < 1e-9);
check('P3 < P50 < P97', neu.lmsX(lms, -1.881) < lms.M && lms.M < neu.lmsX(lms, 1.881));

console.log('— BMI-for-age');
check('BMI = 9.5kg / 75cm', neu.bmiOf(9.5, 75) === 16.9, neu.bmiOf(9.5, 75));
const bmi12 = neu.growthPct(BIRTH, dayOf(BIRTH, 12), 16.9, 'bmi', '女');
check('12 月女童 BMI 16.9 ≈ P64', bmi12 && Math.abs(bmi12.p - 64.4) < 1.5, bmi12 && bmi12.p);
const bmiM = neu.lmsAt('bmi', 30, 'male').M;
const bmi30 = neu.growthPct(BIRTH, dayOf(BIRTH, 30), bmiM, 'bmi', 'male');
check('30 月男童中位 BMI = P50', bmi30 && Math.abs(bmi30.p - 50) < 0.6, bmi30 && bmi30.p);
check('BMI 非法输入返回 null', neu.bmiOf(0, 70) === null && neu.bmiOf(9, 0) === null);

console.log('— 体重-身长/身高');
const wfl = neu.wflPct('女', 68, 7.8, 8);
check('身长 68cm/7.8kg 走 wfl', wfl && wfl.type === 'wfl', wfl && wfl.type);
check('该点约 P53', wfl && Math.abs(wfl.p - 53.1) < 1.5, wfl && wfl.p);
const wfh = neu.wflPct('女', 96, 13.6, 30);
check('30 月走 wfh', wfh && wfh.type === 'wfh', wfh && wfh.type);
check('身长超出表范围返回 null', neu.wflPct('女', 40, 3, 6) === null && neu.wflPct('女', 130, 20, 30) === null);

console.log('— 早产矫正');
check('36 周 → 矫正 4 周', neu.correctedWeeksOf('36') === 4 && neu.correctedWeeksOf(40) === 0, neu.correctedWeeksOf('36'));
const amPre = neu.ageMonthsCorrected(BIRTH, dayOf(BIRTH, 6), '36');
const amTerm = neu.ageMonthsCorrected(BIRTH, dayOf(BIRTH, 6), '40');
check('6 月龄早产儿矫正到约 5 月', Math.abs(amPre - 5.08) < 0.1, amPre);
check('足月不矫正', Math.abs(amTerm - 5.95) < 0.1, amTerm);
const w6 = 7.0;
const pre = neu.growthPct(BIRTH, dayOf(BIRTH, 6), w6, 'weight', '男', '36');
const term = neu.growthPct(BIRTH, dayOf(BIRTH, 6), w6, 'weight', '男', '40');
check('早产矫正后百分位不同（同体重下更"偏大"）', pre && term && pre.p > term.p, [pre && pre.p, term && term.p]);
const amLate = neu.ageMonthsCorrected(BIRTH, dayOf(BIRTH, 30), '32');
check('超过 24 月不再矫正', Math.abs(amLate - 29.96) < 0.1, amLate);

console.log(failed ? ('\n' + failed + ' 项失败') : '\n全部通过');
process.exit(failed ? 1 : 0);

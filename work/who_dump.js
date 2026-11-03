// 导出 JS 侧计算结果，供 python 侧对比（服务端/客户端一致性）
const path = require('path');
const fs = require('fs');
const who = require(path.join(__dirname, '..', 'utils/who.js'));

const out = { lms: [], pct: [], wfl: [] };
const INDS = ['weight', 'height', 'head', 'bmi'];

['female', 'male'].forEach((sex) => {
  INDS.forEach((ind) => {
    for (let m = 0; m <= 60; m += 1) {
      const l = who.lmsAt(ind, m, sex);
      out.lms.push([sex, ind, m, +l.L.toFixed(9), +l.M.toFixed(9), +l.S.toFixed(9)]);
    }
  });
});

const BIRTH = '2026-01-01';
function dateAt(months) {
  const d = new Date(BIRTH + 'T00:00:00');
  d.setDate(d.getDate() + Math.round(months * 30.4375));
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

['female', 'male'].forEach((sex) => {
  INDS.forEach((ind) => {
    for (let m = 0; m <= 60; m += 1) {
      const M = who.lmsAt(ind, m, sex).M;
      [0.85, 1.0, 1.15].forEach((f) => {
        const v = +(M * f).toFixed(2);
        const r = who.growthPct(BIRTH, dateAt(m), v, ind, sex);
        out.pct.push([sex, ind, m, f, r ? +r.p.toFixed(6) : null, v]);
      });
    }
  });
});

['female', 'male'].forEach((sex) => {
  for (let i = 0; i <= 130; i += 1) {
    const h = +(45 + i * 0.5).toFixed(1);
    const lms = who.WHO_LMS[sex].wfl[i];
    [0.9, 1.0, 1.1].forEach((f) => {
      const w = +(lms[2] * f).toFixed(2);
      const r = who.wflPct(sex, h, w, 12);
      out.wfl.push([sex, 'wfl', h, w, r ? +r.p.toFixed(6) : null]);
    });
  }
  for (let i = 0; i <= 110; i += 1) {
    const h = +(65 + i * 0.5).toFixed(1);
    const lms = who.WHO_LMS[sex].wfh[i];
    [0.9, 1.0, 1.1].forEach((f) => {
      const w = +(lms[2] * f).toFixed(2);
      const r = who.wflPct(sex, h, w, 30);
      out.wfl.push([sex, 'wfh', h, w, r ? +r.p.toFixed(6) : null]);
    });
  }
});

fs.writeFileSync(path.join(__dirname, 'who_js_dump.json'), JSON.stringify(out));
console.log('lms', out.lms.length, 'pct', out.pct.length, 'wfl', out.wfl.length);

// WHO 生长标准 LMS 计算（女童 0–24 月龄，逐月）
// 数据与算法从 H5 设计稿精确移植

var WHO_LMS = {
  weight: [
    [0.3809,3.2322,0.14171],[0.1714,4.1873,0.13724],[0.0962,5.1282,0.13],[0.0402,5.8458,0.12619],[-0.005,6.4237,0.12402],[-0.043,6.8985,0.12274],[-0.0756,7.297,0.12204],[-0.1039,7.6422,0.12178],[-0.1288,7.9487,0.12181],[-0.1507,8.2254,0.12199],[-0.17,8.48,0.12223],[-0.1872,8.7192,0.12247],[-0.2024,8.9481,0.12268],[-0.2158,9.1699,0.12283],[-0.2278,9.387,0.12294],[-0.2384,9.6008,0.12299],[-0.2478,9.8124,0.12303],[-0.2562,10.0226,0.12306],[-0.2637,10.2315,0.12309],[-0.2703,10.4393,0.12315],[-0.2762,10.6464,0.12323],[-0.2815,10.8534,0.12335],[-0.2862,11.0608,0.1235],[-0.2903,11.2688,0.12369],[-0.2941,11.4775,0.1239]
  ],
  height: [
    [49.1477,0.0379],[53.6872,0.0364],[57.0673,0.03568],[59.8029,0.0352],[62.0899,0.03486],[64.0301,0.03463],[65.7311,0.03448],[67.2873,0.03441],[68.7498,0.0344],[70.1435,0.03444],[71.4818,0.03452],[72.771,0.03464],[74.015,0.03479],[75.2176,0.03496],[76.3817,0.03514],[77.5099,0.03534],[78.6055,0.03555],[79.671,0.03576],[80.7079,0.03598],[81.7182,0.0362],[82.7036,0.03643],[83.6654,0.03666],[84.604,0.03688],[85.5202,0.03711],[86.4153,0.03734]
  ],
  head: [
    [33.8787,0.03496],[36.5463,0.0321],[38.2521,0.03168],[39.5328,0.0314],[40.5817,0.03119],[41.459,0.03102],[42.1995,0.03087],[42.829,0.03075],[43.3671,0.03063],[43.83,0.03053],[44.2319,0.03044],[44.5844,0.03035],[44.8965,0.03027],[45.1752,0.03019],[45.4265,0.03012],[45.6551,0.03006],[45.865,0.02999],[46.0598,0.02993],[46.2424,0.02987],[46.4152,0.02982],[46.5801,0.02977],[46.7384,0.02972],[46.8913,0.02967],[47.0391,0.02962],[47.1822,0.02957]
  ]
};
var WHO_L_ONE = 1;
var PCT_Z = [{p:97,z:1.881},{p:85,z:1.036},{p:50,z:0},{p:15,z:-1.036},{p:3,z:-1.881}];

// 出生日期 + 测量日期 → 月龄（月 = 30.4375 天）
function ageMonths(birth, dateStr){
  if (!birth || !dateStr) return null;
  var da = new Date(birth + 'T00:00:00');
  var db = new Date(dateStr + 'T00:00:00');
  var d = Math.round((db - da) / 86400000);
  if (isNaN(d)) return null;
  return d / 30.4375;
}

// 月龄 → 插值后的 L/M/S
function lmsAt(ind, ageM){
  var rows = WHO_LMS[ind];
  if (!rows || ageM == null || !isFinite(ageM)) return null;
  var a = ageM < 0 ? 0 : (ageM > 24 ? 24 : ageM);
  var i = Math.floor(a);
  if (i > 23) i = 23;
  var f = a - i;
  var r0 = rows[i], r1 = rows[i + 1] || r0;
  var p0 = (r0.length === 3) ? {L:r0[0],M:r0[1],S:r0[2]} : {L:WHO_L_ONE,M:r0[0],S:r0[1]};
  var p1 = (r1.length === 3) ? {L:r1[0],M:r1[1],S:r1[2]} : {L:WHO_L_ONE,M:r1[0],S:r1[1]};
  return {L:p0.L+(p1.L-p0.L)*f, M:p0.M+(p1.M-p0.M)*f, S:p0.S+(p1.S-p0.S)*f};
}

function zScore(x, L, M, S){
  if (!isFinite(x) || !isFinite(M) || !isFinite(S) || M <= 0 || S <= 0 || x <= 0) return null;
  if (Math.abs(L) < 1e-7) return Math.log(x / M) / S;
  return (Math.pow(x / M, L) - 1) / (L * S);
}

function normCdf(z){
  if (z == null || !isFinite(z)) return null;
  var neg = z < 0;
  if (neg) z = -z;
  var x = z / Math.SQRT2;
  var t = 1 / (1 + 0.3275911 * x);
  var erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  var c = 0.5 * (1 + erf);
  return neg ? 1 - c : c;
}

function pctOf(z){ var c = normCdf(z); return c == null ? null : c * 100; }

function pctLabel(p){
  if (p == null || !isFinite(p)) return null;
  if (p > 99) return '>P99';
  if (p < 1) return '<P1';
  return 'P' + Math.round(p);
}

function pctBand(p){
  if (p == null || !isFinite(p)) return null;
  if (p < 3) return '偏小';
  if (p < 15) return '偏低';
  if (p <= 85) return '正常';
  if (p <= 97) return '偏高';
  return '偏大';
}

function lmsX(lms, z){
  if (Math.abs(lms.L) < 1e-7) return lms.M * Math.exp(lms.S * z);
  return lms.M * Math.pow(1 + lms.L * lms.S * z, 1 / lms.L);
}

// 综合入口：给定测量日期、数值、指标 → {z, p, band, ageM}
function growthPct(birth, dateStr, v, ind){
  if (v == null || !isFinite(v) || v <= 0) return null;
  var am = ageMonths(birth, dateStr);
  if (am == null || am > 24) return null;
  var lms = lmsAt(ind, am);
  if (!lms) return null;
  var z = zScore(v, lms.L, lms.M, lms.S);
  if (z == null) return null;
  var p = pctOf(z);
  if (p == null) return null;
  return { z: z, p: p, band: pctBand(p), ageM: am };
}

module.exports = {
  WHO_LMS: WHO_LMS,
  PCT_Z: PCT_Z,
  ageMonths: ageMonths,
  lmsAt: lmsAt,
  zScore: zScore,
  normCdf: normCdf,
  pctOf: pctOf,
  pctLabel: pctLabel,
  pctBand: pctBand,
  lmsX: lmsX,
  growthPct: growthPct
};

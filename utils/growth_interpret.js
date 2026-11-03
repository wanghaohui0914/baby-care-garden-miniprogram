// 生长曲线解读引擎：基于 WHO 儿童生长标准，把百分位数据转成家长可读的解读文字
// 仅提供辅助参考，不构成医疗建议（见 disclaimer）

var who = require('./who');
var util = require('./util');

var LABELS = { weight: '体重', height: '身高', head: '头围', bmi: 'BMI' };
var UNITS = { weight: 'kg', height: 'cm', head: 'cm', bmi: 'kg/m²' };

// 参考文献（真实权威来源，仅作标注）
var REFS = [
  'WHO Multicentre Growth Reference Study Group. WHO Child Growth Standards: Methods and development. Geneva: World Health Organization, 2006.',
  '王卫平, 孙锟, 常立文 主编. 儿科学（第9版）. 北京: 人民卫生出版社, 2018.',
  '国家卫生健康委员会. 0～6岁儿童健康管理服务规范.'
];

var DISCLAIMER = '本解读由程序依据 WHO 儿童生长标准自动生成，仅供家长日常记录与辅助参考，不构成医疗诊断或治疗建议。每个宝宝生长发育存在个体差异，如对生长情况有疑虑，请及时咨询儿科或儿童保健医生。';

// 单个指标的分档解读文字
function describe(k, r, v) {
  var name = LABELS[k];
  var unit = UNITS[k];
  var pct = Math.min(99, Math.round(r.p));
  var lead = name + ' ' + v + unit + '，处于同月龄第 ' + pct + ' 百分位（' + r.band + '）。';
  if (r.p < 3) {
    return lead + '明显低于同月龄绝大多数宝宝，可能提示喂养不足或生长迟缓，建议关注喂养量与营养摄入，并及时咨询儿童保健医生评估。';
  }
  if (r.p < 15) {
    return lead + '属偏低水平，建议适当增加喂养频率、保证营养摄入，2～4 周后复测，观察生长趋势是否回升。';
  }
  if (r.p <= 85) {
    return lead + '处于正常范围，生长状态良好，继续保持当前喂养与作息即可。';
  }
  if (r.p <= 97) {
    return lead + '属偏高水平，可能与遗传或喂养量偏大有关，建议避免过度喂养，定期监测生长曲线。';
  }
  var extra = (k === 'head') ? '头围明显偏大建议定期监测，必要时请医生评估' : '建议定期监测生长趋势';
  return lead + '明显高于同月龄宝宝，多与遗传因素相关，' + extra + '。';
}

// 趋势：最近两次测量的百分位变化
function trendOf(baby, meta, k) {
  var pts = meta.pts;
  if (!pts || pts.length < 2) return null;
  var prev = pts[pts.length - 2], last = pts[pts.length - 1];
  var r1 = who.growthPct(baby.birth, util.addDays(baby.birth, prev[0]), prev[1], k, baby.gender, baby.gestWeeks);
  var r2 = who.growthPct(baby.birth, util.addDays(baby.birth, last[0]), last[1], k, baby.gender, baby.gestWeeks);
  if (!r1 || !r2) return null;
  var d = r2.p - r1.p;
  if (Math.abs(d) < 10) return '生长曲线沿自身百分位轨道平稳上升，趋势正常。';
  if (d < 0) return '百分位较上次下降约 ' + Math.round(Math.abs(d)) + ' 个百分点，生长速度有所放缓，建议关注喂养并定期复测。';
  return '百分位较上次上升约 ' + Math.round(d) + ' 个百分点，可能存在追赶性生长，建议继续定期监测。';
}

// 三指标综合判断
function summarize(items) {
  var bands = items.map(function (i) { return i.band; });
  var allNormal = bands.every(function (b) { return b === '正常'; });
  var anyLow = bands.some(function (b) { return b === '偏小' || b === '偏低'; });
  var anyHigh = bands.some(function (b) { return b === '偏高' || b === '偏大'; });
  if (allNormal) return '体重、身高、头围三项指标均处于同月龄正常范围，生长发育整体协调，继续保持即可。';
  if (anyLow && !anyHigh) return '存在偏低指标，整体生长趋势偏缓，建议加强营养与喂养，定期监测生长曲线。';
  if (anyHigh && !anyLow) return '多项指标偏高，整体体格偏大，可能与遗传或喂养量相关，建议避免过度喂养并定期监测。';
  return '各项指标高低不一，建议结合生长趋势综合观察，必要时咨询儿童保健医生。';
}

// 喂养/监测建议
function buildAdvice(items) {
  var adv = ['按需喂养、保证奶量充足，坚持记录喂养与睡眠。'];
  if (items.some(function (i) { return i.pct < 15; })) {
    adv.push('偏低指标建议适当增加喂养频率或奶量，2～4 周后复测。');
  }
  if (items.some(function (i) { return i.pct > 85; })) {
    adv.push('偏高指标建议避免过度喂养，持续观察体重增长曲线。');
  }
  if (items.some(function (i) { return i.key === 'head' && i.pct > 97; })) {
    adv.push('头围明显偏大，建议咨询医生评估，排除特殊情况。');
  }
  adv.push('建议每 1～3 个月测量一次，长期观察生长趋势比单次测量更有意义。');
  return adv;
}

// 体重-身长/身高：同一天有体重和身长时给一条「匀称度」解读
function wflItem(baby, growth) {
  var wPts = (growth.weight && growth.weight.pts) || [];
  var hMap = {};
  ((growth.height && growth.height.pts) || []).forEach(function (p) {
    if (p && p.length >= 2 && p[1] > 0) hMap[p[0]] = p[1];
  });
  var best = null;
  wPts.forEach(function (p) {
    if (p && p.length >= 2 && hMap[p[0]]) best = { day: p[0], w: p[1], h: hMap[p[0]] };
  });
  if (!best) return null;
  var dateStr = util.addDays(baby.birth, best.day);
  var am = who.ageMonthsCorrected(baby.birth, dateStr, baby.gestWeeks);
  var r = who.wflPct(baby.gender, best.h, best.w, am);
  if (!r) return null;
  var isH = r.type === 'wfh';
  var ref = (isH ? '身高 ' : '身长 ') + best.h + 'cm 时体重 ' + best.w + 'kg，处于同' +
    (isH ? '身高' : '身长') + '第 ' + Math.min(99, Math.round(r.p)) + ' 百分位（' + r.band + '）。';
  var text;
  if (r.p < 3) text = ref + '明显低于同身长/身高的参考范围，可能提示近期营养不足，建议尽快咨询儿保医生。';
  else if (r.p < 15) text = ref + '略低于同身长/身高的参考范围，建议关注近期进食量，2～4 周后复测。';
  else if (r.p <= 85) text = ref + '与同身长/身高的宝宝相比比例匀称，属正常范围。';
  else if (r.p <= 97) text = ref + '略高于同身长/身高的参考范围，注意避免过度喂养，观察体重增长速度。';
  else text = ref + '明显高于同身长/身高的参考范围，建议咨询医生评估喂养与遗传因素。';
  return {
    key: 'wfl',
    label: isH ? '体重-身高' : '体重-身长',
    value: best.w, unit: 'kg',
    pct: Math.round(r.p), band: r.band,
    text: text,
    trend: null
  };
}

// 主入口：baby + growth（store.getGrowth() 结构）→ 解读对象
function interpret(baby, growth) {
  var dims = ['weight', 'height', 'head'];
  if (growth.bmi && growth.bmi.pts && growth.bmi.pts.length) dims.push('bmi');
  var items = dims.map(function (k) {
    var meta = growth[k];
    if (!meta || !meta.pts || !meta.pts.length) return null;
    var last = meta.pts[meta.pts.length - 1];
    var dateStr = util.addDays(baby.birth, last[0]);
    var r = who.growthPct(baby.birth, dateStr, last[1], k, baby.gender, baby.gestWeeks);
    if (!r) return null;
    return {
      key: k, label: LABELS[k], value: last[1], unit: UNITS[k],
      pct: Math.round(r.p), band: r.band,
      text: describe(k, r, last[1]),
      trend: trendOf(baby, meta, k)
    };
  }).filter(Boolean);

  var extra = wflItem(baby, growth);
  if (extra) items.push(extra);

  if (!items.length) return null;

  return {
    items: items,
    summary: summarize(items),
    advice: buildAdvice(items),
    refs: REFS,
    disclaimer: DISCLAIMER
  };
}

module.exports = { interpret: interpret, DISCLAIMER: DISCLAIMER, REFS: REFS };

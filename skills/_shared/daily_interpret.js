// 每日小结解读引擎（基于权威文献，非 AI）
// 参考区间均标注来源，仅提供辅助参考，不构成医疗建议

var REFS = [
  '世界卫生组织(WHO). 婴幼儿喂养指南 —— 建议 6 个月内纯母乳喂养、按需哺乳.',
  '美国儿科学会(AAP). 婴儿喂养实践指南 —— 按月龄递减的喂养频率.',
  '香港卫生署家庭健康服务. 母乳喂哺·新生婴儿篇 —— 新生儿每天至少约 8 次、每日 6–8 片湿尿片提示奶量充足.',
  'Paruthi S, et al. Recommended amount of sleep for pediatric populations: A consensus statement of the American Academy of Sleep Medicine. J Clin Sleep Med. 2016.',
  '国家睡眠基金会(NSF). How much sleep do babies and kids need? —— 0–3 月龄 14–17 小时/天.'
];

var DISCLAIMER = '本解读依据权威机构发布的喂养/睡眠/尿量参考区间自动生成，仅供家长日常记录辅助参考，不构成医疗建议。宝宝存在个体差异，如对喂养或生长有疑虑，请咨询儿科或儿童保健医生。';

function monthLabel(m) {
  if (m < 1) return '新生儿';
  if (m < 3) return '1–3 月龄';
  if (m < 6) return '3–6 月龄';
  return '6 月龄以上';
}

// input: { ageDays, feedCount, sleepMinutes, diaperCount }
function interpret(input) {
  var ageDays = input.ageDays || 0;
  var month = ageDays / 30.44;
  var feed = input.feedCount || 0;
  var sleepMin = input.sleepMinutes || 0;
  var diaper = input.diaperCount || 0;

  // 参考区间（文献）
  var feedRange = month < 1 ? [8, 12] : (month < 3 ? [6, 8] : (month < 6 ? [5, 7] : [4, 5]));
  var sleepRange = month < 3 ? [14, 17] : [12, 16]; // 全天小时数

  var items = [];
  var flags = { feedLow: false, feedHigh: false, sleepLow: false, diaperLow: false };

  // —— 喂奶 ——
  if (feed === 0) {
    items.push('今日暂无喂奶记录，记得及时记录宝宝的每次喂养。');
  } else if (feed < feedRange[0]) {
    flags.feedLow = true;
    items.push('今日喂奶 ' + feed + ' 次，低于 ' + monthLabel(month) + '常见范围（' + feedRange[0] + '–' + feedRange[1] + ' 次）。可结合尿量、体重增长综合判断奶量是否充足，必要时适当增加喂养。');
  } else if (feed > feedRange[1]) {
    flags.feedHigh = true;
    items.push('今日喂奶 ' + feed + ' 次，高于常见范围（' + feedRange[0] + '–' + feedRange[1] + ' 次）。多为按需喂养的正常波动，也需留意是否「零食奶」（每次吃不久、频繁索食），尽量保证每次有效进食。');
  } else {
    items.push('今日喂奶 ' + feed + ' 次，处于 ' + monthLabel(month) + '常见范围（' + feedRange[0] + '–' + feedRange[1] + ' 次），喂养节律良好。');
  }

  // —— 睡眠 ——
  var sleepH = Math.round(sleepMin / 6) / 10; // 分钟 → 小时（保留 1 位）
  if (sleepMin <= 0) {
    items.push('今日暂无睡眠记录。');
  } else if (sleepH < sleepRange[0]) {
    flags.sleepLow = true;
    items.push('今日累计睡眠约 ' + sleepH + ' 小时，低于全天参考（' + sleepRange[0] + '–' + sleepRange[1] + ' 小时）。注意：今日累计可能未含昨天入睡延续到今天凌晨的时段，可结合夜间睡眠综合判断。');
  } else {
    items.push('今日累计睡眠约 ' + sleepH + ' 小时，处于/接近参考范围（' + sleepRange[0] + '–' + sleepRange[1] + ' 小时）。');
  }

  // —— 尿布 ——
  if (diaper === 0) {
    items.push('今日暂无尿布记录。');
  } else if (diaper < 4) {
    flags.diaperLow = true;
    items.push('今日换尿布 ' + diaper + ' 次，偏少。一般每天 6–8 片湿尿布提示奶量充足；若同时尿色深黄、连续数小时无尿，可能提示摄入不足，建议关注。');
  } else {
    items.push('今日换尿布 ' + diaper + ' 次。参考每天 6–8 片湿尿布为奶量充足，结合尿色（清黄为佳）综合判断。');
  }

  // —— 综合 ——
  var anyFlag = flags.feedLow || flags.feedHigh || flags.sleepLow || flags.diaperLow;
  var summary;
  if (!anyFlag) {
    summary = '今日喂养、睡眠、排泄记录整体正常，节律良好，继续保持即可。';
  } else {
    var parts = [];
    if (flags.feedLow || flags.diaperLow) parts.push('奶量/喂养可能偏少');
    if (flags.feedHigh) parts.push('喂养次数偏多');
    if (flags.sleepLow) parts.push('睡眠偏少');
    summary = '今日存在「' + parts.join('、') + '」的提示，建议结合宝宝精神状态、尿量、体重增长综合判断，必要时调整喂养与作息。';
  }

  // —— 建议 ——
  var advice = ['按需喂养，观察宝宝饥饿信号（觅食反射、吸吮动作），不必机械定时。'];
  if (flags.feedLow || flags.diaperLow) advice.push('若尿量偏少、尿色深黄或体重增长缓慢，提示奶量可能不足，建议适当增加喂养频率或每次奶量。');
  if (flags.feedHigh) advice.push('关注是否每次有效进食，避免「零食奶」；如每次吃得不久又频繁哭闹，可尝试延长单次有效吸吮。');
  if (flags.sleepLow) advice.push('营造安静、昏暗的睡眠环境，白天规律小睡，睡前避免过度兴奋；睡眠是否充足应结合宝宝清醒时的精神状态判断。');
  advice.push('若连续数日出现同一异常（如持续少尿、体重不增、精神差），请及时咨询儿科医生。');

  return { summary: summary, items: items, advice: advice, refs: REFS, disclaimer: DISCLAIMER };
}

module.exports = { interpret: interpret, REFS: REFS, DISCLAIMER: DISCLAIMER };

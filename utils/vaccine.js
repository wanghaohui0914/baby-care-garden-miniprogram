// 疫苗方案引擎：疫苗目录 + 三套推荐方案 + 自定义组合 + 排期计算
//
// 说明：排期依据《国家免疫规划疫苗儿童免疫程序及说明（2021 年版）》与常见自费疫苗说明书整理，
// 只用于「提前规划 + 提醒」，具体接种时间、剂次与费用以当地接种门诊为准。
//
// 剂次 key 是完成状态的唯一标识（存 bbg_vaccine），不要随意改名，否则历史记录会丢。
var util = require('./util');

/* ============================ 日期 ============================ */
function monthDate(birth, month) {
  if (!birth) return '';
  var d = new Date(birth + 'T00:00:00');
  if (!d.getTime()) return '';
  var y = d.getFullYear();
  var m = d.getMonth() + month;
  var day = d.getDate();
  var base = new Date(y, m, 1);
  var last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  var dd = new Date(base.getFullYear(), base.getMonth(), Math.min(day, last));
  return util.pad2(dd.getFullYear()) + '-' + util.pad2(dd.getMonth() + 1) + '-' + util.pad2(dd.getDate());
}

/* ============================ 剂次间隔 ============================ */
// 每个产品从第 2 剂起，与上一剂的最小间隔（天）。依据《国家免疫规划疫苗儿童免疫程序及说明（2021 年版）》
// 与常见疫苗说明书：乙肝第1-2剂≥28天、第2-3剂≥60天；百白破前3剂≥28天、第4剂与第3剂≥6个月；
// 脊灰各剂≥28天；A群流脑两剂≥3个月；乙脑减毒两剂≥12个月；麻腮风≥28天。
var GAPS = {
  hepb: [0, 28, 60],
  ipv: [0, 28, 28, 28],
  dtap: [0, 28, 28, 183],
  'mpsv-a': [0, 90],
  mmr: [0, 28],
  je: [0, 365],
  penta: [0, 28, 28, 183],
  pcv13: [0, 28, 28, 60],
  rv: [0, 28, 28],
  hib: [0, 28, 28, 183],
  var: [0, 90],
  ev71: [0, 28],
  'hepa-inact': [0, 180],
  'dt-hib': [0, 28, 28],
  'mpsv-acyw': [0, 28, 28, 365],
  'rv-single': [0, 180, 365],
  'je-inact': [0, 10, 365, 1460]
};

function gapFor(productId, idx) {
  var arr = GAPS[productId];
  if (arr && arr[idx] != null) return arr[idx];
  return idx > 0 ? 28 : 0;
}

/* ============================ 疫苗目录 ============================ */
function series(prefix, months, labels) {
  return months.map(function (m, i) {
    return {
      key: prefix + (i + 1),
      month: m,
      label: (labels && labels[i]) || ('第 ' + (i + 1) + ' 剂')
    };
  });
}

var CATALOG = [
  { id: 'hepb', name: '乙肝疫苗', free: true, diseases: ['乙型肝炎'],
    doses: series('hepb-', [0, 1, 6]) },
  { id: 'bcg', name: '卡介苗', free: true, diseases: ['结核病'],
    doses: [{ key: 'bcg-1', month: 0, label: '单剂' }] },
  { id: 'ipv', name: '脊灰疫苗', free: true, diseases: ['脊髓灰质炎'],
    doses: [
      { key: 'ipv-1', month: 2, label: '第 1 剂' },
      { key: 'ipv-2', month: 3, label: '第 2 剂' },
      { key: 'ipv-3', month: 4, label: '第 3 剂（口服）', oral: true },
      { key: 'ipv-4', month: 48, label: '第 4 剂（4 岁·口服）', oral: true }
    ] },
  { id: 'dtap', name: '百白破疫苗', free: true, diseases: ['百日咳', '白喉', '破伤风'],
    doses: series('dtap-', [2, 4, 6, 18], ['第 1 剂', '第 2 剂', '第 3 剂', '第 4 剂（加强）']) },
  { id: 'mpsv-a', name: 'A 群流脑多糖疫苗', free: true, diseases: ['流行性脑脊髓膜炎'],
    doses: series('mpsv-a-', [6, 9]) },
  { id: 'mmr', name: '麻腮风疫苗', free: true, diseases: ['麻疹', '流行性腮腺炎', '风疹'],
    doses: series('mmr-', [8, 18]) },
  { id: 'je', name: '乙脑减毒活疫苗', free: true, diseases: ['流行性乙型脑炎'],
    doses: series('je-', [8, 24]) },
  { id: 'hepa-live', name: '甲肝减毒活疫苗', free: true, diseases: ['甲型肝炎'],
    doses: [{ key: 'hepa-live-1', month: 18, label: '单剂' }] },
  { id: 'mpsv-ac', name: 'A+C 群流脑多糖疫苗', free: true, diseases: ['流行性脑脊髓膜炎'],
    doses: series('mpsv-ac-', [36, 72], ['第 1 剂（3 岁）', '第 2 剂（6 岁）']) },

  { id: 'dt', name: '白破疫苗', free: true, diseases: ['白喉', '破伤风'],
    doses: [{ key: 'dt-1', month: 72, label: '单剂（6 岁）' }] },

  { id: 'dt-hib', name: '四联疫苗（百白破+Hib）', free: false,
    diseases: ['百日咳', '白喉', '破伤风', 'Hib 感染'],
    doses: series('dt-hib-', [3, 4, 5], ['第 1 剂', '第 2 剂', '第 3 剂']) },
  { id: 'mpsv-acyw', name: 'ACYW135 流脑多糖结合疫苗', free: false,
    diseases: ['流行性脑脊髓膜炎'],
    doses: series('mpsv-acyw-', [4, 5, 6, 12], ['第 1 剂', '第 2 剂', '第 3 剂', '第 4 剂（1 岁）']) },
  { id: 'rv-single', name: '单价轮状病毒疫苗', free: false, oral: true,
    diseases: ['轮状病毒肠炎'],
    doses: series('rv-single-', [6, 15, 30], ['第 1 剂（口服）', '第 2 剂（口服）', '第 3 剂（口服）']) },
  { id: 'je-inact', name: '乙脑灭活疫苗', free: false,
    diseases: ['流行性乙型脑炎'],
    doses: [
      { key: 'je-inact-1', month: 8, label: '第 1 剂' },
      { key: 'je-inact-2', month: 8, label: '第 2 剂（间隔 7-10 天）' },
      { key: 'je-inact-3', month: 24, label: '第 3 剂（2 岁）' },
      { key: 'je-inact-4', month: 72, label: '第 4 剂（6 岁）' }
    ] },

  { id: 'penta', name: '五联疫苗（百白破+脊灰+Hib）', free: false,
    diseases: ['百日咳', '白喉', '破伤风', '脊髓灰质炎', 'Hib 感染'],
    doses: series('penta-', [2, 3, 4, 18], ['第 1 剂', '第 2 剂', '第 3 剂', '第 4 剂（加强）']) },
  { id: 'pcv13', name: '13 价肺炎结合疫苗', free: false,
    diseases: ['肺炎链球菌感染'],
    doses: series('pcv13-', [2, 4, 6, 12], ['第 1 剂', '第 2 剂', '第 3 剂', '第 4 剂（加强）']) },
  { id: 'rv', name: '轮状病毒疫苗', free: false, oral: true, diseases: ['轮状病毒肠炎'],
    doses: series('rv-', [2, 3, 4], ['第 1 剂（口服）', '第 2 剂（口服）', '第 3 剂（口服）']) },
  { id: 'hib', name: 'Hib 疫苗', free: false, diseases: ['Hib 感染'],
    doses: series('hib-', [2, 3, 4, 18]) },
  { id: 'var', name: '水痘疫苗', free: false, diseases: ['水痘'],
    doses: series('var-', [12, 24]) },
  { id: 'ev71', name: 'EV71 手足口疫苗', free: false, diseases: ['手足口病（EV71）'],
    doses: series('ev71-', [6, 7]) },
  { id: 'hepa-inact', name: '甲肝灭活疫苗', free: false, diseases: ['甲型肝炎'],
    doses: series('hepa-inact-', [18, 24]) },
  { id: 'flu', name: '流感疫苗（每年）', free: false, diseases: ['流行性感冒'],
    doses: [{ key: 'flu-1', month: 6, label: '每年接种' }] },
  { id: 'ppv23', name: '23 价肺炎多糖疫苗', free: false, diseases: ['肺炎链球菌感染'],
    doses: [{ key: 'ppv23-1', month: 24, label: '单剂（2 岁后）' }] }
];

function productById(id) {
  for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
  return null;
}

/* ============================ 三套方案 ============================ */
// items: { id, doses?: [剂次下标] }，不给 doses 表示整套
var SCHEMES = [
  {
    id: 'free',
    name: '免费基础',
    tag: '国家免疫规划',
    desc: '一类疫苗全部打完，不花钱',
    items: [
      { id: 'hepb' }, { id: 'bcg' }, { id: 'ipv' }, { id: 'dtap' },
      { id: 'mpsv-a' }, { id: 'mmr' }, { id: 'je' }, { id: 'hepa-live' }, { id: 'mpsv-ac' }, { id: 'dt' }
    ]
  },
  {
    id: 'few',
    name: '少打针',
    tag: '联合疫苗',
    desc: '用五联替代百白破 + 脊灰，针数最少，还多防 Hib',
    items: [
      { id: 'hepb' }, { id: 'bcg' }, { id: 'penta' },
      { id: 'ipv', doses: [3] },   // 4 岁加强
      { id: 'mpsv-a' }, { id: 'mmr' }, { id: 'je' }, { id: 'hepa-live' }, { id: 'mpsv-ac' }, { id: 'dt' }
    ]
  },
  {
    id: 'max',
    name: '全覆盖',
    tag: '含自费',
    desc: '在少打针的基础上把自费疫苗也加上，防的病最多',
    items: [
      { id: 'hepb' }, { id: 'bcg' }, { id: 'penta' }, { id: 'ipv', doses: [3] },
      { id: 'mpsv-a' }, { id: 'mmr' }, { id: 'je' }, { id: 'hepa-inact' }, { id: 'mpsv-ac' },
      { id: 'pcv13' }, { id: 'rv' }, { id: 'var' }, { id: 'ev71' }, { id: 'flu' }, { id: 'ppv23' },
      { id: 'mpsv-acyw' }, { id: 'rv-single' }, { id: 'je-inact' }
    ]
  }
];

function schemeById(id) {
  for (var i = 0; i < SCHEMES.length; i++) if (SCHEMES[i].id === id) return SCHEMES[i];
  return null;
}

/* ============================ 旧数据迁移 ============================ */
// 旧版 18 条清单（v1-v18）→ 新剂次 key
var LEGACY = {
  v1: 'hepb-1', v2: 'bcg-1', v3: 'hepb-2', v4: 'ipv-1', v5: 'hepb-3',
  v6: 'penta-1', v7: 'penta-2', v8: 'penta-3', v9: 'mpsv-a-1', v10: 'mpsv-a-2',
  v11: 'mmr-1', v12: 'je-1', v13: 'mmr-2', v14: 'dtap-4', v15: 'hepa-live-1',
  v16: 'je-2', v17: 'mpsv-ac-1', v18: 'ipv-4'
};

function migrateDone(doneMap) {
  var out = {};
  var src = doneMap || {};
  Object.keys(src).forEach(function (k) {
    out[LEGACY[k] || k] = src[k];
  });
  return out;
}

/* ============================ 排期 ============================ */
// 方案 → 剂次条目（未绑定宝宝与日期）
function buildEntries(schemeId, customIds) {
  var picks;
  if (schemeId === 'custom') {
    picks = [];
  } else {
    var s = schemeById(schemeId) || SCHEMES[0];
    picks = s.items.slice();
  }
  // 任何方案都支持「追加疫苗」：把自选的整套产品追加在方案后面（重复剂次由 buildSchedule 去重）
  (customIds || []).forEach(function (id) { picks.push({ id: id }); });
  var out = [];
  picks.forEach(function (sel) {
    var p = productById(sel.id);
    if (!p) return;
    var doses = p.doses;
    if (sel.doses) {
      doses = sel.doses.map(function (i) { return p.doses[i]; }).filter(Boolean);
    }
    doses.forEach(function (d) {
      out.push({
        key: d.key,
        productId: p.id,
        name: p.name,
        label: d.label,
        month: d.month,
        free: !!p.free,
        oral: d.oral !== undefined ? !!d.oral : !!p.oral,
        diseases: p.diseases || []
      });
    });
  });
  return out;
}

// 生成完整排期（含完成状态、实际/计划日期、是否今天）
// opts: { birth, scheme, custom, dates, doneMap, today }
function buildSchedule(opts) {
  opts = opts || {};
  var today = opts.today || util.todayStr();
  var doneMap = opts.doneMap || {};
  var dates = opts.dates || {};
  var entries = buildEntries(opts.scheme, opts.custom);
  var seen = {};
  var byProduct = {};

  entries.forEach(function (e) {
    if (seen[e.key]) return;
    seen[e.key] = 1;
    if (!byProduct[e.productId]) byProduct[e.productId] = [];
    byProduct[e.productId].push(e);
  });

  var items = [];
  Object.keys(byProduct).forEach(function (pid) {
    var arr = byProduct[pid];
    var lastDate = '';   // 上一剂的「实际接种日」或「计划日」
    arr.forEach(function (e, i) {
      var ageDate = monthDate(opts.birth, e.month);
      var gap = gapFor(pid, i);
      var minDate = (lastDate && gap > 0) ? util.addDays(lastDate, gap) : '';
      var due;
      if (dates[e.key]) {
        due = dates[e.key];              // 手动改过日期：以手动为准
      } else if (minDate && (!ageDate || minDate > ageDate)) {
        due = minDate;                   // 只保间隔：至少距上一针满最小间隔
      } else {
        due = ageDate;                   // 否则按参考月龄
      }
      var doneDate = doneMap[e.key] || '';
      lastDate = doneDate || due;
      items.push({
        key: e.key, productId: e.productId, name: e.name, label: e.label,
        month: e.month, free: e.free, oral: e.oral, diseases: e.diseases,
        dueDate: due, done: !!doneDate, doneDate: doneDate,
        isToday: !doneDate && due === today,
        overdue: !doneDate && !!due && due < today
      });
    });
  });

  items.sort(function (a, b) {
    if (a.dueDate === b.dueDate) return a.month - b.month;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  });

  return { items: items, stats: statsOf(items) };
}

function statsOf(items) {
  var injects = 0, orals = 0, free = 0, paid = 0, done = 0;
  var dis = {};
  items.forEach(function (it) {
    if (it.oral) orals++; else injects++;
    if (it.free) free++; else paid++;
    if (it.done) done++;
    (it.diseases || []).forEach(function (d) { dis[d] = 1; });
  });
  return {
    doses: items.length,
    injects: injects,
    orals: orals,
    free: free,
    paid: paid,
    done: done,
    diseases: Object.keys(dis).length
  };
}

// 三个方案的概览（用于方案卡片：多少针、防多少病）
function schemeSummaries(birth) {
  return SCHEMES.map(function (s) {
    var st = statsOf(buildEntries(s.id));
    return {
      id: s.id, name: s.name, tag: s.tag, desc: s.desc,
      doses: st.doses, injects: st.injects, orals: st.orals,
      free: st.free, paid: st.paid, diseases: st.diseases,
      firstDate: firstDateOf(birth, s.id)
    };
  });
}

function firstDateOf(birth, schemeId) {
  if (!birth) return '';
  var entries = buildEntries(schemeId);
  var best = null;
  entries.forEach(function (e) {
    if (best === null || e.month < best) best = e.month;
  });
  return best === null ? '' : monthDate(birth, best);
}

// 今天该打的（未完成）
function dueToday(schedule, today) {
  var td = today || util.todayStr();
  return (schedule.items || []).filter(function (it) { return !it.done && it.dueDate === td; });
}

// 下一针：还没打、日期最近的那一针
function nextDose(schedule) {
  var items = schedule.items || [];
  for (var i = 0; i < items.length; i++) {
    if (!items[i].done) return items[i];
  }
  return null;
}

// 当前方案已经包含哪些疫苗产品（用于「追加疫苗」列表里隐藏，避免重复）
function schemeProductIds(schemeId) {
  if (schemeId === 'custom') return [];
  var s = schemeById(schemeId) || SCHEMES[0];
  var set = {};
  s.items.forEach(function (it) { set[it.id] = 1; });
  return Object.keys(set);
}

// 自定义：目录 + 是否已选；excludeIds 里的产品不展示（方案已包含）
function customCatalog(selectedIds, excludeIds) {
  var sel = {};
  (selectedIds || []).forEach(function (id) { sel[id] = 1; });
  var skip = {};
  (excludeIds || []).forEach(function (id) { skip[id] = 1; });
  return CATALOG.filter(function (p) { return !skip[p.id]; }).map(function (p) {
    return {
      id: p.id, name: p.name, free: !!p.free, oral: !!p.oral,
      doses: p.doses.length, diseases: p.diseases,
      checked: !!sel[p.id]
    };
  });
}

/* ============================ 接种后注意事项 ============================ */
// 打完这一针后弹给家长的提醒：通用 3 条 + 该疫苗特有反应 + 需要就医的红线
var GENERIC_CARE = [
  '接种后在门诊留观 30 分钟再离开',
  '24 小时内接种部位不沾水、别揉搓（洗澡避开针眼，洗完及时擦干）',
  '当天多喝水、清淡饮食，避免剧烈运动'
];

var RED_FLAGS = [
  '发热超过 38.5℃，且持续不退，或精神明显变差',
  '抽搐、呼吸急促、面色苍白、全身大片皮疹',
  '接种部位红肿超过 5 厘米、化脓或持续疼痛'
];

var CARE_DISCLAIMER = '以上为常见注意事项，具体以接种门诊告知和疫苗说明书为准。';

// level：2 较常见 / 1 偶见 / 0 少见
var CARE = {
  hepb: { fever: '少见', level: 0, notes: ['少数人接种后 1-2 天有轻微乏力、低热，多可自行缓解'] },
  bcg: { fever: '少见', level: 0, notes: [
    '2-3 周后针眼会红肿、化脓、结痂，脱落后留下卡疤，属正常过程，不要挤压或涂药',
    '若腋下淋巴结明显肿大、化脓，请及时就医'
  ] },
  ipv: { fever: '少见', level: 0, notes: [
    '口服脊灰疫苗（滴剂）前后 30 分钟不要喂奶或热食',
    '注射剂次局部可能有轻微红肿，1-2 天消退'
  ] },
  dtap: { fever: '较常见', level: 2, notes: [
    '24-48 小时内可能出现低热、烦躁、食欲下降',
    '注射部位红肿硬结较常见，可用凉毛巾轻敷，不要用力揉'
  ] },
  'mpsv-a': { fever: '偶见', level: 1, notes: ['少数有低热，1-2 天自行缓解'] },
  'mpsv-ac': { fever: '偶见', level: 1, notes: ['少数有低热，1-2 天自行缓解'] },
  mmr: { fever: '较常见（5-12 天后）', level: 2, notes: [
    '接种后 5-12 天可能出现一过性发热或淡红色皮疹，2-3 天多可自愈',
    '这段时间多喝水、注意休息，高热不退及时就医'
  ] },
  je: { fever: '偶见', level: 1, notes: ['少数接种后 1-2 天低热'] },
  'hepa-live': { fever: '少见', level: 0, notes: ['少数有低热、接种部位酸痛'] },
  'hepa-inact': { fever: '少见', level: 0, notes: ['少数有低热、接种部位酸痛'] },
  penta: { fever: '较常见', level: 2, notes: [
    '这一针含百白破 + 脊灰 + Hib，接种后低热、烦躁、局部红肿较常见',
    '多数 48 小时内自行缓解；高热不退或持续哭闹要就医'
  ] },
  pcv13: { fever: '较常见', level: 2, notes: [
    '接种后容易出现低热、烦躁、嗜睡、注射部位红肿',
    '体温超过 38.5℃，可按说明用退烧药，持续高热就医'
  ] },
  rv: { fever: '少见', level: 0, notes: [
    '口服疫苗，前后 30 分钟避免喂奶',
    '少数有轻微腹泻、呕吐，注意补水，尿量明显减少要就医'
  ] },
  hib: { fever: '偶见', level: 1, notes: ['低热、注射部位红肿，1-2 天缓解'] },
  var: { fever: '偶见', level: 1, notes: [
    '少数接种后 1-3 周出现少量水疱样皮疹，避免抓挠',
    '皮疹较多或伴高热请就医'
  ] },
  ev71: { fever: '偶见', level: 1, notes: ['低热、注射部位红肿，2 天内缓解'] },
  flu: { fever: '偶见', level: 1, notes: ['接种后 1-2 天可能低热、乏力、肌肉酸痛'] },
  ppv23: { fever: '偶见', level: 1, notes: ['注射部位红肿疼痛较常见，1-2 天缓解'] }
};

// 返回 { vaccine, dose, fever, level, items[], redFlags[], disclaimer }
function aftercareFor(productId, doseLabel) {
  var p = productById(productId);
  var care = CARE[productId] || { fever: '少见', level: 0, notes: [] };
  var items = GENERIC_CARE.slice();
  (care.notes || []).forEach(function (n) { items.push(n); });
  return {
    vaccine: p ? p.name : '疫苗',
    dose: doseLabel || '',
    fever: care.fever,
    level: care.level,
    items: items,
    redFlags: RED_FLAGS.slice(),
    disclaimer: CARE_DISCLAIMER
  };
}

module.exports = {
  LEGACY: LEGACY,
  CATALOG: CATALOG,
  SCHEMES: SCHEMES,
  monthDate: monthDate,
  migrateDone: migrateDone,
  buildEntries: buildEntries,
  buildSchedule: buildSchedule,
  schemeSummaries: schemeSummaries,
  statsOf: statsOf,
  dueToday: dueToday,
  nextDose: nextDose,
  customCatalog: customCatalog,
  schemeProductIds: schemeProductIds,
  productById: productById,
  aftercareFor: aftercareFor,
  CARE: CARE
};

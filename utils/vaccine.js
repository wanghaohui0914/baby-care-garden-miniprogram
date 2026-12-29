// 疫苗方案引擎：疫苗目录 + 三套推荐方案 + 自定义组合 + 排期计算
//
// 说明：排期依据《国家免疫规划疫苗儿童免疫程序及说明（2026 年版）》与常见自费疫苗说明书整理，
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
// 每个产品从第 2 剂起，与上一剂的最小间隔（天）。依据《国家免疫规划疫苗儿童免疫程序及说明（2026 年版）》
// 与常见疫苗说明书：乙肝第1-2剂≥28天、第2-3剂≥60天；百白破前 3 剂≥28天、第 4 剂与第 3 剂≥6 个月、
// 第 5 剂（6 岁）与第 4 剂≥12 个月；脊灰各剂≥28天；A群流脑两剂≥3个月；乙脑减毒两剂≥12个月；麻腮风≥28天。
var GAPS = {
  hepb: [0, 28, 60],
  ipv: [0, 28, 28, 28],
  dtap: [0, 28, 28, 183, 365],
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
    doses: series('dtap-', [2, 4, 6, 18, 72],
      ['第 1 剂', '第 2 剂', '第 3 剂', '第 4 剂（18 月·加强）', '第 5 剂（6 岁）']) },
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

  // 2026 版程序：6 岁那剂已改为百白破第 5 剂，白破（DT）只用于 7-11 岁漏种补种
  { id: 'dt', name: '白破疫苗（补种用）', free: true, diseases: ['白喉', '破伤风'],
    doses: [{ key: 'dt-1', month: 84, label: '单剂（7-11 岁补种）' }] },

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
      { id: 'mpsv-a' }, { id: 'mmr' }, { id: 'je' }, { id: 'hepa-live' }, { id: 'mpsv-ac' }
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
      { id: 'mpsv-a' }, { id: 'mmr' }, { id: 'je' }, { id: 'hepa-live' }, { id: 'mpsv-ac' },
      { id: 'dtap', doses: [4] }   // 6 岁百白破第 5 剂（五联没有这一针）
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
      { id: 'dtap', doses: [4] },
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

// 旧版把 6 岁那针记成「白破（dt-1）」，2026 版程序改为百白破第 5 剂，历史记录跟着搬过去
var KEY_ALIAS = { 'dt-1': 'dtap-5' };

function migrateDone(doneMap) {
  var out = {};
  var src = doneMap || {};
  Object.keys(src).forEach(function (k) {
    out[LEGACY[k] || KEY_ALIAS[k] || k] = src[k];
  });
  return out;
}

/* ---------------- 一剂接种记录 ----------------
   1.10.x 及更早：bbg_vaccine = { 'hepb-1': '2026-08-14' }（只有日期）
   1.11.0 起：值也可以是 { date, clinic, batch, note }，用来存门诊、批号、反应，
   查验证明被质疑时能对得上疫苗本。两种格式长期共存：没有附加信息就压回字符串，
   这样老版本小程序 / H5 端读到的仍然是熟悉的样子。 */
function doseOf(v) {
  if (!v) return { date: '', clinic: '', batch: '', note: '' };
  if (typeof v === 'string') return { date: v.slice(0, 10), clinic: '', batch: '', note: '' };
  return {
    date: String(v.date || v.doneDate || '').slice(0, 10),
    clinic: v.clinic || '',
    batch: v.batch || '',
    note: v.note || ''
  };
}
function doseDate(v) { return doseOf(v).date; }
function packDose(d) {
  var o = doseOf(d);
  if (!o.clinic && !o.batch && !o.note) return o.date;
  return { date: o.date, clinic: o.clinic, batch: o.batch, note: o.note };
}
// 门诊/批号/反应齐全度：0 空、1 有门诊或批号、2 都有
function doseFill(v) {
  var o = doseOf(v);
  var n = (o.clinic ? 1 : 0) + (o.batch ? 1 : 0);
  return n;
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
      var rec = doseOf(doneMap[e.key]);
      var doneDate = rec.date;
      lastDate = doneDate || due;
      items.push({
        key: e.key, productId: e.productId, name: e.name, label: e.label,
        month: e.month, free: e.free, oral: e.oral, diseases: e.diseases,
        dueDate: due, done: !!doneDate, doneDate: doneDate,
        clinic: rec.clinic, batch: rec.batch, note: rec.note,
        filled: (rec.clinic ? 1 : 0) + (rec.batch ? 1 : 0),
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

/* ============================ 入园必查 ============================ */
// 满 3 岁上幼儿园，报名要交《预防接种证查验证明》。各地查验的都是国家免疫规划里
// 「24 月龄前应完成」的那几针，合计 8 种 18 剂（依据 2026 年版免疫程序）：
// 乙肝 3 / 卡介苗 1 / 脊灰 3 / 百白破 4 / 麻腮风 2 / 乙脑 2 / A 群流脑 2 / 甲肝 1。
// paths = 「哪支疫苗打满几剂能顶满这一项」，联合疫苗按成分计入；
// n 是该产品要打满的剂数（甲肝减毒 1 剂、甲肝灭活 2 剂，所以两条 path 的 n 不同）。
var ENTRY_GROUPS = [
  { id: 'hepb', name: '乙肝', paths: [{ id: 'hepb', n: 3 }] },
  { id: 'bcg', name: '卡介苗', paths: [{ id: 'bcg', n: 1 }] },
  { id: 'polio', name: '脊灰', paths: [{ id: 'ipv', n: 3 }, { id: 'penta', n: 3 }] },
  { id: 'dtap', name: '百白破', paths: [{ id: 'dtap', n: 4 }, { id: 'penta', n: 4 }, { id: 'dt-hib', n: 3 }] },
  { id: 'mmr', name: '麻腮风', paths: [{ id: 'mmr', n: 2 }] },
  { id: 'je', name: '乙脑', paths: [{ id: 'je', n: 2 }, { id: 'je-inact', n: 3 }] },
  { id: 'mpsv-a', name: 'A群流脑', paths: [{ id: 'mpsv-a', n: 2 }, { id: 'mpsv-acyw', n: 3 }] },
  { id: 'hepa', name: '甲肝', paths: [{ id: 'hepa-live', n: 1 }, { id: 'hepa-inact', n: 2 }] }
];

var ENTRY_MONTH = 36;   // 满 3 岁入园

function entryDoseKeys(pid, n) {
  var p = productById(pid);
  if (!p) return [];
  return p.doses.slice(0, n).map(function (d) { return d.key; });
}

// items 已按日期排序，取第一个「还没打、且在 keys 里」的剂次
function firstUndone(items, keys) {
  for (var i = 0; i < items.length; i++) {
    if (!items[i].done && keys.indexOf(items[i].key) >= 0) return items[i];
  }
  return null;
}

// opts: { items: 排期条目, doneMap, birth, today }
// 返回 { total, done, pct, ok, groups[], gapIds[], gapText, entryDate, daysLeft }
function entryCheck(opts) {
  opts = opts || {};
  var items = opts.items || [];
  var doneMap = opts.doneMap || {};
  var birth = opts.birth;
  var today = opts.today || util.todayStr();
  var inPlan = {};
  items.forEach(function (it) { inPlan[it.key] = 1; });

  var groups = [];
  var total = 0, doneAll = 0;
  var gapIds = [], gapNames = [];

  ENTRY_GROUPS.forEach(function (g) {
    var chosen = null;      // 优先用方案里已经在打的那支（如「少打针」里脊灰是五联顶的）
    var anyOk = false;
    var unionKeys = [];

    g.paths.forEach(function (p) {
      var keys = entryDoseKeys(p.id, p.n);
      if (!keys.length) return;
      unionKeys = unionKeys.concat(keys);
      var filled = 0;
      keys.forEach(function (k) { if (doseDate(doneMap[k])) filled++; });
      if (filled >= p.n) anyOk = true;
      var used = false;
      keys.forEach(function (k) { if (inPlan[k]) used = true; });
      if (used && !chosen) chosen = { pid: p.id, n: p.n, keys: keys, product: productById(p.id) };
    });

    if (!chosen) {
      var p0 = g.paths[0];
      chosen = { pid: p0.id, n: p0.n, keys: entryDoseKeys(p0.id, p0.n), product: productById(p0.id) };
    }

    var filledUnion = 0;
    unionKeys.forEach(function (k) { if (doseDate(doneMap[k])) filledUnion++; });
    var need = chosen.n;
    var got = Math.min(need, filledUnion);
    var ok = anyOk || got >= need;
    total += need;
    doneAll += ok ? need : got;

    // 方案里完全没包含这一项 → 「方案缺口」，可一键补进方案
    var covered = false;
    chosen.keys.forEach(function (k) { if (inPlan[k]) covered = true; });
    if (!covered) {
      gapIds.push(chosen.pid);
      gapNames.push(g.name);
    }

    // 这一项最该补的那一针（没完成才给）：先看当前在打的那支，再看可替代的产品
    var next = null;
    if (!ok) {
      next = firstUndone(items, chosen.keys);
      if (!next) next = firstUndone(items, unionKeys);
      if (!next && chosen.product) {
        var di = Math.min(got, chosen.product.doses.length - 1);
        var d = chosen.product.doses[di];
        next = {
          key: d.key, name: chosen.product.name, label: d.label,
          dueDate: birth ? monthDate(birth, d.month) : ''
        };
      }
    }

    groups.push({
      id: g.id, name: g.name, need: need, got: got, ok: ok,
      gap: !covered, next: next
    });
  });

  var entryDate = birth ? monthDate(birth, ENTRY_MONTH) : '';
  var daysLeft = entryDate ? util.daysBetween(today, entryDate) : null;

  return {
    total: total,
    done: doneAll,
    pct: total ? Math.round(doneAll / total * 100) : 0,
    ok: doneAll >= total,
    count: groups.length,
    groups: groups,
    gapIds: gapIds,
    gapNames: gapNames,
    gapText: gapNames.join('、'),
    entryDate: entryDate,
    daysLeft: daysLeft
  };
}

/* ============================ 长期提醒 ============================ */
// 只有「当天到期」的弹窗太容易错过：那天没打开小程序，这条提醒就永远消失了。
// 入园查验又是报名时才想起来的硬卡点，所以按满 3 岁倒计时设 4 个节点，
// 每个节点只提醒一次（由调用方存已弹过的节点 id），而且必须真有缺口才提醒。
var ENTRY_GATES = [
  { id: 'g180', days: 180, label: '还有半年' },
  { id: 'g90', days: 90, label: '还有 3 个月' },
  { id: 'g30', days: 30, label: '还有 1 个月' },
  { id: 'g0', days: 0, label: '已满 3 岁' }
];

// 取当前该弹的节点：从最紧急的一个往前找，命中就只看它有没有弹过。
// 这样中途才装的用户不会因为「半年/3 个月都还没弹过」而连续弹好几次。
function entryGate(entry, fired) {
  if (!entry || entry.ok || entry.daysLeft === null || entry.daysLeft === undefined) return null;
  var left = entry.daysLeft;
  for (var i = ENTRY_GATES.length - 1; i >= 0; i--) {
    var g = ENTRY_GATES[i];
    if (left <= g.days) return (fired && fired[g.id]) ? null : g;
  }
  return null;
}

// 统一算「这次要不要弹提醒、弹什么」
// opts: { birth, scheme, custom, dates, doneMap, today, dueFired, gatesFired }
// 返回 null 或 { kind:'due'|'gate', gateId, title, content, confirmText }
function reminder(opts) {
  opts = opts || {};
  var today = opts.today || util.todayStr();
  if (!opts.birth) return null;
  var sched = buildSchedule({
    birth: opts.birth, scheme: opts.scheme, custom: opts.custom,
    dates: opts.dates, doneMap: opts.doneMap, today: today
  });

  // 1) 今天该打：优先级最高，一天只弹一次
  if (!opts.dueFired) {
    var due = dueToday(sched, today);
    if (due.length) {
      return {
        kind: 'due',
        title: '今天该打疫苗了',
        content: due.map(function (x) { return x.name + ' · ' + x.label; }).join('、') +
          '。记得带上接种证，具体以接种门诊安排为准。',
        confirmText: '去查看'
      };
    }
  }

  // 2) 入园查验倒计时：只在「方案里该打的还没打满」时提，避免达标后还骚扰
  var entry = entryCheck({ items: sched.items, doneMap: opts.doneMap, birth: opts.birth, today: today });
  if (entry.ok) return null;
  var gate = entryGate(entry, opts.gatesFired);
  if (!gate) return null;

  var miss = entry.groups.filter(function (g) { return !g.ok; }).map(function (g) {
    return g.name + ' ' + g.got + '/' + g.need;
  });
  var head = entry.daysLeft > 0 ? '距离满 3 岁还有 ' + entry.daysLeft + ' 天' : '已经满 3 岁';
  var content = head + '，入园必查 ' + entry.count + ' 种 ' + entry.total + ' 剂还差 ' +
    (entry.total - entry.done) + ' 剂：' + miss.join('、') +
    '。带上接种证到接种门诊补种，补完才能开出查验证明' +
    (entry.daysLeft > 0 ? '（各地清单略有差异，以当地通知为准）' : '') + '。';
  return { kind: 'gate', gateId: gate.id, title: '入园查验 · ' + gateLabel(entry.daysLeft), content: content, confirmText: '看看差哪些' };
}

// 节点标题按「实际还剩多少天」换算成月，而不是照抄触发的阈值
function gateLabel(left) {
  if (left === null || left === undefined) return '该准备查验了';
  if (left <= 0) return '已满 3 岁';
  if (left < 30) return '还有不到 1 个月';
  return '还有约 ' + Math.round(left / 30) + ' 个月';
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
  KEY_ALIAS: KEY_ALIAS,
  CATALOG: CATALOG,
  SCHEMES: SCHEMES,
  ENTRY_GROUPS: ENTRY_GROUPS,
  monthDate: monthDate,
  migrateDone: migrateDone,
  doseOf: doseOf,
  doseDate: doseDate,
  packDose: packDose,
  doseFill: doseFill,
  entryCheck: entryCheck,
  ENTRY_GATES: ENTRY_GATES,
  entryGate: entryGate,
  gateLabel: gateLabel,
  reminder: reminder,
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

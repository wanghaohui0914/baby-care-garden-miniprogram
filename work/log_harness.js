// 记录页「补剂打卡 + 间隔管理」运行时冒烟
const path = require('path');
const store = {};
const calls = { modal: [], toast: [] };

global.wx = {
  getStorageSync: k => (k in store ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: { feeds: [], foodRecs: [] } } }), 0),
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => {
    calls.modal.push(o);
    if (o && o.success) o.success({ confirm: true, content: '铁剂' });
  },
  switchTab: () => {}, stopPullDownRefresh: () => {},
  setNavigationBarColor: () => {}, setTabBarStyle: () => {}
};

let pageCfg = null;
global.Page = cfg => { pageCfg = cfg; };
store.bbg_family = 'TESTFAM1';
store['bbg_records'] = [
  { id: 'r1', type: 'feed', title: '母乳 · 双侧', sub: '15 分钟', t: Date.now() - 3600e3, date: '' },
  { id: 'r2', type: 'diaper', title: '尿布', sub: '尿', t: Date.now() - 7200e3, date: '' },
  { id: 'r3', type: 'sleep', title: '睡眠', sub: '120 分钟', dur: 120, t: Date.now() - 6 * 3600e3, date: '' },
  { id: 'r4', type: 'note', title: '随手记 · 观察', sub: '精神好', t: Date.now() - 1800e3, date: '' },
  { id: 'r5', type: 'supp', title: '补剂打卡', sub: '已服用', allDay: true, t: Date.now() - 4 * 3600e3, date: '' }
];

require(path.join(__dirname, '..', 'pages/log/log.js'));

const page = Object.assign({}, pageCfg);
page.data = JSON.parse(JSON.stringify(pageCfg.data));
page.setData = function (patch, cb) {
  Object.keys(patch).forEach(k => { page.data[k] = patch[k]; });
  if (cb) cb();
};

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}

(async () => {
  page.onLoad({});
  await wait(80);

  // 打开补剂面板（首次给 3 个默认项）
  page.openCheck('supp');
  // 最近记录：时间轴 + 筛选 + 倒计时
  ok('时间轴有分组', Array.isArray(page.data.timeline) && page.data.timeline.length > 0, page.data.timeline.length);
  var allItems = [].concat.apply([], page.data.timeline.map(function (g) { return g.items; }));
  ok('时间轴含随手记', allItems.some(function (i) { return i.type === 'note'; }), allItems.map(function (i) { return i.type; }));
  ok('时间轴含补剂', allItems.some(function (i) { return i.type === 'supp'; }), allItems.map(function (i) { return i.type; }));
  ok('补剂显示全天', allItems.some(function (i) { return i.type === 'supp' && i.time === '全天'; }));
  ok('时间轴条目带时间', /^\d{2}:\d{2}$/.test(page.data.timeline[0].items[0].time), page.data.timeline[0].items[0].time);
  ok('倒计时显示', page.data.cd && page.data.cd.show === true, page.data.cd);
  page.setRecRange({ currentTarget: { dataset: { k: 'today' } } });
  ok('切到今天筛选', page.data.recRange === 'today', page.data.recRange);
  page.toggleRecType({ currentTarget: { dataset: { k: 'feed' } } });
  ok('只看喂养后条目类型正确', page.data.timeline.every(g => g.items.every(i => i.type === 'feed')));
  page.toggleRecType({ currentTarget: { dataset: { k: '' } } });
  ok('清空类型筛选', page.data.recTypes.length === 0, page.data.recTypes);

  // 外出：面板 + 保存
  page.openOut();
  ok('外出面板打开', page.data.sheetType === 'out' && page.data.outTime, page.data.outTime);
  page.setData({ outDur: '30', outTime: '09:30', outNote: '小区遛弯' });
  await page.saveOut();
  await wait(30);
  var outRec = (store.bbg_records || []).filter(function (r) { return r.kind === 'out'; })[0];
  ok('外出记录已保存', !!outRec && outRec.dur === 30, outRec);
  ok('外出备注保留', outRec && outRec.note === '小区遛弯', outRec && outRec.note);

  page.openCheck('supp');
  ok('补剂面板打开', page.data.sheetType === 'check' && page.data.checkKind === 'supp');
  ok('默认 3 项', page.data.checkItems.length === 3, page.data.checkItems.length);
  ok('默认都是每天', page.data.checkItems.every(x => x.freq === 1 && x.freqLabel === '每天'));
  ok('默认都没吃过', page.data.checkItems.every(x => !x.doneToday));
  ok('picker 选项 5 个', page.data.freqRange.length === 5);

  // 打卡第一项
  page.toggleCheck({ currentTarget: { dataset: { idx: 0 } } });
  ok('打卡后今天已吃', page.data.checkItems[0].doneToday === true);
  ok('打卡落库 lastDone', /^\d{4}-\d{2}-\d{2}$/.test(store['bbg_checks@TESTFAM1'].supp[0].lastDone), store['bbg_checks@TESTFAM1'].supp[0]);

  // 改间隔：隔天
  page.onFreqChange({ currentTarget: { dataset: { idx: 0 } }, detail: { value: '1' } });
  ok('间隔改为隔天', page.data.checkItems[0].freq === 2 && page.data.checkItems[0].freqLabel === '隔天', page.data.checkItems[0]);
  ok('间隔落库', store['bbg_checks@TESTFAM1'].supp[0].freq === 2, store['bbg_checks@TESTFAM1'].supp[0]);

  // 新增
  page.addCheck();
  ok('新增后 4 项', page.data.checkItems.length === 4, page.data.checkItems.length);
  ok('新增的是铁剂', page.data.checkItems[3].name === '铁剂');
  ok('新增默认每天', page.data.checkItems[3].freq === 1);

  // 删除
  page.delCheck({ currentTarget: { dataset: { idx: 3 } } });
  ok('删除后 3 项', page.data.checkItems.length === 3, page.data.checkItems.length);
  ok('删除落库', store['bbg_checks@TESTFAM1'].supp.length === 3);

  // 取消打卡
  page.toggleCheck({ currentTarget: { dataset: { idx: 0 } } });
  ok('取消打卡', page.data.checkItems[0].doneToday === false);

  // 护理面板不受补剂逻辑影响
  page.openCheck('care');
  ok('护理面板 4 项', page.data.checkItems.length === 4);
  page.toggleCheck({ currentTarget: { dataset: { idx: 0 } } });
  ok('护理打卡用 done 字段', page.data.checkItems[0].done === true);

  // 回顾已移到花园页
  ok('记录页不再有回顾入口', typeof page.openHistory === 'undefined' && typeof page.openReport === 'undefined');
  ok('记录页仍统计总条数', page.data.totalRecords === 6, page.data.totalRecords);
  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && (e.stack || e.message)); process.exit(1); });

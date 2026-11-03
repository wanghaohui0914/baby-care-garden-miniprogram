/**
 * 首页吸奶独立入口自检（运行时冒烟）
 *
 * 覆盖 pages/home 吸奶拆成独立入口后的三条路径：
 *   1) 吸奶计时卡片「开始吸奶」→ 选侧别 → 计时 → 结束 → 填吸出奶量 → 落库
 *   2) 「手动补录」→ 吸奶面板 → 校验（时长/奶量都不许空）→ 落库
 *   3) 点今日记录里的吸奶 → 打开吸奶面板（喂奶面板已经没有吸奶档）
 * 两条保存路径都断言「不刷新 bbg_lastFeedAt」（吸奶不是喂进去的时间点）。
 * 落库结构统一断言 { type:'feed', kind:'pump' }（跨端互通，不许改）。
 *
 * 用法：node work/pump_home_entry_selftest.js
 */
const path = require('path');
const store = {};
const calls = { toast: [], addRecord: [] };

global.wx = {
  getStorageSync: k => (k in store ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: {} } }), 0),
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => { if (o && o.success) o.success({ confirm: true }); },
  switchTab: () => {}, stopPullDownRefresh: () => {},
  setNavigationBarColor: () => {}, setTabBarStyle: () => {},
  setTabBarItem: () => {}, vibrateShort: () => {}, createSelectorQuery: () => ({ select: () => ({ fields: () => ({ exec: () => {} }) }) }),
  onNetworkStatusChange: () => {}, getNetworkType: o => o && o.success && o.success({ networkType: 'wifi' }),
  canIUse: () => true
};
global.getApp = () => ({ globalData: {} });

let pageCfg = null;
global.Page = cfg => { pageCfg = cfg; };
global.Component = () => {};
store.bbg_family = 'TESTFAM1';
store['bbg_records'] = [
  { id: 'r1', type: 'feed', kind: 'breast', title: '母乳 · 双侧', sub: '15 分钟', t: Date.now() - 3600e3, date: '' },
  { id: 'r2', type: 'feed', kind: 'pump', title: '吸奶', sub: '15 分钟 · 80ml', dur: 15, amount: 80, t: Date.now() - 7200e3, date: '' }
];

const storeMod = require(path.join(__dirname, '..', 'utils', 'store.js'));
storeMod.addRecord = function (rec) { calls.addRecord.push(rec); return Promise.resolve(rec); };
storeMod.updateRecord = function (id, rec) { rec.id = id; calls.addRecord.push(rec); return Promise.resolve(rec); };

require(path.join(__dirname, '..', 'pages', 'home', 'home.js'));

const page = Object.assign({}, pageCfg);
page.data = JSON.parse(JSON.stringify(pageCfg.data));
page.setData = function (patch, cb) {
  Object.keys(patch).forEach(k => {
    var keys = k.split('.');
    var cur = page.data;
    for (var i = 0; i < keys.length - 1; i++) {
      if (!cur[keys[i]]) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = patch[k];
  });
  if (cb) cb();
};
page.createSelectorQuery = () => ({ select: () => ({ fields: () => ({ exec: cb => cb && cb([{ node: null, width: 100, height: 100 }]) }) }) });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}

(async () => {
  var kinds = (pageCfg.data.feedKinds || []).map(k => k.kind);
  ok('喂奶面板没有吸奶档', kinds.indexOf('pump') < 0, kinds);

  // 1) 吸奶计时：点「开始吸奶」→ 选侧别 → 开始
  page.onPumpTimer();
  ok('吸奶计时弹出侧别选择', page.data.sheetType === 'side' && page.data.sidePickKind === 'pump', page.data.sidePickKind);
  ok('侧别含两侧', page.data.sidePickItems.length === 3, page.data.sidePickItems);
  page.onSidePick({ currentTarget: { dataset: { idx: 2 } } });
  ok('开始吸奶计时（kind=pump, mode=both）', page._ft && page._ft.kind === 'pump' && page._ft.mode === 'both', page._ft && page._ft.kind);
  ok('计时器名字是吸奶', /吸奶/.test(page.data.ft.name), page.data.ft.name);

  // 2) 结束 → 弹吸出奶量面板 → 保存
  page.ftFinish();
  ok('结束计时弹奶量面板', page.data.sheetType === 'amount' && page.data.amountBoth === true, page.data.sheetType);
  page.setData({ amountL: '40', amountR: '50' });
  await page.amountSave();
  await wait(900);
  var saved = calls.addRecord[calls.addRecord.length - 1];
  ok('保存出一条 feed+pump', saved && saved.type === 'feed' && saved.kind === 'pump', saved);
  ok('奶量两侧合计 90', saved && saved.amount === 90, saved && saved.amount);
  ok('吸奶不刷新上次喂奶时间', !store['bbg_lastFeedAt'], store['bbg_lastFeedAt']);

  // 3) 手动补录：校验 + 保存
  page.openPump();
  ok('手动补录打开吸奶面板', page.data.sheetType === 'pump' && page.data.editing === false);
  await page.savePump();
  ok('时长为空时拦下', /吸奶时长/.test(page.data.toastMsg || ''), page.data.toastMsg);
  page.setData({ feedPumpDur: '20' });
  await page.savePump();
  ok('奶量为空时拦下', /吸出奶量/.test(page.data.toastMsg || ''), page.data.toastMsg);
  page.setData({ feedPumpAmount: '120' });
  await page.savePump();
  await wait(900);
  saved = calls.addRecord[calls.addRecord.length - 1];
  ok('手动补录落库 feed+pump', saved && saved.type === 'feed' && saved.kind === 'pump' && saved.dur === 20 && saved.amount === 120, saved);
  ok('手动补录也不刷新上次喂奶时间', !store['bbg_lastFeedAt'], store['bbg_lastFeedAt']);

  // 4) 点今日记录里的吸奶 → 走吸奶面板
  page.editRecord({ currentTarget: { dataset: { id: 'r2' } } });
  ok('点吸奶记录打开吸奶面板（不是喂奶面板）', page.data.sheetType === 'pump' && page.data.editing === true, page.data.sheetType);
  ok('字段回填', page.data.feedPumpDur === '15' && page.data.feedPumpAmount === '80', [page.data.feedPumpDur, page.data.feedPumpAmount]);

  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

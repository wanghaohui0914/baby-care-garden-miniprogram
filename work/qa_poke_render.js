/**
 * QA 增量验收：准实时同步（poke）—— 页面级实证
 *
 * 与 work/sync_poke_selftest.js（开发自检）的分工：
 *   开发那只测到「onShow 不抛错」，没测「拉完此页是否真的重渲染出新数据」。
 *   本脚本专门补这个洞 —— 加载真实 page 模块，桩出页面实例，
 *   断言：① 该页自己的重渲染函数被调用  ② 渲染出来的数据里真的有对方新记的那条。
 *
 * 覆盖：
 *   A. 5 个 tab 页逐一验「拉到 → 本页重渲染 → 数据可见」
 *   B. 无变化不打 snapshot；节流 5s；并发合并
 *   C. 失败静默（changes 抛错 / snapshot 抛错 / applyServer 抛错）
 *   D. 本地模式零网络
 *   E. 首页下拉刷新（强制全量 + 必停动画）
 *   F. 回归：maybePull 10min 节流、立即同步、推送防抖、双机并发不丢不重
 *   G. 云端调用量实测（不是估）
 *
 * 用法：node work/qa_poke_render.js
 */
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

var pass = 0, fail = 0, failures = [];
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) {
  fail++;
  failures.push(n + ' -> ' + e);
  console.log('  [FAIL] ' + n + ' -> ' + e);
}
function yes(name, cond, extra) {
  if (cond) ok(name);
  else no(name, '断言不成立' + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''));
}
function eq(name, a, b) {
  if (String(a) === String(b)) ok(name + ' = ' + a);
  else no(name, '实际 ' + JSON.stringify(a) + '，期望 ' + JSON.stringify(b));
}
function sec(t) { console.log('\n=== ' + t + ' ==='); }

/* ================= 可控时钟 ================= */
var NOW = 1769000000000;
Date.now = function () { return NOW; };
function tick(ms) { NOW += ms; }
function drain(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 0); });
}

/* ================= 假 wx ================= */
var CUR = {};
var ui = { stopPullDownRefresh: 0, toast: [], modal: [] };
function noopQuery() {
  return {
    select: function () { return noopQuery(); }, selectAll: function () { return noopQuery(); },
    fields: function () { return noopQuery(); }, exec: function () {},
    boundingClientRect: function () { return noopQuery(); }, node: function () { return noopQuery(); }
  };
}
global.wx = {
  getStorageSync: function (k) { return Object.prototype.hasOwnProperty.call(CUR, k) ? CUR[k] : ''; },
  setStorageSync: function (k, v) { CUR[k] = v; },
  removeStorageSync: function (k) { delete CUR[k]; },
  getSystemInfoSync: function () { return { theme: 'light', statusBarHeight: 20, pixelRatio: 2, windowWidth: 375 }; },
  getWindowInfo: function () { return { statusBarHeight: 20, pixelRatio: 2, windowWidth: 375 }; },
  getAppBaseInfo: function () { return { theme: 'light' }; },
  request: function (o) { if (o && o.fail) o.fail({ errMsg: 'selftest: no network' }); },
  showToast: function (o) { ui.toast.push((o && o.title) || ''); },
  showModal: function (o) { ui.modal.push((o && o.title) || ''); if (o && o.success) o.success({ confirm: false }); },
  showLoading: function () {}, hideLoading: function () {},
  switchTab: function () {}, navigateTo: function () {}, redirectTo: function () {},
  setNavigationBarColor: function () {}, setNavigationBarTitle: function () {},
  setTabBarStyle: function () {}, setTabBarItem: function () {},
  vibrateShort: function () {}, canIUse: function () { return true; },
  createSelectorQuery: function () { return noopQuery(); },
  createCanvasContext: function () { return null; },
  stopPullDownRefresh: function () { ui.stopPullDownRefresh++; },
  startPullDownRefresh: function () {},
  onNetworkStatusChange: function () {}, getNetworkType: function (o) { if (o && o.success) o.success({ networkType: 'wifi' }); },
  getSavedFileList: function (o) { if (o && o.fail) o.fail({ errMsg: 'none' }); },
  getFileSystemManager: function () { return { readFile: function (o) { if (o && o.fail) o.fail({ errMsg: 'none' }); }, writeFile: function (o) { if (o && o.fail) o.fail({ errMsg: 'none' }); } }; }
};
global.getApp = function () { return { globalData: { theme: 'spring', dark: false, feedInterval: 3, baby: {}, agentHandoffs: {} } }; };
global.Component = function () {};
global.Page = function () {};

/* ================= 假云端（带版本号，支持 changes/snapshot/pushOps） ================= */
var CLOUD = { ver: 0, data: {}, err: { changes: '', snapshot: '' } };
var calls = { changes: 0, snapshot: 0, pushOps: 0 };
function resetCalls() { calls = { changes: 0, snapshot: 0, pushOps: 0 }; }
function cloudReset(v, data) {
  CLOUD.ver = v || 0;
  CLOUD.data = data || {};
  CLOUD.err = { changes: '', snapshot: '' };
}

function loadModules() {
  Object.keys(require.cache).forEach(function (k) {
    if (k.indexOf(ROOT) === 0 && k.indexOf('node_modules') < 0) delete require.cache[k];
  });
  var bs = require(path.join(ROOT, 'utils/babysync.js'));
  bs.enabled = function () { return CLOUD.enabled !== false; };
  bs.getFamily = function () { return CLOUD.family || 'QAFAM'; };
  bs.changes = function (since) {
    calls.changes++;
    if (CLOUD.err.changes) return Promise.reject(new Error(CLOUD.err.changes));
    var list = (CLOUD.pendingOps || []).filter(function (o) { return o.ver > since; });
    return Promise.resolve({ ok: true, ver: CLOUD.ver, changes: list });
  };
  bs.snapshot = function () {
    calls.snapshot++;
    if (CLOUD.err.snapshot) return Promise.reject(new Error(CLOUD.err.snapshot));
    return Promise.resolve({ ok: true, ver: CLOUD.ver, data: JSON.parse(JSON.stringify(CLOUD.data)) });
  };
  bs.pushOps = function (ops) {
    calls.pushOps++;
    (ops || []).forEach(function (o) {
      var coll = CLOUD.data[o.key] || (CLOUD.data[o.key] = []);
      var i = -1;
      for (var k = 0; k < coll.length; k++) if (coll[k].id === o.id) { i = k; break; }
      if (o.op === 'delete') { if (i >= 0) coll.splice(i, 1); }
      else if (i >= 0) coll[i] = o.data;
      else coll.push(o.data);
      CLOUD.ver++;
      CLOUD.pendingOps = CLOUD.pendingOps || [];
      CLOUD.pendingOps.push({ key: o.key, id: o.id, op: o.op, ver: CLOUD.ver });
    });
    return Promise.resolve({ ok: true, ver: CLOUD.ver });
  };
  bs.getVer = function () { return parseInt(CUR['bbg_sync_ver'], 10) || 0; };
  bs.setVer = function (v) { CUR['bbg_sync_ver'] = String(v); };
  var store = require(path.join(ROOT, 'utils/store.js'));
  var sync = require(path.join(ROOT, 'utils/sync.js'));
  return { store: store, sync: sync, bs: bs };
}

/* ================= 页面桩：加载真实 page 模块 =================
 * ⚠️ 不能缓存 page 配置对象：页面在 require 时就闭包捕获了当次的 utils 实例
 *    （store._recCache / sync._poking 都是模块级状态）。
 *    跨场景复用旧 cfg 会让页面读另一台"手机"的内存缓存，得出假失败。
 *    因此每个场景必 reload：先清 page 模块的 require 缓存，再 require。
 * ============================================================ */
function loadPage(rel) {
  var abs = require.resolve(path.join(ROOT, rel));
  if (require.cache[abs]) delete require.cache[abs];   // 强制重新执行，绑定到当前 utils 实例
  var cfg = null;
  global.Page = function (c) { cfg = c; };
  try { require(path.join(ROOT, rel)); } finally { global.Page = function () {}; }
  return cfg;
}
function newPage(rel, extraRender) {
  var cfg = loadPage(rel);
  var page = Object.assign({}, cfg);
  page.data = Object.assign({}, cfg && cfg.data);
  page.setData = function (patch, cb) {
    Object.keys(patch || {}).forEach(function (k) { page.data[k] = patch[k]; });
    if (typeof cb === 'function') cb();
  };
  page.createSelectorQuery = function () { return noopQuery(); };
  page.selectComponent = function () { return null; };
  page.triggerEvent = function () {};
  page.selectOwnerComponent = function () { return null; };
  page.route = rel;
  return page;
}
// 给页面实例装「重渲染函数」探针：返回每个函数名被调用的次数
function spyRender(page, names) {
  var log = {};
  names.forEach(function (n) {
    if (typeof page[n] !== 'function') { log[n] = -1; return; }
    log[n] = 0;
    var orig = page[n];
    page[n] = function () { log[n]++; return orig.apply(page, arguments); };
  });
  return log;
}
function callNoThrow(page, name) {
  try { page[name].call(page); return ''; }
  catch (e) { return (e && e.message) || String(e); }
}

/* ================= 主流程 ================= */
async function main() {
  var STAMP = Date.now().toString(36).toUpperCase().slice(-4);
  var FAM = 'QA' + STAMP;
  console.log('QA 验收 · 测试家庭码：' + FAM + '（随机生成，未触碰真实家庭）');

  var M, mapper, wifeRec, wifeCloudRow;
  var setup = function (ver) {
    CUR = {};
    CUR['bbg_test_family'] = FAM;
    CUR['bbg_sync_ver'] = String(ver === undefined ? 5 : ver);
  };

  /* ---------- 准备：老婆（A 设备）记一条喂奶，成为云端数据 ---------- */
  cloudReset(5, {});
  setup(5);
  M = loadModules();
  mapper = require(path.join(ROOT, 'utils/mapper.js'));
  CLOUD.enabled = true;
  CLOUD.family = FAM;

  // 老婆端所有记录都在「草稿机」上生成，再单独搬进云端。
  // ⚠️ 绝不能在老公的存储上 addRecord —— 那条会直接落进老公本地，「一丝未同步」的场景就没了。
  wifeRec = await M.store.addRecord({ type: 'feed', kind: 'formula', amount: 120, t: NOW - 60000 });
  var wifeRec2 = await M.store.addRecord({ type: 'diaper', kind: 'pee', t: NOW - 1000 });
  wifeCloudRow = mapper.toSync(wifeRec).rec;
  var wifeCloudRow2 = mapper.toSync(wifeRec2).rec;
  var wifeVer = 6;
  console.log('老婆端记两条：feed=' + wifeRec.id + ' / diaper=' + wifeRec2.id + ' → 云端 ver=' + wifeVer + '\n');

  // 老公（B 设备）本机空的，云端有老婆那一条
  function husbandSetup() {
    CUR = {};
    CUR['bbg_test_family'] = FAM;
    CUR['bbg_sync_ver'] = '5';
    // 老公本地没有那条记录：模拟「老婆刚记完，老公这边还没看到」
    CUR['bbg_records'] = [];
  }

  /* ============================================================
   * A. 5 个 tab 页：拉到了 → 本页真的重渲染 → 数据看得见
   * ============================================================ */
  sec('A. 五页逐一验「拉到新数据后有调用本页自己的重渲染函数」');

  var PAGES = [
    { rel: 'pages/home/home.js', tag: 'home', renders: ['loadRecent', 'loadTodo'], view: function (p) { return p._raw || []; } },
    { rel: 'pages/log/log.js', tag: 'log', renders: ['loadRecent'], view: function (p) { return p._records || []; } },
    { rel: 'pages/grow/grow.js', tag: 'grow', renders: ['renderGrowth', 'refreshPlan'], view: null },
    { rel: 'pages/garden/garden.js', tag: 'garden', renders: ['loadData'], view: null },
    { rel: 'pages/me/me.js', tag: 'me', renders: ['_applyTheme'], view: null }
  ];

  for (var pi = 0; pi < PAGES.length; pi++) {
    var P = PAGES[pi];
    // 老公第一次进页面：拉到老婆的 feed
    cloudReset(wifeVer, { feeds: [wifeCloudRow] });
    CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer }];
    husbandSetup();
    var mod = loadModules();

    var page = newPage(P.rel);
    tick(mod.sync.POKE_MIN + 1);
    try { await page.onShow(); } catch (e) { /* 桩件环境容忍 */ }
    await drain(60);

    // 老婆又记一条新的（纯云端，不碰老公本地存储）
    cloudReset(wifeVer + 1, { feeds: [wifeCloudRow], careLogs: [wifeCloudRow2] });
    CLOUD.pendingOps = [
      { key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer },
      { key: 'careLogs', id: wifeRec2.id, op: 'upsert', ver: wifeVer + 1 }
    ];

    // 探针挂上去，再跑一次 onShow（已过 5s 节流）
    var log = spyRender(page, P.renders);
    var before = P.view ? P.view(page).length : -1;
    tick(mod.sync.POKE_MIN + 1);
    var err = '';
    try { await page.onShow(); } catch (e) { err = (e && e.message) || String(e); }
    await drain(120);

    var missingMethods = P.renders.filter(function (n) { return log[n] === -1; });
    yes('A-' + P.tag + ' 页面确实挂了 ' + P.renders.join('/'),
        missingMethods.length === 0, missingMethods);
    var anyCalled = P.renders.some(function (n) { return log[n] > 0; });
    yes('A-' + P.tag + ' 拉到新数据后本页重渲染函数被再次调用',
        anyCalled, { calls: log, err: err });
    if (P.view) {
      var after = P.view(page).length;
      var idsA = P.view(page).map(function (r) { return r.id; });
      yes('A-' + P.tag + ' 渲染数量变多（' + before + ' → ' + after + '）', after > before, { before: before, after: after });
      yes('A-' + P.tag + ' 老婆新记的那条真的出现在渲染数据里',
          idsA.indexOf(wifeRec2.id) >= 0, { wantId: wifeRec2.id, got: idsA });
    }
  }

  /* ============================================================
   * B. 无变化省请求 / 节流 / 并发合并
   * ============================================================ */
  sec('B. 无变化真的省：只打 changes，不打 snapshot');
  cloudReset(wifeVer, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [];            // 云端无新变化
  husbandSetup();
  var mB = loadModules();
  CUR['bbg_records'] = [];
  CUR['bbg_sync_ver'] = String(wifeVer);
  tick(11 * 60 * 1000);             // 越过 10 分钟，确保不是被 TTL 跳过
  resetCalls();
  var rB = await mB.sync.poke();
  await drain(20);
  eq('B 云端无变化时 poke 返回', rB, false);
  eq('B 无变化时 changes 调用次数', calls.changes, 1);
  eq('B 无变化时 snapshot 调用次数（应为 0）', calls.snapshot, 0);

  sec('B2. 5 秒最小间隔内重复触发不打网络');
  resetCalls();
  var p1 = mB.sync.poke(); var p2 = mB.sync.poke(); var p3 = mB.sync.poke();
  var rs = await Promise.all([p1, p2, p3]);
  await drain(20);
  eq('B2 间隔内 3 次调用合计 changes', calls.changes, 0);
  yes('B2 三次都返回 false', rs.every(function (x) { return x === false; }), rs);

  sec('B3. 并发调用合并成一次');
  tick(mB.sync.POKE_MIN + 1);
  resetCalls();
  var c1 = mB.sync.poke(); var c2 = mB.sync.poke(); var c3 = mB.sync.poke();
  yes('B3 并发返回同一个 Promise', c1 === c2 && c2 === c3);
  await Promise.all([c1, c2, c3]);
  await drain(20);
  eq('B3 并发只打一次 changes', calls.changes, 1);

  sec('B4. 间隔外正常探测');
  tick(mB.sync.POKE_MIN + 1);
  resetCalls();
  var srv = wifeVer + 3;
  cloudReset(srv, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: srv }];
  var rB4 = await mB.sync.poke();
  await drain(20);
  yes('B4 间隔外有变化时能探测到', rB4 === true || calls.changes === 1, { r: rB4, changes: calls.changes });

  /* ============================================================
   * C. 失败静默
   * ============================================================ */
  sec('C. 异常静默：页面照常可用，不抛错、不白屏');
  var cass = [
    { name: 'changes 抛错', e: { changes: 'boom-changes' }, expectSnap: 0 },
    { name: 'snapshot 抛错', e: { snapshot: 'boom-snapshot' }, expectSnap: 1 }
  ];
  for (var ci = 0; ci < cass.length; ci++) {
    var CA = cass[ci];
    cloudReset(wifeVer + 1, { feeds: [wifeCloudRow] });
    CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer + 1 }];
    CLOUD.err = CA.e;
    husbandSetup();
    CUR['bbg_records'] = [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, title: '本地', sub: '本机' }];
    CUR['bbg_sync_ver'] = '5';
    var mC = loadModules();
    tick(mC.sync.POKE_MIN + 1);
    var threw = false, res = null;
    try { res = await mC.sync.poke(); } catch (e) { threw = true; }
    await drain(20);
    yes('C ' + CA.name + ' → poke 不 reject', !threw);
    yes('C ' + CA.name + ' → 返回 false（页面不重渲染）', res === false, res);
    var loc = await mC.store.listRecordsLocal();
    yes('C ' + CA.name + ' → 本地数据还在（未清空）', loc.length >= 1, loc.length);
  }
  CLOUD.err = { changes: '', snapshot: '' };

  sec('C3. applyServer 抛错时不冒泡');
  cloudReset(wifeVer + 1, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer + 1 }];
  husbandSetup();
  var mC3 = loadModules();
  mC3.store.applyServer = function () { throw new Error('apply boom'); };
  tick(mC3.sync.POKE_MIN + 1);
  var t3 = false, r3 = null;
  try { r3 = await mC3.sync.poke(); } catch (e) { t3 = true; }
  await drain(20);
  yes('C3 applyServer 抛错被吞住', !t3, r3);

  /* ============================================================
   * D. 本地模式零网络
   * ============================================================ */
  sec('D. 本地模式（同步未开启）零网络请求');
  cloudReset(wifeVer, { feeds: [wifeCloudRow] });
  husbandSetup();
  CLOUD.enabled = false;
  var mD = loadModules();
  resetCalls();
  tick(mD.sync.POKE_MIN + 1);
  var rD = await mD.sync.poke();
  await drain(20);
  eq('D 本地模式 poke 返回', rD, false);
  eq('D 本地模式 changes 次数', calls.changes, 0);
  eq('D 本地模式 snapshot 次数', calls.snapshot, 0);
  var pageD = newPage('pages/home/home.js');
  var errD = callNoThrow(pageD, 'onShow');
  eq('D 本地模式首页 onShow 不抛错', errD, '');
  await drain(20);
  eq('D 本地模式首页仍零网络', calls.changes, 0);
  ui.stopPullDownRefresh = 0;
  await pageD.onPullDownRefresh();
  await drain(20);
  yes('D 本地模式下拉刷新也能收尾（停动画）', ui.stopPullDownRefresh > 0, ui.stopPullDownRefresh);
  eq('D 本地模式下拉刷新零网络', calls.changes + calls.snapshot, 0);
  CLOUD.enabled = true;

  /* ============================================================
   * E. 首页下拉刷新
   * ============================================================ */
  sec('E. 首页下拉刷新：强制全量 + 必定收尾');
  cloudReset(wifeVer + 1, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer + 1 }];
  husbandSetup();
  CUR['bbg_records'] = [];
  CUR['bbg_sync_ver'] = '5';
  CUR['bbg_lastPullAt'] = String(NOW);   // 刚拉过：证明下拉不受 10 分钟节流
  var mE = loadModules();
  var pageE = newPage('pages/home/home.js');
  var logE = spyRender(pageE, ['loadRecent']);
  resetCalls();
  ui.stopPullDownRefresh = 0;
  await pageE.onPullDownRefresh();
  await drain(60);
  yes('E 下拉确实走了全量（不受 10 分钟节流）', calls.snapshot >= 1, calls);
  yes('E 下拉后调用了 loadRecent 重渲染', logE.loadRecent > 0, logE);
  yes('E 下拉结束后调用了 stopPullDownRefresh', ui.stopPullDownRefresh > 0, ui.stopPullDownRefresh);
  var renderedE = pageE._raw || [];
  yes('E 下拉后老婆那条真的渲染出来了', JSON.stringify(renderedE).indexOf(wifeRec.id) >= 0, renderedE.length);

  sec('E2. 下拉在网络失败时也必须停动画（不能一直转）');
  cloudReset(wifeVer + 1, { feeds: [wifeCloudRow] });
  CLOUD.err = { changes: 'pull-down-boom' };
  var pageE2 = newPage('pages/home/home.js');
  ui.stopPullDownRefresh = 0;
  await pageE2.onPullDownRefresh();
  await drain(60);
  yes('E2 changes 失败仍停动画', ui.stopPullDownRefresh > 0, ui.stopPullDownRefresh);
  CLOUD.err = { snapshot: 'snap-boom' };
  ui.stopPullDownRefresh = 0;
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer + 1 }];
  var pageE3 = newPage('pages/home/home.js');
  await pageE3.onPullDownRefresh();
  await drain(60);
  yes('E2 snapshot 失败仍停动画', ui.stopPullDownRefresh > 0, ui.stopPullDownRefresh);
  CLOUD.err = { changes: '', snapshot: '' };

  /* ============================================================
   * F. 回归受影响面
   * ============================================================ */
  sec('F1. 10 分钟节流仍在（maybePull / listRecords 没被改坏）');
  cloudReset(wifeVer, { feeds: [wifeCloudRow] });
  husbandSetup();
  CUR['bbg_records'] = [{ id: 'LOCAL-X', type: 'feed', kind: 'formula', amount: 1, t: NOW - 1000, title: '', sub: '' }];
  CUR['bbg_sync_ver'] = String(wifeVer);
  CUR['bbg_lastPullAt'] = String(NOW);
  var mF = loadModules();
  resetCalls();
  var lst = await mF.store.listRecords();
  await drain(20);
  eq('F1 刚拉过时 listRecords 不打网络', calls.changes + calls.snapshot, 0);
  yes('F1 返回本地数据', lst.length >= 1, lst.length);
  tick(11 * 60 * 1000);
  resetCalls();
  await mF.store.listRecords();
  await drain(30);
  yes('F1 过了 10 分钟才探测', calls.changes >= 1, calls);

  sec('F2. 本地有数据且 10 分钟内 → maybePull 不拉全量');
  cloudReset(wifeVer, { feeds: [wifeCloudRow] });
  husbandSetup();
  CUR['bbg_records'] = [{ id: 'LOCAL-Y', type: 'feed', kind: 'formula', amount: 1, t: NOW - 1000, title: '', sub: '' }];
  CUR['bbg_sync_ver'] = String(wifeVer);
  CUR['bbg_lastPullAt'] = String(NOW);
  var mF2 = loadModules();
  resetCalls();
  await mF2.sync.maybePull();
  await drain(20);
  eq('F2 maybePull 被 10 分钟节流挡住', calls.changes + calls.snapshot, 0);
  tick(11 * 60 * 1000);
  resetCalls();
  await mF2.sync.maybePull();
  await drain(30);
  yes('F2 过了节流窗口 maybePull 会拉', calls.changes >= 1, calls);

  sec('F3. 「我的」页「立即同步」仍能强制拉');
  cloudReset(wifeVer + 2, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: wifeVer + 2 }];
  husbandSetup();
  CUR['bbg_records'] = [];
  CUR['bbg_sync_ver'] = String(wifeVer);
  CUR['bbg_lastPullAt'] = String(NOW);
  var mF3 = loadModules();
  resetCalls();
  var pulled = await mF3.sync.pullNow();
  await drain(30);
  yes('F3 pullNow 不受 10 分钟节流（立即同步可用）', calls.changes >= 1 && calls.snapshot >= 1, calls);

  sec('F4. 推送侧未被影响：记一笔仍在约 0.6s 后推上云');
  cloudReset(10, {});
  husbandSetup();
  CUR['bbg_sync_ver'] = '10';
  var mF4 = loadModules();
  resetCalls();
  await mF4.store.addRecord({ type: 'feed', kind: 'breast', amount: 0, t: NOW });
  await drain(10);
  eq('F4 入队瞬间还没发（防抖生效）', calls.pushOps, 0);
  await drain(700);
  yes('F4 约 0.6s 后推一次', calls.pushOps >= 1, calls.pushOps);

  sec('F5. 两台设备各记一条、时间戳接近 → 合并后两条都在，不丢不重');
  var t0 = NOW;
  cloudReset(20, {});
  setup(20);
  var mA5 = loadModules();
  var recA = await mA5.store.addRecord({ type: 'feed', kind: 'formula', amount: 100, t: t0 });
  var rowA = mapper.toSync(recA).rec;
  // B 设备自己的一条（时间戳与 A 差 1 秒）
  cloudReset(20, { feeds: [rowA] });
  CUR = {};
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '20';
  var mB5 = loadModules();
  var recB = await mB5.store.addRecord({ type: 'feed', kind: 'formula', amount: 110, t: t0 + 1000 });
  var rowB = mapper.toSync(recB).rec;
  // 云上现在两条都有；B 本地只有自己那条
  cloudReset(22, { feeds: [rowA, rowB] });
  CLOUD.pendingOps = [
    { key: 'feeds', id: rowA.id, op: 'upsert', ver: 21 },
    { key: 'feeds', id: rowB.id, op: 'upsert', ver: 22 }
  ];
  CUR['bbg_sync_ver'] = '20';
  tick(mB5.sync.POKE_MIN + 1);
  var gotMb = await mB5.sync.poke();
  await drain(40);
  var merged = await mB5.store.listRecordsLocal();
  var ids = merged.map(function (r) { return r.id; });
  yes('F5 B 端合并后有 A 的那条', ids.indexOf(recA.id) >= 0, ids);
  yes('F5 B 端合并后有 B 自己的那条', ids.indexOf(recB.id) >= 0, ids);
  var dupA = ids.filter(function (x) { return x === recA.id; }).length;
  var dupB = ids.filter(function (x) { return x === recB.id; }).length;
  eq('F5 A 那条不重复', dupA, 1);
  eq('F5 B 那条不重复', dupB, 1);

  sec('F6. 本地待推记录不被云端快照覆盖（保护还在队列里的）');
  cloudReset(30, { feeds: [rowA] });
  CLOUD.pendingOps = [{ key: 'feeds', id: rowA.id, op: 'upsert', ver: 31 }];
  CUR = {};
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '30';
  var mF6 = loadModules();
  var localOnly = await mF6.store.addRecord({ type: 'diaper', kind: 'poo', t: NOW - 500 });
  await drain(10);   // 故意不 flush：这条还躺在离线队列里
  var pending = mF6.sync.pendingCount();
  yes('F6 本地确实还有待推 op', pending >= 1, pending);
  CUR['bbg_sync_ver'] = '30';
  tick(mF6.sync.POKE_MIN + 1);
  await mF6.sync.poke();
  await drain(40);
  var after6 = await mF6.store.listRecordsLocal();
  var ids6 = after6.map(function (r) { return r.id; });
  yes('F6 快照里没有它，但仍被保护在本地', ids6.indexOf(localOnly.id) >= 0, ids6);

  sec('F7. 上一版「吸奶独立」没被带坏（首页喂养计数剔除吸奶）');
  // 直接核对 supernode 计数口径：pump 不进「喂奶次数」
  var resF7 = null;
  try {
    var logMod = require(path.join(ROOT, 'utils/timeline.js'));
    resF7 = typeof logMod === 'object' ? 'ok' : 'missing';
  } catch (e) { resF7 = 'err:' + e.message; }
  // 更实的方式：跑一遍上一版的自检脚本
  var prev = null;
  try {
    var cp = require('child_process');
    var out = cp.execSync('node work/pump_count_selftest.js', { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    prev = /失败\s*(\d+)/.exec(out) || /通过\s*(\d+)[^\d]*失败\s*(\d+)/.exec(out);
    prev = { raw: out.trim().split('\n').pop(), failCount: (function () {
      var m = /失败\s*(\d+)/.exec(out); return m ? parseInt(m[1], 10) : -1;
    })() };
  } catch (e) {
    prev = { err: 'pump_count_selftest 跑不起来: ' + ((e && e.message) || e) };
  }
  yes('F7 上一版吸奶计数自检仍全绿', prev && prev.failCount === 0, prev);

  /* ============================================================
   * G. 云端调用量实测
   * ============================================================ */
  sec('G. 云端调用量实测（驱动真实 poke，不靠估算）');
  cloudReset(50, { feeds: [wifeCloudRow] });
  husbandSetup();
  CUR['bbg_sync_ver'] = '50';
  CUR['bbg_lastPullAt'] = String(NOW);
  CLOUD.pendingOps = [];
  var mG = loadModules();
  var sw = (require('child_process'));
  async function simulateTabSwitches(n, gapMs, label) {
    resetCalls();
    for (var i = 0; i < n; i++) {
      tick(gapMs);
      mG.sync.poke();
      await drain(5);
      await mG.sync.poke().catch(function () {});
    }
    await drain(30);
    console.log('  · ' + label + '：' + n + ' 次切 tab（间隔 ' + (gapMs / 1000) + 's）→ changes=' +
      calls.changes + ' snapshot=' + calls.snapshot);
    return { changes: calls.changes, snapshot: calls.snapshot };
  }
  var g1 = await simulateTabSwitches(60, 30000, '常规切 tab');       // 每分钟切一次，连切 30 分钟
  var g2 = await simulateTabSwitches(60, 3000, '快速切 tab');        // 每 3 秒切一次，连切 3 分钟
  var g3 = await simulateTabSwitches(30, 1000, '疯狂切 tab');        // 每 1 秒切一次

  // 下拉刷新狂拉：完全无节流
  resetCalls();
  cloudReset(51, { feeds: [wifeCloudRow] });
  CLOUD.pendingOps = [{ key: 'feeds', id: wifeRec.id, op: 'upsert', ver: 51 }];
  for (var k = 0; k < 20; k++) { await mG.sync.pullNow(); await drain(2); }
  await drain(30);
  console.log('  · 下拉刷新狂拉 20 次 → changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  var gPull = { changes: calls.changes, snapshot: calls.snapshot };

  /* ============================================================ */
  console.log('\n==============================================');
  console.log('QA 增量验收：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  if (fail) {
    console.log('\n失败明细：');
    failures.forEach(function (f, i) { console.log('  ' + (i + 1) + ') ' + f); });
  }
  console.log('==============================================');
  console.log('[G] 常规切tab 30min/60次: changes=' + g1.changes + ' snapshot=' + g1.snapshot);
  console.log('[G] 快速切tab 3min/60次: changes=' + g2.changes + ' snapshot=' + g2.snapshot);
  console.log('[G] 疯狂切tab 30次/30s: changes=' + g3.changes + ' snapshot=' + g3.snapshot);
  console.log('[G] 下拉刷新 20 次: changes=' + gPull.changes + ' snapshot=' + gPull.snapshot);
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) { console.error('HARNESS ERROR', e); process.exit(2); });

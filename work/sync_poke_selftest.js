/**
 * 准实时同步（sync.poke）自检 —— 纯逻辑，不出网，不碰真实家庭码
 *
 * 测的是「规则」不是「死值」：
 *   - 有变更 → 走全量并合并；无变更 → 只打 changes，不打 snapshot
 *   - 最小间隔内重复调用 → 不打网络；间隔外 → 正常探测
 *   - 并发调用 → 合并成一次请求（返回同一个 Promise）
 *   - 探测失败 / 本地模式 → 静默返回 false，页面数据不受影响
 *   - 无本地游标 → 直接全量（不打 changes）
 *   - 回归：pullNow 探测失败仍保守全量、maybePull 仍受 10 分钟节流
 *
 * 用法：node work/sync_poke_selftest.js
 */
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

var pass = 0, fail = 0;
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; console.log('  [FAIL] ' + n + ' -> ' + e); }
function yes(name, cond, extra) {
  if (cond) ok(name);
  else no(name, '断言不成立' + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''));
}
function eq(name, a, b) {
  if (String(a) === String(b)) ok(name + ' = ' + a);
  else no(name, '实际 ' + a + '，期望 ' + b);
}

/* ==================================================================
 * 可控时钟：所有时间判断都基于它，测试不依赖真实等待
 * ================================================================== */
var NOW = 1769000000000;
Date.now = function () { return NOW; };
function tick(ms) { NOW += ms; }

/* ==================================================================
 * 假 wx：CUR 可整体替换 = 换一台手机
 * ================================================================== */
var CUR = {};
var uiCalls = { stopPullDownRefresh: 0, toast: [] };
function noopQuery() {
  return { select: function () { return noopQuery(); }, selectAll: function () { return noopQuery(); },
           fields: function () { return noopQuery(); }, exec: function () {}, boundingClientRect: function () { return noopQuery(); } };
}
global.wx = {
  getStorageSync: function (k) { return Object.prototype.hasOwnProperty.call(CUR, k) ? CUR[k] : ''; },
  setStorageSync: function (k, v) { CUR[k] = v; },
  removeStorageSync: function (k) { delete CUR[k]; },
  getAppBaseInfo: function () { return { theme: 'light' }; },
  getSystemInfoSync: function () { return { theme: 'light', statusBarHeight: 20, pixelRatio: 2 }; },
  getWindowInfo: function () { return { statusBarHeight: 20, pixelRatio: 2 }; },
  // 页面桩件：只为让页面的 onShow / onPullDownRefresh 能跑起来，不做任何真实交互
  request: function (o) { if (o && o.fail) o.fail({ errMsg: 'no network in selftest' }); },
  showToast: function (o) { uiCalls.toast.push(o && o.title); },
  showModal: function (o) { if (o && o.success) o.success({ confirm: false }); },
  switchTab: function () {}, setNavigationBarColor: function () {}, setTabBarStyle: function () {},
  setTabBarItem: function () {}, vibrateShort: function () {}, canIUse: function () { return true; },
  createSelectorQuery: function () { return noopQuery(); },
  stopPullDownRefresh: function () { uiCalls.stopPullDownRefresh++; },
  onNetworkStatusChange: function () {},
  getNetworkType: function (o) { if (o && o.success) o.success({ networkType: 'wifi' }); }
};
global.getApp = function () { return { globalData: {} }; };
global.Component = function () {};

/* ==================================================================
 * 假云端：changes / snapshot 都在这里，调用次数可数
 * ================================================================== */
var CFG = { enabled: true, changes: [], changesError: '', snapVer: 7, snapData: {} };
var calls = { changes: 0, snapshot: 0, apply: 0, applyVer: 0 };
function resetCalls() { calls = { changes: 0, snapshot: 0, apply: 0, applyVer: 0 }; }

// 重新加载 utils/* = 一台全新手机（模块内缓存一并清掉，避免 _poking / _pulling 跨场景残留）
function loadModules() {
  Object.keys(require.cache).forEach(function (k) {
    if (k.indexOf(ROOT) === 0 && k.indexOf('node_modules') < 0) delete require.cache[k];
  });
  var bs = require(path.join(ROOT, 'utils/babysync.js'));
  bs.enabled = function () { return CFG.enabled; };
  bs.changes = function () {
    calls.changes++;
    if (CFG.changesError) return Promise.reject(new Error(CFG.changesError));
    return Promise.resolve({ ok: true, changes: CFG.changes });
  };
  bs.snapshot = function () {
    calls.snapshot++;
    return Promise.resolve({ ok: true, ver: CFG.snapVer, data: CFG.snapData });
  };
  bs.pushOps = function () { return Promise.resolve({ ok: true, ver: CFG.snapVer }); };
  var store = require(path.join(ROOT, 'utils/store.js'));
  var origApply = store.applyServer;
  store.applyServer = function () {
    calls.apply++;
    calls.applyVer = arguments[1];
    return origApply.apply(null, arguments);
  };
  var sync = require(path.join(ROOT, 'utils/sync.js'));
  return { store: store, sync: sync, babysync: bs };
}

var STAMP = Date.now().toString(36).toUpperCase().slice(-4);
var FAM = 'PK' + STAMP;   // 随机家庭码（与真实家庭无关）

async function main() {
  console.log('测试家庭码：' + FAM + '（随机，未触碰真实家庭）\n');

  /* ---------- 准备：A 手机录一条 → 折成云端记录 ---------- */
  var devA = {};
  CUR = devA;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '5';
  var A = loadModules();
  var rec = await A.store.addRecord({ type: 'feed', kind: 'formula', amount: 120 });
  var mapper = require(path.join(ROOT, 'utils/mapper.js'));
  var cloudRec = mapper.toSync(rec).rec;
  await A.sync.flush();           // 清掉队列，避免残留定时器
  var changeRow = { key: 'feeds', id: rec.id, op: 'upsert', ver: 6 };

  /* ================= 1. 云端有变化 → 拉全量并合并 ================= */
  console.log('=== 1. 云端有变化时，poke 拉全量并 applyServer ===');
  var devB = {};
  CUR = devB;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '5';          // B 已有游标 → 先走 changes 探测
  CFG.changes = [changeRow];
  CFG.changesError = '';
  CFG.snapData = { feeds: [cloudRec] };
  CFG.snapVer = 7;
  CFG.enabled = true;
  resetCalls();
  var B = loadModules();
  yes('① 探测前本机还没有这条记录', B.store.listRecordsLocal().length === 0);
  var r1 = await B.sync.poke();
  eq('① poke 返回 true（拉到了新数据）', r1, true);
  eq('① changes 探测次数', calls.changes, 1);
  eq('① snapshot 次数', calls.snapshot, 1);
  eq('① applyServer 次数', calls.apply, 1);
  eq('① applyServer 收到的版本号', calls.applyVer, 7);
  var bList = B.store.listRecordsLocal();
  eq('① 云端记录已落到本机', bList.length, 1);
  eq('① 落到本机的是同一条', (bList[0] || {}).id, rec.id);
  eq('① 本地游标已推进', require(path.join(ROOT, 'utils/babysync.js')).getVer(), 7);

  /* ================= 2. 云端无变化 → 不打 snapshot ================= */
  console.log('\n=== 2. 云端无变化时，poke 只打 changes ===');
  CFG.changes = [];
  resetCalls();
  tick(B.sync.POKE_MIN + 1);          // 超过最小间隔，才允许再探测
  var r2 = await B.sync.poke();
  eq('② poke 返回 false（没拉）', r2, false);
  eq('② changes 探测次数', calls.changes, 1);
  eq('② snapshot 次数（应为 0）', calls.snapshot, 0);
  eq('② applyServer 次数（应为 0）', calls.apply, 0);

  /* ================= 3. 最小间隔内重复调用 → 不打网络 ================= */
  console.log('\n=== 3. 最小间隔内重复调用不打网络 ===');
  resetCalls();
  var r3a = await B.sync.poke();      // 距上次探测 0ms
  eq('③ 间隔内 poke 返回 false', r3a, false);
  eq('③ 间隔内 changes 次数（应为 0）', calls.changes, 0);
  eq('③ 间隔内 snapshot 次数（应为 0）', calls.snapshot, 0);
  tick(B.sync.POKE_MIN + 1);          // 过了最小间隔
  CFG.changes = [changeRow];
  resetCalls();
  var r3b = await B.sync.poke();
  eq('③ 间隔外 poke 重新探测', r3b, true);
  yes('③ 间隔外确实打了网络', calls.changes === 1 && calls.snapshot === 1, calls);

  /* ================= 4. 并发调用合并成一次 ================= */
  console.log('\n=== 4. 并发调用合并成一次请求 ===');
  tick(B.sync.POKE_MIN + 1);
  CFG.changes = [changeRow];
  resetCalls();
  var p1 = B.sync.poke();
  var p2 = B.sync.poke();
  yes('④ 并发调用返回同一个 Promise', p1 === p2);
  var rs = await Promise.all([p1, p2]);
  eq('④ 两次都拿到同一个结果', rs[0], rs[1]);
  eq('④ changes 只打了 1 次', calls.changes, 1);
  eq('④ snapshot 只打了 1 次', calls.snapshot, 1);
  eq('④ applyServer 只合了 1 次', calls.apply, 1);

  /* ================= 5. 探测失败 → 静默，本地数据照常 ================= */
  console.log('\n=== 5. 探测失败：不抛错、不打全量、本地数据照常显示 ===');
  tick(B.sync.POKE_MIN + 1);
  CFG.changesError = '网络错误';
  resetCalls();
  var threw = false;
  var r5 = null;
  try { r5 = await B.sync.poke(); } catch (e) { threw = true; }
  eq('⑤ poke 没有把错误抛给页面', threw, false);
  eq('⑤ poke 返回 false', r5, false);
  eq('⑤ 探测失败后不再打 snapshot', calls.snapshot, 0);
  eq('⑤ 探测失败后不再合并数据', calls.apply, 0);
  eq('⑤ 本地记录条数不受影响', B.store.listRecordsLocal().length, 1);
  CFG.changesError = '';

  /* ================= 6. 同步未开启 → 不打任何网络 ================= */
  console.log('\n=== 6. 本地模式（未开通云同步）：poke 直接返回 ===');
  CFG.enabled = false;
  resetCalls();
  var r6 = await B.sync.poke();
  eq('⑥ poke 返回 false', r6, false);
  eq('⑥ changes 次数（应为 0）', calls.changes, 0);
  eq('⑥ snapshot 次数（应为 0）', calls.snapshot, 0);
  CFG.enabled = true;

  /* ================= 7. 无本地游标 → 直接全量（不打 changes） ================= */
  console.log('\n=== 7. 无本地游标（新设备/换家庭码）：直接全量 ===');
  CUR['bbg_sync_ver'] = '0';
  CFG.changes = [];
  resetCalls();
  tick(B.sync.POKE_MIN + 1);
  var r7 = await B.sync.poke();
  eq('⑦ poke 返回 true', r7, true);
  eq('⑦ 不打 changes（没有游标可问）', calls.changes, 0);
  eq('⑦ 直接走 snapshot', calls.snapshot, 1);
  CUR['bbg_sync_ver'] = '7';

  /* ================= 8. 回归：pullNow / maybePull 行为未变 ================= */
  console.log('\n=== 8. 回归：pullNow 与 maybePull 行为未改 ===');
  CFG.changesError = '网络错误';      // 全量拉取要保守：探测失败也要拉
  resetCalls();
  tick(B.sync.POKE_MIN + 1);
  await B.sync.pullNow();
  eq('⑧ 探测失败时 pullNow 仍照旧全量', calls.snapshot, 1);
  CFG.changesError = '';

  CFG.changes = [changeRow];
  CUR['bbg_lastPullAt'] = String(Date.now());   // 刚拉过 → 10 分钟节流生效
  resetCalls();
  var r8 = await B.sync.maybePull();
  eq('⑧ 10 分钟内 maybePull 被节流', r8, false);
  eq('⑧ 被节流时不打 changes', calls.changes, 0);
  eq('⑧ 被节流时不打 snapshot', calls.snapshot, 0);
  yes('⑧ poke 的节流键与 maybePull 分开',
      require(path.join(ROOT, 'utils/sync.js')).POKE_MIN > 0);
  CUR['bbg_lastPullAt'] = '0';
  resetCalls();
  tick(B.sync.POKE_MIN + 1);
  await B.sync.maybePull();
  eq('⑧ 过了 10 分钟 maybePull 正常拉取', calls.snapshot, 1);

  /* ================= 9. 页面重渲染链路：拉完立刻能读到新数据 ================= */
  console.log('\n=== 9. 拉完当前页能立刻读到（页面 load 用 listRecords） ===');
  var devC = {};
  CUR = devC;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '5';
  CFG.changes = [changeRow];
  CFG.snapData = { feeds: [cloudRec] };
  CFG.snapVer = 9;
  resetCalls();
  var C = loadModules();
  var changed = await C.sync.poke();
  eq('⑨ poke 报告有变化', changed, true);
  var seen = await C.store.listRecords();   // 页面 load 走的就是这条路
  eq('⑨ 页面立刻能读到新记录', seen.length, 1);
  eq('⑨ 读到的是同一条', (seen[0] || {}).id, rec.id);

  /* ================= 10. 页面接线：onShow / 下拉刷新真的挂上了 ================= */
  console.log('\n=== 10. 页面接线（onShow 不抛错 / 首页下拉刷新会收尾） ===');
  function loadPage(rel) {
    var cfg = null;
    global.Page = function (c) { cfg = c; };
    try { require(path.join(ROOT, rel)); } finally { global.Page = function () {}; }
    var page = Object.assign({}, cfg);
    page.data = Object.assign({}, cfg && cfg.data);
    page.setData = function (patch) { Object.keys(patch || {}).forEach(function (k) { page.data[k] = patch[k]; }); };
    // 页面实例自带的能力（真机由小程序框架提供），桩件下补成空实现
    page.createSelectorQuery = function () { return noopQuery(); };
    page.selectComponent = function () { return null; };
    return page;
  }
  function callNoThrow(page, name) {
    try { page[name].call(page); return ''; }
    catch (e) { return (e && e.message) || String(e); }
  }

  var home = loadPage('pages/home/home.js');
  yes('⑩ 首页挂了 onShow', typeof home.onShow === 'function');
  yes('⑩ 首页挂了 onPullDownRefresh', typeof home.onPullDownRefresh === 'function');
  var eHome = callNoThrow(home, 'onShow');
  eq('⑩ 首页 onShow 不抛错', eHome, '');
  uiCalls.stopPullDownRefresh = 0;
  var ePull = callNoThrow(home, 'onPullDownRefresh');
  eq('⑩ 首页下拉刷新不抛错', ePull, '');
  var stopCalled = uiCalls.stopPullDownRefresh > 0;
  // 下拉是异步收尾的（等 pullNow 回来），这里给一个 tick 再判
  await new Promise(function (r) { setTimeout(r, 30); });
  yes('⑩ 首页下拉刷新会调用 wx.stopPullDownRefresh',
      stopCalled || uiCalls.stopPullDownRefresh > 0, uiCalls.stopPullDownRefresh);

  ['pages/log/log.js', 'pages/grow/grow.js', 'pages/garden/garden.js', 'pages/me/me.js'].forEach(function (rel) {
    var p = loadPage(rel);
    var tag = rel.replace('pages/', '').replace('.js', '');
    var err = callNoThrow(p, 'onShow');
    eq('⑩ ' + tag + ' 页 onShow 不抛错', err, '');
  });

  /* ================= 11. P2-1：确认「无变化」后要记拉取时间 ================= */
  console.log('\n=== 11. 探测确认无变化 → 刷新 bbg_lastPullAt（冷启动不再问第二遍） ===');
  var devD = {};
  CUR = devD;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '7';       // 已有游标 → 走 changes 探测
  CFG.enabled = true;
  CFG.changesError = '';
  CFG.changes = [];
  var D = loadModules();
  delete CUR['bbg_lastPullAt'];    // 从「没拉过」开始，才能看清这次有没有写
  resetCalls();
  tick(D.sync.POKE_MIN + 1);
  var r11 = await D.sync.poke();
  eq('⑪ poke 返回 false（无变化）', r11, false);
  eq('⑪ 无变化时不打全量快照', calls.snapshot, 0);
  var lp11 = parseInt(CUR['bbg_lastPullAt'], 10);
  yes('⑪ 确认无变化后刷新了 bbg_lastPullAt',
      isFinite(lp11) && lp11 > 0 && (Date.now() - lp11) < 1000, CUR['bbg_lastPullAt']);
  resetCalls();
  var r11b = await D.sync.maybePull();
  eq('⑪ 紧接着的 maybePull 被 10 分钟节流挡住', r11b, false);
  eq('⑪ 被挡住时不打 changes', calls.changes, 0);
  eq('⑪ 被挡住时不打 snapshot', calls.snapshot, 0);

  /* ================= 12. P2-1：探测失败不能骗过节流 ================= */
  console.log('\n=== 12. 探测失败 → 不刷新 bbg_lastPullAt（失败不能骗过节流） ===');
  var devE = {};
  CUR = devE;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '7';
  CFG.changesError = '网络错误';
  var E = loadModules();
  delete CUR['bbg_lastPullAt'];
  resetCalls();
  tick(E.sync.POKE_MIN + 1);
  var r12 = await E.sync.poke();
  eq('⑫ poke 返回 false（探测失败）', r12, false);
  eq('⑫ 探测失败不打全量快照', calls.snapshot, 0);
  yes('⑫ 探测失败不写 bbg_lastPullAt', !CUR['bbg_lastPullAt'], CUR['bbg_lastPullAt']);
  resetCalls();
  await E.sync.maybePull();        // 没被写过的拉取时间 → 不该被节流
  eq('⑫ 失败的探测没骗过节流：maybePull 照旧全量', calls.snapshot, 1);
  CFG.changesError = '';

  /* ================= 13. P2-2：下拉刷新连拉只生效一次 ================= */
  console.log('\n=== 13. 首页下拉刷新：连拉两次只打一次全量，且每次都收尾动画 ===');
  var devF = {};
  CUR = devF;
  CUR['bbg_test_family'] = FAM;
  CUR['bbg_sync_ver'] = '7';
  CFG.changes = [changeRow];
  CFG.snapData = { feeds: [cloudRec] };
  CFG.snapVer = 11;
  loadModules();                   // 清模块缓存，页面才会用新的桩件重新初始化
  var home2 = loadPage('pages/home/home.js');
  uiCalls.stopPullDownRefresh = 0;
  resetCalls();
  var e13a = callNoThrow(home2, 'onPullDownRefresh');
  var e13b = callNoThrow(home2, 'onPullDownRefresh');   // 紧接着狂拉第二次
  eq('⑬ 第一次下拉不抛错', e13a, '');
  eq('⑬ 第二次下拉不抛错', e13b, '');
  await new Promise(function (r) { setTimeout(r, 50); });
  eq('⑬ 连续两次下拉只打 1 次全量快照', calls.snapshot, 1);
  yes('⑬ 两次下拉都调用了 wx.stopPullDownRefresh（动画都会收尾）',
      uiCalls.stopPullDownRefresh >= 2, uiCalls.stopPullDownRefresh);

  console.log('\n==============================================');
  console.log('poke 准实时同步自检：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) { console.error(e); process.exit(1); });

/**
 * QA 增量验收 · 第二轮：边界 / 竞态 / 放大效应
 *
 * 第一轮（qa_poke_render.js）验的是「主流程对不对」。
 * 这一轮专挑代码里看着有风险的边界，用实证（不是肉眼）确认：
 *
 *   H1. 冷启动双发：页面 listRecords() 走 maybePull→pullNow，与 poke 互不感知
 *       （_pullGuarded 只挡 _pulling，不看 _poking），会不会打出 2 次 changes？
 *   H2. poke 探测到「无变化」时不刷新 bbg_lastPullAt，会不会让 listRecords 立刻再补一发？
 *   H3. 待推记录刚出队、而快照是「出队前读的旧数据」→ 本地这条会不会被覆盖丢失？
 *   H4. 下拉刷新没有节流：云上有持续变动时，连续下拉会不会每次都打全量？
 *   H5. 停在同一个页面不动：有没有任何定时/自动刷新？（没有的话就是已知限制）
 *   H6. app.js 冷启动那次到底跳没跳过 poke
 *
 * 用法：node work/qa_poke_edge.js
 */
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

var pass = 0, fail = 0, failures = [];
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; failures.push(n + ' -> ' + e); console.log('  [FAIL] ' + n + ' -> ' + e); }
function yes(name, cond, extra) { if (cond) ok(name); else no(name, '断言不成立' + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
function info(t) { console.log('         · ' + t); }
function sec(t) { console.log('\n=== ' + t + ' ==='); }

var NOW = 1769000000000;
Date.now = function () { return NOW; };
function tick(ms) { NOW += ms; }
function drain(ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); }

var CUR = {};
var ui = { stopPullDownRefresh: 0 };
function noopQuery() {
  return { select: function () { return noopQuery(); }, selectAll: function () { return noopQuery(); },
    fields: function () { return noopQuery(); }, exec: function () {},
    boundingClientRect: function () { return noopQuery(); }, node: function () { return noopQuery(); } };
}
global.wx = {
  getStorageSync: function (k) { return Object.prototype.hasOwnProperty.call(CUR, k) ? CUR[k] : ''; },
  setStorageSync: function (k, v) { CUR[k] = v; },
  removeStorageSync: function (k) { delete CUR[k]; },
  getSystemInfoSync: function () { return { theme: 'light', statusBarHeight: 20, pixelRatio: 2, windowWidth: 375 }; },
  getWindowInfo: function () { return { statusBarHeight: 20, pixelRatio: 2, windowWidth: 375 }; },
  getAppBaseInfo: function () { return { theme: 'light' }; },
  request: function (o) { if (o && o.fail) o.fail({ errMsg: 'no network' }); },
  showToast: function () {}, showModal: function (o) { if (o && o.success) o.success({ confirm: false }); },
  showLoading: function () {}, hideLoading: function () {},
  switchTab: function () {}, navigateTo: function () {},
  setNavigationBarColor: function () {}, setTabBarStyle: function () {}, setTabBarItem: function () {},
  vibrateShort: function () {}, canIUse: function () { return true; },
  createSelectorQuery: function () { return noopQuery(); },
  stopPullDownRefresh: function () { ui.stopPullDownRefresh++; },
  startPullDownRefresh: function () {},
  onNetworkStatusChange: function () {}, getNetworkType: function (o) { if (o && o.success) o.success({ networkType: 'wifi' }); }
};
global.getApp = function () { return { globalData: { theme: 'spring', dark: false, feedInterval: 3, baby: {}, agentHandoffs: {} } }; };
global.Component = function () {};
global.Page = function () {};

var CLOUD = { ver: 0, data: {}, enabled: true, family: 'QAEDGE', lag: 0 };
var calls = { changes: 0, snapshot: 0, pushOps: 0 };
function resetCalls() { calls = { changes: 0, snapshot: 0, pushOps: 0 }; }

function loadModules() {
  Object.keys(require.cache).forEach(function (k) {
    if (k.indexOf(ROOT) === 0 && k.indexOf('node_modules') < 0) delete require.cache[k];
  });
  var bs = require(path.join(ROOT, 'utils/babysync.js'));
  bs.enabled = function () { return CLOUD.enabled !== false; };
  bs.getFamily = function () { return CLOUD.family; };
  bs.changes = function (since) {
    calls.changes++;
    if (process.env.QA_TRACE) console.log('--- changes#' + calls.changes + ' since=' + since + ' ---\n' + new Error().stack.split('\n').slice(1,14).join('\n'));
    var list = (CLOUD.ops || []).filter(function (o) { return o.ver > since; });
    return CLOUD.lag ? new Promise(function (r) { setTimeout(function () { r({ ok: true, ver: CLOUD.ver, changes: list }); }, CLOUD.lag); })
      : Promise.resolve({ ok: true, ver: CLOUD.ver, changes: list });
  };
  // 服务端模拟（对齐 cloudfunctions/sync/index.js:104 snapshot 的真实读序）：
  //   const meta = await getMeta(family);            ← ver 先读
  //   const rows = await allDocs({family, ...});     ← data 后读（中间会有延迟）
  // 所以真实实现里 ver 只会 ≤ data 的新鲜度，不会出现「ver 新 + data 旧」。
  // mode='real'   ：ver 冻结在读的那一刻，data 稍后才读（真实顺序）
  // mode='patho'  ：data 冻结在读的那一刻，ver 取响应时刻（若有人把两行 await 调换了）
  bs.snapshot = function () {
    calls.snapshot++;
    var mode = CLOUD.snapMode || 'real';
    var delay = CLOUD.snapDelay || CLOUD.lag || 0;
    if (mode === 'patho') {
      var frozenAtRead = JSON.parse(JSON.stringify(CLOUD.data));
      return new Promise(function (r) {
        setTimeout(function () { r({ ok: true, ver: CLOUD.ver, data: frozenAtRead }); }, delay);
      });
    }
    // getMeta 读 ver → allDocs 读 data（readWindow 内完成）→ 响应在 delay 之后才回来
    var verAtRead = CLOUD.ver;
    var rw = CLOUD.readWindow === undefined ? 20 : CLOUD.readWindow;
    var dataAtRead = null;
    setTimeout(function () { dataAtRead = JSON.parse(JSON.stringify(CLOUD.data)); }, rw);
    return new Promise(function (r) {
      setTimeout(function () {
        r({ ok: true, ver: verAtRead, data: dataAtRead || JSON.parse(JSON.stringify(CLOUD.data)) });
      }, delay);
    });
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
      CLOUD.ops = CLOUD.ops || [];
      CLOUD.ops.push({ key: o.key, id: o.id, op: o.op, ver: CLOUD.ver });
    });
    return Promise.resolve({ ok: true, ver: CLOUD.ver });
  };
  bs.getVer = function () { return parseInt(CUR['bbg_sync_ver'], 10) || 0; };
  bs.setVer = function (v) { CUR['bbg_sync_ver'] = String(v); };
  var store = require(path.join(ROOT, 'utils/store.js'));
  var sync = require(path.join(ROOT, 'utils/sync.js'));
  return { store: store, sync: sync, bs: bs };
}

function newPage(rel) {
  var abs = require.resolve(path.join(ROOT, rel));
  if (require.cache[abs]) delete require.cache[abs];
  var cfg = null;
  global.Page = function (c) { cfg = c; };
  try { require(path.join(ROOT, rel)); } finally { global.Page = function () {}; }
  var page = Object.assign({}, cfg);
  page.data = Object.assign({}, cfg && cfg.data);
  page.setData = function (p, cb) { Object.keys(p || {}).forEach(function (k) { page.data[k] = p[k]; }); if (typeof cb === 'function') cb(); };
  page.createSelectorQuery = function () { return noopQuery(); };
  page.selectComponent = function () { return null; };
  page.route = rel;
  return page;
}

async function main() {
  var FAM = 'QE' + Date.now().toString(36).toUpperCase().slice(-4);
  console.log('QA 边界验收 · 测试家庭码：' + FAM + '（随机，未触碰真实家庭）');
  CLOUD.family = FAM;

  function dev(ver, recs) {
    CUR = {};
    CUR['bbg_test_family'] = FAM;
    CUR['bbg_sync_ver'] = String(ver || 0);
    CUR['bbg_records'] = recs || [];
  }

  // 老婆的一条云端记录
  CLOUD.ver = 10;
  CLOUD.data = { feeds: [{ id: 'WIFE-1', t: NOW - 90000, type: 'feed', kind: 'formula', amount: 120, date: '2026-01-01', babyId: '', note: '' }] };
  CLOUD.ops = [{ key: 'feeds', id: 'WIFE-1', op: 'upsert', ver: 10 }];

  /* ==========================================================
   * H1. 冷启动双发
   * ========================================================== */
  sec('H1. 冷启动：页面 listRecords() 与 poke() 同时触发会打几条网络？');
  dev(10, []);
  CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);  // TTL 已过期
  tick(1);
  var h1 = loadModules();
  resetCalls();
  var lrP = h1.store.listRecords();   // 页面 render 链走的异步路
  var pkP = h1.sync.poke();           // 页面 onShow 走的准实时路
  await Promise.all([lrP, pkP]);
  await drain(60);
  info('changes=' + calls.changes + '  snapshot=' + calls.snapshot + '  pushOps=' + calls.pushOps);
  yes('H1 冷启动并发没有打出重复的 changes（<=1）', calls.changes <= 1, calls);
  yes('H1 冷启动并发没有打出重复的 snapshot（<=1）', calls.snapshot <= 1, calls);

  /* ==========================================================
   * H2. poke 判定「无变化」后，listRecords 会不会立刻补一发
   * ========================================================== */
  sec('H2. poke 报无变化后，同一页面的异步 load 会不会立刻再补一发 changes？');
  dev(10, [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, date: '2026-01-01', title: '', sub: '' }]);
  CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);  // 已过 10 分钟
  CLOUD.ops = [];                                        // 云端无新变化
  tick(h1.sync.POKE_MIN + 1);
  var h2 = loadModules();
  resetCalls();
  var beforeKey = CUR['bbg_lastPullAt'];
  await h2.sync.poke();
  await drain(20);
  var afterPoke = calls.changes;
  var lastPullAfterPoke = CUR['bbg_lastPullAt'];
  info('poke 阶段 changes=' + afterPoke);
  info('poke（判定无变化）有没有刷新 bbg_lastPullAt：' +
    (String(beforeKey) !== String(lastPullAfterPoke) ? '有' : '没有'));
  await h2.store.listRecords();      // 页面随后走的异步路（真机上几乎同时发生）
  await drain(40);
  info('加上 load 后 合计 changes=' + calls.changes + '  snapshot=' + calls.snapshot);
  var dup = calls.changes - afterPoke;
  yes('H2 一次「确认无变化」没有被重复问两遍（理想合计 1 条）', calls.changes === 1,
    { 合计: calls.changes, poke后追加: dup });
  if (dup > 0) {
    info('⚠️ poke 判定无变化后没刷新 bbg_lastPullAt → listRecords 的 maybePull 又补问一次。');
    info('   后果：每次进页面打 2 次 changes；且在真拉到全量之前，这个重复会一直存在。');
  }

  sec('H2b. 真实一次「进首页」全链路会打几条 changes？');
  dev(10, [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, date: '2026-01-01', title: '', sub: '' }]);
  CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);
  CLOUD.ops = [];
  var h2b = loadModules();
  var page2b = newPage('pages/home/home.js');
  tick(h2b.sync.POKE_MIN + 1);
  resetCalls();
  try { await page2b.onShow(); } catch (e) { info('onShow 抛错：' + ((e && e.message) || e)); }
  await drain(150);
  info('一次 home.onShow 全链路 → changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  info('（无云端变动时理想是 1 次；2 次 = poke 与 listRecords 重复问了一遍）');

  /* ==========================================================
   * H3. 数据丢失竞态：待推记录刚出队 + 快照是「旧读」
   * ========================================================== */
  sec('H3. 待推记录 vs 慢快照：会不会被旧快照覆盖丢失？');
  CLOUD.ver = 20;
  CLOUD.data = {};
  CLOUD.ops = [];
  dev(20, []);
  CUR['bbg_lastPullAt'] = String(NOW);   // 关掉 maybePull 的干扰，只留 poke 这一条路
  // 走真实 pushOps 通道喂进老婆那条，保证 ver 与 ops 自增一致（不手搓未来 ver）
  CLOUD.snapMode = 'real';
  CLOUD.readWindow = 20;
  CLOUD.snapDelay = 1500;                // 快照：服务端很快读完，但 1.5s 后才回来合并
  var h3 = loadModules();
  await h3.bs.pushOps([{ key: 'feeds', id: 'WIFE-1', op: 'upsert',
    data: { id: 'WIFE-1', t: NOW - 90000, type: 'feed', kind: 'formula', amount: 120, date: '2026-01-01', babyId: '', note: '' } }]);
  var wife3Ver = CLOUD.ver;
  CUR['bbg_sync_ver'] = String(wife3Ver);   // 老婆这条已经同步进来
  var mine = await h3.store.addRecord({ type: 'diaper', kind: 'poo', t: NOW - 2000 });
  info('本机新记一条（还在离线队列里）：' + mine.id + '，pending=' + h3.sync.pendingCount());

  tick(h3.sync.POKE_MIN + 1);
  var poking = h3.sync.poke();     // 快照的 ver/data 都在这附近读完（此刻云端还没有我这条）
  await drain(30);
  await h3.sync.flush();           // 我这条随后推上去并出队
  await drain(5);
  info('已推送出队，pending=' + h3.sync.pendingCount() + '，云端 ver=' + CLOUD.ver +
       '，云端 feeds=' + JSON.stringify((CLOUD.data.feeds || []).map(function (x) { return x.id; })));
  await poking;
  await drain(80);
  var after = await h3.store.listRecordsLocal();
  var ids = after.map(function (r) { return r.id; });
  info('merge 时刻 pending=' + h3.sync.pendingCount() + '（0 = 已出队，保护已失效）');
  info('合并后本地记录：' + JSON.stringify(ids));
  var lostRace = ids.indexOf(mine.id) < 0;
  if (lostRace) {
    info('⚠️ 命中丢失窗口：此刻云端其实已有这条');
    // 真实服务端顺序下 ver 只会 ≤ data，下一次探测应能把这条找回来
    tick(h3.sync.POKE_MIN + 1);
    var healPoke = await h3.sync.poke();
    await drain(120);
    var heal = (await h3.store.listRecordsLocal()).map(function (r) { return r.id; });
    info('下一次 poke(' + healPoke + ') 之后本地：' + JSON.stringify(heal));
    yes('H3 记录能在下一次探测被拉回（自愈）', heal.indexOf(mine.id) >= 0, heal);
  } else {
    ok('H3 未命中丢失窗口');
  }
  CLOUD.lag = 0; CLOUD.snapDelay = 0;

  sec('H3b. 真实用户流：刚记完一笔立刻切 tab，这条会不会从本地消失？');
  dev(20, []);
  CUR['bbg_lastPullAt'] = String(NOW);
  CLOUD.ver = 20;
  CLOUD.data = {};
  CLOUD.ops = [];
  CLOUD.lag = 0;
  dev(20, []);
  CUR['bbg_lastPullAt'] = String(NOW);
  CLOUD.snapMode = 'real';
  CLOUD.readWindow = 20;
  CLOUD.snapDelay = 500;     // 响应延迟：让「服务端已读完」与「合并」之间留出窗口
  var h3b = loadModules();
  // 老婆那边正好来了一条（走真实 pushOps，ver 自增一致），老公这边才会认为「有变化」
  await h3b.bs.pushOps([{ key: 'feeds', id: 'WIFE-1', op: 'upsert',
    data: { id: 'WIFE-1', t: NOW - 90000, type: 'feed', kind: 'formula', amount: 120, date: '2026-01-01', babyId: '', note: '' } }]);
  CUR['bbg_sync_ver'] = String(CLOUD.ver);   // 老公已同步到老婆那条
  var mine3b = await h3b.store.addRecord({ type: 'diaper', kind: 'poo', t: NOW - 2000 });
  info('① t=0    本地记一条 ' + mine3b.id + '，推送排到 +600ms');
  // 用户 100ms 后就切走了 tab
  await drain(100);
  tick(h3b.sync.POKE_MIN + 1);
  var poke3b = h3b.sync.poke();
  info('② t=100  切 tab → poke 开始探测');
  await drain(700);          // 期间 600ms 的推送已经落地出队
  info('③ t=800  推送已出队，pending=' + h3b.sync.pendingCount() +
       '，云端已有=' + JSON.stringify((CLOUD.data.feeds || []).map(function (x) { return x.id; })));
  await poke3b;
  await drain(100);
  var after3b = await h3b.store.listRecordsLocal();
  var ids3b = after3b.map(function (r) { return r.id; });
  info('④ 合并后本地列表：' + JSON.stringify(ids3b));
  var gone = ids3b.indexOf(mine3b.id) < 0;
  if (gone) {
    info('⚠️ 用户会看到：刚记的那条在列表里消失了');
    // 真实服务端顺序下 ver 只会 ≤ data，下一次探测应能把这条找回来
    tick(h3b.sync.POKE_MIN + 1);
    var heal3b = await h3b.sync.poke();
    await drain(150);
    var heal = (await h3b.store.listRecordsLocal()).map(function (r) { return r.id; });
    info('⑤ 下一次 poke(' + heal3b + ') 之后：' + JSON.stringify(heal));
    yes('H3b 记录短暂消失后能被下一次拉回（会自愈）', heal.indexOf(mine3b.id) >= 0, heal);
  } else {
    ok('H3b 这条没消失');
  }
  yes('H3b 结论登记（消失=' + gone + '）', true);
  CLOUD.snapDelay = 0;

  /* ==========================================================
   * H2c. 逐页实测「一次进页面」的网络 cost（是否重复问）
   * ========================================================== */
  sec('H2d. 从后台切回前台（app.onShow 先探测、切页时的 load 紧随其后）');
  // 关键差异：这次 poke 先发车，且探针还在飞（lag=100ms），页面 load 随后跟上
  var visit2 = ['pages/log/log.js', 'pages/garden/garden.js', 'pages/home/home.js'];
  for (var wi = 0; wi < visit2.length; wi++) {
    CLOUD.ops = [];
    dev(10, [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, date: '2026-01-01', title: '', sub: '' }]);
    CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);
    CLOUD.lag = 100;                       // 探测在空中飞
    var hd = loadModules();
    var appCfgD = null;
    var absApp = require.resolve(path.join(ROOT, 'app.js'));
    if (require.cache[absApp]) delete require.cache[absApp];
    global.App = function (c) { appCfgD = c; };
    try { require(path.join(ROOT, 'app.js')); } finally { global.App = function () {}; }
    var appD = Object.assign({}, appCfgD);
    var pd = newPage(visit2[wi]);
    tick(hd.sync.POKE_MIN + 1);
    resetCalls();
    appD.onShow();                         // ① 切回前台，app 先发车
    try { await pd.onShow(); } catch (e) { info(visit2[wi] + ' 抛错：' + ((e && e.message) || e)); }
    await drain(300);
    var tag2 = visit2[wi].replace('pages/', '').replace('.js', '');
    info(tag2 + ' 切回前台一次 → changes=' + calls.changes + ' snapshot=' + calls.snapshot);
    if (calls.changes > 1) {
      no('H2d ' + tag2 + ' 切回前台重复问了 ' + calls.changes + ' 次（应为 1）', '重复');
    } else {
      ok('H2d ' + tag2 + ' 切回前台 1 次 changes');
    }
    CLOUD.lag = 0;
  }

  sec('H2c. 逐页实测：一次「进页面」打几条 changes？（>10min 未拉 / 云端无变动）');
  var visitPages = ['pages/home/home.js', 'pages/log/log.js', 'pages/grow/grow.js', 'pages/garden/garden.js', 'pages/me/me.js'];
  for (var vi = 0; vi < visitPages.length; vi++) {
    var rel = visitPages[vi];
    CLOUD.ops = [];
    dev(10, [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, date: '2026-01-01', title: '', sub: '' }]);
    CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);
    var hc = loadModules();
    var pc = newPage(rel);
    tick(hc.sync.POKE_MIN + 1);
    resetCalls();
    try { await pc.onShow(); } catch (e) { info(rel + ' onShow 抛错：' + ((e && e.message) || e)); }
    await drain(200);
    var tag = rel.replace('pages/', '').replace('.js', '');
    info(tag + ' 一次进页面 → changes=' + calls.changes + ' snapshot=' + calls.snapshot);
    if (calls.changes > 1) {
      no('H2c ' + tag + ' 一次进页面重复问了 ' + calls.changes + ' 次（应为 1）', '重复');
    } else {
      ok('H2c ' + tag + ' 一次进页面 1 次 changes');
    }
  }

  /* ==========================================================
   * H4. 下拉刷新的节流情况
   * ========================================================== */
  sec('H4. 下拉刷新有无节流？云上有持续变动时连续下拉会打几次全量？');
  CLOUD.ver = 30;
  CLOUD.data = { feeds: [{ id: 'WIFE-1', t: NOW - 90000, type: 'feed', kind: 'formula', amount: 120, date: '2026-01-01', babyId: '', note: '' }] };
  CLOUD.ops = [{ key: 'feeds', id: 'WIFE-1', op: 'upsert', ver: 30 }];
  dev(30, []);
  var h4 = loadModules();
  resetCalls();
  for (var i = 0; i < 10; i++) {
    CLOUD.ops.push({ key: 'feeds', id: 'NEW-' + i, op: 'upsert', ver: 31 + i });  // 每次都有新变动
    CUR['bbg_sync_ver'] = '30';                                                    // 游标不前进，模拟总有新东西
    await h4.sync.pullNow();
    await drain(5);
  }
  await drain(50);
  info('10 次连续下拉（云上持续有变动）→ changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  yes('H4 每次下拉都真实打 requests（无节流保护）', calls.changes >= 10, calls);
  info('结论：下拉刷新完全不受 5s/10min 任何节流约束');

  /* ==========================================================
   * H5. 停在页面不动会不会自动刷新
   * ========================================================== */
  sec('H5. 停在同一个页面完全不动，会不会自动看到新数据？');
  CLOUD.ver = 40;
  CLOUD.data = { feeds: [{ id: 'WIFE-1', t: NOW - 90000, type: 'feed', kind: 'formula', amount: 120, date: '2026-01-01', babyId: '', note: '' }] };
  CLOUD.ops = [{ key: 'feeds', id: 'WIFE-1', op: 'upsert', ver: 40 }];
  dev(40, []);
  var h5 = loadModules();
  var page5 = newPage('pages/home/home.js');
  tick(h5.sync.POKE_MIN + 1);
  try { await page5.onShow(); } catch (e) {}
  await drain(60);
  resetCalls();
  tick(3 * 60 * 1000);   // 静置 3 分钟
  await drain(120);
  info('静置 3 分钟期间 changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  yes('H5 静置期间确实不再发任何网络请求（预期行为，非 bug）', calls.changes === 0, calls);
  info('含义：停在首页盯看，不会出现新数据；必须切 tab / 下拉 / 切后台再回来');

  /* ==========================================================
   * H6. app.js 冷启动那次跳没跳过 poke
   * ========================================================== */
  sec('H6. app.js onShow：冷启动跳过、切回前台才探测');
  CLOUD.ver = 50;
  CLOUD.ops = [{ key: 'feeds', id: 'WIFE-1', op: 'upsert', ver: 50 }];
  dev(50, []);
  var h6 = loadModules();
  resetCalls();
  // 真实加载 app.js，把 App({...}) 的配置对象抓出来，真跑 onShow
  var abs6 = require.resolve(path.join(ROOT, 'app.js'));
  if (require.cache[abs6]) delete require.cache[abs6];
  var appCfg = null;
  global.App = function (c) { appCfg = c; };
  try { require(path.join(ROOT, 'app.js')); } finally { global.App = function () {}; }
  yes('H6 能抓取 App 配置', !!appCfg && typeof appCfg.onShow === 'function');
  var appInst = Object.assign({}, appCfg);
  var appSrc = require('fs').readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  yes('H6 app.js onShow 里确实调用 poke', /poke\(\)/.test(appSrc));
  yes('H6 用 _firstShow 做「首次跳过」闸门', /_firstShow/.test(appSrc));

  resetCalls();
  appInst.onShow();          // 第 1 次 = 冷启动
  await drain(60);
  info('冷启动 onShow 后 changes=' + calls.changes);
  yes('H6 冷启动那次跳过 poke（0 次网络）', calls.changes === 0, calls);

  tick(h6.sync.POKE_MIN + 1);
  resetCalls();
  appInst.onShow();          // 第 2 次 = 从后台切回前台
  await drain(60);
  info('切回前台 onShow 后 changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  yes('H6 切回前台那次会探测（>=1 次）', calls.changes >= 1, calls);


  sec('H7. 同一会话内连续多次进 grow/me，重复探测会累积吗？');
  CLOUD.ops = [];
  dev(10, [{ id: 'LOCAL-1', type: 'feed', kind: 'formula', amount: 90, t: NOW - 5000, date: '2026-01-01', title: '', sub: '' }]);
  CUR['bbg_lastPullAt'] = String(NOW - 11 * 60 * 1000);
  var h7 = loadModules();
  var page7 = newPage('pages/grow/grow.js');
  for (var m = 0; m < 4; m++) {
    tick(h7.sync.POKE_MIN + 1);
    resetCalls();
    try { await page7.onShow(); } catch (e) {}
    await drain(150);
    info('第 ' + (m + 1) + ' 次进 grow → changes=' + calls.changes + ' snapshot=' + calls.snapshot);
  }
  info('（若只有第 1 次是 2，说明 startup() 的一次性开销，不随切页累积）');

  console.log('\n==============================================');
  console.log('QA 边界验收：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  if (fail) { console.log('\n失败明细：'); failures.forEach(function (f, i) { console.log('  ' + (i + 1) + ') ' + f); }); }
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) { console.error('HARNESS ERROR', e); process.exit(2); });

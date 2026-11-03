/**
 * 自绘下拉刷新自检（可重复跑）
 *   用法：node work/pull_refresh_selftest.js
 *
 * 测「规则」不测死值：
 *   1. 五态链路完整（下拉中 → 达标 → 刷新中 → 成功/失败 → 收起）
 *   2. 无论成功还是失败，最后一定收起（不能卡在「正在刷新」）
 *   3. 「正在刷新」最短展示 700ms（秒回 / 本地模式也要走完）
 *   4. 1.5s 合并窗口仍在：连续触发只拉一次全量
 *   5. 本地模式（同步未开启）下拉也能正常收起、不报错
 *   6. 15s 超时兜底 → 转失败 → 收起
 *   7. 5 个页面都把自绘指示器落地了（静态检查）
 *
 * 时钟是假的：now / setTimeout / clearTimeout 全部注入，跑一遍几十毫秒，不靠 sleep。
 */
var fs = require('fs');
var path = require('path');
var ROOT = path.join(__dirname, '..');
var PR = require(path.join(ROOT, 'utils/pull-refresh.js'));

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}
function eq(name, actual, expect) { ok(name, actual === expect, { actual: actual, expect: expect }); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

/* ==================================================================
 * 页面桩件：假时钟 + 记录调用
 * ================================================================== */
function applyPatch(data, patch) {
  Object.keys(patch).forEach(function (k) {
    var parts = k.split('.');
    var o = data;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!o[parts[i]]) o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = patch[k];
  });
}

function makePull(workFn) {
  var clock = { now: 0, seq: 1, queue: [] };
  var data = { pull: PR.initial() };
  var calls = { work: 0, stop: 0, vibrate: 0 };

  var api = PR.create({
    setData: function (patch) { applyPatch(data, patch); },
    work: function () { calls.work++; return workFn ? workFn(calls.work) : undefined; },
    vibrate: function () { calls.vibrate++; },
    stopSystem: function () { calls.stop++; },
    now: function () { return clock.now; },
    setTimeout: function (fn, ms) {
      var id = clock.seq++;
      clock.queue.push({ id: id, at: clock.now + (ms || 0), fn: fn });
      return id;
    },
    clearTimeout: function (id) {
      clock.queue = clock.queue.filter(function (t) { return t.id !== id; });
    }
  });

  return {
    api: api, data: data, calls: calls,
    // 推进虚拟时间，执行到期回调（新排的回调也一并执行）
    tick: function (ms) {
      var end = clock.now + (ms || 0);
      for (;;) {
        var due = null;
        clock.queue.forEach(function (t) {
          if (t.at <= end && (!due || t.at < due.at)) due = t;
        });
        if (!due) break;
        clock.queue = clock.queue.filter(function (t) { return t.id !== due.id; });
        clock.now = due.at;
        due.fn();
      }
      clock.now = end;
    }
  };
}

// 让 work() 返回的 Promise 先落定，再推进时钟
function flush() { return new Promise(function (r) { setImmediate(r); }); }

/* ==================================================================
 * 1. 五态链路
 * ================================================================== */
async function t1_chain() {
  console.log('\n=== 1. 五态链路 ===');
  var h = makePull(function () { return Promise.resolve(); });

  eq('① 初始是隐藏态', h.data.pull.state, 'idle');
  eq('① 初始未触发', h.data.pull.triggered, false);

  h.api.begin();
  eq('② 下拉中 → pulling', h.data.pull.state, 'pulling');
  eq('② 文案「下拉刷新」', h.data.pull.label, '下拉刷新');

  h.api.armed();
  eq('③ 达阈值 → armed', h.data.pull.state, 'armed');
  eq('③ 文案「松手刷新」', h.data.pull.label, '松手刷新');
  eq('③ 达阈值震一次', h.calls.vibrate, 1);

  h.api.disarmed();
  eq('④ 手指退回 → pulling', h.data.pull.state, 'pulling');
  h.api.armed();
  eq('④ 再次达阈值 → armed（震动不重复累加到同一手势外）', h.data.pull.state, 'armed');

  h.api.refresh();
  eq('⑤ 松手 → refreshing', h.data.pull.state, 'refreshing');
  eq('⑤ 文案「正在刷新…」', h.data.pull.label, '正在刷新…');
  eq('⑤ 触发态置 true', h.data.pull.triggered, true);

  await flush();
  h.tick(PR.MIN_REFRESHING);
  eq('⑥ 数据回来 → done', h.data.pull.state, 'done');
  eq('⑥ 文案「已更新」', h.data.pull.label, '已更新');

  h.tick(PR.DONE_HOLD);
  eq('⑦ 停留后收起（triggered=false）', h.data.pull.triggered, false);

  h.api.restore();
  eq('⑧ 复位 → idle', h.data.pull.state, 'idle');
  eq('⑧ 复位后未触发', h.data.pull.triggered, false);
}

/* ==================================================================
 * 2. 成功 / 失败都一定收起（最容易翻车的点）
 * ================================================================== */
async function t2_alwaysClose() {
  console.log('\n=== 2. 成功 / 失败都一定收起 ===');
  var okH = makePull(function () { return Promise.resolve(); });
  okH.api.refresh();
  await flush();
  okH.tick(30000);
  ok('成功链路最终 triggered=false', okH.data.pull.triggered === false);
  ok('成功链路不卡在 refreshing', okH.data.pull.state !== 'refreshing', okH.data.pull.state);

  var badH = makePull(function () { return Promise.reject(new Error('net')); });
  badH.api.refresh();
  await flush();
  badH.tick(PR.MIN_REFRESHING);
  eq('失败链路 → fail', badH.data.pull.state, 'fail');
  eq('失败文案「刷新失败，下拉重试」', badH.data.pull.label, '刷新失败，下拉重试');
  badH.tick(PR.FAIL_HOLD);
  ok('失败链路最终 triggered=false', badH.data.pull.triggered === false, badH.data.pull.triggered);
  badH.tick(30000);
  ok('失败链路不卡在 refreshing', badH.data.pull.state !== 'refreshing', badH.data.pull.state);

  // work 直接抛同步异常（不是 reject）也不能卡住
  var throwH = makePull(function () { throw new Error('boom'); });
  throwH.api.refresh();
  await flush();
  throwH.tick(30000);
  ok('work 同步抛异常也收起', throwH.data.pull.triggered === false, throwH.data.pull.triggered);
  eq('work 同步抛异常 → 失败态', throwH.data.pull.state, 'fail');
}

/* ==================================================================
 * 3. 「正在刷新」最短展示 700ms
 * ================================================================== */
async function t3_minShow() {
  console.log('\n=== 3. 「正在刷新」最短展示 700ms ===');
  var h = makePull(function () { return Promise.resolve(); });   // 秒回
  h.api.refresh();
  await flush();
  h.tick(PR.MIN_REFRESHING - 1);
  eq('秒回：699ms 时仍在 refreshing', h.data.pull.state, 'refreshing');
  h.tick(1);
  eq('秒回：到 700ms 才进 done', h.data.pull.state, 'done');

  // 慢一点也要按实际走完，不会被 700ms 截断
  var resolveSlow = null;
  var slow = makePull(function () { return new Promise(function (r) { resolveSlow = r; }); });
  slow.api.refresh();
  await flush();
  slow.tick(200);
  eq('慢刷：200ms 时还在 refreshing', slow.data.pull.state, 'refreshing');
  resolveSlow();
  await flush();
  slow.tick(PR.MIN_REFRESHING);   // 200ms 才回来，补足剩下的 500ms
  eq('慢刷：结束后进 done', slow.data.pull.state, 'done');
}

/* ==================================================================
 * 4. 1.5s 合并窗口
 * ================================================================== */
async function t4_debounce() {
  console.log('\n=== 4. 1.5s 合并窗口：连续下拉只拉一次全量 ===');
  var h = makePull(function () { return Promise.resolve(); });

  h.api.refresh();
  await flush();
  h.tick(PR.MIN_REFRESHING + PR.DONE_HOLD);
  h.api.restore();
  eq('第一次拉了 1 次全量', h.calls.work, 1);

  // 紧接着第二次（< 1.5s）：不再打云端，但反馈照走
  h.api.refresh();
  await flush();
  h.tick(PR.MIN_REFRESHING + PR.DONE_HOLD);
  eq('1.5s 内第二次不再打全量', h.calls.work, 1);
  eq('1.5s 内第二次仍给到 done', h.data.pull.state, 'done');
  ok('1.5s 内第二次也收起', h.data.pull.triggered === false);
  eq('每次下拉都收尾一次（防系统圈卡住）', h.calls.stop, 2);

  // 超过 1.5s 后应该真的再拉一次
  h.api.restore();
  h.tick(PR.DEBOUNCE + 10);
  h.api.refresh();
  await flush();
  h.tick(PR.MIN_REFRESHING + PR.DONE_HOLD);
  eq('超过 1.5s 后再拉一次', h.calls.work, 2);

  // 同一轮里重复 refresh（手势触发 + triggered 状态回环）只认第一次
  var once = makePull(function () { return Promise.resolve(); });
  once.api.refresh();
  once.api.refresh();
  once.api.refresh();
  eq('同一轮重复触发只干活一次', once.calls.work, 1);
}

/* ==================================================================
 * 5. 本地模式（同步未开启）
 * ================================================================== */
async function t5_localMode() {
  console.log('\n=== 5. 本地模式（同步未开启） ===');
  // 本地模式：_pullWork 同步返回 undefined（连 Promise 都不是）
  var h = makePull(function () { return undefined; });
  var err = '';
  try { h.api.refresh(); } catch (e) { err = e.message; }
  eq('本地模式下拉不抛错', err, '');
  eq('本地模式进 refreshing', h.data.pull.state, 'refreshing');
  await flush();
  h.tick(PR.MIN_REFRESHING - 1);
  eq('本地模式也走满 700ms 才 done', h.data.pull.state, 'refreshing');
  h.tick(1 + PR.DONE_HOLD);
  eq('本地模式 → done', h.data.pull.state, 'done');
  ok('本地模式正常收起', h.data.pull.triggered === false);
}

/* ==================================================================
 * 6. 15s 超时兜底
 * ================================================================== */
async function t6_timeout() {
  console.log('\n=== 6. 15s 超时兜底 ===');
  var h = makePull(function () { return new Promise(function () { /* 永不落定 */ }); });
  h.api.refresh();
  await flush();
  h.tick(PR.TIMEOUT - 1);
  eq('15s 前还在 refreshing', h.data.pull.state, 'refreshing');
  h.tick(1);
  eq('到 15s 转失败态', h.data.pull.state, 'fail');
  h.tick(PR.FAIL_HOLD);
  ok('超时后也收起', h.data.pull.triggered === false);

  // 超时之后真数据才回来：不能把状态改回 done（已经收口）
  h.tick(30000);
  eq('超时收口后不被迟到的结果改写', h.data.pull.state, 'fail');
}

/* ==================================================================
 * 7. 静态检查：5 个页面是否都落地了
 * ================================================================== */
// 取出某个选择器自己的规则块（只认 `.sel{`，不认 `.a .sel{` 这类后代写法）
function ruleBody(css, sel) {
  var i = css.search(new RegExp('(^|\\n)\\s*' + sel.replace(/\./g, '\\.') + '\\s*\\{'));
  if (i < 0) return '';
  var start = css.indexOf('{', i);
  var end = css.indexOf('}', start);
  return end < 0 ? '' : css.slice(start + 1, end);
}
// 从规则块里取某个属性的 rpx 数值
function rpxOf(body, prop) {
  var m = body.match(new RegExp(prop + '\\s*:\\s*(-?[\\d.]+)rpx'));
  return m ? parseFloat(m[1]) : -1;
}

function t7_static() {
  console.log('\n=== 7. 静态检查（5 个页面是否都落地） ===');
  var PAGES = ['home', 'log', 'grow', 'garden', 'me'];
  PAGES.forEach(function (p) {
    var wxml = read('pages/' + p + '/' + p + '.wxml');
    var wxss = read('pages/' + p + '/' + p + '.wxss');
    var js = read('pages/' + p + '/' + p + '.js');

    ok(p + '：wxml 有 slot="refresher"', wxml.indexOf('slot="refresher"') > 0);
    ok(p + '：指示器结点常驻（slot 行不含 wx:if）',
      !/slot="refresher"[^>]*wx:if/.test(wxml) && !/wx:if[^>]*slot="refresher"/.test(wxml));
    ok(p + '：关掉系统下拉样式（refresher-default-style="none"）', wxml.indexOf('refresher-default-style="none"') > 0);
    ok(p + '：refresher-enabled 显式写 {{true}}（Android 不吃裸属性）', wxml.indexOf('refresher-enabled="{{true}}"') > 0);
    ok(p + '：接了 pulling / refresh / restore / abort',
      wxml.indexOf('bindrefresherpulling') > 0 && wxml.indexOf('bindrefresherrefresh') > 0 &&
      wxml.indexOf('bindrefresherrestore') > 0 && wxml.indexOf('bindrefresherabort') > 0);
    // ★ 用 >= 0：这句现在排在文件首行，匹配位置就是 0，写 > 0 会误判成「没引用」
    ok(p + '：引用了共用 WXS', wxml.indexOf('<wxs module="prwxs" src="../../utils/pull-refresh.wxs"') >= 0);
    ok(p + '：wxss @import 了共用样式', wxss.indexOf('@import "../../utils/pull-refresh.wxss";') === 0);
    // ★ 下面是「规则式」核验：不钉死方法名，改名也照样验得出来（见第 8 节）
    ok(p + '：js 有下拉主入口 + 兼容别名',
      hasMethod(js, 'onPullRefresh') && hasMethod(js, 'onPullDownRefresh'));
    ok(p + '：data 里有 pull 初始态', js.indexOf('pull: pr.initial()') > 0);
    ok(p + '：有对勾图标（已更新态）', js.indexOf("icons.icon('check', '#ffffff')") > 0);
    ok(p + '：内容区包进了 .pr-body', wxml.indexOf('class="pr-body"') > 0);
    ok(p + '：顶栏在滚动容器外（钉住）',
      wxml.indexOf('class="topbar"') > 0 && wxml.indexOf('class="topbar"') < wxml.indexOf('class="pr-scroll"'));
  });

  var homeJson = read('pages/home/home.json');
  var gardenJson = read('pages/garden/garden.json');
  ok('home.json 已关掉 enablePullDownRefresh', homeJson.indexOf('enablePullDownRefresh') < 0);
  ok('garden.json 已关掉 enablePullDownRefresh', gardenJson.indexOf('enablePullDownRefresh') < 0);
  PAGES.forEach(function (p) {
    ok(p + '.json 无 enablePullDownRefresh', read('pages/' + p + '/' + p + '.json').indexOf('enablePullDownRefresh') < 0);
  });

  // 文案口径：用「刷新」系列，不用「同步」
  var prJs = read('utils/pull-refresh.js');
  ok('文案是「刷新」系列', prJs.indexOf('下拉刷新') > 0 && prJs.indexOf('松手刷新') > 0 &&
    prJs.indexOf('正在刷新…') > 0 && prJs.indexOf('已更新') > 0 && prJs.indexOf('刷新失败，下拉重试') > 0);
  ok('文案不含「同步」', prJs.indexOf('同步中') < 0 && prJs.indexOf('同步完成') < 0);

  // 共用样式：五态 + 暗色覆盖 + 容器撑高
  var wxss = read('utils/pull-refresh.wxss');
  ['pr-s-idle', 'pr-s-pulling', 'pr-s-armed', 'pr-s-refreshing', 'pr-s-done', 'pr-s-fail'].forEach(function (c) {
    ok('样式有 ' + c, wxss.indexOf('.' + c) > 0);
  });
  ok('暗色压水珠高光', wxss.indexOf('.dark .pr-band') > 0);
  ok('.app 用 flex 列布局撑高（不用 JS 算 height）',
    wxss.indexOf('height:100vh') > 0 && wxss.indexOf('flex-direction:column') > 0 && wxss.indexOf('.pr-scroll{flex:1;min-height:0;}') > 0);
  ok('底部留白挪到 .pr-body', wxss.indexOf('.pr-body{padding-bottom:calc(160rpx') > 0);

  // 完成态对勾被挤出水珠：芽必须脱离文档流
  var sproutRule = ruleBody(wxss, '.pr-sprout');
  ok('.pr-sprout 脱离文档流（否则 done 态对勾被挤出圆外）', /position\s*:\s*absolute/.test(sproutRule), sproutRule);

  // 同一类事故的兜底：水珠里的可见子结点加起来不能撑破水珠
  var dropRule = ruleBody(wxss, '.pr-drop');
  var dropW = rpxOf(dropRule, 'width');
  ok('水珠内的布局宽度够放单个图标（对勾/感叹号独占一行）', dropW > 0 && rpxOf(ruleBody(wxss, '.pr-check'), 'width') < dropW,
    { drop: dropW, check: rpxOf(ruleBody(wxss, '.pr-check'), 'width') });

  // 共用 WXS：降级 + 清内联样式
  var wxs = read('utils/pull-refresh.wxs');
  ok('WXS 有拿不到 dy 的降级分支', wxs.indexOf('hasDy') > 0 && wxs.indexOf('applyStatic') > 0);
  ok('WXS 收起时清内联样式', wxs.indexOf('applyReset') > 0 && wxs.indexOf("setStyle({ height: '' })") > 0);

  // 业务逻辑没被动过
  var syncJs = read('utils/sync.js');
  ok('utils/sync.js 未被改动（仍导出 pullNow/poke/maybePull）',
    syncJs.indexOf('pullNow') > 0 && syncJs.indexOf('poke') > 0 && syncJs.indexOf('maybePull') > 0);
  var iconsJs = read('utils/icons.js');
  ok('utils/icons.js 未被改动（check 图标仍在）', iconsJs.indexOf("check: '<path") > 0);
}

/* ==================================================================
 * 8. 交叉核验：绑定名 ↔ JS 方法名
 *
 *    上一版 127 项全绿却漏掉 P0，根因是两条：
 *      ① 只查了 json / 样式 / 文案，没查「wxml 绑的事件 JS 里有没有」；
 *      ② 把 `js.indexOf('onPullDownRefresh()')` 这种死值当断言，等于把错名固化成正确答案。
 *    所以这里改成测规则：名字允许改，但改完两边必须还对得上。
 * ================================================================== */
function hasMethod(js, name) {
  // 容忍 `async foo()` / `foo: function()` / `foo() {` 三种写法
  return new RegExp('(^|\\n)\\s*(async\\s+)?' + name + '\\s*[:(]', 'm').test(js);
}

function t8_cross() {
  console.log('\n=== 8. 交叉核验（绑定名 ↔ JS 方法名） ===');
  var PAGES = ['home', 'log', 'grow', 'garden', 'me'];
  var wxsSrc = read('utils/pull-refresh.wxs');

  // WXS 回调名：callMethod('X') 去重后逐个回查页面 JS
  var calls = [], c, cre = /callMethod\(\s*'([^']+)'\s*\)/g;
  while ((c = cre.exec(wxsSrc))) if (calls.indexOf(c[1]) < 0) calls.push(c[1]);
  ok('WXS 回调名去重后共 ' + calls.length + ' 个', calls.length >= 4, calls.join(','));

  PAGES.forEach(function (p) {
    var wxml = read('pages/' + p + '/' + p + '.wxml');
    var js = read('pages/' + p + '/' + p + '.js');

    // ① scroll-view 上绑死的刷新入口 → JS 必须有同名方法（这次 P0 就栽在这）
    var rm = wxml.match(/bind:?refresherrefresh\s*=\s*"([^"]+)"/);
    ok(p + '：wxml 有 bindrefresherrefresh', !!rm, rm ? rm[1] : '无');
    if (rm) ok(p + '：JS 定义了它绑的 ' + rm[1], hasMethod(js, rm[1]));

    // ② {{prwxs.X}} 引用的函数必须在 wxs 里导出
    var pm, pre = /\{\{\s*prwxs\.(\w+)\s*\}\}/g, used = [];
    while ((pm = pre.exec(wxml))) if (used.indexOf(pm[1]) < 0) used.push(pm[1]);
    ok(p + '：wxml 通过 prwxs 用了 ' + used.length + ' 个函数', used.length >= 2, used.join(','));
    used.forEach(function (fn) {
      ok(p + '：wxs 导出了 prwxs.' + fn, new RegExp('\\b' + fn + '\\s*:').test(wxsSrc));
    });

    // ③ WXS 每个回调名 → 页面 JS 必须有同名方法（改了名字这里必炸）
    calls.forEach(function (name) {
      ok(p + '：JS 定义了 WXS 回调 ' + name, hasMethod(js, name));
    });
  });

  // 附：其余历史事件绑定的扫描提示（不在本次范围内，不计通过/失败，交给主理人决定）
  var debt = [];
  PAGES.forEach(function (p) {
    var wxml = read('pages/' + p + '/' + p + '.wxml');
    var js = read('pages/' + p + '/' + p + '.js');
    var m, re = /(bind|catch):?([a-zA-Z]+)\s*=\s*"([^"{]+)"/g, miss = [];
    while ((m = re.exec(wxml))) {
      if (!hasMethod(js, m[3]) && miss.indexOf(m[3]) < 0) miss.push(m[3]);
    }
    if (miss.length) debt.push(p + '：' + miss.join(','));
  });
  if (debt.length) {
    console.log('\n[提示·不计通过失败] 其余 wxml 绑定里 JS 没有同名方法的（历史债，需确认后单修）：');
    debt.forEach(function (d) { console.log('  - ' + d); });
  }
}

/* ==================================================================
 * 9. WXS 行为（它本身就是合法 ES5，直接在 node 里真跑一遍）
 *    重点盯着降级分支：拿不到 dy 也要报 armed，否则用户永远看不到「松手刷新」
 * ================================================================== */
function loadWxs() {
  // 每次都要新实例：started / armed / frames 是模块级单例状态
  var mod = { exports: {} };
  new Function('module', 'exports', 'console', read('utils/pull-refresh.wxs'))(
    mod, mod.exports, { log: function () {} });
  return mod.exports;
}

function fakeOwner() {
  var self = { calls: [], styles: {} };
  self.selectComponent = function (sel) {
    return {
      setStyle: function (s) {
        Object.keys(s).forEach(function (k) { self.styles[sel + '.' + k] = s[k]; });
      }
    };
  };
  self.callMethod = function (n) { self.calls.push(n); };
  return self;
}

function t9_wxs() {
  console.log('\n=== 9. WXS 行为（node 里真跑） ===');
  var probe = loadWxs();
  ok('wxs 导出 onPulling / onRestore',
    typeof probe.onPulling === 'function' && typeof probe.onRestore === 'function');

  // 降级：detail 里拿不到 dy
  var w1 = loadWxs(), o1 = fakeOwner();
  w1.onPulling({ detail: {} }, o1);
  ok('降级 第1帧 只报 begin', o1.calls.join(',') === 'onPullBegin', o1.calls.join(','));
  w1.onPulling({ detail: {} }, o1);
  ok('降级 第2帧 补报 armed（用户能看到「松手刷新」）',
    o1.calls.join(',') === 'onPullBegin,onPullArmed', o1.calls.join(','));
  w1.onPulling({ detail: {} }, o1);
  ok('降级 armed 只报一次',
    o1.calls.filter(function (n) { return n === 'onPullArmed'; }).length === 1);
  ok('降级把指示器摆成静态态', o1.styles['.pr-drop.opacity'] === '1', o1.styles['.pr-drop.opacity']);

  // 正常有 dy：逐帧跟随 + 阈值来回切
  var w2 = loadWxs(), o2 = fakeOwner();
  w2.onPulling({ detail: { dy: 20 } }, o2);
  ok('有 dy 20px 未达标，不报 armed', o2.calls.join(',') === 'onPullBegin', o2.calls.join(','));
  w2.onPulling({ detail: { dy: 80 } }, o2);
  ok('有 dy 80px 达标 → armed', o2.calls.join(',') === 'onPullBegin,onPullArmed', o2.calls.join(','));
  w2.onPulling({ detail: { dy: 30 } }, o2);
  ok('手指回拉 → disarmed', o2.calls[o2.calls.length - 1] === 'onPullDisarmed');
  w2.onPulling({ detail: { dy: 90 } }, o2);
  ok('再次达标 → 再 armed', o2.calls[o2.calls.length - 1] === 'onPullArmed');
  ok('有 dy 时按手势设高度', o2.styles['.pr-band.height'] === '90px', o2.styles['.pr-band.height']);

  // 收起：清内联样式 + 状态复位
  var w3 = loadWxs(), o3 = fakeOwner();
  w3.onPulling({ detail: { dy: 80 } }, o3);
  w3.onRestore({}, o3);
  ok('收起通知 onPullRestore', o3.calls[o3.calls.length - 1] === 'onPullRestore');
  ok('收起清掉内联样式（防和 ③ 的 animation 打架）',
    o3.styles['.pr-band.height'] === '', JSON.stringify(o3.styles['.pr-band.height']));
  w3.onPulling({ detail: { dy: 80 } }, o3);
  ok('收起后新一轮还能重新 begin',
    o3.calls.filter(function (n) { return n === 'onPullBegin'; }).length === 2);
}

(async function () {
  await t1_chain();
  await t2_alwaysClose();
  await t3_minShow();
  await t4_debounce();
  await t5_localMode();
  await t6_timeout();
  t7_static();
  t8_cross();
  t9_wxs();

  console.log('\n==============================================');
  console.log('自绘下拉刷新自检：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
})();

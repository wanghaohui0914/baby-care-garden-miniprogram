/**
 * QA 验收脚本 —— 自绘下拉刷新增量验收（严过关）
 * 本机模拟器自动化不可用，故：静态结构交叉核验 + Node 假时钟跑状态机
 * 只验本次改动 + 受影响面，不改业务代码。
 *
 * 运行：node work/qa_pull_refresh_acceptance.js
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var PAGES = ['home', 'log', 'grow', 'garden', 'me'];

var pass = 0, fail = 0;
var failures = [];
function yes(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '（' + extra + '）' : '')); }
  else { fail++; failures.push(name); console.log('  FAIL ' + name + (extra !== undefined ? '（' + extra + '）' : '')); }
}
function head(t) { console.log('\n--- ' + t + ' ---'); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

/* ============ 1. 事件绑定 ↔ 页面方法 交叉核验 ============ */
head('1. WXML 事件绑定 ↔ 页面 JS 方法是否存在');

PAGES.forEach(function (pg) {
  var wxml = read('pages/' + pg + '/' + pg + '.wxml');
  var js = read('pages/' + pg + '/' + pg + '.js');

  // scroll-view 上 bindrefresherrefresh / bind:refresherrefresh
  var m = wxml.match(/bind:?refresherrefresh\s*=\s*"([^"]+)"/);
  yes(pg + ' 有 bindrefresherrefresh 绑定', !!m, m ? m[1] : '无');
  if (m) {
    var h = m[1];
    // 页面方法定义形态：h() { / h: function / h : function / h(...) {
    var re = new RegExp('(^|\\n)\\s*' + h + '\\s*[:(]', 'm');
    yes(pg + ' 页面 JS 定义了处理函数 ' + h, re.test(js), re.test(js) ? '' : '未找到定义');
  }

  // pull-refresh.wxs 里 callMethod('X') 与 bind 的 wxs 函数
  var wxs = read('utils/pull-refresh.wxs');
  var calls = [], r = /callMethod\(\s*'([^']+)'\s*\)/g, mm;
  while ((mm = r.exec(wxs))) calls.push(mm[1]);
  yes('WXS 共声明 ' + calls.length + ' 个回调', calls.length >= 4, calls.join(','));
  calls.forEach(function (c) {
    var re = new RegExp('(^|\\n)\\s*' + c + '\\s*[:(]', 'm');
    yes(pg + ' 页面 JS 定义了 WXS 回调 ' + c, re.test(js));
  });

  // wxs 模块是否在该页 wxml 中声明
  yes(pg + ' wxml 声明了 prwxs 模块', /<wxs[^>]+module\s*=\s*"prwxs"/.test(wxml));
});

/* ============ 2. 结构改造核验 ============ */
head('2. 五页结构改造（顶栏外置 / 内容进 scroll-view / 底部留白）');

PAGES.forEach(function (pg) {
  var wxml = read('pages/' + pg + '/' + pg + '.wxml');
  var wxss = read('pages/' + pg + '/' + pg + '.wxss');
  var lines = wxml.split('\n');

  var svStart = -1, svEnd = -1;
  for (var i = 0; i < lines.length; i++) {
    if (/class="pr-scroll"/.test(lines[i])) { svStart = i; break; }
  }
  // 外层 scroll-view 的闭合：从起始行起做标签深度配对。
  // 不能取「最近的 </scroll-view>」——log/garden 页内部还有 scroll-x 嵌套（rec-chips / kb-hot）会提前闭合；
  // 也不能靠 <wxs> 行的位置圈范围——<wxs> 的行位会随排版调整变化（现已统一挪到文件首行）。
  if (svStart >= 0) {
    var seg = lines.slice(svStart).join('\n');
    var tagRe = /<scroll-view\b|<\/scroll-view>/g;
    var depth = 0, tm, endIdx = -1;
    while ((tm = tagRe.exec(seg))) {
      depth += (tm[0].charAt(1) === '/') ? -1 : 1;
      if (depth === 0) { endIdx = tm.index; break; }
    }
    if (endIdx >= 0) svEnd = svStart + seg.slice(0, endIdx).split('\n').length - 1;
  }
  yes(pg + ' 找到 pr-scroll 范围', svStart >= 0 && svEnd > svStart, svStart + '→' + svEnd);

  var topbarLine = -1;
  for (var k = 0; k < lines.length; k++) if (/class="topbar"/.test(lines[k])) { topbarLine = k; break; }
  yes(pg + ' 顶栏在 scroll-view 之外（钉住）', topbarLine >= 0 && topbarLine < svStart,
      'topbar@' + topbarLine + ' sv@' + svStart);

  var body = lines.slice(svStart, svEnd).join('\n');
  yes(pg + ' 内容整块包进 .pr-body', /class="pr-body"/.test(body));

  // refresher slot 结点不得带 wx:if
  var slotLine = body.match(/[^\n]*slot="refresher"[^\n]*/);
  yes(pg + ' refresher slot 结点无 wx:if（常驻）', !!slotLine && !/wx:if/.test(slotLine[0]),
      slotLine ? slotLine[0].trim().slice(0, 60) : '无 slot');

  // WXS 会选取的 6 个结点必须都在 slot 内常驻
  ['pr-band', 'pr-drop', 'pr-stem', 'pr-leaf pr-leaf-l', 'pr-leaf pr-leaf-r', 'pr-vine'].forEach(function (c) {
    yes(pg + ' slot 内含常驻结点 .' + c.split(' ')[0], body.indexOf('class="' + c) >= 0 || body.indexOf(c + '"') >= 0);
  });

  // fixed 弹层必须在 scroll-view 之外
  var after = lines.slice(svEnd).join('\n');
  var before = lines.slice(0, svStart).join('\n');
  ['sheet-mask', 'sheet ', 'modal-mask', 'toast', 'undo', 'ftbar'].forEach(function (c) {
    var inScroll = new RegExp('class="[^"]*' + c).test(body);
    if (!new RegExp('class="[^"]*' + c).test(after)) {
      if (!inScroll) return; // 该页没有这个层，跳过
    }
    yes(pg + ' 弹层 .' + c.trim() + ' 在 scroll-view 之外', !inScroll);
  });

  yes(pg + ' wxss 引入了共用样式', /@import\s+"[^"]*pull-refresh\.wxss"/.test(wxss));
});

/* ============ 3. 共用样式文件 ============ */
head('3. 共用样式 / 布局规则');
var css = read('utils/pull-refresh.wxss');
yes('.app 用 height:100vh（不是 min-height）', /\.app\{[^}]*height:100vh/.test(css));
yes('.app 是 flex 列布局', /\.app\{[^}]*flex-direction:column/.test(css));
yes('.pr-scroll 用 flex:1 + min-height:0', /\.pr-scroll\{[^}]*flex:1/.test(css) && /\.pr-scroll\{[^}]*min-height:0/.test(css));
yes('.topbar flex:none（不参与伸缩）', /\.topbar\{[^}]*flex:none/.test(css));
yes('底部留白挪到 .pr-body', /\.pr-body\{[^}]*padding-bottom/.test(css));
['idle', 'pulling', 'armed', 'refreshing', 'done', 'fail'].forEach(function (s) {
  yes('五态样式含 .pr-s-' + s, css.indexOf('.pr-s-' + s) >= 0);
});

/* ============ 4. 状态机行为（假时钟） ============ */
head('4. 状态机行为（假时钟，utils/pull-refresh.js）');
var pr = require(path.join(ROOT, 'utils/pull-refresh.js'));

function harness() {
  var data = {};
  var log = [];
  var clock = 0;
  var queue = [];   // {at, fn, id}
  var id = 0;
  var setData = function (patch) {
    for (var k in patch) {
      data[k] = patch[k];
      if (k === 'pull.state') log.push({ t: clock, s: patch[k] });
    }
  };
  var later = function (fn, ms) { queue.push({ at: clock + ms, fn: fn, id: ++id }); return id; };
  var drop = function (t) { queue = queue.filter(function (q) { return q.id !== t; }); };
  var state = { stopSys: 0, wf: null };
  var pull = pr.create({
    setData: setData,
    work: function () { return state.wf ? state.wf() : undefined; },
    vibrate: function () {},
    stopSystem: function () { state.stopSys++; },
    now: function () { return clock; },
    setTimeout: later,
    clearTimeout: drop
  });
  var h = {
    data: data, log: log, pull: pull,
    set workFn(f) { state.wf = f; },
    get workFn() { return state.wf; },
    stopSysCount: function () { return state.stopSys; },
    // 假时钟推进：每轮先排空微任务队列（Promise.then 回调），再挑到期定时器
    tick: async function (ms) {
      var target = clock + ms;
      for (;;) {
        await new Promise(function (r) { setImmediate(r); });
        var next = null;
        queue.forEach(function (q) { if (q.at <= target && (!next || q.at < next.at)) next = q; });
        if (!next) break;
        clock = next.at;
        queue = queue.filter(function (q) { return q !== next; });
        next.fn();
      }
      clock = target;
    },
    drain: async function () { await new Promise(function (r) { setImmediate(r); }); },
    now: function () { return clock; },
    states: function () { return log.map(function (x) { return x.s; }); },
    stateAt: function (t) {
      var s = 'idle';
      log.forEach(function (x) { if (x.t <= t) s = x.s; });
      return s;
    }
  };
  return h;
}

function report() {
/* ============ 结果 ============ */
console.log('\n==============================================');
console.log('QA 下拉刷新验收：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
if (fail) { console.log('失败项：'); failures.forEach(function (f) { console.log('  - ' + f); }); }
console.log('==============================================');
process.exit(fail ? 1 : 0);
}
// 4.1 五态链路：成功
async function t1() {
  var h = harness();
  var resolved;
  h.workFn = function () { return new Promise(function (res) { resolved = res; }); };
  h.pull.begin();
  yes('4.1 下拉中 → pulling', h.data['pull.state'] === 'pulling', h.data['pull.state']);
  h.pull.armed();
  yes('4.1 达阈值 → armed（松手刷新）', h.data['pull.state'] === 'armed', h.data['pull.state']);
  h.pull.disarmed();
  yes('4.1 手指回退 → pulling', h.data['pull.state'] === 'pulling', h.data['pull.state']);
  h.pull.armed();
  h.pull.refresh();
  yes('4.1 松手 → refreshing', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  yes('4.1 refreshing 置 triggered=true', h.data['pull.triggered'] === true);
  await h.tick(400);
  yes('4.1 400ms 仍在 refreshing（最短展示）', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  resolved();
  await h.tick(10);
  yes('4.1 work 秒回也不立刻转 done', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  await h.tick(300); // 累计 710ms
  yes('4.1 ≥700ms 后转 done（已更新）', h.data['pull.state'] === 'done', h.data['pull.state']);
  await h.tick(500);
  yes('4.1 done 停留后 triggered 复位', h.data['pull.triggered'] === false, String(h.data['pull.triggered']));
  h.pull.restore();
  yes('4.1 restore 回 idle', h.data['pull.state'] === 'idle', h.data['pull.state']);
  yes('4.1 完整链路序列', h.states().join('>') === 'pulling>armed>pulling>armed>refreshing>done>idle',
      h.states().join('>'));
}

// 4.2 失败链路（reject）
async function t2() {
  var h = harness();
  h.workFn = function () { return Promise.reject(new Error('boom')); };
  h.pull.begin(); h.pull.armed(); h.pull.refresh();
  await h.tick(800);
  yes('4.2 失败 → fail', h.data['pull.state'] === 'fail', h.data['pull.state']);
  await h.tick(900);
  yes('4.2 fail 停留后 triggered 复位（一定收起）', h.data['pull.triggered'] === false);
  yes('4.2 失败文案', h.data['pull.label'] === pr.LABEL.fail, h.data['pull.label']);
}

// 4.3 work 同步抛异常
async function t3() {
  var h = harness();
  h.workFn = function () { throw new Error('sync boom'); };
  var threw = false;
  try { h.pull.refresh(); } catch (e) { threw = true; }
  yes('4.3 work 同步抛异常不冒泡到调用方', !threw);
  await h.tick(800);
  yes('4.3 同步异常 → fail', h.data['pull.state'] === 'fail', h.data['pull.state']);
  await h.tick(900);
  yes('4.3 同步异常也一定收起', h.data['pull.triggered'] === false);
}

// 4.4 超时兜底（work 永不 settle）
async function t4() {
  var h = harness();
  h.workFn = function () { return new Promise(function () {}); };
  h.pull.refresh();
  await h.tick(14000);
  yes('4.4 14s 未超时前仍 refreshing', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  await h.tick(1100); // 15.1s
  yes('4.4 15s 超时兜底 → fail', h.data['pull.state'] === 'fail', h.data['pull.state']);
  await h.tick(1000);
  yes('4.4 超时后也一定收起', h.data['pull.triggered'] === false);
}

// 4.5 1.5s 防抖：只打一次云端
async function t6() {
  var calls = 0;
  var h = harness();
  h.workFn = function () { calls++; return Promise.resolve(); };
  h.pull.refresh();
  await h.tick(1200);                  // 首轮走完（700+480）
  h.pull.restore(); await h.tick(10);
  var c1 = calls;
  h.pull.refresh();              // 1.5s 内第二次下拉
  await h.tick(1300);
  yes('4.5 1.5s 内第二次下拉不再打云端', calls === c1 && c1 === 1, 'calls=' + calls);
  yes('4.5 第二次下拉仍走完反馈（done）', h.data['pull.state'] === 'done', h.data['pull.state']);
  // 超过 1.5s 后再拉，应该真打
  h.pull.restore(); await h.tick(2000);
  h.pull.refresh();
  yes('4.5 超过 1.5s 后下拉会真打云端', calls === 2, 'calls=' + calls);
}

// 4.6 本地模式（work 返回 undefined，秒回）
async function t7() {
  var h = harness();
  h.workFn = function () { h.localCalled = true; return undefined; };
  h.pull.refresh();
  await h.tick(1);
  yes('4.6 本地模式 work 被调用', h.localCalled === true);
  yes('4.6 本地模式秒回也先停在 refreshing', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  await h.tick(750);
  yes('4.6 本地模式最终 → done', h.data['pull.state'] === 'done', h.data['pull.state']);
  await h.tick(600);
  yes('4.6 本地模式一定收起', h.data['pull.triggered'] === false);
}

// 4.7 重复 refresh 不重复触发 work
async function t8() {
  var calls = 0;
  var h = harness();
  h.workFn = function () { calls++; return new Promise(function () {}); };
  h.pull.refresh(); h.pull.refresh(); h.pull.refresh();
  yes('4.7 连续三次 refresh 只打一次 work', calls === 1, 'calls=' + calls);
}

// 4.8 常量与规格一致
head('5. 常量');
yes('DEBOUNCE = 1500', pr.DEBOUNCE === 1500, pr.DEBOUNCE);
yes('MIN_REFRESHING = 700', pr.MIN_REFRESHING === 700, pr.MIN_REFRESHING);
yes('TIMEOUT = 15000', pr.TIMEOUT === 15000, pr.TIMEOUT);

// 4.9 WXS 降级分支：拿不到 dy 时是否还报 armed
// ⚠ 旧版 6.2 只比「applyStatic(p); return;」与「dy >= TRIGGER」的下标先后，
//    修复前/修复后都恒真 —— 等于没验证。这里改成「降级块内是否真的有 armed 上报」+ 运行时实测。
head('6. WXS 降级分支（静态 + 运行时实测）');
var wxsSrc = read('utils/pull-refresh.wxs');
var onPullingSrc = wxsSrc.slice(wxsSrc.indexOf('function onPulling'), wxsSrc.indexOf('function onRestore'));
var degStart = onPullingSrc.indexOf('if (!hasDy)');
var degEnd = onPullingSrc.indexOf('applyStatic(p); return;');
var degBlock = onPullingSrc.slice(degStart, degEnd);
yes('6.1 拿不到 dy 时走降级分支（!hasDy → applyStatic）', degStart >= 0 && degEnd > degStart);
yes('6.2 ★降级块内在 return 之前无条件 callMethod("onPullArmed")',
    /callMethod\(\s*'onPullArmed'\s*\)/.test(degBlock), degBlock.replace(/\s+/g, ' ').trim().slice(0, 70));
yes('6.3 降级 armed 有 frames>=2 门槛（错开 begin，防同帧合并被状态机拦掉）',
    /frames\s*>=\s*2/.test(degBlock));
yes('6.4 降级 armed 有 !armed 闸门（一次手势只报一次）', /frames\s*>=\s*2\s*&&\s*!armed/.test(degBlock));
var restoreSrc = wxsSrc.slice(wxsSrc.indexOf('function onRestore'));
yes('6.5 onRestore 复位 frames（否则第二次下拉不再 armed）', /frames\s*=\s*0/.test(restoreSrc));
yes('6.6 onRestore 复位 started / armed', /started\s*=\s*false/.test(restoreSrc) && /armed\s*=\s*false/.test(restoreSrc));

// 6.7 运行时实测：真跑 WXS 模块（WXS 是 ES5 子集，可直接 require）
var WXS_PATH = path.join(ROOT, 'utils/pull-refresh.wxs');
function freshWxs() { delete require.cache[require.resolve(WXS_PATH)]; return require(WXS_PATH); }
function fakeOwner() {
  var calls = [], parts = {};
  ['band', 'drop', 'stem', 'll', 'lr', 'vine'].forEach(function (k) {
    parts[k] = { _s: {}, setStyle: function (o) { for (var n in o) parts[k]._s[n] = o[n]; } };
  });
  return {
    calls: calls, parts: parts,
    selectComponent: function (sel) {
      if (sel.indexOf('.pr-band') >= 0) return parts.band;
      if (sel.indexOf('.pr-drop') >= 0) return parts.drop;
      if (sel.indexOf('.pr-stem') >= 0) return parts.stem;
      if (sel.indexOf('.pr-leaf-l') >= 0) return parts.ll;
      if (sel.indexOf('.pr-leaf-r') >= 0) return parts.lr;
      if (sel.indexOf('.pr-vine') >= 0) return parts.vine;
      return null;
    },
    callMethod: function (n) { calls.push(n); }
  };
}
function cnt(calls, n) { var c = 0; calls.forEach(function (x) { if (x === n) c++; }); return c; }

var w1 = freshWxs(), o1 = fakeOwner();
w1.onPulling({ detail: {} }, o1);                       // 第 1 帧：无 dy
yes('6.7 降级第 1 帧报了 begin', cnt(o1.calls, 'onPullBegin') === 1, o1.calls.join(','));
yes('6.7 降级第 1 帧还不报 armed（错开一帧）', cnt(o1.calls, 'onPullArmed') === 0, o1.calls.join(','));
w1.onPulling({ detail: {} }, o1);                       // 第 2 帧
yes('6.7 ★降级第 2 帧报出 armed（「松手刷新」出现）', cnt(o1.calls, 'onPullArmed') === 1, o1.calls.join(','));
w1.onPulling({ detail: {} }, o1);                       // 第 3 帧
yes('6.7 降级 armed 不重复上报（仍 1 次）', cnt(o1.calls, 'onPullArmed') === 1, o1.calls.join(','));
yes('6.7 降级也把指示器摆成「已长成」', o1.parts.vine._s.width === '120px', JSON.stringify(o1.parts.vine._s));
w1.onRestore({}, o1);
yes('6.7 restore 清掉内联样式（防和 ③ 的 animation 打架）',
    o1.parts.vine._s.width === '', JSON.stringify(o1.parts.vine._s));

var w2 = freshWxs(), o2 = fakeOwner();
w2.onPulling({ detail: {} }, o2); w2.onPulling({ detail: {} }, o2);
yes('6.7 ★第二轮手势仍能 armed（frames 已复位，不卡死）', cnt(o2.calls, 'onPullArmed') === 1, o2.calls.join(','));

// 6.8 正常分支（拿得到 dy）没被降级改动带坏
var w3 = freshWxs(), o3 = fakeOwner();
w3.onPulling({ detail: { dy: 30 } }, o3);
yes('6.8 dy=30 未达阈值：只有 begin，无 armed',
    cnt(o3.calls, 'onPullBegin') === 1 && cnt(o3.calls, 'onPullArmed') === 0, o3.calls.join(','));
w3.onPulling({ detail: { dy: 70 } }, o3);
yes('6.8 dy=70 达阈值：报 armed', cnt(o3.calls, 'onPullArmed') === 1, o3.calls.join(','));
w3.onPulling({ detail: { dy: 20 } }, o3);
yes('6.8 手指回退：报 disarmed', cnt(o3.calls, 'onPullDisarmed') === 1, o3.calls.join(','));


// 4.10 收起后能否再次下拉（防状态机卡死）
async function t11() {
  var h = harness();
  h.workFn = function () { return Promise.resolve(); };
  h.pull.begin(); h.pull.armed(); h.pull.refresh();
  await h.tick(1300);
  h.pull.restore();
  yes('4.10 收起后回到 idle', h.data['pull.state'] === 'idle', h.data['pull.state']);
  h.pull.begin();
  yes('4.10 收起后还能再次下拉（不卡死）', h.data['pull.state'] === 'pulling', h.data['pull.state']);
  h.pull.armed(); h.pull.refresh();
  yes('4.10 第二轮能再次进入 refreshing', h.data['pull.state'] === 'refreshing', h.data['pull.state']);
  await h.tick(1300);
  yes('4.10 第二轮也能正常收口', h.data['pull.state'] === 'done', h.data['pull.state']);
  yes('4.10 每次下拉都调一次 stopSystem（共 2 次）', h.stopSysCount() === 2, 'stopSys=' + h.stopSysCount());
}

(async function run() {
  await t1();
  await t2();
  await t3();
  await t4();
  await t6();
  await t7();
  await t8();
  await t11();
  report();
})();



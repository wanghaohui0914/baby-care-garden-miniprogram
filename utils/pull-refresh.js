/**
 * 自绘下拉刷新 · 状态机（5 个页面共用）
 *
 * 只管「状态怎么走」，不碰业务：真正干活的函数由页面通过 work() 传进来。
 * 与页面解耦是为了能在 node 下单测（work/pull_refresh_selftest.js 用假时钟跑规则）。
 *
 * 五态：idle → pulling → armed → refreshing → done / fail → idle
 *   idle       指示器隐藏（opacity:0）
 *   pulling    下拉中，未完成阈值（WXS 逐帧跟随手势）
 *   armed      已达阈值，松手即刷新
 *   refreshing 正在刷新（最短展示 MIN_REFRESHING，秒回也不闪）
 *   done/fail  成功 / 失败，停留后收起
 *
 * 两套渲染机制不混用：pulling 的逐帧动画走 WXS setStyle，其余走 setData 切 class。
 */
var DEBOUNCE = 1500;        // 连续下拉合并窗口（沿用首页原 PULL_DOWN_DEBOUNCE）
var MIN_REFRESHING = 700;   // ③ 最短展示：本地模式/命中防抖会秒回，不兜底会闪一下
var DONE_HOLD = 480;        // ④ 停留后再收起
var FAIL_HOLD = 900;        // ⑤ 停留后再收起
var TIMEOUT = 15000;        // ③ 兜底超时：一直没结果也一定要收起（转失败）

var LABEL = {
  idle: '下拉刷新',
  pulling: '下拉刷新',
  armed: '松手刷新',
  refreshing: '正在刷新…',
  done: '已更新',
  fail: '刷新失败，下拉重试'
};

// 页面 data 初始值：pull 必须由这里产生，保证 5 个页面结构一致
function initial() {
  return { state: 'idle', label: LABEL.idle, triggered: false };
}

/**
 * @param {object} opt
 *   setData(fn)  写页面数据（必填）
 *   work(fn)     真正干活的刷新动作，可返回 Promise（必填）
 *   vibrate(fn)  达阈值时的轻震动（可选）
 *   stopSystem(fn) 收尾系统下拉圈（可选；页面级下拉已关时为 no-op，保留它是防卡圈）
 *   now / setTimeout / clearTimeout  仅单测注入假时钟用，生产走默认
 */
function create(opt) {
  opt = opt || {};
  var setData = opt.setData || function () {};
  var work = opt.work || function () {};
  var vibrate = opt.vibrate || function () {};
  var stopSystem = opt.stopSystem || function () {};
  var now = opt.now || function () { return Date.now(); };
  var later = opt.setTimeout || function (fn, ms) { return setTimeout(fn, ms); };
  var drop = opt.clearTimeout || function (t) { clearTimeout(t); };

  var st = 'idle';
  var timers = [];
  var seq = 0;       // 每轮刷新一个号，过期回调靠它作废
  var lastReq = null;   // 上一次真打云端的时间戳（防抖用；null = 还没拉过）

  function stopTimers() {
    timers.forEach(drop);
    timers = [];
  }
  function timer(fn, ms) {
    var t = later(fn, ms);
    timers.push(t);
    return t;
  }
  function go(state, extra) {
    st = state;
    var patch = { 'pull.state': state, 'pull.label': LABEL[state] };
    if (extra) for (var k in extra) patch[k] = extra[k];
    setData(patch);
  }

  // 收口：成功/失败都走这里，且一定会走到「triggered=false」
  function finish(my, t0, ok) {
    if (my !== seq) return;
    seq++;   // 抢锁：本次已收口，超时兜底回调作废
    var wait = Math.max(0, MIN_REFRESHING - (now() - t0));
    timer(function () {
      go(ok ? 'done' : 'fail');
      timer(function () { setData({ 'pull.triggered': false }); }, ok ? DONE_HOLD : FAIL_HOLD);
    }, wait);
  }

  return {
    state: function () { return st; },

    // WXS 首次 pulling 回调：把指示器从隐藏切到「下拉中」
    begin: function () {
      if (st === 'idle') go('pulling');
    },

    // 穿过阈值：只报一次
    armed: function () {
      if (st !== 'pulling') return;
      go('armed');
      vibrate();
    },

    // 手指又往回拉：退回「下拉中」
    disarmed: function () {
      if (st === 'armed') go('pulling');
    },

    // 松手触发刷新（取代原页面的 onPullDownRefresh）
    refresh: function () {
      // 每次下拉都先给系统下拉（若有）收尾，再判重：连拉时这一次也不能漏
      stopSystem();
      if (st === 'refreshing') return;   // 手势触发 + triggered 状态回环，只认第一次
      var my = ++seq;
      var t0 = now();
      stopTimers();
      go('refreshing', { 'pull.triggered': true });
      timer(function () { if (my === seq) finish(my, t0, false); }, TIMEOUT);

      // 合并窗口内的重复下拉：不再打云端，但 ③→④ 的反馈照走，用户看到的节奏一致
      if (lastReq !== null && (t0 - lastReq) < DEBOUNCE) {
        timer(function () { if (my === seq) finish(my, t0, true); }, 0);
        return;
      }
      lastReq = t0;

      var p;
      try { p = work(); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(
        function () { if (my === seq) finish(my, t0, true); },
        function () { if (my === seq) finish(my, t0, false); }
      );
    },

    // 客户端收回完成 / 中止：清定时器、清 WXS 残留、回 idle
    restore: function () {
      stopTimers();
      seq++;
      go('idle', { 'pull.triggered': false });
    }
  };
}

module.exports = {
  create: create,
  initial: initial,
  LABEL: LABEL,
  DEBOUNCE: DEBOUNCE,
  MIN_REFRESHING: MIN_REFRESHING,
  DONE_HOLD: DONE_HOLD,
  FAIL_HOLD: FAIL_HOLD,
  TIMEOUT: TIMEOUT
};

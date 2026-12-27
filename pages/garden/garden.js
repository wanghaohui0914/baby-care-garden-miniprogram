var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var garden = require('../../utils/garden.js');
var kb = require('../../utils/kb.js');
var insight = require('../../utils/insight.js');
var firstaid = require('../../utils/firstaid.js');
var dailyInterp = require('../../utils/daily_interpret.js');
var timeline = require('../../utils/timeline.js');
var poop = require('../../utils/poop.js');
var sync = require('../../utils/sync.js');
var babysync = require('../../utils/babysync.js');
var pr = require('../../utils/pull-refresh.js');
var share = require('../../utils/share.js');

var HOT_QUERIES = ['几个月加辅食', '发烧怎么处理', '夜里老醒', '湿疹保湿', '要不要补维生素 D', '宝宝噎住了怎么办'];

// 数值统一保留 1 位小数（指标卡与洞察文案同口径）
function fmt1(x) { return (Math.round((x || 0) * 10) / 10).toFixed(1); }

Page({
  data: {
    theme: store.getTheme(), dark: store.getDark(), pageBg: themeCfg.winBg(store.getDark()), c: {},
    sproutIcon: '', historyIcon: '', summaryIcon: '', reportIcon: '', checkIcon: '',
    // 自绘下拉刷新（状态机在 utils/pull-refresh.js，跟随手势的动画在 utils/pull-refresh.wxs）
    pull: pr.initial(),
    // 回顾（从记录页移过来）
    history: [], historyGroups: [], historyTotal: 0, totalRecords: 0,
    sumDate: '', sumDateLabel: '', sumEnd: '', sumIsToday: false, sumTip: '', sumFeed: 0, sumSleep: '--', sumDiaper: 0, sumInterp: null, report: null,
    // 小结补充项：总奶量 / 喂奶间隔 / 便便性状（算不出来显示「—」）
    sumMilk: '—', sumGap: '—', sumPoop: '',
    // 月报趋势：近 30 天每日总奶量 + 睡眠时长
    trend: null, trendEmpty: '',

    // 急救图解
    faTab: 'infant', faSteps: [], faArt: '', faCaption: '', faWarning: '', faWho: '', faDisclaimer: firstaid.DISCLAIMER,

    // 知识库问答
    kbQuery: '', kbResults: [], kbSearched: false, kbCount: kb.count(),
    kbHot: HOT_QUERIES, kbSources: kb.SOURCES.length,

    sheetType: '',
    // 加载失败标记：失败时不能显示成「0 条」，否则用户会以为真没记录
    loadError: false,
    toastShow: false, toastMsg: ''
  },

  onLoad() {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    this.loadData();
  },

  onShow() {
    themeCfg.syncWindowBg();
    var fam = store.familyCode();
    if (this._fam !== fam) {
      this._records = [];
      this.setData({ history: [], historyGroups: [], historyTotal: 0, report: null, trend: null, sumFeed: 0, sumDiaper: 0, sumSleep: '—', sumMilk: '—', sumGap: '—', sumPoop: '' });
    }
    this._fam = fam;
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    this.loadData();
    // 准实时同步：记录数/回顾数据来自云端，拉到新数据后重新加载一次
    var that2 = this;
    sync.poke().then(function (changed) {
      if (changed) that2.loadData();
    }).catch(function () {});
    // 从记录页/每日卡片跳过来时，打开对应回顾面板
    var pending = wx.getStorageSync('bbg_open_review');
    if (pending) {
      wx.removeStorageSync('bbg_open_review');
      var that = this;
      setTimeout(function () {
        if (pending === 'history') that.openHistory();
        else if (pending === 'summary') that.openSummary();
        else if (pending === 'report') that.openReport();
      }, 300);
    }
  },

  /* ============ 下拉刷新（自绘，5 个页面共用一套状态机） ============ */
  // 原来是页面级系统下拉（garden.json 里开着 enablePullDownRefresh），
  // 会被自绘顶栏压住看不见；现在换成和首页同款的自绘指示器。
  // 状态机在 utils/pull-refresh.js：五态切换、最短展示 700ms、1.5s 合并窗口、
  // 超时兜底、成功/失败都一定收起，都在那里。这里只负责挂载 + 定义「刷新什么」。
  _ensurePull() {
    if (this._pull) return this._pull;
    var that = this;
    this._pull = pr.create({
      setData: function (patch) { that.setData(patch); },
      work: function () { return that._pullWork(); },
      vibrate: function () { if (wx.vibrateShort) wx.vibrateShort({ type: 'light' }); },
      // 兼容：万一页面级下拉仍开着，每次下拉都顺手收尾，防系统圈卡住
      stopSystem: function () { wx.stopPullDownRefresh(); }
    });
    return this._pull;
  },

  // 下拉真正干的事：强制拉一次全量快照，再重读记录（不受 poke 节流限制）
  _pullWork() {
    var that = this;
    if (!babysync.enabled()) {
      return this.loadData();     // 本地模式：只重读本机，秒回（③ 的最短展示由状态机兜住）
    }
    return sync.pullNow(true)
      .then(function () { return that.loadData(); })
      .then(function () {
        // loadData 自己吞异常（只置 loadError），这里补一次判定，下拉才能给到失败态
        if (that.data.loadError) throw new Error('loadError');
      });
  },

  // 松手达阈值 → 触发刷新（scroll-view 的 bindrefresherrefresh）
  onPullRefresh() { this._ensurePull().refresh(); },
  // 兼容别名，仅供旧自检脚本调用；页面级下拉已关闭，不会被系统调用
  onPullDownRefresh() { this.onPullRefresh(); },
  // 下面四个由 WXS（逐帧跟随手势那一套）回调
  onPullBegin() { this._ensurePull().begin(); },
  onPullArmed() { this._ensurePull().armed(); },
  onPullDisarmed() { this._ensurePull().disarmed(); },
  onPullRestore() { this._ensurePull().restore(); },

  _applyTheme() {
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    // 急救图需要随主题换线稿颜色，深色下用浅色描边
    var artColors = { ink: dark ? '#EAE6D6' : '#3C4A3A', accent: dark ? '#E08A72' : '#C0654F' };
    this._fa = {
      infant: firstaid.stepsFor('infant', artColors),
      child: firstaid.stepsFor('child', artColors)
    };
    this._faArt = {
      infant: firstaid.illustrationFor('infant', artColors),
      child: firstaid.illustrationFor('child', artColors)
    };
    var meta = firstaid.metaFor(this.data.faTab);
    var art = this._faArt[this.data.faTab];
    this.setData({
      theme: this._theme, dark: dark, c: c, pageBg: themeCfg.winBg(dark),
      sproutIcon: icons.icon('sprout', '#ffffff'),
      historyIcon: icons.icon('history', c.leafD),
      summaryIcon: icons.icon('summary', c.skyD),
      reportIcon: icons.icon('report', c.sunD),
      faSteps: this._fa[this.data.faTab],
      faArt: art ? art.icon : '',
      faCaption: art ? art.caption : '',
      faWarning: meta.warning,
      faWho: meta.who,
      // 下拉刷新「已更新」态里的对勾
      checkIcon: icons.icon('check', '#ffffff')
    });
  },

  switchFa(e) {
    var k = e.currentTarget.dataset.k === 'child' ? 'child' : 'infant';
    var meta = firstaid.metaFor(k);
    var art = this._faArt ? this._faArt[k] : null;
    this.setData({
      faTab: k,
      faSteps: this._fa ? this._fa[k] : [],
      faArt: art ? art.icon : '',
      faCaption: art ? art.caption : '',
      faWarning: meta.warning,
      faWho: meta.who
    });
  },

  call120() {
    wx.showModal({
      title: '拨打急救电话',
      content: '确认要拨打 120 吗？如果宝宝已经失去反应，请立即开始心肺复苏。',
      confirmText: '拨打',
      confirmColor: '#C0654F',
      success: function (res) {
        if (!res.confirm) return;
        wx.makePhoneCall({
          phoneNumber: '120',
          fail: function () { wx.showToast({ title: '请手动拨打 120', icon: 'none' }); }
        });
      }
    });
  },

  /* ============ 知识库 ============ */
  onKbInput(e) {
    this.setData({ kbQuery: e.detail.value });
    if (!e.detail.value) this.setData({ kbResults: [], kbSearched: false });
  },

  tapHot(e) {
    this.setData({ kbQuery: e.currentTarget.dataset.q });
    this.doKbSearch();
  },

  doKbSearch() {
    var q = (this.data.kbQuery || '').trim();
    if (!q) { this.toast('先输入一个问题'); return; }
    var raw = kb.search(q, 3);
    var list = raw.map(function (e) {
      return { id: e.id, topic: e.topic, cat: e.cat, a: e.a, tips: e.tips, src: e.src, medical: !!e.medical };
    });
    this.setData({ kbResults: list, kbSearched: true });
  },

  /* ============ 数据 ============ */
  async loadData() {
    // 首帧优先：onLoad/onShow 里同步读表会拖慢首帧，客户端那层系统底色会先露出来，
    // 表现为「切到新页面闪一下」。首次调用推迟到首帧之后，之后照常同步执行。
    if (!this._firstPaint) {
      this._firstPaint = 1;
      var _that = this;
      var _run = function () { _that.loadData(); };
      if (wx.nextTick) wx.nextTick(_run); else setTimeout(_run, 0);
      return;
    }
    var baby = store.getBaby();
    var hasBaby = !!(baby && baby.birth);
    var today = util.todayStr();
    var ageDays = hasBaby ? util.daysBetween(baby.birth, today) : 0;

    var list = [];
    try {
      list = await store.listRecords();
      this.setData({ loadError: false });
    } catch (e) {
      // 拉取失败要如实告诉用户，不能静默当成「0 条」
      console.warn('[garden] 拉取记录失败', e);
      this.setData({ loadError: true });
    }
    this._records = list;
    this.setData({ totalRecords: list.length });
  },

  // 加载失败后的重试入口（页面错误条 / 各 sheet 内的按钮共用）
  async retryLoad() {
    this.setData({ loadError: false });
    await this.loadData();
    if (this.data.loadError) { this.toast('还是没拿到，稍后再试一次'); return; }
    // 面板里点重试：顺便把当前面板的数据补上，不用退出去再点一次
    var st = this.data.sheetType;
    if (st === 'history') await this.openHistory();
    else if (st === 'summary') await this._loadSummary(this.data.sumDate || util.addDays(util.todayStr(), -1));
    else if (st === 'report') await this.openReport();
    this.toast('已重新加载');
  },

  /* ============ 回顾：历史 / 今日小结 / 月报 ============ */
  // 拉不到记录时返回 null 并置 loadError，由调用方决定是否提示
  async _recordsForReview() {
    if (this._records && this._records.length) return this._records;
    try {
      var list = await store.listRecords();
      this._records = list;
      this.setData({ loadError: false, totalRecords: list.length });
      return list;
    } catch (e) {
      console.warn('[garden] 拉取记录失败', e);
      this.setData({ loadError: true });
      return null;
    }
  },

  async openHistory() {
    var list = await this._recordsForReview();
    if (!list) { this.toast('没拿到记录，点「重试」再试一次'); return; }
    var today = util.todayStr();
    var groups = timeline.buildTimeline(list, today);
    // 历史记录按天分割，只保留绝对时间（不显示倒计时/相对时间）
    var historyGroups = groups.map(function (g) {
      return {
        date: g.date, label: g.label, count: g.items.length,
        items: g.items.map(function (it) {
          return { id: it.id, type: it.type, title: it.title, sub: it.sub, time: it.time };
        })
      };
    });
    this.setData({ sheetType: 'history', historyGroups: historyGroups, historyTotal: list.length });
  },

  // 每日小结：默认昨天；今天只展示数据，不出结论（还没过完）
  async openSummary(dateStr) {
    var today = util.todayStr();
    var d = (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) ? dateStr : util.addDays(today, -1);
    var loaded = await this._loadSummary(d);
    if (!loaded) { this.toast('没拿到记录，点「重试」再试一次'); return; }
    this.setData({ sheetType: 'summary' });
  },

  async _loadSummary(d) {
    var today = util.todayStr();
    var baby = store.getBaby();
    var list = await this._recordsForReview();
    if (!list) return false;
    var dayRecs = list.filter(function (r) {
      var ds = r.date || '';
      return ds === d;
    });
    // 喂奶次数只算真正喂进去的（亲喂 / 瓶喂 / 配方奶），吸奶和外出不计入
    // 统一走 garden 的口径，和首页喂奶倒计时、和下面的「喂奶间隔」是同一个数，不会打架
    var sumFeed = garden.feedCountOfDay(list, d);
    var sumDiaper = 0;
    // 睡眠按「拆段后落在这一天的分钟」算：跨夜的那半段不算给今天
    var sleepMs = timeline.daySleepMinutes(list, d) * 60000;
    var poopCount = {};
    dayRecs.forEach(function (r) {
      if (r.type === 'diaper') {
        sumDiaper++;
        if (r.poop) {
          var pt = poop.textOf(r);
          if (pt) poopCount[pt] = (poopCount[pt] || 0) + 1;
        }
      }
    });
    var sumSleep = sleepMs > 0 ? util.nextLabel(sleepMs) : '—';
    // 总奶量：瓶喂 + 配方奶；只有亲喂/吸奶时算不出来 → 「—」
    var milk = garden.milkOfDay(list, d);
    var sumMilk = milk > 0 ? (milk + ' ml') : '—';
    // 喂奶间隔：当天不足两次喂养时算不出来 → 「—」
    var g = garden.feedGapsOfDay(list, d);
    var sumGap = g.max > 0 ? ('最长 ' + timeline.gapText(g.max) + ' · 最短 ' + timeline.gapText(g.min)) : '—';
    var poopKeys = Object.keys(poopCount);
    var sumPoop = poopKeys.length
      ? poopKeys.map(function (k) { return k + ' ' + poopCount[k] + ' 次'; }).join('、')
      : '';
    var isToday = d === today;
    var ageDays = (baby && baby.birth) ? util.daysBetween(baby.birth, d) : 0;
    var interp = null;
    if (!isToday && dayRecs.length) {
      interp = dailyInterp.interpret({
        ageDays: ageDays, feedCount: sumFeed,
        sleepMinutes: Math.round(sleepMs / 60000), diaperCount: sumDiaper
      });
    }
    var label = isToday ? '今天' : (d === util.addDays(today, -1) ? '昨天' : (parseInt(d.slice(5, 7), 10) + '月' + parseInt(d.slice(8, 10), 10) + '日'));
    var tip = '';
    if (isToday) tip = '今天还没过完，先把已经记下的展示出来；明天再生成小结，结论才准。';
    else if (!dayRecs.length) tip = '这一天还没有记录，先补录再来看小结。';
    this.setData({
      sumDate: d, sumDateLabel: label, sumEnd: today, sumIsToday: isToday, sumTip: tip,
      sumFeed: sumFeed, sumDiaper: sumDiaper, sumSleep: sumSleep, sumInterp: interp,
      sumMilk: sumMilk, sumGap: sumGap, sumPoop: sumPoop
    });
    return true;
  },

  async onSummaryDateChange(e) {
    var d = e.detail && e.detail.value;
    if (!d) return;
    var loaded = await this._loadSummary(d);
    if (!loaded) this.toast('没拿到记录，点「重试」再试一次');
  },

  async openReport() {
    var list = await this._recordsForReview();
    if (!list) { this.toast('没拿到记录，点「重试」再试一次'); return; }
    var report = garden.reportOf(list, 30, { streak: garden.streakOf(list) });
    var trend = garden.trendOf(list, 30);
    // 睡眠均值的可读文案在 JS 里算好，WXML 不做运算
    var sh = Math.floor((trend.sleepAvg || 0) / 60);
    var sm = (trend.sleepAvg || 0) % 60;
    trend.sleepAvgText = sh ? (sh + ' 小时 ' + sm + ' 分') : (sm + ' 分钟');
    var that = this;
    this.setData({ sheetType: 'report', report: report, trend: trend }, function () {
      // 等 sheet 渲染完再取 canvas 尺寸，否则拿到 0
      setTimeout(function () { that.drawTrend(); }, 60);
    });
  },

  /* ============ 月报趋势折线（Canvas 2d，配色走主题变量） ============ */
  drawTrend() {
    var that = this;
    this.createSelectorQuery().select('#trendCanvas').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) return;
      var canvas = res[0].node;
      var ctx = canvas.getContext('2d');
      var dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      var w = res[0].width, h = res[0].height;
      if (!w || !h) return;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.scale(dpr, dpr);
      that._drawTrendScene(ctx, w, h);
    });
  },

  _drawTrendScene(ctx, w, h) {
    var t = this.data.trend;
    if (!t || !t.days || !t.days.length) return;
    var c = this.data.c || {};
    var padL = 8, padR = 8, padT = 16, padB = 22;
    ctx.clearRect(0, 0, w, h);
    // 基线
    ctx.strokeStyle = c.line || '#E6E0CE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    var n = t.days.length;
    var innerW = w - padL - padR;
    var innerH = h - padT - padB;
    function xAt(i) { return padL + (n > 1 ? innerW * (i / (n - 1)) : innerW / 2); }
    function yAt(v, max) {
      if (!max || !v) return h - padB;
      return padT + innerH * (1 - Math.min(1, v / max));
    }
    function series(pick, max, color) {
      if (!max) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var x = xAt(i), y = yAt(pick(t.days[i]), max);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // 只给有数据的那天点上圆点，没记录的日子留在基线上
      ctx.fillStyle = color;
      for (var j = 0; j < n; j++) {
        var v = pick(t.days[j]);
        if (!v) continue;
        ctx.beginPath();
        ctx.arc(xAt(j), yAt(v, max), 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    series(function (d) { return d.milk; }, t.milkMax, c.leafD || '#4A6B3A');
    series(function (d) { return d.sleepMin / 60; }, (t.sleepMax || 0) / 60, c.skyD || '#4C7A96');

    // 两端日期：左下 = 最早那天，右下 = 今天
    ctx.fillStyle = c.ink3 || '#AAB39F';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'left';
    var first = t.days[0].d || '';
    ctx.fillText(first.slice(5), padL, h - 6);
    ctx.textAlign = 'right';
    ctx.fillText('今天', w - padR, h - 6);
  },

  /* ============ 结合我的记录分析（近 7 天纯规则洞察） ============ */
  // 打开即分析：不联网、不接模型，全部走 utils/insight.js 的静态规则模板
  async openInsight() {
    var baby = store.getBaby();
    var growth = store.getGrowth();
    var list;
    try {
      list = await store.listRecords();
    } catch (e) {
      console.warn('[garden] 拉取记录失败', e);
      this.toast('没拿到记录，稍后再试一次');
      return;
    }
    var r = insight.analyze({ records: list, baby: baby, growth: growth });
    var patch = { sheetType: 'insight', insEmpty: null, insSub: '', insCards: [], insList: [] };

    if (!r.ok) {
      // 没填生日：引导去「我的」补资料，不显示空列表
      patch.insEmpty = {
        title: '还不知道宝宝的生日',
        text: '先去「我的」页填一下宝宝的出生日期，才能按月龄给出参考。',
        btn: '去「我的」填写'
      };
      this.setData(patch);
      return;
    }
    if (r.days === 0) {
      // 一条记录都没有：给引导，不显示空列表
      patch.insEmpty = {
        title: '还没有记录',
        text: '还没有任何记录，先记几天，规律才看得出来。',
        btn: ''
      };
      this.setData(patch);
      return;
    }
    if (r.days <= 2) {
      // 记录太少：给引导，不显示空列表
      patch.insEmpty = {
        title: '记录还比较少',
        text: '只有 ' + r.days + ' 天记录，先多记几天，规律才看得出来。',
        btn: ''
      };
      this.setData(patch);
      return;
    }

    var m = r.metrics;
    // 没记的类别给「—」（缺失≠0，不显示成 0 误导人）
    function card(v, u, label) { return { v: v == null ? '—' : fmt1(v), u: v == null ? '' : u, label: label }; }
    // 奶量卡：有瓶喂/配方给奶量，只有亲喂给亲喂时长，都没有给「—」
    var milkCard;
    if (m.mlPerDay > 0) milkCard = { v: String(m.mlPerDay), u: 'ml/天', label: '日均奶量' };
    else if (m.breastMinPerDay > 0) milkCard = { v: String(m.breastMinPerDay), u: '分钟/天', label: '日均亲喂时长' };
    else milkCard = { v: '—', u: '', label: '日均奶量' };

    patch.insSub = (r.ageDesc ? r.ageDesc + ' · ' : '') + '近 ' + r.days + ' 天有记录';
    patch.insCards = [
      card(m.feedPerDay, '次/天', '日均喂养次数'),
      milkCard,
      card(m.sleepHoursPerDay, '小时/天', '日均睡眠'),
      card(m.diaperPerDay, '次/天', '日均尿布')
    ];
    patch.insList = r.insights;
    this.setData(patch);
  },

  /* ============ sheets ============ */
  closeSheet() { this.setData({ sheetType: '' }); },
  noop() {},

  goMe() {
    // 先收 sheet 再跳：否则从「我的」返回时 insight sheet 还开着（QA-05）
    this.setData({ sheetType: '' });
    wx.switchTab({ url: '/pages/me/me' });
  },

  onShareAppMessage() { return share.msg('garden'); },
  onShareTimeline() { return share.timeline('garden'); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

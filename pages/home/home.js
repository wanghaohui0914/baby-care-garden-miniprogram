var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var supp = require('../../utils/supp.js');
var vaccine = require('../../utils/vaccine.js');
var todo = require('../../utils/todo.js');
var kb = require('../../utils/kb.js');
var timeline = require('../../utils/timeline.js');
var poop = require('../../utils/poop.js');
var span = require('../../utils/span.js');
var rs = require('../../utils/record-save.js');
var sync = require('../../utils/sync.js');
var babysync = require('../../utils/babysync.js');
var pr = require('../../utils/pull-refresh.js');
var share = require('../../utils/share.js');

// 喂奶面板的三档 + 外出（快捷记录「外出」复用本面板）
// 吸奶已拆到独立的「吸奶计时」入口与吸奶 sheet，不再作为喂奶的子类型
// 喂养面板只留真正喂进去的三档；外出有自己的面板（快捷记录里与睡眠同构）
var FEED_KINDS = [
  { kind: 'breast', name: '母乳亲喂' },
  { kind: 'bottle', name: '母乳瓶喂' },
  { kind: 'formula', name: '配方奶' }
];
var FEED_NAME = { breast: '母乳亲喂', bottle: '母乳瓶喂', formula: '配方奶', pump: '吸奶', out: '外出' };
var FT_ICO = { breast: 'breast', bottle: 'bottle', formula: 'formula', pump: 'pump', out: 'feed' };
var FEED_DESC = {
  breast: '亲喂按左右两侧分别计时，结束后自动记录时长',
  bottle: '瓶喂记录奶量（ml）',
  formula: '配方奶记录奶量（ml）',
  pump: '吸奶记录时长与奶量',
  out: '外出记录时长'
};

Page({
  data: {
    theme: store.getTheme(),
    dark: store.getDark(),
    pageBg: themeCfg.winBg(store.getDark()),
    c: {},
    sproutIcon: '', clockIcon: '', themeIcon: '', feedIcon: '', sleepIcon: '', diaperIcon: '', trashIcon: '', outIcon: '',
    breastIcon: '', bottleIcon: '', formulaIcon: '', pumpIcon: '', checkIcon: '',
    // 自绘下拉刷新（状态机在 utils/pull-refresh.js，跟随手势的动画在 utils/pull-refresh.wxs）
    pull: pr.initial(),
    ageDays: 1,
    needBaby: false,
    hasFeed: false,
    todayLabel: '',
    // 录入面板：两套面板（首页 / 记录页）共用同一套保存状态机
    saveState: 'idle',
    // 次要信息折叠状态（记住用户上次的选择）
    fold: { tip: true, todo: true },
    quickStats: [
      { k: 'milk', label: '今日奶量', n: '—', u: 'ml', cls: 'sun' },
      { k: 'feed', label: '喂奶次数', n: '0', u: '次', cls: 'leaf' },
      { k: 'sleep', label: '睡眠时长', n: '—', u: 'h', cls: 'sky' },
      { k: 'diaper', label: '尿布次数', n: '0', u: '次', cls: 'blossom' }
    ],
    feedSinceH: '2', feedSinceM: '18',
    feedNext: '距下次约 42 分钟',
    feedInterval: 3,
    intervalOptions: [1.5, 2, 2.5, 3, 3.5, 4],
    intervalCustom: '3',
    showInterval: false,
    todoK: '', todoV: '',
    todoItems: [], todoDone: 0, todoTotal: 0, showTodo: false,
    dailyTip: null,
    // 首页公告（管理后台可动态修改）
    announcement: babysync.announcementCached() || null,
    recent: [],
    // 喂养 sheet
    sheetType: '',
    // 侧别选择 sheet（喂奶计时卡片入口）
    sidePickTitle: '', sidePickKind: '', sidePickItems: [],
    feedKinds: FEED_KINDS,
    feedKind: 'breast',
    feedKindDesc: FEED_DESC.breast,
    feedMode: 'left',
    // 喂养记录 sheet（直接录入，对齐 H5）
    // 日期 + 时间两段式：补录前几天的数据也能选（默认今天 / 此刻）
    feedDate: '', feedTime: '', feedNote: '',
    feedDurL: '', feedDurR: '',
    feedAmount: '',
    feedPumpDur: '', feedPumpAmount: '',
    // 外出面板：只记出发（推荐）／计时中／编辑历史记录（填时长、填结束）
    outRunning: false, outClock: '00:00:00',
    outDate: '', outTime: '',
    outMode: 'dur', outDur: '', outEndDate: '', outEndTime: '', outSpanText: '', outNoEnd: false,
    outNote: '',
    // 睡眠：计时模式（默认）与手动补录/修改模式
    sleeping: false,
    sleepClock: '00:00:00',
    sleepManual: false, sleepDur: '', sleepDate: '', sleepTime: '',
    // 睡眠：填时长 / 填结束时间（勾「还在睡」＝先记入睡，醒来后补）
    sleepMode: 'dur', sleepEndDate: '', sleepEndTime: '', sleepSpanText: '', sleepNoEnd: false,
    // 尿布
    diaperPee: false, diaperPoo: false, diaperBoth: false,
    diaperDate: '', diaperTime: '',
    // 尿布补充项：便便性状 / 颜色（可选，不选也不影响一键快录）
    poopTextures: poop.TEXTURES, poopColors: poop.COLORS,
    diaperTexture: '', diaperColor: '',
    // 录入面板日期可选上限（不能选未来）
    dateMax: '',
    // 编辑态：true 时保存走 updateRecord
    editing: false,
    // 喂奶计时
    ft: {
      on: false, name: '', ico: '', since: '', clock: '00:00', cap: '总时长',
      twoSide: false, stopped: false,
      sideL: { label: '左侧', val: '--:--', tag: '未开始', cur: false, done: false },
      sideR: { label: '右侧', val: '--:--', tag: '未开始', cur: false, done: false }
    },
    // 奶量输入 sheet
    amountTitle: '', amountBoth: false, amountSideLabel: '', amountQuick: [60, 90, 120, 150],
    amountVal: '', amountL: '', amountR: '', amountHint: '',
    // 暂停/取消 确认框
    showPause: false,
    // 喂奶倒计时卡片（与「记录」页同一个计算源）
    feedCd: null,
    // 倒计时轻量行（展示层：由 feedCd 转出的两段文案，纯展示，不参与计算）
    cdMain: '', cdSide: '', cdOver: false,
    // toast
    toastShow: false, toastMsg: ''
  },

  onLoad(query) {
    // handoff 的 query 可能是 string（'sheet=feed'），普通启动是对象；统一成对象再消费
    var q = query || {};
    if (typeof q === 'string') {
      var m = /(?:^|&)sheet=([^&]+)/.exec(q);
      q = m ? { sheet: decodeURIComponent(m[1]) } : {};
    }
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    // 次要信息（小妙招 / 今日待办）的折叠状态：记住用户上次的选择
    this.setData({ fold: this._loadFold() });
    var baby = store.getBaby();
    this.setData({
      ageDays: (baby && baby.birth) ? util.dayOfLife(baby.birth, util.todayStr()) : 0,
      needBaby: !baby
    });
    var now = new Date();
    this.setData({ todayLabel: (now.getMonth() + 1) + '月' + now.getDate() + '日', dateMax: util.todayStr() });
    this._fam = store.familyCode();
    this.loadRecent();
    this.loadTodo();
    this.loadDailyTip();
    this.renderHomeFeed();
    // 恢复未结束的喂奶/睡眠计时（刷新/重进不丢计时，与 H5 一致）
    this._restoreFeedTimer();
    this._restoreSleep();
    this._restoreOut();
    // AI 卡片 handoff：从对话点卡片进小程序时，按 query.sheet 直接打开对应记录面板
    if (q.sheet === 'feed') this.openFeed();
  },

  onShow() {
    themeCfg.syncWindowBg();
    // 切换家庭后：先把上一家的页面数据清干净，再重新加载
    var fam = store.familyCode();
    if (this._fam !== fam) {
      this._raw = [];
      this.setData({
        recent: [], flowers: [], totalRecords: 0, todayCount: 0, lastFeedText: '',
        cdText: '', cdSub: '', cdOver: false, todoItems: [], todoDone: 0, todoTotal: 0
      });
      this.loadRecent();
    }
    this._fam = fam;
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    // 从「我的」录完宝宝资料回来：同步月龄与引导态
    var baby = store.getBaby();
    this.setData({
      ageDays: (baby && baby.birth) ? util.dayOfLife(baby.birth, util.todayStr()) : 0,
      needBaby: !baby
    });
    // 补剂/疫苗状态可能在别的页改过，回到首页重算待办
    this.loadTodo();
    this.loadDailyTip();
    this.loadAnnouncement();
    this._startCdTimer();
    // 从后台/其他 tab 回来：onHide 已清掉定时器，这里重新拉起并立即重算显示
    if (this._ft && this._ft.on) {
      this.ftTick();
      this._startTicker('ft');
    }
    if (this._sleepStartTs) {
      this.sleepTick();
      this._startTicker('sleep');
    }
    // 准实时同步：进页面/切回前台先问一句云端有没有新变化，有才拉全量并重新渲染
    this._pokeSync();
  },

  onHide() {
    this._clearTickers();
  },

  onUnload() {
    this._clearTickers();
  },

  /* ============ 主题 ============ */
  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    var data = {
      theme: this._theme,
      dark: dark,
      c: c,
      pageBg: themeCfg.winBg(dark),
      sproutIcon: icons.icon('sprout', '#ffffff'),
      clockIcon: icons.icon('history', c.leafD),
      themeIcon: icons.icon('theme', c.leafD),
      feedIcon: icons.icon('feed', c.leafD),
      sleepIcon: icons.icon('sleep', c.skyD),
      diaperIcon: icons.icon('diaper', c.blossomD),
      trashIcon: icons.icon('trash', c.ink3),
      breastIcon: icons.icon('breast', c.leafD),
      bottleIcon: icons.icon('bottle', c.skyD),
      formulaIcon: icons.icon('formula', c.sun2),
      pumpIcon: icons.icon('pump', c.blossomD),
      outIcon: icons.icon('sun', c.sun2),
      // 下拉刷新「已更新」态里的对勾
      checkIcon: icons.icon('check', '#ffffff')
    };
    this.setData(data, () => this.drawRing());
  },

  /* ============ 节奏环 ============ */
  drawRing() {
    var that = this;
    this.createSelectorQuery().select('#ringCanvas').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) return;
      var canvas = res[0].node;
      var ctx = canvas.getContext('2d');
      var dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      var size = res[0].width;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      ctx.scale(dpr, dpr);
      that._drawRingScene(ctx, size);
    });
  },

  _drawRingScene(ctx, size) {
    var V = 260, s = size / V, cx = 130, cy = 130;
    var c = this.data.c;
    ctx.clearRect(0, 0, size, size);
    function polar(r, h) {
      var a = (h / 24) * Math.PI * 2 - Math.PI / 2;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }
    function seg(a, b) {
      var p1 = polar(96, a), p2 = polar(96, b);
      var large = (b - a) > 12 ? 1 : 0;
      ctx.beginPath();
      ctx.arc(cx * s, cy * s, 96 * s, (a / 24) * Math.PI * 2 - Math.PI / 2, (b / 24) * Math.PI * 2 - Math.PI / 2, large === 1);
      ctx.stroke();
    }
    // 外圈
    ctx.strokeStyle = c.line; ctx.lineWidth = 1.5 * s;
    ctx.beginPath(); ctx.arc(cx * s, cy * s, 120 * s, 0, Math.PI * 2); ctx.stroke();
    // 内圈轨道
    ctx.strokeStyle = c.card2; ctx.lineWidth = 12 * s;
    ctx.beginPath(); ctx.arc(cx * s, cy * s, 96 * s, 0, Math.PI * 2); ctx.stroke();
    // 今日记录：睡眠段 / 喂奶点 / 尿布点（真实数据）
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime();
    var todayKey = util.todayStr();
    var recs = (this._raw || []).filter(function (r) {
      if ((r.t || 0) >= t0) return true;
      // 跨夜睡眠：入睡时间是昨晚，但今天还有一段，圆环上要画出今天这段
      return r.type === 'sleep' && timeline.daySleepMinutes([r], todayKey) > 0;
    });
    function hourOf(ts) { var d = new Date(ts); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
    function drawArc(a, b) {
      var large = (b - a) > 12 ? 1 : 0;
      ctx.beginPath();
      ctx.arc(cx * s, cy * s, 96 * s, (a / 24) * Math.PI * 2 - Math.PI / 2, (b / 24) * Math.PI * 2 - Math.PI / 2, large === 1);
      ctx.stroke();
    }
    // 睡眠段（蓝色弧）：跨夜的按当天实际的那一小段画，不把昨晚整段画到今天
    ctx.strokeStyle = c.sky; ctx.lineWidth = 12 * s; ctx.lineCap = 'round'; ctx.globalAlpha = 0.75;
    recs.forEach(function (r) {
      if (r.type !== 'sleep' || !r.dur) return;
      timeline.sleepSegments(r).forEach(function (seg) {
        if (seg.date !== todayKey) return;
        var a = hourOf(seg.start), b = Math.min(24, a + seg.min / 60);
        drawArc(a, Math.max(b, a + 0.08));
      });
    });
    ctx.globalAlpha = 1;
    // 喂奶点（绿色）
    ctx.fillStyle = c.leaf;
    recs.forEach(function (r) {
      if (r.type !== 'feed') return;
      var p = polar(78, hourOf(r.t));
      ctx.beginPath(); ctx.arc(p[0] * s, p[1] * s, 6 * s, 0, Math.PI * 2); ctx.fill();
    });
    // 尿布点（粉色小点）
    ctx.fillStyle = c.blossomD;
    recs.forEach(function (r) {
      if (r.type !== 'diaper') return;
      var p = polar(88, hourOf(r.t));
      ctx.beginPath(); ctx.arc(p[0] * s, p[1] * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
    });
    // 当前时刻指针
    var now = new Date(), nh = now.getHours() + now.getMinutes() / 60;
    var hp0 = polar(62, nh), hp1 = polar(96, nh);
    ctx.strokeStyle = c.sun2; ctx.lineWidth = 3 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hp0[0] * s, hp0[1] * s); ctx.lineTo(hp1[0] * s, hp1[1] * s); ctx.stroke();
    ctx.fillStyle = c.sun;
    ctx.beginPath(); ctx.arc(hp1[0] * s, hp1[1] * s, 4.5 * s, 0, Math.PI * 2); ctx.fill();
  },

  /* ============ 喂奶间隔 / 首页联动 ============ */
  renderHomeFeed() {
    // 与「记录」页共用同一套口径：只看真正的喂养记录（吸奶、外出不算），避免两边倒计时不一致
    var feedInterval = store.getFeedInterval();
    var cd = timeline.feedCountdown(this._raw || [], feedInterval, Date.now());
    if (!cd.show) {
      this.setData({
        hasFeed: false,
        feedSinceH: '--', feedSinceM: '--',
        feedNext: '还没有喂养记录',
        feedCd: null,
        // 轻量倒计时行：没有任何喂养记录时的空态提示（原来写在顶部待办条里，别丢）
        cdMain: '还没有喂养记录', cdSide: '在上面选一种喂奶方式开始', cdOver: false,
        feedInterval: feedInterval,
        intervalCustom: String(feedInterval),
        todoK: '记录第一次喂养',
        todoV: '当前家庭还没有任何喂养记录，点「去记录」开始'
      });
      return;
    }
    var elapsed = Math.max(0, Date.now() - cd.lastT);
    var e = util.durParts(elapsed);
    var gap = cd.text || '';
    var feedNext = cd.over ? ('已超 ' + gap.replace('已超过 ', '')) : ('距下次约 ' + gap);
    // 超时态配色直接算好，内联下发，避免 WXSS 变量/选择器不生效
    if (cd.over) {
      var isDark = store.getDark();
      cd.bg = isDark
        ? 'linear-gradient(150deg,rgba(224,108,84,.18),#222A1D)'
        : 'linear-gradient(150deg,#FBE7E0,#FDFBF3)';
      cd.line = isDark ? 'rgba(224,108,84,.42)' : '#E8B4A4';
      cd.ink = isDark ? '#FFA791' : '#B4553F';
      cd.pillBg = isDark ? 'rgba(255,167,145,.14)' : 'rgba(255,255,255,.7)';
    }
    var todoK, todoV;
    if (!cd.over) {
      todoK = '距下次喂奶 ' + gap;
      todoV = '上次喂养 ' + e.h + ' 小时 ' + e.m + ' 分前 · 间隔 ' + feedInterval + ' 小时';
    } else {
      todoK = '该喂奶啦';
      todoV = '距上次喂养 ' + e.h + ' 小时 ' + e.m + ' 分，宝宝可能饿了';
    }
    // 轻量倒计时行：左＝距下次 / 超时多久，右＝预计几点再喂 / 建议间隔
    var cdMain, cdSide;
    if (cd.over) {
      cdMain = '该喂了 · ' + (cd.text || gap);
      cdSide = '建议间隔 ' + feedInterval + ' 小时';
    } else {
      cdMain = '距下次约 ' + (cd.text || gap);
      cdSide = '预计 ' + util.fmtTime((Number(cd.lastT) || Date.now()) + feedInterval * 3600000) + ' 再喂';
    }
    this.setData({
      hasFeed: true,
      feedSinceH: e.h, feedSinceM: e.m,
      feedNext: feedNext,
      feedCd: cd,
      cdMain: cdMain, cdSide: cdSide, cdOver: !!cd.over,
      feedInterval: feedInterval,
      intervalCustom: String(feedInterval),
      todoK: todoK, todoV: todoV
    });
  },

  openFeedInterval() {
    this.setData({ showInterval: true, intervalCustom: String(store.getFeedInterval()) });
  },
  closeInterval() { this.setData({ showInterval: false }); },
  noop() {},
  applyInterval(e) {
    var v = e.currentTarget.dataset.v;
    store.setFeedInterval(v);
    this.renderHomeFeed();
    this.setData({ showInterval: false });
    this.toast('喂奶间隔已设为 ' + v + ' 小时');
  },
  onIntervalInput(e) { this.setData({ intervalCustom: e.detail.value }); },
  applyIntervalCustom() {
    var v = parseFloat(this.data.intervalCustom);
    if (!isFinite(v) || v <= 0) { this.toast('请输入有效间隔（小时）'); return; }
    store.setFeedInterval(v);
    this.renderHomeFeed();
    this.setData({ showInterval: false });
    this.toast('喂奶间隔已设为 ' + v + ' 小时');
  },

  /* ============ 云端对齐（准实时） ============ */
  // 进页面/切回前台时调用：只打一个 changes 小请求问「有没有新变化」，
  // 有变化才拉全量；拉到新数据后必须重新渲染，否则「拉到了但页面还是旧的」。
  _pokeSync() {
    var that = this;
    sync.poke().then(function (changed) {
      if (!changed) return;
      that.loadRecent();
      that.loadTodo();
    }).catch(function () {});
  },

  /* ============ 下拉刷新（自绘，取代页面级系统下拉） ============ */
  // 状态机在 utils/pull-refresh.js：五态切换、最短展示 700ms、1.5s 合并窗口、
  // 超时兜底、成功/失败都一定收起，都在那里，5 个页面共用同一套。
  // 这里只负责把它挂到页面上，并给出「真正刷新什么」。
  _ensurePull() {
    if (this._pull) return this._pull;
    var that = this;
    this._pull = pr.create({
      setData: function (patch) { that.setData(patch); },
      work: function () { return that._pullWork(); },
      vibrate: function () { if (wx.vibrateShort) wx.vibrateShort({ type: 'light' }); },
      // 兼容：万一页面级下拉仍开着（home.json 已关），每次下拉都顺手收尾，防系统圈卡住
      stopSystem: function () { wx.stopPullDownRefresh(); }
    });
    return this._pull;
  },

  // 下拉真正干的事：强制拉一次全量快照（不受准实时 poke 的节流限制）
  _pullWork() {
    var that = this;
    // 公告与任何模式无关，下拉都强制拉一次
    this.loadAnnouncement();
    if (!babysync.enabled()) {
      this.loadRecent();     // 本地模式：只重读本机，秒回（③ 的最短展示由状态机兜住）
      return;
    }
    return sync.pullNow(true).then(function () {
      that.loadRecent();
      that.loadTodo();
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

  /* ============ 记录列表 ============ */
  // 首屏先渲染本机数据（同步、不等网络），云端对齐在后台完成后再补一次渲染
  loadRecent() {
    // 首帧优先：onLoad/onShow 里同步读表会拖慢首帧，客户端那层系统底色会先露出来，
    // 表现为「切到新页面闪一下」。首次调用推迟到首帧之后，之后照常同步执行。
    if (!this._firstPaint) {
      this._firstPaint = 1;
      var _that = this;
      var _run = function () { _that.loadRecent(); };
      if (wx.nextTick) wx.nextTick(_run); else setTimeout(_run, 0);
      return;
    }
    var local = store.listRecordsLocal();
    this._renderRecords(local);
    this._refreshRecords(local);
  },

  _refreshRecords(prev) {
    var that = this;
    if (this._refreshing) return;
    this._refreshing = true;
    store.listRecords().then(function (list) {
      that._refreshing = false;
      var changed = !prev || prev.length !== list.length ||
        ((prev[0] && prev[0].id) !== (list[0] && list[0].id));
      if (changed) that._renderRecords(list);
    }).catch(function () {
      that._refreshing = false;
    });
  },

  _renderRecords(list) {
    this._raw = list;
    // 首页「今日记录」只显示今天的记录
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime();
    var today = list.filter(function (r) { return (r.t || 0) >= t0; });
    var view = today.map(function (r) {
      var sub = r.sub || '';
      // 跨夜睡眠：列表里写明拆段，免得「昨晚的觉」看起来像今天睡的
      if (r.type === 'sleep') {
        var sp = timeline.sleepSplitText(r);
        if (sp) sub = sub ? (sub + ' · 跨夜 ' + sp) : ('跨夜 ' + sp);
      }
      return { id: r.id, type: r.type, title: r.title, sub: sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    // 概览卡四个数字（纯展示口径，与花园页/倒计时保持一致）：
    //   今日奶量 = 瓶喂 + 配方奶（吸奶是吸出、不算宝宝摄入）
    //   喂奶次数 = 亲喂 / 瓶喂 / 配方奶（吸奶、外出不计入）
    //   睡眠时长 = 跨夜拆段后落在今天的部分（睡前一晚 23:00 → 今早 6:30，今天只算 6.5 小时）
    var milk = 0, feedN = 0, diaperN = 0;
    today.forEach(function (r) {
      if (r.type === 'feed') {
        var k = r.kind || '';
        if (k === 'bottle' || k === 'formula') milk += Number(r.amount) || 0;
        if (k && k !== 'pump' && k !== 'out') feedN++;
      } else if (r.type === 'diaper') {
        diaperN++;
      }
    });
    milk = Math.round(milk) || 0;
    var sleepMin = timeline.daySleepMinutes(list, util.todayStr()) || 0;
    var sleepH = sleepMin > 0 ? Math.round(sleepMin / 6) / 10 : 0;
    // 算不出来（当天没有对应记录 / 无瓶喂奶量）一律显示「—」，不出现 undefined / NaN
    this.setData({
      recent: view,
      quickStats: [
        { k: 'milk', label: '今日奶量', n: milk > 0 ? String(milk) : '—', u: 'ml', cls: 'sun' },
        { k: 'feed', label: '喂奶次数', n: String(feedN), u: '次', cls: 'leaf' },
        { k: 'sleep', label: '睡眠时长', n: sleepMin > 0 ? String(sleepH) : '—', u: 'h', cls: 'sky' },
        { k: 'diaper', label: '尿布次数', n: String(diaperN), u: '次', cls: 'blossom' }
      ]
    });
    this.drawRing();
    this.renderHomeFeed();
  },

  /* ============ 首页公告 ============ */
  loadAnnouncement() {
    var that = this;
    babysync.announcement().then(function (a) {
      if (!a || a.ok === false) return;
      var cur = that.data.announcement;
      // 内容没变就不 setData，避免无谓重绘
      if (!cur || cur.ver !== a.ver || cur.show !== a.show || cur.content !== a.content) {
        that.setData({ announcement: a });
      }
    }).catch(function () { /* 公告拉不到不影响首页 */ });
  },

  onAnnouncementTap() {
    var a = this.data.announcement;
    if (!a || !a.link) return;
    var link = String(a.link).trim();
    if (!link) return;
    // 站内页面：后台把链接填 feedback（或 /pages/xxx）就直接跳小程序内部页面
    if (link === 'feedback' || link === '/pages/feedback/feedback') {
      wx.navigateTo({
        url: '/pages/feedback/feedback',
        fail: function () { wx.showToast({ title: '页面暂时打不开', icon: 'none' }); }
      });
      return;
    }
    if (link.indexOf('/pages/') === 0) {
      wx.navigateTo({
        url: link,
        fail: function () { wx.showToast({ title: '页面暂时打不开', icon: 'none' }); }
      });
      return;
    }
    // 外部链接：个人主体小程序不能使用 web-view，复制到剪贴板引导用户到浏览器打开
    if (wx.setClipboardData) {
      wx.setClipboardData({
        data: link,
        success: function () {
          wx.showModal({
            title: '链接已复制',
            content: '小程序内不能直接打开外部链接，请粘贴到浏览器查看。',
            showCancel: false,
            confirmText: '知道了'
          });
        },
        fail: function () { wx.showToast({ title: '这个链接暂时打不开', icon: 'none' }); }
      });
    } else {
      wx.showToast({ title: '这个链接暂时打不开', icon: 'none' });
    }
  },

  /* ============ 今日小妙招 ============ */
  loadDailyTip() {
    var today = util.todayStr();
    var pool = kb.tipPool();
    if (!pool.length) return;
    var day = kb.dailyTip(today);
    var idx = 0;
    for (var i = 0; i < pool.length; i++) { if (pool[i].id === day.id) { idx = i; break; } }
    this._tipIdx = idx;
    this.setData({ dailyTip: { tip: day.tip, src: day.src } });
  },

  nextTip() {
    var pool = kb.tipPool();
    if (!pool.length) return;
    this._tipIdx = ((this._tipIdx || 0) + 1) % pool.length;
    var e = pool[this._tipIdx];
    this.setData({ dailyTip: { tip: e.tip, src: e.src } });
  },

  /* ============ 次要信息折叠（今日小妙招 / 今日待办） ============ */
  // 折叠状态存在本地，记住用户上次的选择；首次进入默认收起
  _loadFold() {
    try {
      var s = wx.getStorageSync('bbg_home_fold');
      if (s && typeof s === 'object') return { tip: s.tip !== false, todo: s.todo !== false };
    } catch (e) {}
    return { tip: true, todo: true };
  },

  toggleFold(e) {
    var k = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.k) || '';
    if (k !== 'tip' && k !== 'todo') return;
    var fold = { tip: this.data.fold.tip, todo: this.data.fold.todo };
    fold[k] = !fold[k];
    this.setData({ fold: fold });
    try { wx.setStorageSync('bbg_home_fold', fold); } catch (err) {}
  },

  /* ============ 今日待办：补剂 + 疫苗 ============ */
  loadTodo() {
    var today = util.todayStr();
    var baby = store.getBaby();
    var planData = store.getVaccinePlan() || { scheme: 'free', custom: [], dates: {} };
    var sched = { items: [] };
    if (baby && baby.birth) {
      try {
        sched = vaccine.buildSchedule({
          birth: baby.birth,
          scheme: planData.scheme || 'free',
          custom: planData.custom,
          dates: planData.dates,
          doneMap: vaccine.migrateDone(store.getVaccine()),
          today: today
        });
      } catch (e) {
        console.warn('[home] 疫苗排期失败', e);
      }
    }
    var res = todo.build(store.getChecks('supp'), sched, today);
    this.setData({
      todoItems: res.items,
      todoDone: res.done,
      todoTotal: res.total,
      showTodo: res.total > 0
    });
  },

  onTodoTap(e) {
    var type = e.currentTarget.dataset.type;
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    if (type === 'vac') {
      // 切到生长页并自动打开疫苗面板
      try { wx.setStorageSync('bbg_open_vaccine', '1'); } catch (err) {}
      wx.switchTab({ url: '/pages/grow/grow' });
      return;
    }
    var today = util.todayStr();
    var updated = supp.check(store.getChecks('supp'), id, today);
    store.setChecks('supp', supp.migrate(updated));
    var hit = null;
    supp.list(updated, today).forEach(function (x) { if (x.id === id) hit = x; });
    this.loadTodo();
    if (hit) {
      this.toast(hit.perDay > 1
        ? ('已打卡 · 今天 ' + hit.todayCount + '/' + hit.perDay + ' 次')
        : '已打卡 · ' + hit.name);
    } else {
      this.toast('补剂打卡已更新');
    }
  },

  // 长按待办里的补剂：撤回今天最近的一次（一天多次时点错了能退回）
  onTodoUndo(e) {
    var type = e.currentTarget.dataset.type;
    var id = e.currentTarget.dataset.id;
    if (type !== 'supp' || !id) return;
    var today = util.todayStr();
    var updated = supp.uncheck(store.getChecks('supp'), id, today);
    store.setChecks('supp', supp.migrate(updated));
    this.loadTodo();
    this.toast('已撤回今天这次');
  },

  // 删除：弹框二次确认，确认后才真正删除
  delRecord(e) {
    var id = e.currentTarget.dataset.id;
    var rec = this._findRecord(id);
    if (!rec) { this.toast('这条记录已不存在'); return; }
    var that = this;
    wx.showModal({
      title: '删除这条记录？',
      content: '「' + (rec.title || '这条记录') + '」删除后无法恢复',
      confirmText: '删除',
      confirmColor: '#C0654F',
      cancelText: '取消',
      success: function (res) {
        if (!res.confirm) return;
        store.removeRecord(id).then(function () {
          that.loadRecent();
          that.toast('已删除');
        }).catch(function () { that.toast('删除失败，请重试'); });
      }
    });
  },

  // 已有的「进行中」记录（睡眠 / 外出）：避免重复记开始
  _ongoingRec(type, kind) {
    var hit = null;
    (this._raw || []).forEach(function (r) {
      if (hit) return;
      if (r.type !== type) return;
      if (kind && r.kind !== kind) return;
      if (span.isOngoing(r)) hit = r;
    });
    return hit;
  },

  _findRecord(id) {
    var out = null;
    (this._raw || []).forEach(function (r) { if (r.id === id) out = r; });
    return out;
  },

  /* ============ 点击记录 → 打开对应类型的编辑面板 ============ */
  editRecord(e) {
    var id = e.currentTarget.dataset.id;
    var rec = this._findRecord(id);
    if (!rec) { this.toast('这条记录已不存在'); return; }
    // 吸奶（feed + kind:'pump'）走吸奶面板，喂奶面板已经没有吸奶档
    if (rec.type === 'feed' && rec.kind === 'pump') { this.openPumpEdit(rec); return; }
    if (rec.type === 'feed' && rec.kind === 'out') { this.openOutEdit(rec); return; }
    if (rec.type === 'feed') { this.openFeedEdit(rec); return; }
    if (rec.type === 'sleep') { this.openSleepEdit(rec); return; }
    if (rec.type === 'diaper') { this.openDiaperEdit(rec); return; }
    // 辅食 / 随手记 / 打卡类：首页没有对应面板，去「记录」页用那里的面板改
    try { wx.setStorageSync('bbg_edit_record', id); } catch (err) {}
    wx.switchTab({ url: '/pages/log/log' });
  },

  // 保存：编辑态走 updateRecord，新增态走 addRecord；失败给提示且不卡面板
  async _persistRecord(rec) {
    if (this._editId) {
      var updated = await store.updateRecord(this._editId, rec);
      return { rec: updated, editing: true };
    }
    var added = await store.addRecord(rec);
    return { rec: added, editing: false };
  },

  // 失败提示与记录页同一套（面板不关，可原地重试）
  _saveError(err) { rs.fail(this, err); },

  /* ============ sheet 开关 ============ */
  // 日期时间口径与记录页共用一份实现（utils/record-save.js），避免两边漂移
  _nowHM() { return rs.nowHM(); },
  _dateOf(ts) { return rs.dateOf(ts); },
  _resolveTs(dateStr, hm) { return rs.resolveTs(dateStr, hm); },

  openFeed(kind) {
    this.setData({
      sheetType: 'feed',
      saveState: 'idle',
      editing: false,
      feedKind: kind === 'pump' ? 'breast' : (kind || 'breast'),
      feedDate: util.todayStr(),
      feedTime: this._nowHM(),
      feedNote: '',
      feedDurL: '', feedDurR: '',
      feedAmount: '',
      feedPumpDur: '', feedPumpAmount: ''
    });
    this._editId = '';
  },

  /* ============ 外出面板（与睡眠同构：只记出发 / 计时 / 编辑补录） ============ */
  openOut() {
    this.setData({
      sheetType: 'out', editing: false, saveState: 'idle',
      outRunning: false,
      outDate: util.todayStr(), outTime: this._nowHM(),
      outMode: 'dur', outDur: '',
      outEndDate: util.todayStr(), outEndTime: this._nowHM(), outSpanText: '', outNoEnd: false,
      outNote: ''
    });
    this._editId = '';
  },
  // 编辑历史外出记录：填时长 / 填结束时间（进行中的记录直接停在填结束）
  openOutEdit(rec) {
    var on = span.isOngoing(rec);
    var end = on ? Date.now() : (span.endTs(rec) || Date.now());
    this.setData({
      sheetType: 'out', editing: true, saveState: 'idle',
      outRunning: false,
      outDate: this._dateOf(rec.t), outTime: util.fmtTime(rec.t),
      outMode: on ? 'end' : 'dur',
      outDur: rec.dur ? String(rec.dur) : '',
      outEndDate: this._dateOf(end), outEndTime: util.fmtTime(end), outSpanText: '', outNoEnd: false,
      outNote: rec.note || ''
    });
    this._editId = rec.id;
    this._outSpan();
  },

  // 编辑一条喂养记录：复用同一个 sheet，字段回填（外出有自己的面板 openOutEdit）
  openFeedEdit(rec) {
    this.setData({
      sheetType: 'feed',
      saveState: 'idle',
      editing: true,
      feedKind: rec.kind || 'breast',
      feedDate: this._dateOf(rec.t),
      feedTime: util.fmtTime(rec.t),
      feedNote: rec.note || '',
      feedDurL: rec.durL ? String(rec.durL) : '',
      feedDurR: rec.durR ? String(rec.durR) : '',
      feedAmount: rec.amount ? String(rec.amount) : '',
      feedPumpDur: rec.dur ? String(rec.dur) : '',
      feedPumpAmount: rec.amount ? String(rec.amount) : ''
    });
    this._editId = rec.id;
  },
  onFeedDate(e) { this.setData({ feedDate: e.detail.value }); },

  openSleep() {
    this.setData({
      sheetType: 'sleep', editing: false, saveState: 'idle',
      sleepManual: false, sleepDur: '', sleepDate: util.todayStr(), sleepTime: this._nowHM(),
      sleepMode: 'dur', sleepEndDate: util.todayStr(), sleepEndTime: this._nowHM(), sleepSpanText: '', sleepNoEnd: false
    });
    this._editId = '';
  },
  // 睡眠补录 / 修改：填时长或填结束时间；结束留空 = 只记了开始（进行中）
  openSleepEdit(rec) {
    var on = span.isOngoing(rec);
    var end = on ? Date.now() : (span.endTs(rec) || Date.now());
    this.setData({
      sheetType: 'sleep', editing: true, saveState: 'idle',
      sleepManual: true,
      // 进行中的记录直接停在「填结束时间」：醒来后打开、点保存就补上了
      sleepMode: on ? 'end' : 'dur', sleepNoEnd: false,
      sleepDur: rec.dur ? String(rec.dur) : '',
      sleepDate: this._dateOf(rec.t), sleepTime: util.fmtTime(rec.t),
      sleepEndDate: this._dateOf(end), sleepEndTime: util.fmtTime(end), sleepSpanText: ''
    });
    this._editId = rec.id;
    this._sleepSpan();
  },
  // 计时模式 ⇄ 手动补录
  switchSleepMode() {
    this.setData({
      sleepManual: !this.data.sleepManual,
      sleepDur: '', sleepDate: util.todayStr(), sleepTime: this._nowHM(),
      sleepMode: 'dur', sleepEndDate: util.todayStr(), sleepEndTime: this._nowHM(), sleepSpanText: '', sleepNoEnd: false
    });
  },
  onSleepDurInput(e) { this.setData({ sleepDur: e.detail.value }); },
  onSleepDate(e) { this.setData({ sleepDate: e.detail.value }, () => this._sleepSpan()); },
  onSleepTime(e) { this.setData({ sleepTime: e.detail.value }, () => this._sleepSpan()); },

  /* ---- 睡眠：填时长 ⇄ 填结束时间 ---- */
  setSleepMode(e) {
    var k = e.currentTarget.dataset.k === 'end' ? 'end' : 'dur';
    this.setData({ sleepMode: k }, () => this._sleepSpan());
  },
  // 「宝宝还在睡」：勾上就只记开始，记录保持进行中
  toggleSleepNoEnd() {
    this.setData({ sleepNoEnd: !this.data.sleepNoEnd }, () => this._sleepSpan());
  },
  onSleepEndDate(e) { this.setData({ sleepEndDate: e.detail.value, sleepNoEnd: false }, () => this._sleepSpan()); },
  onSleepEndTime(e) { this.setData({ sleepEndTime: e.detail.value, sleepNoEnd: false }, () => this._sleepSpan()); },
  sleepEndNow() { this.setData({ sleepEndDate: util.todayStr(), sleepEndTime: this._nowHM(), sleepNoEnd: false }, () => this._sleepSpan()); },
  _sleepSpan() {
    if (this.data.sleepMode !== 'end') {
      if (this.data.sleepSpanText) this.setData({ sleepSpanText: '' });
      return;
    }
    var st = this._resolveTs(this.data.sleepDate, this.data.sleepTime);
    var txt;
    if (this.data.sleepNoEnd) {
      txt = '保存后记为「进行中」，醒来再打开这条记录补结束时间';
    } else {
      var end = this._resolveTs(this.data.sleepEndDate, this.data.sleepEndTime);
      var min = end ? span.durMin(st, end) : 0;
      txt = min > 0 ? ('睡眠 ' + span.durText(min)) : '醒来时间要晚于入睡时间（也可以勾上面的「还在睡」先记开始）';
    }
    this.setData({ sleepSpanText: txt });
  },
  // 推荐路径：只记入睡时间（用面板选的日期/时间，可以往回拨几分钟），醒来后再补结束
  async saveSleepStart() {
    if (this._ongoingRec('sleep')) { this.toast('当前已有一条进行中的睡眠记录'); return; }
    var ts = this._resolveTs(this.data.sleepDate, this.data.sleepTime);
    try {
      await store.addRecord({ type: 'sleep', dur: 0, t: ts, date: this._dateOf(ts) });
    } catch (err) { this._saveError(err); return; }
    this.setData({ sheetType: '' });
    this.loadRecent();
    this.toast('已记下 ' + util.fmtTime(ts) + ' 入睡，醒来补结束');
  },
  resetSleepStartTime() { this.setData({ sleepDate: util.todayStr(), sleepTime: this._nowHM() }, () => this._sleepSpan()); },

  openDiaper() {
    this.setData({
      sheetType: 'diaper', editing: false, saveState: 'idle',
      diaperPee: false, diaperPoo: false, diaperBoth: false,
      diaperDate: util.todayStr(), diaperTime: this._nowHM(),
      diaperTexture: '', diaperColor: ''
    });
    this._editId = '';
  },
  openDiaperEdit(rec) {
    var pee = !!rec.pee, poop = !!rec.poop;
    this.setData({
      sheetType: 'diaper', editing: true, saveState: 'idle',
      diaperBoth: pee && poop, diaperPee: pee && !poop, diaperPoo: poop && !pee,
      diaperDate: this._dateOf(rec.t), diaperTime: util.fmtTime(rec.t),
      diaperTexture: rec.poopTexture || '', diaperColor: rec.poopColor || ''
    });
    this._editId = rec.id;
  },
  // 性状 / 颜色都是「可选补充」：点一下选中，再点一下取消，不选也能一键保存
  pickDiaperTexture(e) {
    var k = e.currentTarget.dataset.k || '';
    this.setData({ diaperTexture: this.data.diaperTexture === k ? '' : k });
  },
  pickDiaperColor(e) {
    var k = e.currentTarget.dataset.k || '';
    this.setData({ diaperColor: this.data.diaperColor === k ? '' : k });
  },
  onDiaperDate(e) { this.setData({ diaperDate: e.detail.value }); },
  onDiaperTime(e) { this.setData({ diaperTime: e.detail.value }); },
  resetDiaperTime() {
    this.setData({ diaperDate: util.todayStr(), diaperTime: this._nowHM() });
  },

  closeSheet() {
    this.setData({ sheetType: '', saveState: 'idle', editing: false });
    this._editId = '';
  },

  goLog() { wx.switchTab({ url: '/pages/log/log' }); },
  goMe() { wx.switchTab({ url: '/pages/me/me' }); },

  // 今日速览：点数字直接打开对应记录面板
  onQuickStat(e) {
    var k = e.currentTarget.dataset.k;
    if (k === 'sleep') this.openSleep();
    else if (k === 'diaper') this.openDiaper();
    else this.openFeed();
  },

  /* ============ 喂养 sheet（直接录入，对齐 H5） ============ */
  chooseFeedKind(e) {
    var k = e.currentTarget.dataset.kind;
    this.setData({ feedKind: k, feedKindDesc: FEED_DESC[k] });
  },
  onFeedDurL(e) { this.setData({ feedDurL: e.detail.value }); },
  onFeedDurR(e) { this.setData({ feedDurR: e.detail.value }); },
  onFeedAmount(e) { this.setData({ feedAmount: e.detail.value }); },
  setFeedAmount(e) { this.setData({ feedAmount: String(e.currentTarget.dataset.v) }); },
  onFeedPumpDur(e) { this.setData({ feedPumpDur: e.detail.value }); },
  onFeedPumpAmount(e) { this.setData({ feedPumpAmount: e.detail.value }); },
  onFeedTime(e) { this.setData({ feedTime: e.detail.value }); },
  onFeedNote(e) { this.setData({ feedNote: e.detail.value }); },

  /* ============ 外出面板 ============ */
  onOutDate(e) { this.setData({ outDate: e.detail.value }, () => this._outSpan()); },
  onOutTime(e) { this.setData({ outTime: e.detail.value }, () => this._outSpan()); },
  onOutDurInput(e) { this.setData({ outDur: e.detail.value }); },
  onOutNote(e) { this.setData({ outNote: e.detail.value }); },
  resetOutStartTime() { this.setData({ outDate: util.todayStr(), outTime: this._nowHM() }, () => this._outSpan()); },

  // 推荐路径：只记出发时间（用面板选的日期/时间），记录停在「进行中」，回家后补结束
  async saveOutStart() {
    if (this._ongoingRec('feed', 'out')) { this.toast('当前已有一条进行中的外出记录'); return; }
    var ts = this._resolveTs(this.data.outDate, this.data.outTime);
    try {
      await store.addRecord({ type: 'feed', kind: 'out', dur: 0, t: ts, date: this._dateOf(ts) });
    } catch (err) { this._saveError(err); return; }
    this.setData({ sheetType: '' });
    this.loadRecent();
    this.toast('已记下 ' + util.fmtTime(ts) + ' 出发，回家补结束');
  },

  // 编辑历史记录：填时长 ⇄ 填结束时间（勾「还在外面」＝保持进行中）
  setOutMode(e) {
    var k = e.currentTarget.dataset.k === 'end' ? 'end' : 'dur';
    this.setData({ outMode: k }, () => this._outSpan());
  },
  toggleOutNoEnd() {
    this.setData({ outNoEnd: !this.data.outNoEnd }, () => this._outSpan());
  },
  onOutEndDate(e) { this.setData({ outEndDate: e.detail.value, outNoEnd: false }, () => this._outSpan()); },
  onOutEndTime(e) { this.setData({ outEndTime: e.detail.value, outNoEnd: false }, () => this._outSpan()); },
  outEndNow() { this.setData({ outEndDate: util.todayStr(), outEndTime: this._nowHM(), outNoEnd: false }, () => this._outSpan()); },
  _outSpan() {
    if (this.data.outMode !== 'end') {
      if (this.data.outSpanText) this.setData({ outSpanText: '' });
      return;
    }
    var st = this._resolveTs(this.data.outDate, this.data.outTime);
    var txt;
    if (this.data.outNoEnd) {
      txt = '保存后记为「进行中」，回家后打开这条记录补结束时间';
    } else {
      var end = this._resolveTs(this.data.outEndDate, this.data.outEndTime);
      var min = end ? span.durMin(st, end) : 0;
      txt = min > 0 ? ('外出 ' + span.durText(min)) : '回家时间要晚于出发时间';
    }
    this.setData({ outSpanText: txt });
  },
  async saveOutEdit() {
    return rs.submit(this, {
      validate: function () {
        var d = this.data;
        var ts = this._resolveTs(d.outDate, d.outTime);
        var rec = { type: 'feed', kind: 'out', t: ts, date: this._dateOf(ts) };
        if (d.outMode === 'end') {
          if (d.outNoEnd) {
            rec.dur = 0;
          } else {
            var end = this._resolveTs(d.outEndDate, d.outEndTime);
            if (span.durMin(ts, end) <= 0) { this.toast('回家时间要晚于出发时间'); return null; }
            rec.dur = span.durMin(ts, end);
          }
        } else {
          var v = parseInt(d.outDur, 10);
          if (!isFinite(v) || v <= 0) { this.toast('请输入外出时长（分钟）'); return null; }
          rec.dur = v;
        }
        if (d.outNote) rec.note = d.outNote.trim();
        return rec;
      },
      persist: function (rec) { return this._persistRecord(rec); },
      ok: function (saved, editing) {
        var rec = saved && saved.rec;
        if (!(rec && rec.dur > 0)) return editing ? '已保存为进行中' : '已记下出发时间，回家补结束';
        return (editing ? '已更新外出 ' : '已记录外出 ') + rec.dur + ' 分钟';
      },
      after: function () {
        this.setData({ outMode: 'dur', outSpanText: '', outNoEnd: false });
        this.loadRecent();
      }
    });
  },
  // 外出计时：与睡眠计时同一套观感（大时钟 + 结束/取消）
  outTimerStart() {
    if (this._ongoingRec('feed', 'out')) { this.toast('当前已有一条进行中的外出记录'); return; }
    this._outStartTs = Date.now();
    wx.setStorageSync('bbg_outState', { start: this._outStartTs });
    this.setData({ outRunning: true });
    this.outTick();
    this._startTicker('out');
  },
  outTick() {
    if (!this._outStartTs) return;
    this.setData({ outClock: util.fmtHMS(Date.now() - this._outStartTs) });
  },
  async outEnd() {
    var start = this._outStartTs || Date.now();
    var dur = Math.max(1, Math.round((Date.now() - start) / 60000));
    try {
      await store.addRecord({ type: 'feed', kind: 'out', dur: dur, title: '外出', sub: dur + ' 分钟', t: start, date: this._dateOf(start) });
    } catch (err) { this._saveError(err); return; }
    this._outStartTs = null;
    wx.removeStorageSync('bbg_outState');
    this.setData({ outRunning: false, sheetType: '' });
    this._clearTicker('out');
    this.loadRecent();
    this.toast('已记录外出 ' + dur + ' 分钟');
  },
  outCancel() {
    this._outStartTs = null;
    wx.removeStorageSync('bbg_outState');
    this.setData({ outRunning: false, sheetType: '' });
    this._clearTicker('out');
    this.toast('已取消本次外出计时');
  },
  _restoreOut() {
    var st = wx.getStorageSync('bbg_outState');
    if (!st || !st.start) return;
    if ((Date.now() - st.start) > 12 * 3600 * 1000) { wx.removeStorageSync('bbg_outState'); return; }
    this._outStartTs = st.start;
    this.setData({ outRunning: true });
    this.outTick();
    this._startTicker('out');
  },

  // 「此刻」：日期和时间一起回到当下
  resetFeedTime() {
    this.setData({ feedDate: util.todayStr(), feedTime: this._nowHM() });
  },

  // 保存走公共流程（防重复提交 / 成功动画 / 失败提示），与记录页行为一致
  async saveFeed() {
    return rs.submit(this, {
      validate: function () {
        var kind = this.data.feedKind;
        var ts = this._resolveTs(this.data.feedDate, this.data.feedTime);
        var rec = { type: 'feed', kind: kind, t: ts, date: this._dateOf(ts) };
        if (kind === 'breast') {
          var dl = parseInt(this.data.feedDurL, 10) || 0;
          var dr = parseInt(this.data.feedDurR, 10) || 0;
          if (dl <= 0 && dr <= 0) { this.toast('请输入左侧或右侧时长'); return null; }
          rec.durL = dl; rec.durR = dr; rec.dur = dl + dr;
        } else if (kind === 'bottle' || kind === 'formula') {
          var amt = parseFloat(this.data.feedAmount);
          if (!isFinite(amt) || amt <= 0) { this.toast('请输入奶量'); return null; }
          rec.amount = amt;
        }
        if (this.data.feedNote) rec.note = this.data.feedNote.trim();
        return rec;
      },
      persist: function (rec) {
        // 记下时间戳，等真的写成功再更新「上次喂奶」（写失败不该重置倒计时）
        this._lastFeedTs = rec.t;
        return this._persistRecord(rec);
      },
      ok: function (saved, editing) {
        var rec = saved && saved.rec;
        return (editing ? '已更新 ' : '已记录 ') + ((rec && rec.title) || FEED_NAME[this.data.feedKind]);
      },
      after: function () {
        // 只有真正喂进去才重置「上次喂奶」和倒计时
        if (this._lastFeedTs) store.setLastFeedAt(this._lastFeedTs);
        this.renderHomeFeed();
        this.loadRecent();
      }
    });
  },

  /* ============ 吸奶（独立入口） ============
   * 数据仍是 { type:'feed', kind:'pump' }：阿里云 H5 端与微信云同步都只认这个组合，
   * 改动会破坏跨端互通和历史记录，所以这里只拆 UI，不动数据。
   */
  openPump() {
    this.setData({
      sheetType: 'pump',
      saveState: 'idle',
      editing: false,
      feedPumpDur: '', feedPumpAmount: '',
      feedDate: util.todayStr(),
      feedTime: this._nowHM(),
      feedNote: ''
    });
    this._editId = '';
  },
  // 点今日记录里的吸奶记录 → 用吸奶面板改（喂奶面板已经没有吸奶档，走过去会没字段）
  openPumpEdit(rec) {
    this.setData({
      sheetType: 'pump',
      saveState: 'idle',
      editing: true,
      feedPumpDur: rec.dur ? String(rec.dur) : '',
      feedPumpAmount: rec.amount ? String(rec.amount) : '',
      feedDate: this._dateOf(rec.t),
      feedTime: util.fmtTime(rec.t),
      feedNote: rec.note || ''
    });
    this._editId = rec.id;
  },
  async savePump() {
    // 校验从 saveFeed 搬到这儿：吸奶不再是喂奶面板的一档，但校验一条都不能少
    return rs.submit(this, {
      validate: function () {
        var pd = parseInt(this.data.feedPumpDur, 10) || 0;
        var pa = parseFloat(this.data.feedPumpAmount);
        if (pd <= 0) { this.toast('请输入吸奶时长'); return null; }
        if (!isFinite(pa) || pa <= 0) { this.toast('请输入吸出奶量'); return null; }
        var ts = this._resolveTs(this.data.feedDate, this.data.feedTime);
        var rec = { type: 'feed', kind: 'pump', dur: pd, amount: pa, t: ts, date: this._dateOf(ts) };
        if (this.data.feedNote) rec.note = this.data.feedNote.trim();
        return rec;
      },
      persist: function (rec) {
        return this._persistRecord(rec);
      },
      ok: function (saved, editing) {
        return editing ? '已更新 吸奶' : '已记录 吸奶';
      },
      after: function () {
        // 吸奶不是「喂进去」的时间点，不刷新上次喂奶时间（与 ftSave / 记录页一致）
        this.renderHomeFeed();
        this.loadRecent();
      }
    });
  },

  /* ============ 喂奶计时器 ============ */
  // 首页「喂奶计时」卡片：点类型 → 亲喂/吸奶先选侧别（自定义 sheet）→ 开始计时
  // 吸奶（pump）并进了这张卡片的第四个入口，不再单独占一块
  onFeedTimerKind(e) {
    var kind = e.currentTarget.dataset.kind;
    if (this._ft && this._ft.on) { this.toast('已有正在进行的喂奶计时'); return; }
    if (kind === 'breast') {
      this.setData({ sheetType: 'side', sidePickTitle: '选择亲喂侧别', sidePickKind: 'breast', sidePickItems: ['左侧', '右侧'] });
    } else if (kind === 'pump') {
      this.setData({ sheetType: 'side', sidePickTitle: '选择吸奶侧别', sidePickKind: 'pump', sidePickItems: ['左侧', '右侧', '两侧'] });
    } else {
      this.ftBegin(kind, '');
    }
  },

  // 兼容旧入口（外部调用 / 旧自检脚本）：等同于点「吸奶」这一档
  onPumpTimer() {
    this.onFeedTimerKind({ currentTarget: { dataset: { kind: 'pump' } } });
  },

  onSidePick(e) {
    var idx = e.currentTarget.dataset.idx;
    var kind = this.data.sidePickKind;
    if (kind === 'breast') {
      this.ftBegin('breast', idx === 0 ? 'left' : 'right');
    } else if (kind === 'pump') {
      this.ftBegin('pump', ['left', 'right', 'both'][idx]);
    }
  },

  // 喂奶 sheet 里的「开始计时」入口（保留原交互；吸奶已改走吸奶计时卡片）
  startFeedTimer() {
    var kind = this.data.feedKind;
    if (this._ft && this._ft.on) { this.toast('已有正在进行的喂奶计时'); return; }
    if (kind === 'breast') {
      var mode = this.data.feedMode === 'both' ? 'left' : this.data.feedMode;
      this.ftBegin('breast', mode);
    } else {
      this.ftBegin(kind, '');
    }
  },

  ftBegin(kind, mode) {
    var now = Date.now();
    // 亲喂、以及单侧吸奶都支持随时来回换侧（不限次数）；吸奶的「两侧」是同时吸，不存在换侧
    var twoSide = kind === 'breast' || (kind === 'pump' && mode !== 'both');
    this._ft = {
      on: true, kind: kind, mode: mode,
      side: mode === 'right' ? 'right' : 'left',
      twoSide: twoSide,
      startTs: now, curStart: now,
      accL: 0, accR: 0, stopped: false, frozen: null, endTs: null, view: 'run'
    };
    this.setData({ sheetType: '' });
    this.ftRender();
    this._startTicker('ft');
    this.ftStore();
    this.toast('开始计时 · ' + FEED_NAME[kind] + (this._ft.twoSide ? (this._ft.side === 'right' ? '右侧' : '左侧') : (mode === 'both' ? '两侧' : '')));
  },

  // 喂奶计时时钟格式：不足 1 小时显示 MM:SS，超 1 小时显示 H:MM:SS（对齐 H5）
  _ftFmt(ms) {
    var s = Math.max(0, Math.floor((ms || 0) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return (h ? h + ':' : '') + util.pad2(m) + ':' + util.pad2(ss);
  },

  ftElapsed() {
    var ft = this._ft, now = Date.now();
    if (!ft) return { l: 0, r: 0, cur: 0, total: 0 };
    if (ft.stopped && ft.frozen) return ft.frozen;
    var effNow = ft.paused ? (ft.pauseTs || now) : now;
    if (ft.twoSide) {
      var run = effNow - ft.curStart;
      var l = ft.accL + (ft.side === 'left' ? run : 0);
      var r = ft.accR + (ft.side === 'right' ? run : 0);
      return { l: l, r: r, cur: ft.side === 'left' ? l : r, total: l + r };
    }
    return { l: 0, r: 0, cur: effNow - ft.startTs, total: effNow - ft.startTs };
  },

  ftRender() {
    if (!this._ft) return;
    var ft = this._ft;
    var el = this.ftElapsed();
    var name = FEED_NAME[ft.kind];
    var cap, clock;
    var sideL = { label: '左侧', val: '--:--', tag: '未开始', cur: false, done: false };
    var sideR = { label: '右侧', val: '--:--', tag: '未开始', cur: false, done: false };
    if (ft.twoSide) {
      // 可反复换侧：大时钟固定显示「当前这一侧累计了多少」（含前面几次的片段），
      // 换到另一侧不会从 0 重来，也不会显示整场合计，避免来回切时数字看着奇怪
      name += ' · ' + (ft.side === 'left' ? '左侧' : '右侧');
      cap = (ft.side === 'left' ? '左侧累计' : '右侧累计');
      clock = this._ftFmt(el.cur);
      sideL = {
        label: '左侧', val: el.l > 0 ? this._ftFmt(el.l) : '--:--',
        tag: ft.side === 'left' ? '计时中' : (el.l > 0 ? '已记' : '未开始'),
        cur: ft.side === 'left', done: ft.side !== 'left' && el.l > 0
      };
      sideR = {
        label: '右侧', val: el.r > 0 ? this._ftFmt(el.r) : '--:--',
        tag: ft.side === 'right' ? '计时中' : (el.r > 0 ? '已记' : '未开始'),
        cur: ft.side === 'right', done: ft.side !== 'right' && el.r > 0
      };
    } else {
      if (ft.kind === 'pump') name += ' · ' + (ft.mode === 'both' ? '两侧' : (ft.mode === 'right' ? '右侧' : '左侧'));
      cap = '总时长';
      clock = this._ftFmt(el.total);
    }
    var since = util.fmtTime(ft.startTs) + ' 开始' + (ft.twoSide ? (' · 合计 ' + this._ftFmt(el.total)) : '');
    if (ft.stopped) name += '（已结束）';
    this.setData({
      'ft.on': true, 'ft.name': name, 'ft.ico': icons.icon(FT_ICO[ft.kind] || 'feed', this.data.c.leafD),
      'ft.since': since, 'ft.clock': clock, 'ft.cap': cap,
      'ft.twoSide': ft.twoSide, 'ft.stopped': !!ft.stopped,
      'ft.sideL': sideL, 'ft.sideR': sideR
    });
  },

  ftTick() {
    if (!this._ft || !this._ft.on) return;
    if (this._ft.stopped || this._ft.paused) return;
    this.ftRender();
  },

  // 换一侧：不限次数，喂奶/吸奶过程中可随时来回切（暂停中与已结束不允许）
  ftSwap() {
    var ft = this._ft;
    if (!ft || !ft.twoSide || ft.stopped) return;
    if (ft.paused) { this.toast('先点「继续计时」再换一侧'); return; }
    var now = Date.now();
    var spent = Math.max(0, now - ft.curStart);
    var old = ft.side;
    if (old === 'left') ft.accL += spent; else ft.accR += spent;
    ft.side = old === 'left' ? 'right' : 'left';
    ft.curStart = now;
    this.ftRender();
    this.ftStore();
    // 提示里给的是「换过去那一侧的累计」，只报刚记的这一小段没有意义
    var oldLabel = old === 'left' ? '左侧' : '右侧';
    var newLabel = ft.side === 'left' ? '左侧' : '右侧';
    var newAcc = ft.side === 'left' ? ft.accL : ft.accR;
    this.toast('已记下' + oldLabel + ' ' + this._ftFmt(spent) + ' · ' + newLabel + '累计 ' + this._ftFmt(newAcc));
  },

  ftFinish() {
    var ft = this._ft;
    if (!ft || ft.stopped) return;
    ft.frozen = this.ftElapsed();
    ft.stopped = true;
    ft.endTs = Date.now();
    ft.view = ft.kind === 'breast' ? 'run' : 'amount';
    if (ft.kind === 'breast' || ft.kind === 'out') {
      this.ftSave(null, null);
      return;
    }
    this.ftRender();
    this.ftStore();
    this.openAmountSheet();
  },

  // 暂停：冻结计时并弹出确认框（点框外/继续按钮恢复，取消按钮真正取消）
  ftPause() {
    var ft = this._ft;
    if (!ft || ft.paused) return;
    var now = Date.now();
    // 运行中才需把当前侧时间记账冻结
    if (!ft.stopped && ft.twoSide) {
      if (ft.side === 'left') ft.accL += now - ft.curStart; else ft.accR += now - ft.curStart;
      ft.curStart = now;
    }
    ft.paused = true;
    ft.pauseTs = now;
    this.setData({ showPause: true });
    this.ftRender();
    this.ftStore();
  },

  // 继续计时（点弹窗以外区域 / 继续按钮）
  ftResume() {
    var ft = this._ft;
    if (!ft) { this.setData({ showPause: false }); return; }
    if (!ft.paused) { this.setData({ showPause: false }); return; }
    var now = Date.now();
    if (!ft.stopped) {
      if (ft.twoSide) {
        ft.curStart = now;
      } else {
        ft.startTs += (now - (ft.pauseTs || now));
      }
    }
    ft.paused = false;
    ft.pauseTs = null;
    this.setData({ showPause: false });
    this.ftRender();
    this.ftStore();
    this._startTicker('ft');
  },

  // 确认取消计时
  ftConfirmCancel() {
    this.ftClose();
    this.setData({ showPause: false });
    this.toast('已取消本次计时');
  },

  ftClose() {
    this._ft = null;
    this.setData({
      sheetType: '', showPause: false,
      ft: {
        on: false, name: '', ico: '', since: '', clock: '00:00', cap: '总时长',
        twoSide: false, stopped: false,
        sideL: { label: '左侧', val: '--:--', tag: '未开始', cur: false, done: false },
        sideR: { label: '右侧', val: '--:--', tag: '未开始', cur: false, done: false }
      }
    });
    this._clearTicker('ft');
    this.ftStore();
  },

  /* ============ 奶量输入 sheet ============ */
  openAmountSheet() {
    var ft = this._ft;
    if (!ft) return;
    var both = ft.kind === 'pump' && ft.mode === 'both';
    var sideLabel = ft.kind === 'pump' ? (ft.mode === 'right' ? '右侧' : '左侧') : '奶量';
    this.setData({
      sheetType: 'amount',
      amountTitle: ft.kind === 'pump' ? '记录吸奶量' : '记录奶量',
      amountBoth: both,
      amountSideLabel: ft.kind === 'pump' ? (sideLabel + '奶量') : '奶量',
      amountVal: '', amountL: '', amountR: '',
      amountHint: '已填 → 左 未填 · 右 未填（可只填一侧）'
    });
  },

  onAmountInput(e) { this.setData({ amountVal: e.detail.value }); },
  onAmountLInput(e) { this.setData({ amountL: e.detail.value }); this._amountHintUpdate(); },
  onAmountRInput(e) { this.setData({ amountR: e.detail.value }); this._amountHintUpdate(); },
  _amountHintUpdate() {
    var vl = parseFloat(this.data.amountL) > 0 ? parseFloat(this.data.amountL) + 'ml' : '未填';
    var vr = parseFloat(this.data.amountR) > 0 ? parseFloat(this.data.amountR) + 'ml' : '未填';
    this.setData({ amountHint: '已填 → 左 ' + vl + ' · 右 ' + vr + '（可只填一侧）' });
  },
  setAmount(e) { this.setData({ amountVal: String(e.currentTarget.dataset.v) }); },

  amountSave() {
    var ft = this._ft;
    if (!ft) return;
    if (this.data.amountBoth) {
      var vl = parseFloat(this.data.amountL) || 0;
      var vr = parseFloat(this.data.amountR) || 0;
      if (vl <= 0 && vr <= 0) { this.toast('请至少填一侧的奶量'); return; }
      this.ftSave(vl, vr);
    } else {
      var v = parseFloat(this.data.amountVal) || 0;
      if (v <= 0) { this.toast('请输入奶量'); return; }
      this.ftSave(v, null);
    }
  },

  amountBackToRun() {
    var ft = this._ft;
    if (!ft) return;
    if (ft.stopped && ft.frozen) {
      if (ft.twoSide) {
        if (ft.side === 'left') ft.accL = ft.frozen.l; else ft.accR = ft.frozen.r;
        ft.curStart = Date.now();
      } else {
        ft.startTs = Date.now() - ft.frozen.total;
      }
    }
    ft.stopped = false; ft.frozen = null; ft.endTs = null; ft.view = 'run';
    this.setData({ sheetType: '' });
    this.ftStore();
    this.ftRender();
    this._startTicker('ft');
  },

  async ftSave(amount, amountR) {
    var ft = this._ft;
    var el = ft.frozen || this.ftElapsed();
    var endTs = ft.endTs || Date.now();
    var rec = { type: 'feed', kind: ft.kind, t: endTs };
    var title, sub;

    if (ft.kind === 'breast') {
      // 按秒记账：不足 30 秒的一侧也要留住（避免四舍五入被抹成 0）
      var sl = Math.max(0, Math.round(el.l / 1000));
      var sr = Math.max(0, Math.round(el.r / 1000));
      if (sl + sr <= 0) { if (ft.side === 'right') sr = 1; else sl = 1; }
      rec.secL = sl; rec.secR = sr;
      rec.durL = Math.round(sl / 60); rec.durR = Math.round(sr / 60);
      rec.dur = Math.max(1, Math.round((sl + sr) / 60));
      var hasL = sl > 0, hasR = sr > 0;
      title = '母乳 · ' + (hasL && hasR ? '双侧' : (hasR ? '右侧' : '左侧'));
      sub = rec.dur + ' 分钟';
    } else if (ft.kind === 'pump') {
      rec.dur = Math.max(1, Math.round(el.total / 60000));
      if (ft.mode === 'both') {
        rec.amountL = amount || 0;
        rec.amountR = amountR || 0;
        rec.amount = (amount || 0) + (amountR || 0);
        sub = rec.dur + ' 分钟 · ' + rec.amount + 'ml';
      } else {
        rec.amount = amount || 0;
        sub = rec.dur + ' 分钟' + (rec.amount > 0 ? ' · ' + rec.amount + 'ml' : '');
      }
      var pumpSide = ft.mode === 'both' ? '双侧'
        : (!ft.twoSide ? (ft.mode === 'right' ? '右侧' : '左侧')
          : (el.l > 0 && el.r > 0 ? '双侧' : (el.r > 0 ? '右侧' : '左侧')));
      title = '吸奶 · ' + pumpSide;
    } else if (ft.kind === 'out') {
      rec.dur = Math.max(1, Math.round(el.total / 60000));
      title = '外出';
      sub = rec.dur + ' 分钟';
    } else {
      rec.amount = amount || 0;
      rec.dur = Math.max(1, Math.round(el.total / 60000));
      title = FEED_NAME[ft.kind];
      sub = (amount || 0) + ' ml';
    }
    // 亲喂的标题/副标题交给 store 按统一展示映射生成（要写「左 x 分 · 右 y 分 · 共 z 分钟」）
    if (ft.kind !== 'breast') { rec.title = title; rec.sub = sub; }
    try {
      await store.addRecord(rec);
    } catch (err) {
      this._saveError(err);
      return;
    }
    this.ftClose();
    if (ft.kind === 'breast' || ft.kind === 'bottle' || ft.kind === 'formula') {
      store.setLastFeedAt(endTs);
    }
    this.renderHomeFeed();
    this.loadRecent();
    this.toast('已记录 ' + title);
  },

  /* ============ 睡眠计时器 ============ */
  sleepStart() {
    this._sleepStartTs = Date.now();
    wx.setStorageSync('bbg_sleepState', { start: this._sleepStartTs });
    this.setData({ sleeping: true });
    this.sleepTick();
    this._startTicker('sleep');
  },
  sleepTick() {
    if (!this._sleepStartTs) return;
    this.setData({ sleepClock: util.fmtHMS(Date.now() - this._sleepStartTs) });
  },
  async sleepEnd() {
    var start = this._sleepStartTs || Date.now();
    var dur = Math.max(1, Math.round((Date.now() - start) / 60000));
    try {
      // 睡眠记「入睡时间」而不是结束时间：23:00 睡到次日 6:30 归属入睡那天，
      // 次日小结只算落在这天的那一段（统计层按 0 点拆段）。
      await store.addRecord({ type: 'sleep', dur: dur, title: '睡眠', sub: dur + ' 分钟', t: start, date: this._dateOf(start) });
    } catch (err) {
      this._saveError(err);
      return;
    }
    this._sleepStartTs = null;
    wx.removeStorageSync('bbg_sleepState');
    this.setData({ sleeping: false, sheetType: '' });
    this._clearTicker('sleep');
    this.loadRecent();
    this.toast('已记录睡眠 ' + dur + ' 分钟');
  },
  sleepCancel() {
    this._sleepStartTs = null;
    wx.removeStorageSync('bbg_sleepState');
    this.setData({ sleeping: false, sheetType: '' });
    this._clearTicker('sleep');
    this.toast('已取消本次睡眠');
  },

  /* ============ 尿布 ============ */
  toggleDiaper(e) {
    var k = e.currentTarget.dataset.k;
    if (k === 'pee') this.setData({ diaperPee: !this.data.diaperPee, diaperBoth: false });
    else if (k === 'poo') this.setData({ diaperPoo: !this.data.diaperPoo, diaperBoth: false });
    else this.setData({ diaperBoth: !this.data.diaperBoth, diaperPee: false, diaperPoo: false });
  },
  // 手动补录 / 修改睡眠：带日期 + 时间，前天的觉也能补
  async saveSleepManual() {
    return rs.submit(this, {
      validate: function () {
        var d = this.data;
        var ts = this._resolveTs(d.sleepDate, d.sleepTime);
        var rec = { type: 'sleep', t: ts, date: this._dateOf(ts) };
        if (d.sleepMode === 'end') {
          // 勾「还在睡」＝只记开始，记录保持「进行中」，醒来再补
          if (d.sleepNoEnd) {
            rec.dur = 0;
          } else {
            var end = this._resolveTs(d.sleepEndDate, d.sleepEndTime);
            if (span.durMin(ts, end) <= 0) { this.toast('醒来时间要晚于入睡时间'); return null; }
            rec.dur = span.durMin(ts, end);
          }
        } else {
          var v = parseInt(d.sleepDur, 10);
          if (!isFinite(v) || v <= 0) { this.toast('请输入睡眠时长（分钟）'); return null; }
          rec.dur = v;
        }
        return rec;
      },
      persist: function (rec) { return this._persistRecord(rec); },
      ok: function (saved, editing) {
        var rec = saved && saved.rec;
        if (!(rec && rec.dur > 0)) return editing ? '已保存为进行中' : '已记下入睡时间，醒来补结束';
        return (editing ? '已更新睡眠 ' : '已记录睡眠 ') + rec.dur + ' 分钟';
      },
      after: function () {
        this.setData({ sleepManual: false, sleepDur: '', sleepMode: 'dur', sleepSpanText: '', sleepNoEnd: false });
        this.loadRecent();
      }
    });
  },

  async saveDiaper() {
    return rs.submit(this, {
      validate: function () {
        var d = this.data;
        var title = '尿布 · ' + (d.diaperBoth ? '尿 + 便' : (d.diaperPoo ? '便' : '尿'));
        var pee = (d.diaperPee || d.diaperBoth) ? 1 : 0;
        var hasPoop = (d.diaperPoo || d.diaperBoth) ? 1 : 0;
        var ts = this._resolveTs(d.diaperDate, d.diaperTime);
        // 性状 / 颜色挂在便便上：没选大便就不存，免得留下脏数据
        var sub = '换新';
        if (hasPoop) {
          var pt = poop.textOf({ poopTexture: d.diaperTexture, poopColor: d.diaperColor });
          if (pt) sub = '换新 · ' + pt;
        }
        var rec = {
          type: 'diaper', pee: pee, poop: hasPoop, title: title, sub: sub, t: ts, date: this._dateOf(ts)
        };
        if (hasPoop && d.diaperTexture) rec.poopTexture = d.diaperTexture;
        if (hasPoop && d.diaperColor) rec.poopColor = d.diaperColor;
        return rec;
      },
      persist: function (rec) { return this._persistRecord(rec); },
      ok: function (saved, editing) {
        var rec = saved && saved.rec;
        return (editing ? '已更新 ' : '已记录 ') + ((rec && rec.title) || '尿布');
      },
      after: function () {
        this.setData({
          diaperPee: false, diaperPoo: false, diaperBoth: false,
          diaperTexture: '', diaperColor: ''
        });
        this.loadRecent();
      }
    });
  },

  /* ============ 定时器管理 ============ */
  // 按名字起一个每秒轮询：ft / sleep / out 各自一个，互不影响
  _startTicker(name) {
    var that = this;
    var key = '_' + name + 'Ticker';
    if (this[key]) return;
    this[key] = setInterval(function () { that[name + 'Tick'](); }, 1000);
  },
  _clearTicker(name) {
    var key = '_' + name + 'Ticker';
    if (this[key]) { clearInterval(this[key]); this[key] = null; }
  },
  _clearTickers() {
    this._clearTicker('ft');
    this._clearTicker('sleep');
    this._clearTicker('out');
    if (this._cdTimer) { clearInterval(this._cdTimer); this._cdTimer = null; }
  },

  // 倒计时每 30s 刷新一次（只重算文案/配色，不重绘圆环）
  _startCdTimer() {
    var that = this;
    if (this._cdTimer) clearInterval(this._cdTimer);
    this._cdTimer = setInterval(function () { that.renderHomeFeed(); }, 30000);
  },

  /* ============ 计时器持久化（与 H5 的 ftRestore / sleepState 一致） ============ */
  ftStore() {
    if (this._ft && this._ft.on) {
      try { wx.setStorageSync('bbg_feedTimer', this._ft); } catch (e) {}
    } else {
      try { wx.removeStorageSync('bbg_feedTimer'); } catch (e) {}
    }
  },
  _restoreFeedTimer() {
    var st = wx.getStorageSync('bbg_feedTimer');
    if (!st || !st.on || !st.startTs) return;
    var d = new Date(st.startTs);
    var ds = util.pad2(d.getFullYear()) + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
    // 跨天或超 12 小时视为无效，丢弃
    if (ds !== util.todayStr() || (Date.now() - st.startTs) > 12 * 3600 * 1000) {
      wx.removeStorageSync('bbg_feedTimer');
      return;
    }
    this._ft = st;
    if (st.stopped) { st.stopped = false; st.endTs = null; st.frozen = null; }
    if (st.paused) { st.paused = false; st.pauseTs = null; }
    this.ftRender();
    this._startTicker('ft');
  },
  _restoreSleep() {
    var st = wx.getStorageSync('bbg_sleepState');
    if (!st || !st.start) return;
    var d = new Date(st.start);
    var ds = util.pad2(d.getFullYear()) + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
    if (ds !== util.todayStr()) {
      wx.removeStorageSync('bbg_sleepState');
      return;
    }
    this._sleepStartTs = st.start;
    this.setData({ sleeping: true });
    this.sleepTick();
    this._startTicker('sleep');
  },

  /* ============ 分享 ============ */
  onShareAppMessage() { return share.msg('home'); },
  onShareTimeline() { return share.timeline('home'); },

  /* ============ toast ============ */
  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

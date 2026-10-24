var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');

var FEED_KINDS = [
  { kind: 'breast', name: '母乳亲喂' },
  { kind: 'bottle', name: '母乳瓶喂' },
  { kind: 'formula', name: '配方奶' },
  { kind: 'pump', name: '吸奶' },
  { kind: 'out', name: '外出' }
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
    theme: 'spring',
    dark: false,
    c: {},
    sproutIcon: '', clockIcon: '', themeIcon: '', feedIcon: '', sleepIcon: '', diaperIcon: '', trashIcon: '',
    breastIcon: '', bottleIcon: '', formulaIcon: '', pumpIcon: '',
    ageDays: 68,
    feedSinceH: '2', feedSinceM: '18',
    feedNext: '距下次约 42 分钟',
    feedInterval: 3,
    intervalOptions: [1.5, 2, 2.5, 3, 3.5, 4],
    intervalCustom: '3',
    showInterval: false,
    todoK: '', todoV: '',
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
    feedTime: '', feedNote: '',
    feedDurL: '', feedDurR: '',
    feedAmount: '',
    feedPumpDur: '', feedPumpAmount: '',
    feedOutDur: '',
    // 睡眠
    sleeping: false,
    sleepClock: '00:00:00',
    // 尿布
    diaperPee: false, diaperPoo: false, diaperBoth: false,
    // 喂奶计时
    ft: {
      on: false, name: '', ico: '', since: '', clock: '00:00', cap: '总时长',
      twoSide: false, swapped: false,
      sideL: { label: '左侧', val: '--:--', tag: '未开始', cur: false, done: false },
      sideR: { label: '右侧', val: '--:--', tag: '未开始', cur: false, done: false }
    },
    // 奶量输入 sheet
    amountTitle: '', amountBoth: false, amountSideLabel: '', amountQuick: [60, 90, 120, 150],
    amountVal: '', amountL: '', amountR: '', amountHint: '',
    // 暂停/取消 确认框
    showPause: false,
    // toast
    toastShow: false, toastMsg: '',
    // 删除撤销
    undoShow: false, undoMsg: ''
  },

  onLoad() {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    var baby = store.getBaby();
    this.setData({ ageDays: util.daysBetween(baby.birth, util.todayStr()) || 68 });
    this.loadRecent();
    this.renderHomeFeed();
    // 恢复未结束的喂奶/睡眠计时（刷新/重进不丢计时，与 H5 一致）
    this._restoreFeedTimer();
    this._restoreSleep();
  },

  onShow() {
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    // 从后台/其他 tab 回来：onHide 已清掉定时器，这里重新拉起并立即重算显示
    if (this._ft && this._ft.on) {
      this.ftTick();
      this._startTicker('ft');
    }
    if (this._sleepStartTs) {
      this.sleepTick();
      this._startTicker('sleep');
    }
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
      sproutIcon: icons.icon('sprout', '#ffffff'),
      clockIcon: icons.icon('history', c.leafD),
      themeIcon: icons.icon('theme', c.leafD),
      feedIcon: icons.icon('feed', c.leafD),
      sleepIcon: icons.icon('sleep', c.skyD),
      diaperIcon: icons.icon('diaper', c.blossomD),
      trashIcon: icons.icon('trash', '#AAB39F'),
      breastIcon: icons.icon('breast', c.leafD),
      bottleIcon: icons.icon('bottle', c.skyD),
      formulaIcon: icons.icon('formula', c.sun2),
      pumpIcon: icons.icon('pump', c.blossomD)
    };
    this.setData(data, () => this.drawRing());
  },

  toggleDark() {
    store.setDark(!store.getDark());
    this._applyTheme();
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
    var recs = (this._raw || []).filter(function (r) { return (r.t || 0) >= t0; });
    function hourOf(ts) { var d = new Date(ts); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
    function drawArc(a, b) {
      var large = (b - a) > 12 ? 1 : 0;
      ctx.beginPath();
      ctx.arc(cx * s, cy * s, 96 * s, (a / 24) * Math.PI * 2 - Math.PI / 2, (b / 24) * Math.PI * 2 - Math.PI / 2, large === 1);
      ctx.stroke();
    }
    // 睡眠段（蓝色弧）
    ctx.strokeStyle = c.sky; ctx.lineWidth = 12 * s; ctx.lineCap = 'round'; ctx.globalAlpha = 0.75;
    recs.forEach(function (r) {
      if (r.type !== 'sleep' || !r.dur) return;
      var a = hourOf(r.t), b = Math.min(24, a + r.dur / 60);
      drawArc(a, Math.max(b, a + 0.08));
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
    // 上次喂奶时间：取真实记录里最新一条 feed 的时间，兜底用存储值
    var lastFeed = store.getLastFeedAt();
    var list = this._raw || [];
    list.forEach(function (r) {
      if (r.type === 'feed' && (r.t || 0) > lastFeed) lastFeed = r.t;
    });
    var interval = store.getFeedInterval() * 3600 * 1000;
    var elapsed = Math.max(0, Date.now() - lastFeed);
    var remaining = interval - elapsed;
    var e = util.durParts(elapsed);
    var feedNext = remaining > 0 ? ('距下次约 ' + util.nextLabel(remaining)) : ('已超 ' + util.nextLabel(-remaining));
    var todoK, todoV;
    if (remaining > 0) {
      todoK = '距下次喂奶 ' + util.nextLabel(remaining);
      todoV = '上次喂养 ' + e.h + ' 小时 ' + e.m + ' 分前 · 间隔 ' + store.getFeedInterval() + ' 小时';
    } else {
      todoK = '该喂奶啦';
      todoV = '距上次喂养 ' + e.h + ' 小时 ' + e.m + ' 分，宝宝可能饿了';
    }
    this.setData({
      feedSinceH: e.h, feedSinceM: e.m,
      feedNext: feedNext,
      feedInterval: store.getFeedInterval(),
      intervalCustom: String(store.getFeedInterval()),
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

  /* ============ 记录列表 ============ */
  async loadRecent() {
    var list = await store.listRecords();
    this._raw = list;
    // 首页「今日记录」只显示今天的记录
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime();
    var today = list.filter(function (r) { return (r.t || 0) >= t0; });
    var view = today.map(function (r) {
      return { id: r.id, type: r.type, title: r.title, sub: r.sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    this.setData({ recent: view });
    this.drawRing();
    this.renderHomeFeed();
  },

  async delRecord(e) {
    var id = e.currentTarget.dataset.id;
    var removed = await store.removeRecord(id);
    this.loadRecent();
    if (removed) {
      this._undo = { removed: removed };
      this.setData({ undoShow: true, undoMsg: '已删除「' + (removed.title || '记录') + '」' });
      if (this._undoTimer) clearTimeout(this._undoTimer);
      var that = this;
      this._undoTimer = setTimeout(function () { that.setData({ undoShow: false }); }, 5000);
    }
  },

  undoDelete() {
    var rec = this._undo && this._undo.removed;
    this._undo = null;
    this.setData({ undoShow: false });
    if (rec) {
      // 用原 id / 原时间写回（云端 upsert 覆盖删除）
      store.addRecord(rec);
      this.loadRecent();
      this.toast('已恢复');
    }
  },

  hideUndo() { this.setData({ undoShow: false }); },

  /* ============ sheet 开关 ============ */
  openFeed() {
    var d = new Date();
    this.setData({
      sheetType: 'feed',
      feedKind: 'breast',
      feedTime: util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes()),
      feedNote: '',
      feedDurL: '', feedDurR: '',
      feedAmount: '',
      feedPumpDur: '', feedPumpAmount: '',
      feedOutDur: ''
    });
  },
  openSleep() { this.setData({ sheetType: 'sleep' }); },
  openDiaper() { this.setData({ sheetType: 'diaper' }); },
  closeSheet() { this.setData({ sheetType: '' }); },

  goLog() { wx.switchTab({ url: '/pages/log/log' }); },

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
  onFeedOutDur(e) { this.setData({ feedOutDur: e.detail.value }); },
  onFeedTime(e) { this.setData({ feedTime: e.detail.value }); },
  onFeedNote(e) { this.setData({ feedNote: e.detail.value }); },

  _feedNowHM() {
    var d = new Date();
    return util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes());
  },
  resetFeedTime() { this.setData({ feedTime: this._feedNowHM() }); },

  // 把 HH:MM 解析为时间戳（默认今天）；晚于"现在"则按昨天处理（凌晨补录场景）
  _resolveFeedTs(hm) {
    var d = new Date();
    if (hm) {
      var parts = hm.split(':');
      var hh = parseInt(parts[0], 10); if (isNaN(hh)) hh = d.getHours();
      var mm = parseInt(parts[1], 10); if (isNaN(mm)) mm = d.getMinutes();
      d.setHours(hh, mm, 0, 0);
    }
    if (d.getTime() > Date.now() + 60000) d.setDate(d.getDate() - 1);
    return d.getTime();
  },

  async saveFeed() {
    var kind = this.data.feedKind;
    var rec = { type: 'feed', kind: kind };
    if (kind === 'breast') {
      var dl = parseInt(this.data.feedDurL, 10) || 0;
      var dr = parseInt(this.data.feedDurR, 10) || 0;
      if (dl <= 0 && dr <= 0) { this.toast('请输入左侧或右侧时长'); return; }
      rec.durL = dl; rec.durR = dr; rec.dur = dl + dr;
    } else if (kind === 'bottle' || kind === 'formula') {
      var amt = parseFloat(this.data.feedAmount);
      if (!isFinite(amt) || amt <= 0) { this.toast('请输入奶量'); return; }
      rec.amount = amt;
    } else if (kind === 'pump') {
      var pd = parseInt(this.data.feedPumpDur, 10) || 0;
      var pa = parseFloat(this.data.feedPumpAmount);
      if (pd <= 0) { this.toast('请输入吸奶时长'); return; }
      if (!isFinite(pa) || pa <= 0) { this.toast('请输入吸出奶量'); return; }
      rec.dur = pd; rec.amount = pa;
    } else if (kind === 'out') {
      rec.dur = parseInt(this.data.feedOutDur, 10) || 0;
    }
    if (this.data.feedNote) rec.note = this.data.feedNote.trim();

    var ts = this._resolveFeedTs(this.data.feedTime);
    rec.t = ts;
    var dd = new Date(ts);
    rec.date = dd.getFullYear() + '-' + util.pad2(dd.getMonth() + 1) + '-' + util.pad2(dd.getDate());

    await store.addRecord(rec);
    var label = rec.title || FEED_NAME[kind];
    this.setData({ sheetType: '' });
    store.setLastFeedAt(ts);
    this.renderHomeFeed();
    this.loadRecent();
    this.toast('已记录 ' + label);
  },

  /* ============ 喂奶计时器 ============ */
  // 首页「喂奶计时」卡片：点类型 → 亲喂/吸奶先选侧别（自定义 sheet）→ 开始计时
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

  onSidePick(e) {
    var idx = e.currentTarget.dataset.idx;
    var kind = this.data.sidePickKind;
    if (kind === 'breast') {
      this.ftBegin('breast', idx === 0 ? 'left' : 'right');
    } else if (kind === 'pump') {
      this.ftBegin('pump', ['left', 'right', 'both'][idx]);
    }
  },

  // 喂奶 sheet 里的「开始计时」入口（保留原交互）
  startFeedTimer() {
    var kind = this.data.feedKind;
    if (this._ft && this._ft.on) { this.toast('已有正在进行的喂奶计时'); return; }
    if (kind === 'breast') {
      var mode = this.data.feedMode === 'both' ? 'left' : this.data.feedMode;
      this.ftBegin('breast', mode);
    } else if (kind === 'pump') {
      this.ftBegin('pump', this.data.feedMode);
    } else {
      this.ftBegin(kind, '');
    }
  },

  ftBegin(kind, mode) {
    var now = Date.now();
    var twoSide = kind === 'breast';
    this._ft = {
      on: true, kind: kind, mode: mode,
      side: mode === 'right' ? 'right' : 'left',
      twoSide: twoSide,
      startTs: now, curStart: now,
      accL: 0, accR: 0, swapped: false, stopped: false, frozen: null, endTs: null, view: 'run'
    };
    this.setData({ sheetType: '' });
    this.ftRender();
    this._startTicker('ft');
    this.ftStore();
    this.toast('开始计时 · ' + FEED_NAME[kind] + (kind === 'breast' ? (mode === 'right' ? '右侧' : '左侧') : ''));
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
      name += ' · ' + (ft.side === 'left' ? '左侧' : '右侧');
      cap = '本侧计时';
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
      'ft.twoSide': ft.twoSide, 'ft.swapped': ft.swapped,
      'ft.sideL': sideL, 'ft.sideR': sideR
    });
  },

  ftTick() {
    if (!this._ft || !this._ft.on) return;
    if (this._ft.stopped || this._ft.paused) return;
    this.ftRender();
  },

  ftSwap() {
    var ft = this._ft;
    if (!ft || !ft.twoSide) return;
    if (ft.swapped) { this.toast('已经换过一侧了'); return; }
    var now = Date.now();
    var spent = Math.max(0, now - ft.curStart);
    var old = ft.side;
    if (old === 'left') ft.accL += spent; else ft.accR += spent;
    ft.side = old === 'left' ? 'right' : 'left';
    ft.curStart = now;
    ft.swapped = true;
    this.ftRender();
    this.ftStore();
    this.toast('已记下' + (old === 'left' ? '左侧' : '右侧') + ' ' + this._ftFmt(spent) + '，开始计' + (ft.side === 'left' ? '左侧' : '右侧'));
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
        twoSide: false, swapped: false,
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
      title = '吸奶 · ' + (ft.mode === 'both' ? '双侧' : (ft.mode === 'right' ? '右侧' : '左侧'));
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
    rec.title = title; rec.sub = sub;
    await store.addRecord(rec);
    this.ftClose();
    store.setLastFeedAt(endTs);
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
    var dur = Math.max(1, Math.round((Date.now() - this._sleepStartTs) / 60000));
    await store.addRecord({ type: 'sleep', dur: dur, title: '睡眠', sub: dur + ' 分钟', t: Date.now() });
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
  async saveDiaper() {
    var d = this.data;
    var title = '尿布 · ' + (d.diaperBoth ? '尿 + 便' : (d.diaperPoo ? '便' : '尿'));
    var pee = (d.diaperPee || d.diaperBoth) ? 1 : 0;
    var poop = (d.diaperPoo || d.diaperBoth) ? 1 : 0;
    await store.addRecord({ type: 'diaper', pee: pee, poop: poop, title: title, sub: '换新', t: Date.now() });
    this.setData({ sheetType: '', diaperPee: false, diaperPoo: false, diaperBoth: false });
    this.loadRecent();
    this.toast('已记录 ' + title);
  },

  /* ============ 定时器管理 ============ */
  _startTicker(name) {
    var that = this;
    if (name === 'ft' && this._ftTicker) return;
    if (name === 'sleep' && this._sleepTicker) return;
    var t = setInterval(function () { that[name + 'Tick'](); }, 1000);
    if (name === 'ft') this._ftTicker = t; else this._sleepTicker = t;
  },
  _clearTicker(name) {
    if (name === 'ft' && this._ftTicker) { clearInterval(this._ftTicker); this._ftTicker = null; }
    if (name === 'sleep' && this._sleepTicker) { clearInterval(this._sleepTicker); this._sleepTicker = null; }
  },
  _clearTickers() { this._clearTicker('ft'); this._clearTicker('sleep'); },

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

  /* ============ toast ============ */
  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

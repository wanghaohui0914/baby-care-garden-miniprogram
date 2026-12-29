var util = require('../../utils/util.js');
var timeline = require('../../utils/timeline.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var supp = require('../../utils/supp.js');
var poop = require('../../utils/poop.js');
var span = require('../../utils/span.js');
var rs = require('../../utils/record-save.js');
var sync = require('../../utils/sync.js');
var babysync = require('../../utils/babysync.js');
var pr = require('../../utils/pull-refresh.js');
var share = require('../../utils/share.js');

var CARE_DEFAULT = [
  { id: 'c1', name: '抚触', done: false },
  { id: 'c2', name: '洗澡', done: false },
  { id: 'c3', name: '剪指甲', done: false },
  { id: 'c4', name: '肚脐护理', done: false }
];

Page({
  data: {
    theme: store.getTheme(), dark: store.getDark(), pageBg: themeCfg.winBg(store.getDark()), c: {},
    sproutIcon: '', trashIcon: '', checkIcon: '',
    // 自绘下拉刷新（状态机在 utils/pull-refresh.js，跟随手势的动画在 utils/pull-refresh.wxs）
    pull: pr.initial(),
    historyIcon: '', summaryIcon: '', reportIcon: '',
    flowers: [], recent: [], totalRecords: 0,
    // 最近记录：时间轴 + 筛选 + 倒计时
    timeline: [], recentCount: 0, recRange: '7d', recTypes: [],
    rangeChips: [
      { k: 'today', label: '今天' },
      { k: 'yesterday', label: '昨天' },
      { k: '7d', label: '近7天' },
      { k: 'all', label: '全部' }
    ],
    typeChips: [
      { k: '', label: '全部', on: true },
      { k: 'feed', label: '喂奶', on: false },
      { k: 'pump', label: '吸奶', on: false },
      { k: 'out', label: '外出', on: false },
      { k: 'sleep', label: '睡眠', on: false },
      { k: 'diaper', label: '尿片', on: false },
      { k: 'food', label: '辅食', on: false },
      { k: 'care', label: '护理', on: false },
      { k: 'supp', label: '补剂', on: false },
      { k: 'note', label: '随手记', on: false }
    ],
    summary: { label: '今天', rows: [], total: 0 },
    sheetType: '',
    saveState: 'idle',
    checkTitle: '', checkKind: '', checkItems: [], checkManage: false,
    freqRange: supp.pickerRange(),
    perDayRange: supp.perDayRange(),
    foodName: '',
    // 辅食：排敏反应（可选）+ 备注（可选）
    foodReactions: ['接受良好', '一般', '拒绝 / 过敏'],
    foodReaction: '', foodNote: '',
    foodQuick: ['米粉', '南瓜泥', '果泥', '蛋黄', '粥', '西兰花泥'],
    // 吸奶已拆成独立入口（sheet: 'pump'），不在这里列出
    feedKinds: [
      { kind: 'breast', name: '母乳亲喂' },
      { kind: 'bottle', name: '母乳瓶喂' },
      { kind: 'formula', name: '配方奶' }
    ],
    feedKind: 'breast',
    feedDurL: '', feedDurR: '', feedAmount: '',
    feedPumpDur: '', feedPumpAmount: '',
    feedTime: '', feedNote: '', amountQuick: [60, 90, 120, 150],
    sleepDur: '', sleepTime: '', sleepNote: '',
    // 睡眠：填时长 / 填结束时间（勾「还在睡」＝先记开始，醒来后补）
    sleepMode: 'dur', sleepEndDate: '', sleepEndTime: '', sleepSpanText: '', sleepNoEnd: false,
    outDur: '', outTime: '', outNote: '',
    // 外出：同上
    outMode: 'dur', outEndDate: '', outEndTime: '', outSpanText: '', outNoEnd: false,
    diaperPee: true, diaperPoop: false, diaperTime: '', diaperNote: '',
    // 尿布补充项：便便性状 / 颜色（可选，不选也能直接保存）
    poopTextures: poop.TEXTURES, poopColors: poop.COLORS,
    diaperTexture: '', diaperColor: '',
    // 日期 + 时间两段式：补录前几天的记录（日期默认今天，时间默认此刻）
    feedDate: '', sleepDate: '', diaperDate: '', outDate: '',
    foodDate: '', foodTime: '',
    noteDate: '', noteTime: '',
    dateMax: '',
    // 编辑态：true 时保存走 updateRecord
    editing: false,
    // 随手记（体温 / 便便 / 情绪 / 观察），带日期上云，作为知识库素材
    noteType: 'observe',
    noteText: '', noteValue: '',
    noteKinds: [
      { k: 'observe', name: '观察' },
      { k: 'temp', name: '体温' },
      { k: 'poop', name: '便便' },
      { k: 'mood', name: '情绪' },
      { k: 'other', name: '其它' }
    ],
    noteQuick: ['精神好', '吃奶正常', '有点闹', '便便偏稀', '有点鼻塞'],
    toastShow: false, toastMsg: ''
  },

  onLoad(query) {
    var q = query || {};
    if (typeof q === 'string') {
      var m = /(?:^|&)sheet=([^&]+)/.exec(q);
      q = m ? { sheet: decodeURIComponent(m[1]) } : {};
    }
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20, dateMax: util.todayStr() });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    this.loadRecent();
    // AI 卡片 handoff：按 query.sheet 打开对应录入面板 / 回顾
    if (q.sheet) {
      if (q.sheet === 'feed') this.openFeed();
      else if (q.sheet === 'sleep') this.openSleep();
      else if (q.sheet === 'diaper') this.openDiaper();
      else if (q.sheet === 'summary' || q.sheet === 'history' || q.sheet === 'report') {
        // 回顾已移到花园页：存一个待打开标记，切过去后由花园页打开对应面板
        wx.setStorageSync('bbg_open_review', q.sheet);
        wx.switchTab({ url: '/pages/garden/garden' });
      }
    }
  },

  onShow() {
    themeCfg.syncWindowBg();
    var fam = store.familyCode();
    if (this._fam !== fam) {
      this._records = [];
      this.setData({ timeline: [], summary: { label: '今天', rows: [], total: 0 }, recentCount: 0, flowers: [], totalRecords: 0 });
    }
    this._fam = fam;
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    this.loadRecent();
    // 首页带过来的「改这条记录」：打开对应类型的编辑面板
    var editId = '';
    try {
      editId = wx.getStorageSync('bbg_edit_record') || '';
      if (editId) wx.removeStorageSync('bbg_edit_record');
    } catch (e) {}
    if (editId) this.editRecordById(editId);
    // 准实时同步：有云端新变化就拉全量并重新渲染记录列表
    var that = this;
    sync.poke().then(function (changed) {
      if (changed) that.loadRecent();
    }).catch(function () {});
  },

  onHide() {},

  onUnload() {},

  /* ============ 下拉刷新（自绘，5 个页面共用一套状态机） ============ */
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

  // 下拉真正干的事：强制拉一次全量快照，再重渲染记录（不受 poke 节流限制）
  _pullWork() {
    var that = this;
    if (!babysync.enabled()) {
      this.loadRecent();     // 本地模式：只重读本机，秒回（③ 的最短展示由状态机兜住）
      return;
    }
    return sync.pullNow(true).then(function () { that.loadRecent(); });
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
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c, pageBg: themeCfg.winBg(dark),
      sproutIcon: icons.icon('sprout', '#ffffff'),
      trashIcon: icons.icon('trash', c.ink3),
      checkIcon: icons.icon('check', '#ffffff'),
      historyIcon: icons.icon('history', c.leafD),
      summaryIcon: icons.icon('summary', c.skyD),
      reportIcon: icons.icon('book', c.sun2)
    });
    this._buildFlowers();
  },

  _buildFlowers(counts) {
    counts = counts || {};
    var c = this.data.c;
    function stat(n, fallback) { return n > 0 ? ('今天 ' + n + ' 次') : fallback; }
    var flowers = [
      { name: '喂奶', stat: stat(counts.feed, '亲喂 · 瓶喂'), sheet: 'feed', cls: 'leaf', ico: icons.icon('feed', c.leafD) },
      // 吸奶：独立入口，数据仍是 type:'feed' + kind:'pump'（跨端口径不变）
      { name: '吸奶', stat: stat(counts.pump, '记时长 · 吸出奶量'), sheet: 'pump', cls: 'blossom', ico: icons.icon('pump', c.blossomD) },
      { name: '睡眠', stat: stat(counts.sleep, '开始 · 结束'), sheet: 'sleep', cls: 'sky', ico: icons.icon('sleep', c.skyD) },
      { name: '尿布', stat: stat(counts.diaper, '尿 · 便'), sheet: 'diaper', cls: 'blossom', ico: icons.icon('diaper', c.blossomD) },
      { name: '护理', stat: '抚触 · 洗澡', sheet: 'care', cls: 'clay', ico: icons.icon('care', c.clayD) },
      { name: '补剂', stat: 'AD · D3', sheet: 'supp', cls: 'sun', ico: icons.icon('supp', c.sun2) },
      { name: '辅食', stat: stat(counts.food, '米粉 · 果泥'), sheet: 'food', cls: 'blossom', ico: icons.icon('food', c.blossomD) },
      { name: '外出', stat: stat(counts.out, '遛弯 · 晒太阳'), sheet: 'out', cls: 'sun', ico: icons.icon('sun', c.sun2) },
      { name: '随手记', stat: '体温 · 便便 · 观察', sheet: 'note', cls: 'sky', ico: icons.icon('summary', c.skyD) }
    ];
    this.setData({ flowers: flowers });
  },

  onFlower(e) {
    var sheet = e.currentTarget.dataset.sheet;
    if (sheet === 'feed') { this.openFeed(); return; }
    if (sheet === 'pump') { this.openPump(); return; }
    if (sheet === 'sleep') { this.openSleep(); return; }
    if (sheet === 'diaper') { this.openDiaper(); return; }
    if (sheet === 'care' || sheet === 'supp') {
      this.openCheck(sheet);
    } else if (sheet === 'food') {
      this.openFood();
    } else if (sheet === 'note') {
      this.openNote();
    } else if (sheet === 'out') {
      this.openOut();
    }
  },

  /* ============ 随手记（体温/便便/情绪/观察） ============ */
  openNote() {
    this.setData({
      sheetType: 'note', saveState: 'idle', editing: false,
      noteType: 'observe', noteText: '', noteValue: '',
      noteDate: util.todayStr(), noteTime: this._nowHM()
    });
    this._editId = '';
  },
  openNoteEdit(rec) {
    this.setData({
      sheetType: 'note', saveState: 'idle', editing: true,
      noteType: rec.noteType || 'observe',
      noteText: rec.text || '', noteValue: rec.value || '',
      noteDate: this._dateOf(rec.t), noteTime: util.fmtTime(rec.t)
    });
    this._editId = rec.id;
  },
  onNoteDate(e) { this.setData({ noteDate: e.detail.value }); },
  onNoteTime(e) { this.setData({ noteTime: e.detail.value }); },
  resetNoteTime() { this.setData({ noteDate: util.todayStr(), noteTime: this._nowHM() }); },
  pickNoteType(e) {
    var k = e.currentTarget.dataset.k;
    this.setData({ noteType: k, noteValue: k === 'temp' ? (this.data.noteValue || '36.5') : '' });
  },
  onNoteText(e) { this.setData({ noteText: e.detail.value }); },
  onNoteValue(e) { this.setData({ noteValue: e.detail.value }); },
  pickNoteQuick(e) {
    var v = e.currentTarget.dataset.v || '';
    var cur = (this.data.noteText || '').trim();
    var next = cur ? (cur.indexOf(v) >= 0 ? cur : cur + '，' + v) : v;
    this.setData({ noteText: next });
  },
  async saveNote() {
    if (rs.busy(this)) return
    var type = this.data.noteType || 'observe';
    var text = (this.data.noteText || '').trim();
    var value = (this.data.noteValue || '').trim();
    if (!text && !value) { this.toast('写点什么再保存'); return; }
    if (type === 'temp' && value && !/^\d{2}(\.\d)?$/.test(value)) {
      this.toast('体温填 36.5 这样的数字'); return;
    }
    var ts = this._resolveTs(this.data.noteDate, this.data.noteTime);
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord({ type: 'note', noteType: type, text: text, value: value, t: ts, date: this._dateOf(ts) });
      this._saveSuccess(editing ? '已更新' : '已记下', function () {
        that.setData({ noteText: '', noteValue: '', editing: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  /* ============ 喂奶完整录入（对齐 H5 / 今天页） ============ */
  openFeed() {
    this.setData({
      sheetType: 'feed',
      saveState: 'idle',
      editing: false,
      feedKind: 'breast',
      feedDate: util.todayStr(),
      feedTime: this._nowHM(),
      feedNote: '',
      feedDurL: '', feedDurR: '', feedAmount: ''
    });
    this._editId = '';
  },
  // 编辑一条喂养记录：复用同一个 sheet，字段回填
  // 历史吸奶记录（kind:'pump'）已拆到吸奶面板，这里转过去改，保证老记录还能编辑
  openFeedEdit(rec) {
    if (rec.kind === 'pump') { this.openPumpEdit(rec); return; }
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
      feedAmount: rec.amount ? String(rec.amount) : ''
    });
    this._editId = rec.id;
  },
  onFeedDate(e) { this.setData({ feedDate: e.detail.value }); },
  chooseFeedKind(e) { this.setData({ feedKind: e.currentTarget.dataset.kind }); },
  onFeedDurL(e) { this.setData({ feedDurL: e.detail.value }); },
  onFeedDurR(e) { this.setData({ feedDurR: e.detail.value }); },
  onFeedAmount(e) { this.setData({ feedAmount: e.detail.value }); },
  setFeedAmount(e) { this.setData({ feedAmount: String(e.currentTarget.dataset.v) }); },
  onFeedPumpDur(e) { this.setData({ feedPumpDur: e.detail.value }); },
  onFeedPumpAmount(e) { this.setData({ feedPumpAmount: e.detail.value }); },
  onFeedTime(e) { this.setData({ feedTime: e.detail.value }); },
  onFeedNote(e) { this.setData({ feedNote: e.detail.value }); },
  // 日期时间口径与首页共用一份实现（utils/record-save.js），避免两边漂移
  _nowHM() { return rs.nowHM(); },
  resetFeedTime() { this.setData({ feedDate: util.todayStr(), feedTime: this._nowHM() }); },
  _resolveTs(dateStr, hm) { return rs.resolveTs(dateStr, hm); },
  _dateOf(ts) { return rs.dateOf(ts); },
  async saveFeed() {
    if (rs.busy(this)) return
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
    }
    if (this.data.feedNote) rec.note = this.data.feedNote.trim();
    var ts = this._resolveTs(this.data.feedDate, this.data.feedTime);
    rec.t = ts;
    rec.date = this._dateOf(ts);

    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      store.setLastFeedAt(ts);
      // 成功态：按钮收缩成圆 → 画对勾 → 粒子，约 680ms 后关面板
      this._saveSuccess(editing ? '已更新喂奶' : '已记录喂奶', function () {
        that.setData({ editing: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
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
    if (rs.busy(this)) return
    var pd = parseInt(this.data.feedPumpDur, 10) || 0;
    var pa = parseFloat(this.data.feedPumpAmount);
    if (pd <= 0) { this.toast('请输入吸奶时长'); return; }
    if (!isFinite(pa) || pa <= 0) { this.toast('请输入吸出奶量'); return; }
    var ts = this._resolveTs(this.data.feedDate, this.data.feedTime);
    var rec = { type: 'feed', kind: 'pump', dur: pd, amount: pa, t: ts, date: this._dateOf(ts) };
    if (this.data.feedNote) rec.note = this.data.feedNote.trim();
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      // 吸奶不是「喂进去」的时间点，不刷新上次喂奶时间
      this._saveSuccess(editing ? '已更新吸奶' : '已记录吸奶', function () {
        that.setData({ editing: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  /* ============ 睡眠完整录入 ============ */
  openSleep() {
    this.setData({
      sheetType: 'sleep',
      saveState: 'idle',
      editing: false,
      sleepDur: '', sleepNote: '',
      sleepDate: util.todayStr(),
      sleepTime: this._nowHM(),
      sleepMode: 'dur', sleepEndDate: util.todayStr(), sleepEndTime: this._nowHM(), sleepSpanText: '', sleepNoEnd: false
    });
    this._editId = '';
  },
  // 睡眠补录 / 修改：填时长或填结束时间；结束留空 = 只记了开始（进行中）
  openSleepEdit(rec) {
    var on = span.isOngoing(rec);
    var end = on ? Date.now() : (span.endTs(rec) || Date.now());
    this.setData({
      sheetType: 'sleep',
      saveState: 'idle',
      editing: true,
      // 进行中的记录直接停在「填结束时间」：醒来后打开、点保存就补上了
      sleepMode: on ? 'end' : 'dur',
      sleepNoEnd: false,
      sleepDur: rec.dur ? String(rec.dur) : '',
      sleepNote: rec.note || '',
      sleepDate: this._dateOf(rec.t),
      sleepTime: util.fmtTime(rec.t),
      sleepEndDate: this._dateOf(end), sleepEndTime: util.fmtTime(end), sleepSpanText: ''
    });
    this._editId = rec.id;
    this._sleepSpan();
  },
  onSleepDate(e) { this.setData({ sleepDate: e.detail.value }, () => this._sleepSpan()); },
  resetSleepTime() { this.setData({ sleepDate: util.todayStr(), sleepTime: this._nowHM() }, () => this._sleepSpan()); },

  /* ---- 睡眠：填时长 ⇄ 填结束时间 ---- */
  setSleepMode(e) {
    var k = e.currentTarget.dataset.k === 'end' ? 'end' : 'dur';
    this.setData({ sleepMode: k }, () => this._sleepSpan());
  },
  // 「宝宝还在睡」：勾上就只记开始时间，记录保持进行中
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

  /* ============ 外出 ============ */
  openOut() {
    this.setData({
      sheetType: 'out', saveState: 'idle', editing: false,
      outDur: '', outTime: this._nowHM(), outDate: util.todayStr(), outNote: '',
      outMode: 'dur', outEndDate: util.todayStr(), outEndTime: this._nowHM(), outSpanText: '', outNoEnd: false
    });
    this._editId = '';
  },
  openOutEdit(rec) {
    var on = span.isOngoing(rec);
    var end = on ? Date.now() : (span.endTs(rec) || Date.now());
    this.setData({
      sheetType: 'out', saveState: 'idle', editing: true,
      outMode: on ? 'end' : 'dur',
      outNoEnd: false,
      outDur: rec.dur ? String(rec.dur) : '',
      outTime: util.fmtTime(rec.t), outDate: this._dateOf(rec.t), outNote: rec.note || '',
      outEndDate: this._dateOf(end), outEndTime: util.fmtTime(end), outSpanText: ''
    });
    this._editId = rec.id;
    this._outSpan();
  },
  onOutDate(e) { this.setData({ outDate: e.detail.value }, () => this._outSpan()); },
  resetOutTime() { this.setData({ outDate: util.todayStr(), outTime: this._nowHM() }, () => this._outSpan()); },
  onOutDurInput(e) { this.setData({ outDur: e.detail.value }); },
  onOutTime(e) { this.setData({ outTime: e.detail.value }, () => this._outSpan()); },
  onOutNote(e) { this.setData({ outNote: e.detail.value }); },
  setOutMode(e) {
    var k = e.currentTarget.dataset.k === 'end' ? 'end' : 'dur';
    this.setData({ outMode: k }, () => this._outSpan());
  },
  // 「还在外面」：勾上就只记出发时间，记录保持进行中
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
      txt = min > 0 ? ('外出 ' + span.durText(min)) : '回家时间要晚于出发时间（也可以勾上面的「还在外面」先记出发）';
    }
    this.setData({ outSpanText: txt });
  },
  async saveOut() {
    if (rs.busy(this)) return
    var ts = this._resolveTs(this.data.outDate, this.data.outTime);
    var rec = { type: 'feed', kind: 'out', t: ts, date: this._dateOf(ts) };
    if (this.data.outMode === 'end') {
      // 勾「还在外面」＝先记出发，记录保持进行中，回家后再补
      if (this.data.outNoEnd) {
        rec.dur = 0;
      } else {
        var end = this._resolveTs(this.data.outEndDate, this.data.outEndTime);
        if (span.durMin(ts, end) <= 0) { this.toast('回家时间要晚于出发时间'); return; }
        rec.dur = span.durMin(ts, end);
      }
    } else {
      var v = parseInt(this.data.outDur, 10);
      if (!isFinite(v) || v <= 0) { this.toast('请输入外出时长（分钟）'); return; }
      rec.dur = v;
    }
    if (this.data.outNote) rec.note = this.data.outNote.trim();
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      this._saveSuccess(editing ? '已更新外出' : (rec.dur > 0 ? '已记录外出' : '已记下出发时间，回家补结束'), function () {
        that.setData({ editing: false, outMode: 'dur', outSpanText: '', outNoEnd: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  onSleepDurInput(e) { this.setData({ sleepDur: e.detail.value }); },
  onSleepTime(e) { this.setData({ sleepTime: e.detail.value }, () => this._sleepSpan()); },
  onSleepNote(e) { this.setData({ sleepNote: e.detail.value }); },
  async saveSleep() {
    if (rs.busy(this)) return
    var ts = this._resolveTs(this.data.sleepDate, this.data.sleepTime);
    var rec = { type: 'sleep', t: ts, date: this._dateOf(ts) };
    if (this.data.sleepMode === 'end') {
      // 勾「还在睡」＝只记开始，记录保持进行中，醒来后再补
      if (this.data.sleepNoEnd) {
        rec.dur = 0;
      } else {
        var end = this._resolveTs(this.data.sleepEndDate, this.data.sleepEndTime);
        if (span.durMin(ts, end) <= 0) { this.toast('醒来时间要晚于入睡时间'); return; }
        rec.dur = span.durMin(ts, end);
      }
    } else {
      var v = parseInt(this.data.sleepDur, 10);
      if (!isFinite(v) || v <= 0) { this.toast('请输入睡眠时长（分钟）'); return; }
      rec.dur = v;
    }
    if (this.data.sleepNote) rec.note = this.data.sleepNote.trim();
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      this._saveSuccess(editing ? '已更新睡眠' : (rec.dur > 0 ? '已记录睡眠' : '已记下入睡时间，醒来补结束'), function () {
        that.setData({ editing: false, sleepMode: 'dur', sleepSpanText: '', sleepNoEnd: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  /* ============ 尿布完整录入 ============ */
  openDiaper() {
    this.setData({
      sheetType: 'diaper', saveState: 'idle', editing: false,
      diaperPee: true, diaperPoop: false,
      diaperDate: util.todayStr(),
      diaperTime: this._nowHM(),
      diaperNote: '',
      diaperTexture: '', diaperColor: ''
    });
    this._editId = '';
  },
  openDiaperEdit(rec) {
    this.setData({
      sheetType: 'diaper', saveState: 'idle', editing: true,
      diaperPee: !!rec.pee, diaperPoop: !!rec.poop,
      diaperDate: this._dateOf(rec.t), diaperTime: util.fmtTime(rec.t),
      diaperNote: rec.note || '',
      diaperTexture: rec.poopTexture || '', diaperColor: rec.poopColor || ''
    });
    this._editId = rec.id;
  },
  toggleDiaperPee() { this.setData({ diaperPee: !this.data.diaperPee }); },
  toggleDiaperPoop() { this.setData({ diaperPoop: !this.data.diaperPoop }); },
  // 性状 / 颜色是可选补充：点一下选中、再点取消，不选不影响保存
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
  onDiaperNote(e) { this.setData({ diaperNote: e.detail.value }); },
  resetDiaperTime() { this.setData({ diaperDate: util.todayStr(), diaperTime: this._nowHM() }); },
  async saveDiaper() {
    if (rs.busy(this)) return
    if (!this.data.diaperPee && !this.data.diaperPoop) { this.toast('请至少选择一项'); return; }
    var ts = this._resolveTs(this.data.diaperDate, this.data.diaperTime);
    var rec = {
      type: 'diaper',
      pee: this.data.diaperPee ? 1 : 0,
      poop: this.data.diaperPoop ? 1 : 0,
      t: ts, date: this._dateOf(ts)
    };
    // 性状 / 颜色只挂在便便上（title/sub 由 store 统一重建，列表与小结都能看到）
    if (rec.poop && this.data.diaperTexture) rec.poopTexture = this.data.diaperTexture;
    if (rec.poop && this.data.diaperColor) rec.poopColor = this.data.diaperColor;
    if (this.data.diaperNote) rec.note = this.data.diaperNote.trim();
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      this._saveSuccess(editing ? '已更新尿布' : '已记录尿布', function () {
        that.setData({ editing: false, diaperTexture: '', diaperColor: '' });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  /* ============ 记录列表 ============ */
  // 首屏先渲染本机数据，云端对齐在后台完成后再补一次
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
    this._renderRecords(store.listRecordsLocal());
    var that = this;
    if (this._refreshing) return;
    this._refreshing = true;
    store.listRecords().then(function (list) {
      that._refreshing = false;
      var prev = that._records || [];
      var changed = prev.length !== list.length || ((prev[0] && prev[0].id) !== (list[0] && list[0].id));
      if (changed) that._renderRecords(list);
    }).catch(function () {
      that._refreshing = false;
    });
  },

  _renderRecords(list) {
    this._records = list;
    var total = list.length;
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime();
    var counts = {};
    list.forEach(function (r) {
      if ((r.t || 0) < t0) return;
      // 喂奶按 kind 拆：吸奶单独计数（吸奶格），外出仍归外出格，其余才算「喂奶次数」
      if (r.type === 'feed') {
        var k = (r.kind === 'pump' || r.kind === 'out') ? r.kind : 'feed';
        counts[k] = (counts[k] || 0) + 1;
        return;
      }
      counts[r.type] = (counts[r.type] || 0) + 1;
    });
    this._buildFlowers(counts);
    list = list.map(function (r) {
      return { id: r.id, type: r.type, title: r.title, sub: r.sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    this.setData({ recent: list, totalRecords: total });
    this._rebuildTimeline();
  },

  /* ============ 最近记录：筛选 + 时间轴 ============ */
  _rebuildTimeline() {
    var list = this._records || [];
    var today = util.todayStr();
    var opt = { types: this.data.recTypes, range: this.data.recRange };
    var filtered = timeline.filterRecords(list, opt, today);
    var groups = timeline.buildTimeline(filtered, today);
    // 当日汇总：跟随筛选（近7天/全部 时默认今天）
    var sumDate = this.data.recRange === 'yesterday' ? util.addDays(today, -1) : today;
    var summary = timeline.daySummary(list, sumDate);
    summary.label = this.data.recRange === 'yesterday' ? '昨天' : '今天';
    this.setData({ timeline: groups, recentCount: filtered.length, summary: summary });
  },

  setRecRange(e) {
    var k = e.currentTarget.dataset.k;
    this.setData({ recRange: k });
    this._rebuildTimeline();
  },

  toggleRecType(e) {
    var k = e.currentTarget.dataset.k || '';
    var types;
    if (!k) types = [];
    else {
      types = this.data.recTypes.slice();
      var i = types.indexOf(k);
      if (i >= 0) types.splice(i, 1); else types.push(k);
    }
    var chips = this.data.typeChips.map(function (c) {
      return { k: c.k, label: c.label, on: k ? (types.indexOf(c.k) >= 0) : c.k === '' };
    });
    this.setData({ recTypes: types, typeChips: chips });
    this._rebuildTimeline();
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

  _findRecord(id) {
    var out = null;
    (this._records || []).forEach(function (r) { if (r.id === id) out = r; });
    return out;
  },

  /* ============ 点时间轴 → 打开对应类型的编辑面板 ============ */
  editRecord(e) {
    this.editRecordById(e.currentTarget.dataset.id);
  },

  editRecordById(id) {
    if (!id) return;
    var rec = this._findRecord(id);
    if (!rec) { this.toast('这条记录已不存在'); return; }
    if (rec.type === 'feed') {
      if (rec.kind === 'out') this.openOutEdit(rec);
      else if (rec.kind === 'pump') this.openPumpEdit(rec);
      else this.openFeedEdit(rec);
      return;
    }
    if (rec.type === 'sleep') { this.openSleepEdit(rec); return; }
    if (rec.type === 'diaper') { this.openDiaperEdit(rec); return; }
    if (rec.type === 'food') { this.openFoodEdit(rec); return; }
    if (rec.type === 'note') { this.openNoteEdit(rec); return; }
    // 护理 / 补剂是打卡项，得去对应的打卡面板改
    this.toast(rec.type === 'supp' ? '补剂打卡请在「补剂」入口修改' : '护理打卡请在「护理」入口修改');
  },

  // 保存：编辑态走 updateRecord，新增态走 addRecord
  async _persistRecord(rec) {
    if (this._editId) {
      var updated = await store.updateRecord(this._editId, rec);
      if (!updated) throw new Error('记录不存在');
      return updated;
    }
    return await store.addRecord(rec);
  },

  /* ============ 护理/补剂打卡 ============ */
  // checks 是「整包」上云的（服务端 kv 整包覆盖），包里带 __tomb 墓碑表，
  // 记着别的设备删过哪些项。本机一次都没拉过就把默认清单写上去，带的是空墓碑，
  // 会把云端墓碑冲掉 → 别的设备已删除的项复活。
  // 所以这里只负责「拿一份能显示的清单」（本地有就用本地，没有先用默认项顶上），
  // 真正写本地 + 上云交给 _landCheckItems，等首次拉取成功后再做。
  _loadCheckItems(kind) {
    var raw = store.getChecks(kind);
    if (!raw) {
      raw = kind === 'supp'
        ? supp.migrate()
        : CARE_DEFAULT.map(function (x) { return { id: x.id, name: x.name, done: false }; });
    }
    // 补剂统一过一遍 migrate（补 freq / lastDone），页面展示再走 supp.list
    return kind === 'supp' ? supp.migrate(raw) : raw;
  },

  // 首拉闸门：返回 true 表示本机已经成功拉过一次全量，可以安全写 checks。
  // 判据用「已有版本游标」或「成功拉过一次」两个信号，避免只看一个漏判。
  async _checksFirstPullDone() {
    if (this._checksPulled) return true;
    var sync = require('../../utils/sync.js');
    var babysync = require('../../utils/babysync.js');
    // 本地模式（未开通云同步）：没有云端墓碑可冲，照常落地
    if (babysync.enabled && !babysync.enabled()) {
      this._checksPulled = true;
      return true;
    }
    function pulled() {
      return babysync.getVer() > 0 ||
        (parseInt(wx.getStorageSync('bbg_lastPullAt'), 10) || 0) > 0;
    }
    if (pulled()) { this._checksPulled = true; return true; }
    try {
      await sync.maybePull();
    } catch (e) {
      console.warn('[log] 打卡清单等待首次拉取失败：' + ((e && e.message) || e));
    }
    // 拉成功才会写下游标 / 拉取时间；拉不到就保持未完成，下次打开再试
    if (pulled()) { this._checksPulled = true; return true; }
    return false;
  },

  // 落地清单：首拉没成功就不写本地也不上云（只在页面里显示），下次打开自动补落地
  async _landCheckItems(kind, items) {
    try {
      var ok = await this._checksFirstPullDone();
      if (!ok) return;
      if (kind === 'supp') {
        store.setChecks('supp', supp.migrate(items));
      } else if (!store.getChecks(kind)) {
        store.setChecks(kind, items);
      }
      // 拉取可能带回了别的设备建的项：面板还开着就顺手刷一次，避免停留在默认项上
      var now = store.getChecks(kind);
      if (now && this.data.checkKind === kind) {
        this.setData({ checkItems: kind === 'supp' ? supp.list(supp.migrate(now)) : now });
      }
    } catch (e) {
      console.warn('[log] 打卡清单落地失败：' + ((e && e.message) || e));
    }
  },

  openCheck(kind) {
    var title = kind === 'care' ? '护理' : '补剂';
    this._checkKind = kind;
    var items = this._loadCheckItems(kind);
    this.setData({
      sheetType: 'check', checkTitle: title, checkKind: kind,
      checkItems: kind === 'supp' ? supp.list(items) : items, checkManage: false
    });
    // 落地延后：不阻塞面板打开，也避免未拉取时把空墓碑推上云
    this._landCheckItems(kind, items);
  },

  toggleCheck(e) {
    var idx = e.currentTarget.dataset.idx;
    if (this._checkKind === 'supp') {
      // 一天多次：点一下就是「再吃一次」，不是打勾/取消来回切
      var item = this.data.checkItems[idx];
      if (!item) return;
      var updated = supp.check(this.data.checkItems, item.id, util.todayStr(), Date.now());
      store.setChecks('supp', supp.migrate(updated));
      var decorated = supp.list(updated);
      this.setData({ checkItems: decorated });
      var now = decorated[idx];
      if (!now) return;
      this.toast(now.perDay > 1
        ? ('已打卡 · 今天 ' + now.todayCount + '/' + now.perDay + ' 次')
        : ('已打卡 · ' + now.name));
      return;
    }
    var items = this.data.checkItems;
    items[idx].done = !items[idx].done;
    store.setChecks(this._checkKind, items);
    this.setData({ checkItems: items });
  },

  // 撤回今天最近的一次（一天多次点错了能退回）
  undoCheck(e) {
    var idx = e.currentTarget.dataset.idx;
    if (this._checkKind !== 'supp') return;
    var item = this.data.checkItems[idx];
    if (!item) return;
    if (!item.todayCount) { this.toast('今天还没打卡'); return; }
    var updated = supp.uncheck(this.data.checkItems, item.id, util.todayStr());
    store.setChecks('supp', supp.migrate(updated));
    this.setData({ checkItems: supp.list(updated) });
    this.toast('已撤回一次 · 今天' + (item.todayCount > 1 ? '还剩 ' + (item.todayCount - 1) + ' 次' : '已清零'));
  },

  // 修改每天吃几次（一天多次的补剂）
  onPerDayChange(e) {
    var idx = e.currentTarget.dataset.idx;
    var optIdx = parseInt(e.detail.value, 10) || 0;
    var item = this.data.checkItems[idx];
    if (!item) return;
    var n = supp.PER_DAY_OPTIONS[optIdx] || 1;
    var updated = supp.setPerDay(this.data.checkItems, item.id, n);
    store.setChecks('supp', supp.migrate(updated));
    this.setData({ checkItems: supp.list(updated) });
    this.toast('已改为每天 ' + n + ' 次');
  },

  // 修改补剂服用间隔
  onFreqChange(e) {
    var idx = e.currentTarget.dataset.idx;
    var optIdx = parseInt(e.detail.value, 10) || 0;
    var item = this.data.checkItems[idx];
    if (!item) return;
    var updated = supp.setFreq(this.data.checkItems, item.id, supp.FREQ_OPTIONS[optIdx].v, item.start);
    store.setChecks('supp', supp.migrate(updated));
    this.setData({ checkItems: supp.list(updated) });
    this.toast('间隔已改为' + supp.FREQ_OPTIONS[optIdx].short + '，从今天起算');
  },

  // 修改补剂开始日期（间隔按这一天起算）
  onStartChange(e) {
    var idx = e.currentTarget.dataset.idx;
    var d = e.detail && e.detail.value;
    var item = this.data.checkItems[idx];
    if (!item || !d) return;
    var updated = supp.setFreq(this.data.checkItems, item.id, item.freq, d);
    store.setChecks('supp', supp.migrate(updated));
    this.setData({ checkItems: supp.list(updated) });
    this.toast('开始日期已改为 ' + d);
  },

  toggleManage() {
    this.setData({ checkManage: !this.data.checkManage });
  },

  addCheck() {
    var that = this;
    wx.showModal({
      title: '新增' + this.data.checkTitle + '项目',
      editable: true,
      placeholderText: '输入项目名称',
      success: function (res) {
        if (!(res.confirm && res.content && res.content.trim())) return;
        var name = res.content.trim();
        var items;
        if (that._checkKind === 'supp') {
          items = supp.add(that.data.checkItems, name, 1);
          store.setChecks('supp', supp.migrate(items));
          items = supp.list(items);
        } else {
          items = that.data.checkItems.concat([{ id: util.uid(), name: name, done: false }]);
          store.setChecks(that._checkKind, items);
        }
        that.setData({ checkItems: items });
        that.toast('已添加「' + name + '」');
      }
    });
  },

  delCheck(e) {
    var idx = e.currentTarget.dataset.idx;
    var item = this.data.checkItems[idx];
    if (!item) return;
    var that = this;
    wx.showModal({
      title: '删除「' + item.name + '」？',
      content: '删除后这一项的历史打卡不再显示，且无法恢复',
      confirmText: '删除',
      confirmColor: '#C0654F',
      cancelText: '取消',
      success: function (res) {
        if (!res.confirm) return;
        var items;
        if (that._checkKind === 'supp') {
          items = supp.remove(that.data.checkItems, item.id);
          store.setChecks('supp', supp.migrate(items));
          items = supp.list(items);
        } else {
          items = that.data.checkItems.slice();
          items.splice(idx, 1);
          store.setChecks(that._checkKind, items);
        }
        that.setData({ checkItems: items });
        that.toast('已删除「' + item.name + '」');
      }
    });
  },

  /* ============ 辅食 ============ */
  openFood() {
    this.setData({
      sheetType: 'food', saveState: 'idle', editing: false,
      foodName: '', foodReaction: '', foodNote: '',
      foodDate: util.todayStr(), foodTime: this._nowHM()
    });
    this._editId = '';
  },
  openFoodEdit(rec) {
    var name = rec.name || '';
    // 老记录的标题里带「辅食 · 」前缀，回填时去掉
    if (!name && rec.title) name = String(rec.title).replace(/^辅食\s*·\s*/, '');
    this.setData({
      sheetType: 'food', saveState: 'idle', editing: true,
      foodName: name,
      foodReaction: rec.reaction || '',
      foodNote: rec.note || '',
      foodDate: this._dateOf(rec.t), foodTime: util.fmtTime(rec.t)
    });
    this._editId = rec.id;
  },
  onFoodDate(e) { this.setData({ foodDate: e.detail.value }); },
  onFoodTime(e) { this.setData({ foodTime: e.detail.value }); },
  resetFoodTime() { this.setData({ foodDate: util.todayStr(), foodTime: this._nowHM() }); },
  onFoodInput(e) { this.setData({ foodName: e.detail.value }); },
  // 排敏反应：点一下选中，再点一下取消（和便便性状一个手感）
  pickFoodReaction(e) {
    var v = e.currentTarget.dataset.v || '';
    this.setData({ foodReaction: this.data.foodReaction === v ? '' : v });
  },
  onFoodNote(e) { this.setData({ foodNote: e.detail.value }); },
  pickFood(e) {
    var v = e.currentTarget.dataset.v || '';
    var cur = (this.data.foodName || '').trim();
    // 点选常见辅食：已含则忽略，否则追加，用顿号分隔
    var next = cur ? (cur.indexOf(v) >= 0 ? cur : cur + '、' + v) : v;
    this.setData({ foodName: next });
  },
  async saveFood() {
    if (rs.busy(this)) return
    var name = this.data.foodName.trim();
    if (!name) { this.toast('请输入辅食内容'); return; }
    var ts = this._resolveTs(this.data.foodDate, this.data.foodTime);
    var rec = { type: 'food', name: name, t: ts, date: this._dateOf(ts) };
    // 排敏反应 / 备注都是可选项，留空就不写（列表副标题由 mapper 统一拼）
    if (this.data.foodReaction) rec.reaction = this.data.foodReaction;
    if ((this.data.foodNote || '').trim()) rec.note = this.data.foodNote.trim();
    var that = this;
    var editing = !!this._editId;
    this.setData({ saveState: 'loading' });
    try {
      await this._persistRecord(rec);
      this._saveSuccess(editing ? '已更新辅食' : '已记录辅食', function () {
        that.setData({ foodName: '', foodReaction: '', foodNote: '', editing: false });
        that._editId = '';
        that.loadRecent();
      });
    } catch (err) {
      this._saveError();
    }
  },

  // 成功 / 失败提示与首页共用同一套（utils/record-save.js），两页行为不会漂移
  _saveSuccess(msg, next) { rs.success(this, msg, next); },

  _saveError(err) { rs.fail(this, err); },

  closeSheet() {
    this.setData({ sheetType: '', saveState: 'idle', editing: false });
    this._editId = '';
  },

  onShareAppMessage() { return share.msg('log'); },
  onShareTimeline() { return share.timeline('log'); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

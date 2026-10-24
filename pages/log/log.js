var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');

var CARE_DEFAULT = [
  { id: 'c1', name: '抚触', done: false },
  { id: 'c2', name: '洗澡', done: false },
  { id: 'c3', name: '剪指甲', done: false },
  { id: 'c4', name: '肚脐护理', done: false }
];
var SUPP_DEFAULT = [
  { id: 's1', name: '维生素AD', done: false },
  { id: 's2', name: '维生素D3', done: false },
  { id: 's3', name: '益生菌', done: false }
];

Page({
  data: {
    theme: 'spring', dark: false, c: {},
    sproutIcon: '', trashIcon: '', checkIcon: '',
    flowers: [], recent: [],
    sheetType: '',
    checkTitle: '', checkKind: '', checkItems: [], checkManage: false,
    foodName: '',
    feedKinds: [
      { kind: 'breast', name: '母乳亲喂' },
      { kind: 'bottle', name: '母乳瓶喂' },
      { kind: 'formula', name: '配方奶' },
      { kind: 'pump', name: '吸奶' }
    ],
    feedKind: 'breast',
    feedDurL: '', feedDurR: '', feedAmount: '',
    feedPumpDur: '', feedPumpAmount: '',
    feedTime: '', feedNote: '', amountQuick: [60, 90, 120, 150],
    sleepDur: '', sleepTime: '', sleepNote: '',
    diaperPee: true, diaperPoop: false, diaperTime: '', diaperNote: '',
    undoShow: false, undoMsg: '',
    toastShow: false, toastMsg: ''
  },

  onLoad() {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    this.loadRecent();
  },

  onShow() {
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    this.loadRecent();
  },

  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c,
      sproutIcon: icons.icon('sprout', '#ffffff'),
      trashIcon: icons.icon('trash', '#AAB39F'),
      checkIcon: icons.icon('check', '#ffffff')
    });
    this._buildFlowers();
  },

  _buildFlowers() {
    var c = this.data.c;
    var flowers = [
      { name: '喂奶', stat: '亲喂 · 瓶喂', sheet: 'feed', cls: 'leaf', ico: icons.icon('feed', c.leafD) },
      { name: '睡眠', stat: '开始 · 结束', sheet: 'sleep', cls: 'sky', ico: icons.icon('sleep', c.skyD) },
      { name: '尿布', stat: '尿 · 便', sheet: 'diaper', cls: 'blossom', ico: icons.icon('diaper', c.blossomD) },
      { name: '护理', stat: '抚触 · 洗澡', sheet: 'care', cls: 'clay', ico: icons.icon('care', c.clayD) },
      { name: '补剂', stat: 'AD · D3', sheet: 'supp', cls: 'sun', ico: icons.icon('supp', c.sun2) },
      { name: '辅食', stat: '米粉 · 果泥', sheet: 'food', cls: 'blossom', ico: icons.icon('food', c.blossomD) }
    ];
    this.setData({ flowers: flowers });
  },

  onFlower(e) {
    var sheet = e.currentTarget.dataset.sheet;
    if (sheet === 'feed') { this.openFeed(); return; }
    if (sheet === 'sleep') { this.openSleep(); return; }
    if (sheet === 'diaper') { this.openDiaper(); return; }
    if (sheet === 'care' || sheet === 'supp') {
      this.openCheck(sheet);
    } else if (sheet === 'food') {
      this.setData({ sheetType: 'food' });
    }
  },

  /* ============ 喂奶完整录入（对齐 H5 / 今天页） ============ */
  openFeed() {
    var d = new Date();
    this.setData({
      sheetType: 'feed',
      feedKind: 'breast',
      feedTime: util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes()),
      feedNote: '',
      feedDurL: '', feedDurR: '', feedAmount: '',
      feedPumpDur: '', feedPumpAmount: ''
    });
  },
  chooseFeedKind(e) { this.setData({ feedKind: e.currentTarget.dataset.kind }); },
  onFeedDurL(e) { this.setData({ feedDurL: e.detail.value }); },
  onFeedDurR(e) { this.setData({ feedDurR: e.detail.value }); },
  onFeedAmount(e) { this.setData({ feedAmount: e.detail.value }); },
  setFeedAmount(e) { this.setData({ feedAmount: String(e.currentTarget.dataset.v) }); },
  onFeedPumpDur(e) { this.setData({ feedPumpDur: e.detail.value }); },
  onFeedPumpAmount(e) { this.setData({ feedPumpAmount: e.detail.value }); },
  onFeedTime(e) { this.setData({ feedTime: e.detail.value }); },
  onFeedNote(e) { this.setData({ feedNote: e.detail.value }); },
  _nowHM() {
    var d = new Date();
    return util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes());
  },
  resetFeedTime() { this.setData({ feedTime: this._nowHM() }); },
  _resolveTs(hm) {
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
  _dateOf(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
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
    }
    if (this.data.feedNote) rec.note = this.data.feedNote.trim();
    var ts = this._resolveTs(this.data.feedTime);
    rec.t = ts;
    rec.date = this._dateOf(ts);
    await store.addRecord(rec);
    store.setLastFeedAt(ts);
    this.setData({ sheetType: '' });
    this.loadRecent();
    this.toast('已记录喂奶');
  },

  /* ============ 睡眠完整录入 ============ */
  openSleep() {
    var d = new Date();
    this.setData({
      sheetType: 'sleep',
      sleepDur: '', sleepNote: '',
      sleepTime: util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes())
    });
  },
  onSleepDurInput(e) { this.setData({ sleepDur: e.detail.value }); },
  onSleepTime(e) { this.setData({ sleepTime: e.detail.value }); },
  onSleepNote(e) { this.setData({ sleepNote: e.detail.value }); },
  resetSleepTime() { this.setData({ sleepTime: this._nowHM() }); },
  async saveSleep() {
    var v = parseInt(this.data.sleepDur, 10);
    if (!isFinite(v) || v <= 0) { this.toast('请输入睡眠时长（分钟）'); return; }
    var ts = this._resolveTs(this.data.sleepTime);
    var rec = { type: 'sleep', dur: v, t: ts, date: this._dateOf(ts) };
    if (this.data.sleepNote) rec.note = this.data.sleepNote.trim();
    await store.addRecord(rec);
    this.setData({ sheetType: '' });
    this.loadRecent();
    this.toast('已记录睡眠');
  },

  /* ============ 尿布完整录入 ============ */
  openDiaper() {
    var d = new Date();
    this.setData({
      sheetType: 'diaper', diaperPee: true, diaperPoop: false,
      diaperTime: util.pad2(d.getHours()) + ':' + util.pad2(d.getMinutes()),
      diaperNote: ''
    });
  },
  toggleDiaperPee() { this.setData({ diaperPee: !this.data.diaperPee }); },
  toggleDiaperPoop() { this.setData({ diaperPoop: !this.data.diaperPoop }); },
  onDiaperTime(e) { this.setData({ diaperTime: e.detail.value }); },
  onDiaperNote(e) { this.setData({ diaperNote: e.detail.value }); },
  resetDiaperTime() { this.setData({ diaperTime: this._nowHM() }); },
  async saveDiaper() {
    if (!this.data.diaperPee && !this.data.diaperPoop) { this.toast('请至少选择一项'); return; }
    var ts = this._resolveTs(this.data.diaperTime);
    var rec = {
      type: 'diaper',
      pee: this.data.diaperPee ? 1 : 0,
      poop: this.data.diaperPoop ? 1 : 0,
      t: ts, date: this._dateOf(ts)
    };
    if (this.data.diaperNote) rec.note = this.data.diaperNote.trim();
    await store.addRecord(rec);
    this.setData({ sheetType: '' });
    this.loadRecent();
    this.toast('已记录尿布');
  },

  /* ============ 记录列表 ============ */
  async loadRecent() {
    var list = await store.listRecords();
    list = list.map(function (r) {
      return { id: r.id, type: r.type, title: r.title, sub: r.sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    this.setData({ recent: list });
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
      store.addRecord(rec);
      this.loadRecent();
      this.toast('已恢复');
    }
  },

  hideUndo() { this.setData({ undoShow: false }); },

  /* ============ 护理/补剂打卡 ============ */
  openCheck(kind) {
    var title = kind === 'care' ? '护理' : '补剂';
    var items = store.getChecks(kind);
    if (!items) {
      items = (kind === 'care' ? CARE_DEFAULT : SUPP_DEFAULT).map(function (x) { return { id: x.id, name: x.name, done: false }; });
      store.setChecks(kind, items);
    }
    this._checkKind = kind;
    this.setData({ sheetType: 'check', checkTitle: title, checkKind: kind, checkItems: items, checkManage: false });
  },

  toggleCheck(e) {
    var idx = e.currentTarget.dataset.idx;
    var items = this.data.checkItems;
    items[idx].done = !items[idx].done;
    store.setChecks(this._checkKind, items);
    this.setData({ checkItems: items });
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
        if (res.confirm && res.content && res.content.trim()) {
          var items = that.data.checkItems;
          items.push({ id: util.uid(), name: res.content.trim(), done: false });
          store.setChecks(that._checkKind, items);
          that.setData({ checkItems: items });
        }
      }
    });
  },

  delCheck(e) {
    var idx = e.currentTarget.dataset.idx;
    var items = this.data.checkItems;
    items.splice(idx, 1);
    store.setChecks(this._checkKind, items);
    this.setData({ checkItems: items });
  },

  /* ============ 辅食 ============ */
  onFoodInput(e) { this.setData({ foodName: e.detail.value }); },
  async saveFood() {
    var name = this.data.foodName.trim();
    if (!name) { this.toast('请输入辅食内容'); return; }
    await store.addRecord({ type: 'food', name: name, title: '辅食 · ' + name, sub: '已添加', t: Date.now() });
    this.setData({ sheetType: '', foodName: '' });
    this.loadRecent();
    this.toast('已记录辅食');
  },

  closeSheet() { this.setData({ sheetType: '' }); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

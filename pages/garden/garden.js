var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var dailyInterp = require('../../utils/daily_interpret.js');

Page({
  data: {
    theme: 'spring', dark: false, c: {},
    sproutIcon: '', gardenIcon: '', historyIcon: '', summaryIcon: '', albumIcon: '',
    ageDays: 68, totalRecords: 0,
    sheetType: '',
    history: [], sumFeed: 0, sumSleep: '--', sumDiaper: 0, sumInterp: null,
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
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
    this.loadData();
  },

  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c,
      sproutIcon: icons.icon('sprout', '#ffffff'),
      gardenIcon: icons.icon('history', '#ffffff'),
      historyIcon: icons.icon('history', c.leafD),
      summaryIcon: icons.icon('summary', c.skyD),
      albumIcon: icons.icon('album', c.blossomD)
    });
  },

  async loadData() {
    var baby = store.getBaby();
    var ageDays = util.daysBetween(baby.birth, util.todayStr());
    var list = await store.listRecords();
    this.setData({ ageDays: ageDays || 68, totalRecords: list.length });
  },

  async openHistory() {
    var list = await store.listRecords();
    var history = list.map(function (r) {
      return { id: r.id, type: r.type, title: r.title, sub: r.sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    this.setData({ sheetType: 'history', history: history });
  },

  async openSummary() {
    var baby = store.getBaby();
    var ageDays = util.daysBetween(baby.birth, util.todayStr());
    var list = await store.listRecords();
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime();
    var sumFeed = 0, sumDiaper = 0, sleepMs = 0;
    list.forEach(function (r) {
      if ((r.t || 0) < t0) return; // 只统计今天
      if (r.type === 'feed') sumFeed++;
      else if (r.type === 'diaper') sumDiaper++;
      else if (r.type === 'sleep') sleepMs += (r.dur || 0) * 60000;
    });
    var sumSleep = sleepMs > 0 ? util.nextLabel(sleepMs) : '--';
    var sleepMinutes = Math.round(sleepMs / 60000);
    var interp = dailyInterp.interpret({ ageDays: ageDays, feedCount: sumFeed, sleepMinutes: sleepMinutes, diaperCount: sumDiaper });
    this.setData({ sheetType: 'summary', sumFeed: sumFeed, sumDiaper: sumDiaper, sumSleep: sumSleep, sumInterp: interp });
  },

  goAlbum() { this.toast('成长相册即将上线'); },
  closeSheet() { this.setData({ sheetType: '' }); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

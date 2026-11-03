var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var garden = require('../../utils/garden.js');
var album = require('../../utils/album.js');
var dailyInterp = require('../../utils/daily_interpret.js');

// 未点亮徽章/未记录项图标用的灰色（亮/暗两套，和 --ink-3 对齐）
var LOCK_COLOR = { light: '#AAB39F', dark: '#707A64' };

Page({
  data: {
    theme: store.getTheme(), dark: store.getDark(), pageBg: themeCfg.winBg(store.getDark()), c: {},
    sproutIcon: '', historyIcon: '', summaryIcon: '', reportIcon: '',
    today: util.todayStr(),
    hasBaby: false, ageDays: 0, ageMonths: 0, totalRecords: 0,
    tree: { key: 'seed', name: '种子', title: '等待发芽', pct: 0, tip: '' },
    streak: 0,
    weekBars: [], weekTotal: 0, avgDay: '0',
    dist: [], distTotal: 0,
    anni: null, anniCells: [],
    badges: [], badgeOn: 0,
    firsts: [], firstsPreview: [], firstsDone: 0,
    tasks: [], taskDone: 0,
    album: [], albumCount: 0,
    sheetType: '',
    history: [], sumFeed: 0, sumSleep: '--', sumDiaper: 0, sumInterp: null,
    badgeDetail: null,
    firstEdit: null, firstDate: '',
    report: null,
    toastShow: false, toastMsg: ''
  },

  onLoad(query) {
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
    this.loadData();
    // AI 卡片 handoff：按 query.sheet 打开对应面板
    if (q.sheet) {
      if (q.sheet === 'summary') this.openSummary();
      else if (q.sheet === 'history') this.openHistory();
    }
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

  onPullDownRefresh() {
    var that = this;
    this.loadData().then(function () {
      wx.stopPullDownRefresh();
      that.toast('花园已刷新');
    }).catch(function () {
      wx.stopPullDownRefresh();
    });
  },

  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c, pageBg: themeCfg.winBg(dark),
      sproutIcon: icons.icon('sprout', '#ffffff'),
      historyIcon: icons.icon('history', c.leafD),
      summaryIcon: icons.icon('summary', c.skyD),
      reportIcon: icons.icon('book', c.sun2)
    });
  },

  _toneColor(tone) {
    var c = this.data.c;
    if (tone === 'sky') return c.skyD;
    if (tone === 'blossom') return c.blossomD;
    if (tone === 'sun') return c.sun2;
    if (tone === 'clay') return c.clayD || c.leafD;
    return c.leafD;
  },

  async loadData() {
    var baby = store.getBaby();
    var hasBaby = !!(baby && baby.birth);
    var today = util.todayStr();
    var ageDays = hasBaby ? util.daysBetween(baby.birth, today) : 0;
    var ageMonths = hasBaby ? Math.floor(ageDays / 30.44) : 0;

    var list = [];
    try {
      list = await store.listRecords();
    } catch (e) {
      console.warn('[garden] 读取记录失败', e);
      list = [];
    }
    this._records = list;
    var total = list.length;

    var tree = garden.stageOf(total);
    var week = garden.weekOf(list, 7);
    var dist = garden.distribution(list, 7);
    var streak = garden.streakOf(list);

    var counts = { feed: 0, sleep: 0, diaper: 0, food: 0 };
    list.forEach(function (r) { if (counts[r.type] !== undefined) counts[r.type]++; });

    var growth = store.getGrowth() || {};
    function pts(k) { return (growth[k] && growth[k].pts) ? growth[k].pts.length : 0; }
    var vac = store.getVaccine() || {};
    var motor = store.getMotor() || {};

    var lockColor = this.data.dark ? LOCK_COLOR.dark : LOCK_COLOR.light;
    var that = this;

    var badges = garden.badgeList({
      total: total,
      streak: streak,
      feed: counts.feed,
      sleep: counts.sleep,
      growth: pts('weight') + pts('height') + pts('head'),
      vaccine: Object.keys(vac).length,
      motor: Object.keys(motor).length
    });
    badges.forEach(function (b) {
      b.icon = icons.icon(b.ico, b.on ? that._toneColor(b.tone) : lockColor);
    });
    var badgeOn = badges.filter(function (b) { return b.on; }).length;

    var firsts = garden.firstsList(store.getFirsts());
    firsts.forEach(function (f) {
      f.icon = icons.icon(f.ico, f.done ? that._toneColor('leaf') : lockColor);
    });
    var firstsDone = firsts.filter(function (f) { return f.done; }).length;

    var taskTexts = garden.tasksFor(ageMonths, today);
    var allTasks = store.getTasks() || {};
    var doneToday = allTasks[today] || [];
    var tasks = taskTexts.map(function (t) { return { t: t, done: doneToday.indexOf(t) >= 0 }; });
    var taskDone = tasks.filter(function (x) { return x.done; }).length;

    var anni = hasBaby ? garden.anniversaries(baby.birth, today) : null;
    var pics = [];
    try { pics = album.list(); } catch (e) { pics = []; }

    this.setData({
      today: today,
      hasBaby: hasBaby, ageDays: ageDays, ageMonths: ageMonths, totalRecords: total,
      tree: tree, streak: streak,
      weekBars: week.bars, weekTotal: week.total,
      avgDay: week.total ? (week.total / 7).toFixed(1) : '0',
      dist: dist.list, distTotal: dist.total,
      badges: badges, badgeOn: badgeOn,
      firsts: firsts, firstsPreview: garden.firstsPreview(firsts, 4), firstsDone: firstsDone,
      tasks: tasks, taskDone: taskDone,
      anni: anni, anniCells: anni ? [anni.days, anni.hundred, anni.birthday] : [],
      album: pics.slice(0, 9), albumCount: pics.length
    });
  },

  /* ============ 每日亲子时光 ============ */
  toggleTask(e) {
    var text = e.currentTarget.dataset.t;
    if (!text) return;
    var today = util.todayStr();
    var all = store.getTasks() || {};
    var done = (all[today] || []).slice();
    var idx = done.indexOf(text);
    if (idx >= 0) {
      done.splice(idx, 1);
      this.toast('已取消打卡');
    } else {
      done.push(text);
      this.toast('打卡成功 · 今天也一起玩啦');
    }
    all[today] = done;
    // 只保留最近 60 天，避免存储无限增长
    var keys = Object.keys(all).sort();
    while (keys.length > 60) delete all[keys.shift()];
    store.setTasks(all);

    var tasks = this.data.tasks.map(function (x) {
      return { t: x.t, done: done.indexOf(x.t) >= 0 };
    });
    this.setData({ tasks: tasks, taskDone: tasks.filter(function (x) { return x.done; }).length });
  },

  /* ============ 徽章 ============ */
  openBadge(e) {
    var key = e.currentTarget.dataset.k;
    var hit = null;
    this.data.badges.forEach(function (b) { if (b.key === key) hit = b; });
    if (!hit) return;
    this.setData({ sheetType: 'badge', badgeDetail: hit });
  },

  /* ============ 第一次 ============ */
  openFirsts() {
    this.setData({ sheetType: 'firsts' });
  },

  pickFirst(e) {
    var key = e.currentTarget.dataset.k;
    var hit = null;
    this.data.firsts.forEach(function (f) { if (f.key === key) hit = f; });
    if (!hit) return;
    this.setData({
      sheetType: 'first',
      firstEdit: hit,
      firstDate: hit.date || util.todayStr()
    });
  },

  onFirstDate(e) {
    this.setData({ firstDate: e.detail.value });
  },

  saveFirst() {
    var edit = this.data.firstEdit;
    if (!edit) return;
    if (!this.data.firstDate) { this.toast('先选一个日期吧'); return; }
    var map = store.getFirsts() || {};
    map[edit.key] = this.data.firstDate;
    store.setFirsts(map);
    this.setData({ sheetType: 'firsts' });
    this.toast('已记下这一天');
    this.loadData();
  },

  clearFirst() {
    var edit = this.data.firstEdit;
    if (!edit) return;
    var map = store.getFirsts() || {};
    delete map[edit.key];
    store.setFirsts(map);
    this.setData({ sheetType: 'firsts' });
    this.toast('已清除');
    this.loadData();
  },

  /* ============ 成长相册 ============ */
  addPhoto() {
    var that = this;
    if (that._picking) return;
    var left = album.MAX_PHOTOS - that.data.albumCount;
    if (left <= 0) { that.toast('相册已满，先删掉几张吧'); return; }
    that._picking = true;
    function done() { that._picking = false; }
    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: Math.min(9, left),
        mediaType: ['image'],
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: function (res) {
          that._savePhotos((res.tempFiles || []).map(function (f) { return f.tempFilePath; }));
        },
        fail: done
      });
    } else {
      wx.chooseImage({
        count: Math.min(9, left),
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: function (res) {
          that._savePhotos(res.tempFilePaths || []);
        },
        fail: done
      });
    }
  },

  _savePhotos(paths) {
    var ok = 0;
    var err = '';
    var that = this;
    (paths || []).forEach(function (p) {
      try { album.add(p); ok++; } catch (e) { err = (e && e.message) || '保存失败'; }
    });
    that._picking = false;
    if (ok) {
      that.toast('已加入相册 ' + ok + ' 张');
      that.loadAlbum();
    } else {
      that.toast(err || '没有选中照片');
    }
  },

  loadAlbum() {
    var pics = [];
    try { pics = album.list(); } catch (e) { pics = []; }
    this.setData({ album: pics.slice(0, 9), albumCount: pics.length });
  },

  viewPhoto(e) {
    var id = e.currentTarget.dataset.id;
    var pics = this.data.album;
    var urls = pics.map(function (p) { return p.path; });
    var cur = '';
    pics.forEach(function (p) { if (p.id === id) cur = p.path; });
    if (!cur) return;
    wx.previewImage({
      current: cur,
      urls: urls,
      fail: function () { wx.showToast({ title: '预览失败', icon: 'none' }); }
    });
  },

  delPhoto(e) {
    var id = e.currentTarget.dataset.id;
    var that = this;
    wx.showModal({
      title: '删除照片',
      content: '只删除本机这张照片，确定吗？',
      confirmText: '删除',
      confirmColor: '#c0654f',
      success: function (res) {
        if (!res.confirm) return;
        album.remove(id);
        that.loadAlbum();
        that.toast('已删除');
      }
    });
  },

  /* ============ 历史记录 / 每日小结 / 月报 ============ */
  async openHistory() {
    var list = this._records || (await store.listRecords());
    var history = list.map(function (r) {
      return { id: r.id, type: r.type, title: r.title, sub: r.sub, t: util.fmtTime(r.t), g: util.relTime(r.t) };
    });
    this.setData({ sheetType: 'history', history: history });
  },

  async openSummary() {
    var baby = store.getBaby();
    var ageDays = (baby && baby.birth) ? util.daysBetween(baby.birth, util.todayStr()) : 0;
    var list = this._records || (await store.listRecords());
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

  openReport() {
    var report = garden.reportOf(this._records || [], 30, {
      streak: this.data.streak,
      stageName: this.data.tree.name
    });
    this.setData({ sheetType: 'report', report: report });
  },

  closeSheet() { this.setData({ sheetType: '' }); },
  noop() {},

  goMe() { wx.switchTab({ url: '/pages/me/me' }); },

  onShareAppMessage() {
    var baby = store.getBaby();
    var name = (baby && baby.name) ? (baby.name + '的花园') : '生长花园';
    return {
      title: name + ' · 已记录 ' + this.data.totalRecords + ' 次照顾',
      path: '/pages/garden/garden'
    };
  },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var babysync = require('../../utils/babysync.js');
var sync = require('../../utils/sync.js');
var cloudsync = require('../../utils/cloudsync.js');
var util = require('../../utils/util.js');
var pr = require('../../utils/pull-refresh.js');
var share = require('../../utils/share.js');

Page({
  data: {
    theme: store.getTheme(), dark: store.getDark(), pageBg: themeCfg.winBg(store.getDark()), c: {},
    themeMode: store.getThemeMode(), darkSub: '跟随系统', darkTag: '自动',
    darkModes: [
      { k: 'auto', name: '跟随系统', sub: '随手机深色模式自动切换' },
      { k: 'light', name: '浅色', sub: '始终使用浅色配色' },
      { k: 'dark', name: '深色', sub: '始终使用深色配色' }
    ],
    sproutIcon: '', babyIcon: '', themeIcon: '', darkIcon: '', familyIcon: '', backupIcon: '', aboutIcon: '', checkIcon: '',
    baby: {}, themeName: '', cloudText: '', cloudOn: babysync.enabled(), monthAgeText: '',
    // 自绘下拉刷新（状态机在 utils/pull-refresh.js，跟随手势的动画在 utils/pull-refresh.wxs）
    pull: pr.initial(),
    famCode: '', famInput: '',
    themes: [
      { k: 'spring', name: '春日新绿', dot: '#7BA05B' },
      { k: 'summer', name: '夏日晴空', dot: '#4E8FBF' },
      { k: 'autumn', name: '秋日暖阳', dot: '#C98A4B' },
      { k: 'sakura', name: '樱花粉雾', dot: '#E29AA8' },
      { k: 'lavender', name: '薰衣草暮色', dot: '#9B8FD0' }
    ],
    // 宝宝资料编辑
    babyForm: {}, monthAge: '',
    // 数据备份
    backupStats: '',
    sheetType: '',
    toastShow: false, toastMsg: ''
  },

  onLoad() {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
  },

  onShow() {
    themeCfg.syncWindowBg();
    // 从其他页回来，主题/暗色可能已变
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    } else {
      // 家庭/宝宝资料可能在别处变化，刷新一次展示
      this._applyTheme();
    }
    // 从「生长」等页面引导过来：直接打开宝宝资料表单
    try {
      if (wx.getStorageSync('bbg_open_baby') === '1') {
        wx.removeStorageSync('bbg_open_baby');
        this.editBaby();
      }
    } catch (e) {}
    // 准实时同步：宝宝资料/家庭数据可能刚在另一台手机改过，拉到后刷新展示
    var that = this;
    sync.poke().then(function (changed) {
      if (changed) that._applyTheme();
    }).catch(function () {});
  },

  /* ============ 下拉刷新（自绘，5 个页面共用一套状态机） ============ */
  // 状态机在 utils/pull-refresh.js：五态切换、最短展示 700ms、1.5s 合并窗口、
  // 超时兜底、成功/失败都一定收起，都在那里。这里只负责挂载 + 定义「刷新什么」。
  // ⚠️ 「数据备份 → 立即同步」按钮（syncNow）不动，那是另一条手动入口。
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

  // 下拉真正干的事：强制拉一次全量快照，再刷新展示（不受 poke 节流限制）
  _pullWork() {
    var that = this;
    if (!babysync.enabled()) {
      this._applyTheme();    // 本地模式：只重读本机，秒回（③ 的最短展示由状态机兜住）
      return;
    }
    return sync.pullNow(true).then(function () { that._applyTheme(); });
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
    var baby = store.getBaby();
    var mode = store.getThemeMode();
    var MODE_TXT = { auto: ['跟随系统', '自动'], light: ['始终浅色', '浅色'], dark: ['始终深色', '深色'] };
    var modeTxt = MODE_TXT[mode] || MODE_TXT.auto;
    var cloudOk = store.cloudReady();
    var err = store.cloudError();
    var cloudOn = babysync.enabled();
    var cloudText = !cloudOn
      ? '本地模式 · 数据只存本机'
      : (cloudOk
        ? '云端同步中'
        : ('云端未连接' + (err ? '：' + String(err).slice(0, 36) : '（本地保存）')));
    this.setData({
      theme: this._theme, dark: dark, c: c, pageBg: themeCfg.winBg(dark),
      cloudOn: cloudOn,
      themeMode: mode, darkSub: modeTxt[0], darkTag: modeTxt[1],
      baby: baby || {},
      hasBaby: !!baby,
      monthAgeText: baby ? calcMonthAge(baby) : '未录入',
      themeName: themeCfg.THEME_NAMES[this._theme] || '春日新绿',
      cloudText: cloudText,
      famCode: babysync.getFamily(),
      sproutIcon: icons.icon('sprout', '#ffffff'),
      babyIcon: icons.icon('family', '#ffffff'),
      themeIcon: icons.icon('theme', c.leafD),
      darkIcon: icons.icon('theme', c.leafD),
      familyIcon: icons.icon('family', c.leafD),
      backupIcon: icons.icon('backup', c.leafD),
      aboutIcon: icons.icon('about', c.leafD),
      checkIcon: icons.icon('check', '#ffffff')
    });
  },

  openTheme() { this.setData({ sheetType: 'theme' }); },
  openDark() { this.setData({ sheetType: 'dark' }); },
  chooseDarkMode(e) {
    var k = e.currentTarget.dataset.k;
    store.setThemeMode(k);
    this._applyTheme();
    var name = { auto: '跟随系统', light: '浅色', dark: '深色' }[k] || '跟随系统';
    this.toast('深色模式：' + name);
  },
  openAbout() { this.setData({ sheetType: 'about' }); },
  closeSheet() { this.setData({ sheetType: '' }); },

  chooseTheme(e) {
    var k = e.currentTarget.dataset.k;
    this._theme = k;
    store.setTheme(k);
    this._applyTheme();
    this.toast('已切换为 ' + themeCfg.THEME_NAMES[k]);
  },

  /* ============ 宝宝资料编辑 ============ */
  editBaby() {
    var baby = store.getBaby() || {};
    this.setData({
      sheetType: 'baby',
      babyForm: {
        name: baby.name || '',
        birth: baby.birth || '',
        gender: baby.gender || '女',
        birthW: baby.birthW || '',
        birthH: baby.birthH || '',
        gestWeeks: baby.gestWeeks || ''
      },
      monthAge: calcMonthAge(baby)
    });
  },
  onNameInput(e) { this.setData({ 'babyForm.name': e.detail.value }); },
  onBirthWInput(e) { this.setData({ 'babyForm.birthW': e.detail.value }); },
  onBirthHInput(e) { this.setData({ 'babyForm.birthH': e.detail.value }); },
  onGestInput(e) { this.setData({ 'babyForm.gestWeeks': e.detail.value }); },
  onBirthChange(e) { this.setData({ 'babyForm.birth': e.detail.value }); },
  chooseGender(e) { this.setData({ 'babyForm.gender': e.currentTarget.dataset.g }); },
  saveBaby() {
    var f = this.data.babyForm;
    var name = (f.name || '').trim();
    if (!name) { this.toast('请输入宝宝昵称'); return; }
    if (!f.birth) { this.toast('请选择出生日期'); return; }
    var gest = parseInt(f.gestWeeks, 10);
    if (f.gestWeeks && (!isFinite(gest) || gest < 20 || gest > 45)) {
      this.toast('出生孕周填 20–45 之间，如 36'); return;
    }
    var baby = {
      name: name,
      birth: f.birth || '',
      gender: f.gender || '女',
      birthW: f.birthW || '',
      birthH: f.birthH || '',
      gestWeeks: isFinite(gest) ? String(gest) : ''
    };
    store.setBaby(baby);
    try { wx.removeStorageSync('bbg_open_baby'); } catch (e) {}
    this.setData({ sheetType: '' });
    this._applyTheme();
    this.toast('宝宝资料已保存');
  },

  /* ============ 家庭码 ============ */
  openFamily() {
    this.setData({ sheetType: 'family', famCode: babysync.getFamily(), famInput: '' });
  },
  copyFam() {
    var that = this;
    wx.setClipboardData({
      data: this.data.famCode,
      success: function () { that.toast('已复制家庭码'); }
    });
  },
  inputFam(e) { this.setData({ famInput: e.detail.value }); },
  genFam() { this.setData({ famInput: babysync.newFamilyCode() }); },
  switchFam() {
    var that = this;
    var c = babysync.validateFamily(this.data.famInput);
    if (!c) { this.toast('家庭码需为 4-16 位字母或数字'); return; }
    if (c === this.data.famCode) { this.toast('已经是当前家庭码'); return; }
    wx.showModal({
      title: '切换家庭码',
      content: '将切换到 ' + c + '，记录会切到该家庭；不同家庭的宝宝资料、生长、疫苗、打卡互相独立。确定切换吗？',
      confirmText: '切换',
      confirmColor: '#4A6B3A',
      success: function (res) {
        if (!res.confirm) return;
        var applied = babysync.setFamily(c);
        if (!applied) { that.toast('家庭码格式不正确'); return; }
        // 清掉记录缓存与进行中的计时；宝宝资料按家庭隔离，新家庭自然为空
        store.resetFamilyRuntime();
        wx.showLoading({ title: '正在同步…', mask: true });
        cloudsync.ensureFamilyData(c).catch(function () { return { source: 'offline' }; }).then(function (sr) {
          return store.listRecords().then(function (list) { return { sr: sr, list: list }; });
        }).then(function (r) {
          var list = r.list, sr = r.sr;
          wx.hideLoading();
          var cloudOk = store.cloudReady();
          var err = store.cloudError();
          var msg;
          if (!cloudOk) msg = '云端连接失败' + (err ? '：' + String(err).slice(0, 28) : '');
          else if (!list.length) msg = '该家庭暂无可同步记录';
          else if (sr && sr.source === 'legacy') msg = '已从旧服务器导入 ' + list.length + ' 条';
          else msg = '已同步 ' + list.length + ' 条记录';
          wx.showToast({ title: msg, icon: 'none', duration: 1800 });
          that._applyTheme();
          var noBaby = !store.getBaby();
          if (noBaby) {
            // 新家庭：留在「我的」并直接弹出宝宝资料表单
            setTimeout(function () { that.editBaby(); }, 900);
          } else {
            setTimeout(function () { wx.reLaunch({ url: '/pages/home/home' }); }, 1000);
          }
        });
      }
    });
  },

  /* ============ 数据备份 ============ */
  async openBackup() {
    var list = await store.listRecords();
    var counts = {};
    list.forEach(function (r) { counts[r.type] = (counts[r.type] || 0) + 1; });
    var stats = '喂养 ' + (counts.feed || 0) + ' 条 · 睡眠 ' + (counts.sleep || 0) + ' 条 · 尿布 ' + (counts.diaper || 0) + ' 条 · 辅食 ' + (counts.food || 0) + ' 条';
    var err = store.cloudError();
    this.setData({
      sheetType: 'backup', backupStats: stats,
      cloudText: this._cloudLine(),
      cloudDetail: babysync.enabled() ? (err || '') : ''
    });
  },

  // 云端状态一行话：既说「通不通」，也说「还有几条没推上去」
  _cloudLine() {
    if (!babysync.enabled()) return '本地模式 · 数据只存本机，可导出 JSON 备份';
    var st = sync.status();
    if (!store.cloudReady() && st.pending > 0) {
      return st.pending + ' 条待同步（网络恢复后自动补传）';
    }
    if (st.pending > 0) return st.pending + ' 条待同步';
    if (st.ver > 0) return '已同步 · 云端版本 v' + st.ver;
    var err = store.cloudError();
    return '云端未连接' + (err ? '：' + String(err).slice(0, 60) : '（数据已存在本机）');
  },

  // 立即同步：先补推本地队列，再从云端拉一次（换设备/误删后恢复用）
  async syncNow() {
    if (!babysync.enabled()) { this.toast('当前为本地模式，数据只存本机'); return; }
    wx.showLoading({ title: '同步中…', mask: true });
    var pushed = await sync.flush();
    var pulled = await sync.pullNow(true);
    var st = sync.status();
    wx.hideLoading();
    if (!pushed && st.pending > 0) {
      this.setData({ cloudText: this._cloudLine(), cloudDetail: st.lastError || '' });
      this.toast('同步失败，数据已留在本机');
      return;
    }
    await store.listRecords();
    this.setData({ cloudText: this._cloudLine(), cloudDetail: st.lastError || '' });
    this.toast(pulled ? '已与云端对齐' : '本地数据已上传');
  },

  async exportJSON() {
    var list = await store.listRecords();
    var data = {
      schema: 2,
      exportedAt: new Date().toISOString(),
      family: babysync.getFamily(),
      baby: store.getBaby(),
      growth: store.getGrowth(),
      checks: store.getChecks('care') ? { care: store.getChecks('care'), supp: store.getChecks('supp') } : null,
      vaccine: store.getVaccine(),
      vaccinePlan: store.getVaccinePlan(),
      motor: store.getMotor(),
      settings: { feedInterval: store.getFeedInterval(), theme: store.getTheme(), themeMode: store.getThemeMode() },
      pendingOps: sync.pendingCount(),
      records: list
    };
    var that = this;
    wx.setClipboardData({
      data: JSON.stringify(data),
      success: function () { that.toast('备份已复制，可粘贴到备忘录/文件保存'); }
    });
  },
  // 导入备份：从剪贴板读 JSON → 选「合并 / 覆盖」→ 确认后写入本机并推一次云端
  importJSON() {
    var that = this;
    wx.getClipboardData({
      success: function (res) { that._parseImport(res && res.data); },
      fail: function () { that.toast('读取剪贴板失败，请先复制备份内容'); }
    });
  },

  // 校验：不是 JSON / 没有 records 列表 / 里面没有可用记录，都给人话提示
  _parseImport(raw) {
    var text = String(raw || '').trim();
    if (!text) { this.toast('剪贴板是空的，先复制备份内容'); return; }
    var data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || !Array.isArray(data.records)) {
      this.toast('剪贴板里不是本小程序的备份（没找到记录列表）');
      return;
    }
    var recs = data.records.filter(function (r) { return r && r.id && isFinite(Number(r.t)); });
    if (!recs.length) { this.toast('这份备份里没有可导入的记录'); return; }
    this._import = { data: data, records: recs };
    var that = this;
    var fam = data.family ? ('（备份家庭码 ' + data.family + '）') : '';
    wx.showActionSheet({
      itemList: ['合并：保留本机，只补进缺少的', '覆盖：清掉本机记录，只用备份'],
      success: function (res) {
        if (res.tapIndex === 0) that._confirmImport('merge', fam);
        else if (res.tapIndex === 1) that._confirmImport('replace', fam);
      },
      fail: function () {}
    });
  },

  _confirmImport(mode, fam) {
    var imp = this._import;
    if (!imp) return;
    var that = this;
    var n = imp.records.length;
    var merge = mode === 'merge';
    wx.showModal({
      title: merge ? '合并导入' : '覆盖导入',
      content: (merge
        ? '备份里有 ' + n + ' 条记录，将补进本机（本机已有的不动），宝宝资料等缺的才填。'
        : '将清空本机现有记录，替换为备份里的 ' + n + ' 条，宝宝资料、生长、疫苗、打卡一并覆盖。')
        + fam,
      confirmText: '导入',
      confirmColor: '#4A6B3A',
      success: function (res) { if (res.confirm) that._runImport(mode); }
    });
  },

  async _runImport(mode) {
    var imp = this._import;
    if (!imp) return;
    this._import = null;
    wx.showLoading({ title: '导入中…', mask: true });
    try {
      var n = await store.importBackup(imp.data, mode);
      wx.hideLoading();
      this.setData({ sheetType: '' });
      this._applyTheme();
      wx.showToast({ title: '已导入 ' + n + ' 条记录', icon: 'none', duration: 1800 });
      // 换手机场景下云端也得有：导入完立刻补推一次
      if (babysync.enabled()) sync.flush();
    } catch (e) {
      wx.hideLoading();
      console.warn('[me] 导入备份失败', e);
      this.toast('导入失败：' + ((e && e.message) || '备份格式不认识'));
    }
  },

  clearAll() {
    var that = this;
    wx.showModal({
      title: '清空全部记录',
      content: '将删除本家庭码下的全部喂养/睡眠/尿布/辅食记录（宝宝资料、生长曲线、打卡保留），且不可撤销。确定清空吗？',
      confirmText: '清空',
      confirmColor: '#C0654F',
      success: async function (res) {
        if (!res.confirm) return;
        var n = await store.clearAllRecords();
        that.setData({ sheetType: '' });
        that.toast('已清空 ' + n + ' 条记录');
        setTimeout(function () { wx.reLaunch({ url: '/pages/home/home' }); }, 800);
      }
    });
  },

  onShareAppMessage() { return share.msg('me'); },
  onShareTimeline() { return share.timeline('me'); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

function calcMonthAge(baby) {
  if (!baby || !baby.birth) return '--';
  var today = util.todayStr();
  var d = util.daysBetween(baby.birth, today);
  if (isNaN(d) || d < 0) return '--';
  // 按日历算整月（月末对齐），不再是 30 天一刀切
  var p = util.monthAgeParts(baby.birth, today);
  if (p.months < 0) return '--';
  // 不满 1 个月：直接报天数，出生当天算第 1 天（与首页「第 N 天」同一口径）
  if (p.months === 0) return '0个月' + (d + 1) + '天';
  return p.months + '个月' + (p.days ? p.days + '天' : '');
}

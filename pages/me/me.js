var store = require('../../utils/store.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var babysync = require('../../utils/babysync.js');
var util = require('../../utils/util.js');

Page({
  data: {
    theme: 'spring', dark: false, c: {},
    sproutIcon: '', babyIcon: '', themeIcon: '', darkIcon: '', familyIcon: '', backupIcon: '', aboutIcon: '', checkIcon: '',
    baby: {}, themeName: '', cloudText: '',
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
    // 从其他页回来，主题/暗色可能已变
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
    }
  },

  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c,
      baby: store.getBaby(),
      themeName: themeCfg.THEME_NAMES[this._theme] || '春日新绿',
      cloudText: store.cloudReady() ? '云端同步中' : '云端未连接（本地保存）',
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
  openAbout() { this.setData({ sheetType: 'about' }); },
  closeSheet() { this.setData({ sheetType: '' }); },

  chooseTheme(e) {
    var k = e.currentTarget.dataset.k;
    this._theme = k;
    store.setTheme(k);
    this._applyTheme();
    this.toast('已切换为 ' + themeCfg.THEME_NAMES[k]);
  },

  toggleDark() {
    store.setDark(!store.getDark());
    this._applyTheme();
  },

  /* ============ 宝宝资料编辑 ============ */
  editBaby() {
    var baby = store.getBaby();
    this.setData({
      sheetType: 'baby',
      babyForm: {
        name: baby.name || '',
        birth: baby.birth || '',
        gender: baby.gender || '女',
        birthW: baby.birthW || '',
        birthH: baby.birthH || ''
      },
      monthAge: calcMonthAge(baby)
    });
  },
  onNameInput(e) { this.setData({ 'babyForm.name': e.detail.value }); },
  onBirthWInput(e) { this.setData({ 'babyForm.birthW': e.detail.value }); },
  onBirthHInput(e) { this.setData({ 'babyForm.birthH': e.detail.value }); },
  onBirthChange(e) { this.setData({ 'babyForm.birth': e.detail.value }); },
  chooseGender(e) { this.setData({ 'babyForm.gender': e.currentTarget.dataset.g }); },
  saveBaby() {
    var f = this.data.babyForm;
    var name = (f.name || '').trim();
    if (!name) { this.toast('请输入宝宝昵称'); return; }
    var baby = {
      name: name,
      birth: f.birth || '',
      gender: f.gender || '女',
      birthW: f.birthW || '',
      birthH: f.birthH || ''
    };
    store.setBaby(baby);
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
      content: '将切换到 ' + c + '，本机的记录列表会随之切换为新家庭的数据。确定切换吗？',
      confirmText: '切换',
      confirmColor: '#4A6B3A',
      success: function (res) {
        if (!res.confirm) return;
        var applied = babysync.setFamily(c);
        if (!applied) { that.toast('家庭码格式不正确'); return; }
        store.clearRecords();
        wx.showToast({ title: '已切换', icon: 'success' });
        setTimeout(function () { wx.reLaunch({ url: '/pages/home/home' }); }, 600);
      }
    });
  },

  /* ============ 数据备份 ============ */
  async openBackup() {
    var list = await store.listRecords();
    var counts = {};
    list.forEach(function (r) { counts[r.type] = (counts[r.type] || 0) + 1; });
    var stats = '喂养 ' + (counts.feed || 0) + ' 条 · 睡眠 ' + (counts.sleep || 0) + ' 条 · 尿布 ' + (counts.diaper || 0) + ' 条 · 辅食 ' + (counts.food || 0) + ' 条';
    this.setData({ sheetType: 'backup', backupStats: stats });
  },
  async exportJSON() {
    var list = await store.listRecords();
    var data = {
      exportedAt: new Date().toISOString(),
      family: babysync.getFamily(),
      baby: store.getBaby(),
      growth: store.getGrowth(),
      checks: store.getChecks('care') ? { care: store.getChecks('care'), supp: store.getChecks('supp') } : null,
      vaccine: store.getVaccine(),
      motor: store.getMotor(),
      records: list
    };
    var that = this;
    wx.setClipboardData({
      data: JSON.stringify(data),
      success: function () { that.toast('备份已复制，可粘贴到备忘录/文件保存'); }
    });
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

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

function calcMonthAge(baby) {
  if (!baby || !baby.birth) return '--';
  var d = util.daysBetween(baby.birth, util.todayStr());
  if (isNaN(d) || d < 0) return '--';
  return Math.floor(d / 30) + '个月' + (d % 30) + '天';
}

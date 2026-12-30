// 生长花园 · 宝宝喂养台 小程序入口
App({
  globalData: {
    theme: 'spring',      // 当前主题 key
    dark: false,          // 实际明暗由 store.getDark() 计算
    feedInterval: 3,      // 喂奶间隔（小时）
    // 宝宝资料不随代码包内置（真实姓名/生日不能分发），留空模板；
    // 为空时首页/onShow 会引导去「我的」页填写（见 _checkBabyProfile）
    baby: { name: '', birth: '', gender: '', birthW: '', birthH: '' }
  },

  onLaunch() {
    // 读本地主题偏好。明暗模式三档：跟随系统 / 浅色 / 深色（见 utils/store.js）。
    const theme = wx.getStorageSync('bbg_theme') || 'spring';
    this.globalData.theme = theme;
    // 「跟随系统」档下，系统明暗变化时让当前页立即重算主题；手动档由 store.getDark 固定，不受影响
    if (typeof wx.onThemeChange === 'function') {
      wx.onThemeChange(function () {
        var pages = getCurrentPages();
        var cur = pages[pages.length - 1];
        if (cur && typeof cur._applyTheme === 'function') cur._applyTheme();
      });
    }
    // 记录读写走 utils/babysync.js：默认微信云开发（云函数 sync），域名备案后可切回自建服务器
    try {
      var syncCfg = require('./utils/config.js');
      if (syncCfg.SYNC_MODE === 'cloud' && wx.cloud) {
        wx.cloud.init({ env: syncCfg.CLOUD_ENV, traceUser: true });
      }
    } catch (e) { /* 云开发不可用时降级为本地 */ }
    // 尽早把窗口背景同步成当前明暗。手动切深浅时若等到
    // 页面 onLoad 才同步，冷启动第一帧会和页面底色不一致（闪一下）。
    // 注意这里只设窗口背景、不设 tabBar：启动瞬间 tabBar 还没创建，设了也是空写，
    // 而且会占用 applyChrome 的短路标记，导致页面 onLoad 那次真正该设的图标被跳过。
    try {
      var store = require('./utils/store.js');
      var themeCfg = require('./utils/theme.js');
      store.init();
      themeCfg.setWindowBg(store.getDark());
    } catch (e) { /* 取不到就不设置，交由页面兜底 */ }
  },

  onShow() {
    // 启动时保持微信选中的入口。switchTab 是可见导航，不能用作后台预热。
    // 从后台切回前台：先轻量问一句云端有没有新变化（有才拉全量）。
    // 冷启动那一次交给页面 onShow + store.init，这里只管「切回来」的场景；
    // 页面随后自己的 poke 会与这一次的请求合并，不会多打一次网络。
    if (this._firstShow) {
      try { require('./utils/sync.js').poke(); } catch (e) { console.warn('[app] 实时同步探测失败', e); }
    }
    this._firstShow = true;
    // 冷启动/切回前台都检查一次「今天该打疫苗」，同一天只会弹一次（日期戳存在家庭维度）
    // 延后到首屏渲染之后，避免和首页首帧抢主线程
    var that = this;
    if (this._vacTimer) clearTimeout(this._vacTimer);
    this._vacTimer = setTimeout(function () { that._checkVaccineDue(); }, 2500);
    // 宝宝资料为空时明确引导去「我的」页填写（不静默）；一次启动只提示一次
    if (!this._babyPrompted) {
      this._babyPrompted = true;
      if (this._babyTimer) clearTimeout(this._babyTimer);
      this._babyTimer = setTimeout(function () { that._checkBabyProfile(); }, 1200);
    }
  },

  _checkBabyProfile() {
    try {
      var store = require('./utils/store.js');
      store.init();
      if (store.hasBaby()) return;
      wx.showModal({
        title: '先填一下宝宝资料',
        content: '生长曲线、疫苗提醒都按宝宝的生日来算。去「我的」页填写小名和生日吧。',
        confirmText: '去填写',
        cancelText: '稍后',
        success: function (res) {
          if (res.confirm) wx.switchTab({ url: '/pages/me/me' });
        }
      });
    } catch (e) {
      console.warn('[app] 宝宝资料检查失败', e);
    }
  },

  _checkVaccineDue() {
    try {
      var store = require('./utils/store.js');
      var vaccine = require('./utils/vaccine.js');
      var util = require('./utils/util.js');
      store.init();
      var baby = store.getBaby();
      if (!baby || !baby.birth) return;
      var today = util.todayStr();
      var planData = store.getVaccinePlan() || { scheme: 'free', custom: [], dates: {} };
      var gates = store.getVaccineGate();
      var r = vaccine.reminder({
        birth: baby.birth,
        scheme: planData.scheme || 'free',
        custom: planData.custom,
        dates: planData.dates,
        doneMap: vaccine.migrateDone(store.getVaccine()),
        today: today,
        dueFired: store.getVaccineRemind() === today,
        gatesFired: gates
      });
      if (!r) return;
      // 当天到期的按天去重；入园倒计时的节点各只弹一次
      if (r.kind === 'due') store.setVaccineRemind(today);
      else { gates[r.gateId] = today; store.setVaccineGate(gates); }
      wx.showModal({
        title: r.title,
        content: r.content,
        confirmText: r.confirmText,
        cancelText: '知道了',
        success: function (res) {
          if (!res.confirm) return;
          if (r.kind === 'gate') { try { wx.setStorageSync('bbg_open_vaccine', '1'); } catch (e) {} }
          wx.switchTab({ url: '/pages/grow/grow' });
        }
      });
    } catch (e) {
      console.warn('[app] 疫苗提醒检查失败', e);
    }
  }
});

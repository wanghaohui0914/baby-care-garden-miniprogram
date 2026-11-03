// 生长花园 · 宝宝喂养台 小程序入口
App({
  globalData: {
    theme: 'spring',      // 当前主题 key
    dark: false,          // 暗色模式（darkmode:true 下跟随系统，由 theme.json + WXSS 媒体查询处理）
    feedInterval: 3,      // 喂奶间隔（小时）
    // 宝宝资料不随代码包内置（真实姓名/生日不能分发），留空模板；
    // 为空时首页/onShow 会引导去「我的」页填写（见 _checkBabyProfile）
    baby: { name: '', birth: '', gender: '', birthW: '', birthH: '' },
    // AI 卡片 handoff 接力数据：pageId -> { path, query, payload }
    agentHandoffs: {}
  },

  onLaunch() {
    // AI 卡片点击"进入小程序"时，平台通过 handoff 把 query/payload 投递到目标页。
    // 注册必须早于 onBeforeAppRoute，故放在 onLaunch 内。
    if (typeof wx.onAgentHandoff === 'function') {
      var app = this;
      wx.onAgentHandoff(function (handoff) {
        if (!handoff || !handoff.pageId) return;
        app.globalData.agentHandoffs[handoff.pageId] = {
          path: handoff.path,
          query: handoff.query,
          payload: handoff.payload
        };
      });
    }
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
  },

  onShow() {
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
      if (store.getVaccineRemind() === today) return;
      var planData = store.getVaccinePlan() || { scheme: 'free', custom: [], dates: {} };
      var sched = vaccine.buildSchedule({
        birth: baby.birth,
        scheme: planData.scheme || 'free',
        custom: planData.custom,
        dates: planData.dates,
        doneMap: vaccine.migrateDone(store.getVaccine()),
        today: today
      });
      var due = vaccine.dueToday(sched, today);
      if (!due.length) return;
      store.setVaccineRemind(today);
      var names = due.map(function (x) { return x.name + ' · ' + x.label; }).join('、');
      wx.showModal({
        title: '今天该打疫苗了',
        content: names + '。记得带上接种证，具体以接种门诊安排为准。',
        confirmText: '去查看',
        cancelText: '知道了',
        success: function (res) {
          if (res.confirm) wx.switchTab({ url: '/pages/grow/grow' });
        }
      });
    } catch (e) {
      console.warn('[app] 疫苗提醒检查失败', e);
    }
  }
});

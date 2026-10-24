// 生长花园 · 宝宝喂养台 小程序入口
App({
  globalData: {
    theme: 'spring',      // 当前主题 key
    dark: false,          // 暗色模式
    feedInterval: 3,      // 喂奶间隔（小时）
    baby: { name: '王苡茉', birth: '2026-08-14', gender: '女', birthW: '3.2', birthH: '51' }
  },

  onLaunch() {
    // 读本地主题偏好
    const theme = wx.getStorageSync('bbg_theme') || 'spring';
    const dark = wx.getStorageSync('bbg_dark') === '1';
    this.globalData.theme = theme;
    this.globalData.dark = dark;
    // 记录读写走 babysync（utils/store.js 直连阿里云 /api/sync2/*），无需登录，家庭码即房间号
  }
});

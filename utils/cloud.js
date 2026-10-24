// 云服务客户端统一入口（小程序版）
// 依赖：@tencent-ai/workbuddy-cloud-sdk/miniprogram + 诊断适配器
var cloud = null;

function getCloud() {
  if (cloud) return cloud;
  try {
    var sdk = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
    var diag = require('./workbuddy-cloud-diagnostics');
    cloud = sdk.createMiniProgramWorkBuddyCloud({
      endpoint: 'https://mp-api.app.workbuddy.host',
      publishableKey: 'wbpk_j8pMj4M7LoWZpJvq3kY3M9_uU4sjfCXQ7beCpCsaJ99q99TBGeqPlvb',
      wx: diag.createDiagnosticWx(wx),
    });
  } catch (e) {
    console.warn('[WorkBuddy Cloud] init failed', e);
    cloud = null;
  }
  return cloud;
}

// 静默微信登录：wx.login 换 code → signInWithWechat 建 session
function ensureLogin() {
  return new Promise(function (resolve) {
    var c = getCloud();
    if (!c) { resolve(false); return; }
    // 已有 session 直接返回
    c.auth.getSession().then(function (res) {
      if (!res.error && res.data) { resolve(true); return; }
      wx.login({
        success: function (r) {
          var appid = '';
          try { appid = wx.getAccountInfoSync().miniProgram.appId; } catch (e) {}
          c.auth.signInWithWechat(r.code, appid).then(function (r2) {
            if (r2.error) { console.warn('[WorkBuddy Cloud] login failed', r2.error.message); resolve(false); }
            else { resolve(true); }
          });
        },
        fail: function (e) {
          console.warn('[WorkBuddy Cloud] wx.login failed', e.errMsg);
          resolve(false);
        },
      });
    });
  });
}

module.exports = {
  getCloud: getCloud,
  ensureLogin: ensureLogin,
};

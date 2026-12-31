// 旧的分享路径和小程序外部入口仍可直接打开任一标签。
var tabs = [
  { key: 'home', text: '今天' },
  { key: 'log', text: '记录' },
  { key: 'grow', text: '生长' },
  { key: 'garden', text: '花园' },
  { key: 'me', text: '我的' }
];

function hasTab(key) {
  return tabs.some(function (tab) { return tab.key === key; });
}

function go(key) {
  if (!hasTab(key)) return;
  var stack = getCurrentPages();
  var page = stack[stack.length - 1];
  if (page && page.showTab) {
    page.showTab(key);
  } else {
    // 例如从独立的意见反馈页进入，没有可复用的标签容器。
    wx.reLaunch({ url: '/pages/' + key + '/' + key });
  }
}

module.exports = { tabs: tabs, hasTab: hasTab, go: go };

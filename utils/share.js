// 分享文案统一维护。
// 定位：面向「没用过的新用户」拉新——对方点开就是自己的空白花园，首次启动自动生成
// 独立家庭码（见 utils/babysync.js 的 _loadFamily），不需要任何邀请码即可开始记录。
// 所以文案不写「加入我的家庭」，只讲这个工具能帮他做什么。
// 各页面只调 share.msg(key) / share.timeline(key)，避免 5 份文案各自漂移。

var TITLES = {
  home: '喂养睡眠尿布，一屏记清楚',
  log: '3 秒记一次喂奶，家人手机同步看',
  grow: '宝宝身高体重，自动画生长曲线',
  garden: '宝宝发烧吐奶，先查一下怎么办',
  me: '我在用生长花园记录宝宝每一天'
};

// 落地页：除知识库外统一落在「今天」页，新用户第一眼能看到产品的样子；
// 「我的」是纯设置页，不往那儿落。
var PATHS = {
  home: '/pages/home/home',
  log: '/pages/home/home',
  grow: '/pages/home/home',
  garden: '/pages/garden/garden',
  me: '/pages/home/home'
};

var FALLBACK_TITLE = '生长花园 · 宝宝喂养记录';
var FALLBACK_PATH = '/pages/home/home';

function titleOf(key) { return TITLES[key] || FALLBACK_TITLE; }

// 转发给好友 / 群：可带 path 与自定义封面图
function msg(key) {
  return {
    title: titleOf(key),
    path: PATHS[key] || FALLBACK_PATH
  };
}

// 分享到朋友圈：单页模式只认 title/query，path 会被忽略，这里不返回
function timeline(key) {
  return {
    title: titleOf(key),
    query: 'from=timeline'
  };
}

module.exports = {
  title: titleOf,
  msg: msg,
  timeline: timeline
};

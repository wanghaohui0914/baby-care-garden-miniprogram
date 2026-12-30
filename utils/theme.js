// 画布、SVG 和原生导航使用与 app.wxss 一致的主题色。
var ACCENTS = {
  spring:   { leaf:'#7BA05B', leafD:'#4A6B3A', night:'#B7D49B', sky:'#A9CFE3', skyD:'#5E8BA6', blossom:'#EFC2CC', blossomD:'#CF8493', clay:'#D8A477', clayD:'#B9805A', sun:'#F2C14E', sun2:'#A8760F' },
  summer:   { leaf:'#4E8FBF', leafD:'#2E5F83', night:'#A6CDEB', sky:'#8FCFE8', skyD:'#3E7A9E', blossom:'#EFB7C4', blossomD:'#C97A8D', clay:'#D8A477', clayD:'#B9805A', sun:'#F7C948', sun2:'#A87509' },
  autumn:   { leaf:'#C98A4B', leafD:'#8F5E2E', night:'#E7B981', sky:'#C9A96A', skyD:'#8F7A45', blossom:'#D89B7A', blossomD:'#B0775A', clay:'#B9805A', clayD:'#8F5E2E', sun:'#E8A13A', sun2:'#A66A0E' },
  sakura:   { leaf:'#E29AA8', leafD:'#B06777', night:'#F3B7C3', sky:'#D9B8CE', skyD:'#A87A99', blossom:'#F0B8C6', blossomD:'#C97A90', clay:'#DE9E9E', clayD:'#B87878', sun:'#F3C4A0', sun2:'#A9692F' },
  lavender: { leaf:'#9B8FD0', leafD:'#6A5FA0', night:'#C4B9EC', sky:'#A9B8D8', skyD:'#6E7FA8', blossom:'#C9A8D8', blossomD:'#9A76B0', clay:'#B89AC0', clayD:'#8F6FA0', sun:'#E8C77A', sun2:'#98711C' }
};
var LIGHT = {
  line:'#E6E0CE', card2:'#F8F4E8', ink3:'#8B9782', ink:'#3C4A3A', warn:'#B4553F'
};
var DARK = {
  skyD:'#9CC6DB', blossomD:'#E0A3B2', clayD:'#DBA87F', sun2:'#E7BE5E',
  line:'#36412E', card2:'#293425', ink3:'#8E9A84', ink:'#EAE6D6', warn:'#FF9E86'
};

function canvasColors(theme, dark) {
  var a = ACCENTS[theme] || ACCENTS.spring;
  return Object.assign({}, a, dark ? DARK : LIGHT, { leafD: dark ? a.night : a.leafD });
}

// 主题显示名
var THEME_NAMES = { spring:'春日新绿', summer:'夏日晴空', autumn:'秋日暖阳', sakura:'樱花粉雾', lavender:'薰衣草暮色' };

// 主题 swatch 圆点色
var THEME_DOTS = {};
Object.keys(ACCENTS).forEach(function (k) { THEME_DOTS[k] = ACCENTS[k].leaf; });

/* ============ 页面"外壳"随明暗模式联动 ============ */
var TAB_ICONS = ['home', 'log', 'grow', 'garden', 'me'];
var WIN_BG = { light: '#F3EFE4', dark: '#171D14' }; // 与 app.wxss --bg 保持一致

// 窗口背景色（亮/暗）：供各页面 data.pageBg 引用
function winBg(dark) { return dark ? WIN_BG.dark : WIN_BG.light; }

// 预先填充顶栏高度，避免首帧从 0 跳到状态栏下方。
function statusBarHeight() {
  try {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    if (typeof win.statusBarHeight === 'number') return win.statusBarHeight;
  } catch (e) {}
  return 20;
}

var _chromeTheme = null;
var _chromeDark = null;

function setWindowBg(dark) {
  if (typeof wx === 'undefined') return;
  if (typeof wx.setNavigationBarColor === 'function') {
    wx.setNavigationBarColor({
      frontColor: dark ? '#ffffff' : '#000000',
      backgroundColor: winBg(dark),
      animation: { duration: 0, timingFunc: 'linear' }
    });
  }
  try {
    wx.setBackgroundColor({
      backgroundColor: winBg(dark),
      backgroundColorTop: winBg(dark),
      backgroundColorBottom: winBg(dark)
    });
  } catch (e) {}
}

// 导航栏和窗口属于单个页面，tabBar 为整个小程序共享。
// 显示缓存页面时不要重复写原生颜色，避免触发导航栏的过渡动画。
function applyChrome(dark, theme, page) {
  if (!page || page._windowDark !== dark) {
    setWindowBg(dark);
    if (page) page._windowDark = dark;
  }
  var modeChanged = _chromeDark !== !!dark;
  if (!modeChanged && _chromeTheme === theme) return;
  _chromeTheme = theme;
  _chromeDark = !!dark;
  var c = canvasColors(theme, dark);
  try {
    wx.setTabBarStyle({
      color: c.ink3,
      selectedColor: c.leafD,
      backgroundColor: dark ? '#232B21' : '#FDFBF3',
      borderStyle: dark ? 'black' : 'white'
    });
  } catch (e) {}
  try {
    var dir = dark ? 'images/tab-dark/' : 'images/tab/';
    // 微信原生 tabBar 使用本地 PNG。默认主题和未选中图标共用原目录。
    var selectedDir = dir + (theme !== 'spring' && THEME_NAMES[theme] ? theme + '/' : '');
    TAB_ICONS.forEach(function (name, i) {
      wx.setTabBarItem({
        index: i,
        iconPath: dir + name + '.png',
        selectedIconPath: selectedDir + name + '_on.png'
      });
    });
  } catch (e) {}
}

module.exports = { canvasColors: canvasColors, THEME_NAMES: THEME_NAMES, THEME_DOTS: THEME_DOTS, applyChrome: applyChrome, setWindowBg: setWindowBg, statusBarHeight: statusBarHeight, winBg: winBg };

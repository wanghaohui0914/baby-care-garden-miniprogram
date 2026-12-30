// 画布、SVG 和原生导航使用与 app.wxss 一致的颜色。
// 固定分类色，切换主题后仍能按颜色分辨睡眠、尿布等记录。
var ACCENTS = {
  spring:   { leaf:'#378467', leafD:'#22694F', night:'#8ED9B6' },
  summer:   { leaf:'#397FB4', leafD:'#255F91', night:'#90C9F7' },
  autumn:   { leaf:'#B16A34', leafD:'#8D4B1E', night:'#F3B880' },
  sakura:   { leaf:'#BE607C', leafD:'#983C5E', night:'#F8ACC5' },
  lavender: { leaf:'#816CBC', leafD:'#644B9F', night:'#CBB7FA' }
};
var LIGHT = {
  sky:'#87BBE7', skyD:'#356B9D', blossom:'#F2ADBF', blossomD:'#AB4865',
  clay:'#DEA083', clayD:'#A45434', sun:'#EDAD44', sun2:'#905B11',
  line:'#DFE8E4', card2:'#F2F6F4', ink3:'#637571', ink:'#1F332E', warn:'#B24438'
};
var DARK = {
  sky:'#75ADDF', skyD:'#A2D2FA', blossom:'#E195AB', blossomD:'#F3A4BB',
  clay:'#D98D70', clayD:'#F5B095', sun:'#EBAC53', sun2:'#F6C77B',
  line:'#384842', card2:'#283731', ink3:'#A1B4AE', ink:'#F0F6F3', warn:'#FFA99A'
};

function canvasColors(theme, dark) {
  var a = ACCENTS[theme] || ACCENTS.spring;
  return Object.assign({}, dark ? DARK : LIGHT, {
    leaf: a.leaf, leafD: dark ? a.night : a.leafD
  });
}

// 主题显示名
var THEME_NAMES = { spring:'春日新绿', summer:'夏日晴空', autumn:'秋日暖阳', sakura:'樱花粉雾', lavender:'薰衣草暮色' };

// 主题 swatch 圆点色
var THEME_DOTS = {};
Object.keys(ACCENTS).forEach(function (k) { THEME_DOTS[k] = ACCENTS[k].leaf; });

/* ============ 页面"外壳"随明暗模式联动 ============ */
var TAB_ICONS = ['home', 'log', 'grow', 'garden', 'me'];
var WIN_BG = { light: '#F5F7F4', dark: '#121C19' }; // 与 app.wxss --bg 保持一致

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
      backgroundColor: dark ? '#1D2A25' : '#FFFFFF',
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

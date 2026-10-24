// 主题色 JS 映射（canvas 绘制用，因为 canvas 不能引用 CSS 变量）
var LIGHT = {
  spring:   { leaf:'#7BA05B', leafD:'#4A6B3A', sky:'#A9CFE3', skyD:'#5E8BA6', blossomD:'#CF8493', sun:'#F2C14E', sun2:'#E8B13A', line:'#E6E0CE', card2:'#F8F4E8' },
  summer:   { leaf:'#4E8FBF', leafD:'#2E5F83', sky:'#8FCFE8', skyD:'#3E7A9E', blossomD:'#C97A8D', sun:'#F7C948', sun2:'#E0A93A', line:'#E6E0CE', card2:'#F8F4E8' },
  autumn:   { leaf:'#C98A4B', leafD:'#8F5E2E', sky:'#C9A96A', skyD:'#8F7A45', blossomD:'#B0775A', sun:'#E8A13A', sun2:'#D08C2A', line:'#E6E0CE', card2:'#F8F4E8' },
  sakura:   { leaf:'#E29AA8', leafD:'#B06777', sky:'#D9B8CE', skyD:'#A87A99', blossomD:'#C97A90', sun:'#F3C4A0', sun2:'#E0A87E', line:'#E6E0CE', card2:'#F8F4E8' },
  lavender: { leaf:'#9B8FD0', leafD:'#6A5FA0', sky:'#A9B8D8', skyD:'#6E7FA8', blossomD:'#9A76B0', sun:'#E8C77A', sun2:'#D0AC5E', line:'#E6E0CE', card2:'#F8F4E8' }
};

var DARK = {
  leaf:'#7BA05B', leafD:'#A9C88C', sky:'#A9CFE3', skyD:'#9CC6DB', blossomD:'#E0A3B2', sun:'#F2C14E', sun2:'#EBC269', line:'#35402D', card2:'#293425'
};

// 返回 canvas 绘制所需颜色
function canvasColors(theme, dark){
  var base = dark ? DARK : (LIGHT[theme] || LIGHT.spring);
  return base;
}

// 主题显示名
var THEME_NAMES = { spring:'春日新绿', summer:'夏日晴空', autumn:'秋日暖阳', sakura:'樱花粉雾', lavender:'薰衣草暮色' };

// 主题 swatch 圆点色
var THEME_DOTS = { spring:'#7BA05B', summer:'#4E8FBF', autumn:'#C98A4B', sakura:'#E29AA8', lavender:'#9B8FD0' };

/* ============ 页面"外壳"随暗色模式联动 ============ */
var TAB_ICONS = ['home', 'log', 'grow', 'garden', 'me'];
var WIN_BG = { light: '#F3EFE4', dark: '#171D14' }; // 与 app.wxss --bg 保持一致

// tab 栏配色 + 图标亮/暗两套切换 + 窗口背景色（消除切页闪白）
// 说明：page 元素拿不到 .dark 类，page{background:var(--bg)} 解析不到会透出
// app.json 里写死的浅色窗口背景 → 暗色下切页闪白；用 setBackgroundColor 动态补齐。
function applyChrome(dark) {
  try {
    wx.setTabBarStyle({
      backgroundColor: dark ? '#232B21' : '#ffffff',
      color: dark ? '#6B7566' : '#AAB39F',
      selectedColor: dark ? '#A9C88C' : '#4A6B3A',
      borderStyle: dark ? 'black' : 'white'
    });
  } catch (e) {}
  var dir = dark ? 'images/tab-dark/' : 'images/tab/';
  TAB_ICONS.forEach(function (n, i) {
    try {
      wx.setTabBarItem({
        index: i,
        iconPath: dir + n + '.png',
        selectedIconPath: dir + n + '_on.png'
      });
    } catch (e) {}
  });
  var bg = dark ? WIN_BG.dark : WIN_BG.light;
  try {
    wx.setBackgroundColor({ backgroundColor: bg, backgroundColorTop: bg, backgroundColorBottom: bg });
  } catch (e) {}
}

module.exports = { canvasColors: canvasColors, THEME_NAMES: THEME_NAMES, THEME_DOTS: THEME_DOTS, applyChrome: applyChrome };

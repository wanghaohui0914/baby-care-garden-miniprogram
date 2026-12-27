// 主题色 JS 映射（canvas 绘制 + SVG 图标用，canvas 不能引用 CSS 变量）
// 亮色：图标/描边用色已按「卡片底 #FDFBF3 / 浅色图标底」校准，对比度 ≥3.5，避免发灰发白；
// 暗色：每个主题一套提亮后的同色系，保证在 #222A1D 卡片上 ≥4.4，不会糊成一团黑。
var LIGHT = {
  spring:   { leaf:'#7BA05B', leafD:'#46632F', sky:'#A9CFE3', skyD:'#4C7A96', blossom:'#EFC2CC', blossomD:'#B25E72', clay:'#D8A477', clayD:'#9A6440', sun:'#F2C14E', sun2:'#A8760F', line:'#E6E0CE', card2:'#F8F4E8', ink3:'#74806B' },
  summer:   { leaf:'#4E8FBF', leafD:'#2C5C80', sky:'#8FCFE8', skyD:'#2F6E93', blossom:'#EFB7C4', blossomD:'#B85F74', clay:'#D8A477', clayD:'#9A6440', sun:'#F7C948', sun2:'#A87509', line:'#E6E0CE', card2:'#F8F4E8', ink3:'#74806B' },
  autumn:   { leaf:'#C98A4B', leafD:'#7E4F22', sky:'#C9A96A', skyD:'#7A6234', blossom:'#D89B7A', blossomD:'#A05E3E', clay:'#B9805A', clayD:'#8A5730', sun:'#E8A13A', sun2:'#A66A0E', line:'#E6E0CE', card2:'#F8F4E8', ink3:'#74806B' },
  sakura:   { leaf:'#E29AA8', leafD:'#A35162', sky:'#D9B8CE', skyD:'#8C5C78', blossom:'#F0B8C6', blossomD:'#B25A72', clay:'#DE9E9E', clayD:'#A8635F', sun:'#F3C4A0', sun2:'#A9692F', line:'#E6E0CE', card2:'#F8F4E8', ink3:'#74806B' },
  lavender: { leaf:'#9B8FD0', leafD:'#5B4F92', sky:'#A9B8D8', skyD:'#5F6F9B', blossom:'#C9A8D8', blossomD:'#85559E', clay:'#B89AC0', clayD:'#7E5A8E', sun:'#E8C77A', sun2:'#98711C', line:'#E6E0CE', card2:'#F8F4E8', ink3:'#74806B' }
};

var DARK = {
  spring:   { leaf:'#7BA05B', leafD:'#B7D49B', sky:'#A9CFE3', skyD:'#A8CDE2', blossom:'#EFC2CC', blossomD:'#EDAEC0', clay:'#D8A477', clayD:'#E3B48C', sun:'#F2C14E', sun2:'#F0C86A', line:'#35402D', card2:'#293425', ink3:'#8E9A84' },
  summer:   { leaf:'#4E8FBF', leafD:'#A6CDEB', sky:'#8FCFE8', skyD:'#A9D3EC', blossom:'#EFB7C4', blossomD:'#F0B3C2', clay:'#D8A477', clayD:'#D9B394', sun:'#F7C948', sun2:'#F2CE73', line:'#35402D', card2:'#293425', ink3:'#8E9A84' },
  autumn:   { leaf:'#C98A4B', leafD:'#E7B981', sky:'#C9A96A', skyD:'#D7C08A', blossom:'#D89B7A', blossomD:'#E5A98A', clay:'#B9805A', clayD:'#D6A476', sun:'#E8A13A', sun2:'#EFC070', line:'#35402D', card2:'#293425', ink3:'#8E9A84' },
  sakura:   { leaf:'#E29AA8', leafD:'#F3B7C3', sky:'#D9B8CE', skyD:'#DDBFD2', blossom:'#F0B8C6', blossomD:'#F0AFC0', clay:'#DE9E9E', clayD:'#E7B6B0', sun:'#F3C4A0', sun2:'#F0C79E', line:'#35402D', card2:'#293425', ink3:'#8E9A84' },
  lavender: { leaf:'#9B8FD0', leafD:'#C4B9EC', sky:'#A9B8D8', skyD:'#BBC6E4', blossom:'#C9A8D8', blossomD:'#D6B6E8', clay:'#B89AC0', clayD:'#D3B4DF', sun:'#E8C77A', sun2:'#E6CB88', line:'#35402D', card2:'#293425', ink3:'#8E9A84' }
};

// 返回 canvas 绘制 / 图标所需颜色
function canvasColors(theme, dark){
  var set = dark ? DARK : LIGHT;
  return set[theme] || set.spring;
}

// 主题显示名
var THEME_NAMES = { spring:'春日新绿', summer:'夏日晴空', autumn:'秋日暖阳', sakura:'樱花粉雾', lavender:'薰衣草暮色' };

// 主题 swatch 圆点色
var THEME_DOTS = { spring:'#7BA05B', summer:'#4E8FBF', autumn:'#C98A4B', sakura:'#E29AA8', lavender:'#9B8FD0' };

/* ============ 页面"外壳"随明暗模式联动 ============ */
var TAB_ICONS = ['home', 'log', 'grow', 'garden', 'me'];
var WIN_BG = { light: '#F3EFE4', dark: '#171D14' }; // 与 app.wxss --bg 保持一致

// 窗口背景色（亮/暗）：供各页面 data.pageBg 引用
function winBg(dark) { return dark ? WIN_BG.dark : WIN_BG.light; }

// 上一次同步给"窗口/tabBar"的明暗状态：没变就跳过重复的原生调用
var _chromeApplied = false;
var _chromeDark = null;

// tab 栏配色/图标 + 窗口背景色：三档模式（跟随系统/浅色/深色）下都要和当前实际明暗一致，
// 否则手动切浅色时原生 tabBar 会跟着系统深色，出现"页面浅、tab 深"的割裂。
// theme.json 只能覆盖系统深色场景，因此这里统一用 JS 同步一次（每次页面显示都会调用）。
function setWindowBg(dark) {
  try {
    wx.setBackgroundColor({
      backgroundColor: winBg(dark),
      backgroundColorTop: winBg(dark),
      backgroundColorBottom: winBg(dark)
    });
  } catch (e) {}
}

// 页面 onShow 调用：系统深色时原生会按 theme.json 把窗口背景写回深色，
// 即使我们在 App 里手动选了浅色。所以在每次页面显示时（onShow 早于首帧）再同步一次。
function syncWindowBg() {
  try {
    var store = require('./store.js');
    setWindowBg(store.getDark());
  } catch (e) {}
}

function applyChrome(dark) {
  // 明暗没变化就不重复写：setTabBarStyle/setTabBarItem 每次都是原生调用，
  // 重复写会让 tab 栏重绘，切页时看着像"抖一下"。
  if (_chromeApplied && _chromeDark === !!dark) return;
  _chromeApplied = true;
  _chromeDark = !!dark;
  setWindowBg(dark);
  try {
    wx.setTabBarStyle({
      color: dark ? '#7E8A76' : '#8B9782',
      selectedColor: dark ? '#A9C88C' : '#4A6B3A',
      backgroundColor: dark ? '#232B21' : '#FDFBF3',
      borderStyle: dark ? 'black' : 'white'
    });
  } catch (e) {}
  try {
    var dir = dark ? 'images/tab-dark/' : 'images/tab/';
    TAB_ICONS.forEach(function (name, i) {
      wx.setTabBarItem({
        index: i,
        iconPath: dir + name + '.png',
        selectedIconPath: dir + name + '_on.png'
      });
    });
  } catch (e) {}
}

module.exports = { canvasColors: canvasColors, THEME_NAMES: THEME_NAMES, THEME_DOTS: THEME_DOTS, applyChrome: applyChrome, setWindowBg: setWindowBg, syncWindowBg: syncWindowBg, winBg: winBg };

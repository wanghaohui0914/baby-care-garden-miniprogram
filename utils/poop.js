// 便便性状 / 颜色：常量与文案（纯函数，可在 node 里直接跑）
// 只做「可选补充信息」：不选也不影响一键快录，选了就随尿布记录一起存。
var TEXTURES = [
  { k: 'watery', name: '水样' },
  { k: 'loose', name: '稀糊' },
  { k: 'soft', name: '软条' },
  { k: 'formed', name: '成形' },
  { k: 'hard', name: '干硬' }
];
var COLORS = [
  { k: 'yellow', name: '黄' },
  { k: 'golden', name: '金黄' },
  { k: 'green', name: '绿' },
  { k: 'brown', name: '褐' },
  { k: 'gray', name: '灰白' },
  { k: 'bloody', name: '带血丝' }
];

var TEXTURE_NAME = {};
var COLOR_NAME = {};
TEXTURES.forEach(function (t) { TEXTURE_NAME[t.k] = t.name; });
COLORS.forEach(function (c) { COLOR_NAME[c.k] = c.name; });

// 取值：只认自有属性，且必须是字符串。
// 为什么这么谨慎：TEXTURE_NAME['toString'] 会取到 Object 原型上的函数，
// 拼进文案就成了 "function toString() { ... }" 这种脏数据。
function nameOf(map, k) {
  if (typeof k !== 'string') return '';
  if (!Object.prototype.hasOwnProperty.call(map, k)) return '';
  var v = map[k];
  return typeof v === 'string' ? v : '';
}

// 性状 + 颜色 → 「稀糊 · 金黄」（缺哪个就只显示有的那个；都没有返回空串）
function label(texture, color) {
  var t = nameOf(TEXTURE_NAME, texture);
  var c = nameOf(COLOR_NAME, color);
  if (t && c) return t + ' · ' + c;
  return t || c || '';
}

// 一条尿布记录 → 补充文案（没有就返回空串，列表/小结据此决定是否追加）
//
// 这个函数绝不能抛异常：mapper.buildTitleSub 会调它，而 store.addRecord /
// updateRecord 生成 title/sub 时并没有 try/catch，一旦抛错整条记录就写不进去。
// 所以这里对任何入参（null / 非对象 / 未知值 / 原型链 key）一律返回空串。
function textOf(rec) {
  try {
    if (!rec || typeof rec !== 'object') return '';
    return label(rec.poopTexture, rec.poopColor);
  } catch (e) {
    return '';
  }
}

module.exports = {
  TEXTURES: TEXTURES,
  COLORS: COLORS,
  TEXTURE_NAME: TEXTURE_NAME,
  COLOR_NAME: COLOR_NAME,
  label: label,
  textOf: textOf
};

// 运动发育里程碑 + 每个动作怎么练（文字 + 示意图）
//
// 里程碑月龄是群体参考值，个体差异正常；训练建议以「清醒、情绪好、有人看护」为前提，
// 不追求提前达标，避免学步车、避免强行扳动关节。
var util = require('./util');

var MOTOR = [
  { key: 'gross', title: '大运动里程碑', items: [
    { key: 'm1', name: '抬头稳', month: 2 },
    { key: 'm2', name: '翻身', month: 4 },
    { key: 'm3', name: '独坐', month: 6 },
    { key: 'm4', name: '匍匐爬行', month: 8 },
    { key: 'm5', name: '扶站', month: 9 },
    { key: 'm6', name: '独站', month: 11 },
    { key: 'm7', name: '独走', month: 12 },
    { key: 'm8', name: '跑', month: 18 },
    { key: 'm9', name: '双脚跳', month: 24 }
  ] },
  { key: 'fine', title: '精细运动里程碑', items: [
    { key: 'f1', name: '抓握玩具', month: 2 },
    { key: 'f2', name: '双手传递', month: 5 },
    { key: 'f3', name: '拇指食指捏', month: 8 },
    { key: 'f4', name: '用勺子（辅助）', month: 10 },
    { key: 'f5', name: '搭2块积木', month: 12 },
    { key: 'f6', name: '翻书页', month: 12 },
    { key: 'f7', name: '画线条', month: 18 },
    { key: 'f8', name: '搭6块积木', month: 24 }
  ] }
];

/* ============================ 怎么练 ============================ */
var TRAINING = {
  m1: { art: 'm1', steps: [
    '清醒、情绪好时做俯卧，每天 3-5 次，从 1-2 分钟开始逐步延长',
    '在前方 20-30 厘米放黑白卡或摇铃，逗他抬头追视',
    '竖抱拍嗝时让头短暂立起，用手护住后颈'
  ], tip: '刚吃完奶不要练；全程有人看护，趴着睡绝对不可以' },
  m2: { art: 'm2', steps: [
    '先练侧卧：用毛巾卷垫在背后，让他习惯侧身',
    '把玩具放在侧前方，引导他伸手、带动身体翻过去',
    '翻不过去时轻推一下骨盆或肩膀，给一点助力'
  ], tip: '在爬行垫上练，别在床上或沙发边；两侧都要练' },
  m3: { art: 'm3', steps: [
    '从靠坐开始：背后垫枕头或靠着你，每次 1-2 分钟',
    '玩具放在身前，让他身体前倾去够，练平衡',
    '逐步撤掉支撑，变成扶坐、再到独坐'
  ], tip: '刚会坐时容易后仰，周围垫软垫，别离开人' },
  m4: { art: 'm4', steps: [
    '俯卧时把玩具放在前方一步远，引他往前够',
    '用手掌顶住他的脚底，给一个向后蹬的支点',
    '铺爬行垫，穿得轻便，让他手脚能自由活动'
  ], tip: '有的宝宝先匍匐、有的先手膝爬，甚至跳过爬直接走，都常见' },
  m5: { art: 'm5', steps: [
    '扶着沙发、围栏或你的手站起来，每次 1-2 分钟',
    '把玩具放在略高处，引他踮脚够',
    '光脚站在地垫上，脚趾抓地更稳'
  ], tip: '不要用学步车；扶着站时注意周围别有大件家具' },
  m6: { art: 'm6', steps: [
    '站稳后慢慢松开一只手，再松两只手',
    '用玩具在胸前引他保持平衡',
    '在软垫上练，摔倒不疼，敢松手'
  ], tip: '每次几秒就够，别追求久站；摔倒是正常过程' },
  m7: { art: 'm7', steps: [
    '先牵手走，再让他推着小凳子或推车走',
    '蹲在他前方张开手，用玩具或拥抱引他迈步',
    '每天在安全的地面上走几趟，不催促'
  ], tip: '不用学步车；鞋子选软底、合脚，室内可以光脚' },
  m8: { art: 'm8', steps: [
    '玩追球、追泡泡的游戏，让他自然加速',
    '在草地或塑胶场地上跑，避开台阶和硬角',
    '设置简单的绕障碍路线，练转向和停住'
  ], tip: '跑起来容易刹不住，护住桌角，别在马路和停车场跑' },
  m9: { art: 'm9', steps: [
    '先扶着你的手，练下蹲再起来',
    '玩跳格子、学小兔子跳，双脚同时离地',
    '从低矮的台阶往下跳，落地时屈膝'
  ], tip: '在软垫或草地上跳；落地不稳时扶一下，别从高处跳' },
  f1: { art: 'f1', steps: [
    '把摇铃或细柄玩具放进他手心，让他练习握住',
    '换不同材质（布、硅胶、木质），刺激触觉',
    '他松手后把玩具捡起来再放回去，反复几次'
  ], tip: '玩具要大于嘴巴、无小零件，避免误吞' },
  f2: { art: 'f2', steps: [
    '先递一个玩具，再递第二个，引导他把手上的换到另一只手',
    '示范两只手对敲、交换',
    '用两个碗和积木，让他把积木从一只手倒到另一只'
  ], tip: '他暂时不换也没关系，多示范几遍就会了' },
  f3: { art: 'f3', steps: [
    '先练大把抓，再慢慢过渡到指尖捏',
    '放一颗溶豆或小泡芙在手心，让他用拇指和食指捏起来',
    '从大到小、从软到硬，逐步提高难度'
  ], tip: '小颗粒食物必须坐着吃、有人看着，防呛' },
  f4: { art: 'f4', steps: [
    '给他一把勺子和一个碗，允许他乱戳',
    '手把手把食物送进嘴里，再慢慢放手',
    '食物选稠一点的（酸奶、米糊），更容易舀起来'
  ], tip: '弄得到处都是是正常的，别为了干净一直喂' },
  f5: { art: 'f5', steps: [
    '你先示范搭一块，再递给他一块',
    '用大块积木，帮他把积木放稳',
    '搭好后一起推倒，再重来，让他觉得好玩'
  ], tip: '积木要够大，避免塞进嘴里；他只会推倒也算在玩' },
  f6: { art: 'f6', steps: [
    '用布书或硬页书，让他自己翻',
    '你翻一页、他翻一页，边翻边指图说话',
    '每天固定几分钟亲子共读，不要求看完'
  ], tip: '书角选圆角；撕书是探索，不用批评' },
  f7: { art: 'f7', steps: [
    '给一张大纸和粗蜡笔，让他随便涂',
    '你先画一条线，让他模仿',
    '把纸用胶带固定在桌上，画得更顺'
  ], tip: '蜡笔选可水洗、无毒的；别纠正“画得不像”' },
  f8: { art: 'f5', steps: [
    '从 3 块开始，逐步加到 6 块',
    '你先搭，让他模仿；也可以你一块他一块轮流搭',
    '搭高后数一数、推倒，顺便练数数'
  ], tip: '搭不稳时帮一下，别替他搭完' }
};

/* ============================ 列表 ============================ */
function motorAgeMonths(birth, dateStr) {
  if (!birth) return null;
  var d = util.daysBetween(birth, dateStr || util.todayStr());
  if (isNaN(d)) return null;
  return d / 30.4375;
}

function motorList(birth, checkMap) {
  var ageM = motorAgeMonths(birth);
  return MOTOR.map(function (cat) {
    var items = cat.items.map(function (it) {
      var doneDate = checkMap[it.key] || '';
      return {
        key: it.key, name: it.name, month: it.month,
        done: !!doneDate, date: doneDate,
        overdue: !doneDate && ageM !== null && ageM >= it.month,
        hasHow: !!TRAINING[it.key]
      };
    });
    var doneCount = items.filter(function (x) { return x.done; }).length;
    return { key: cat.key, title: cat.title, items: items, doneCount: doneCount, total: items.length };
  });
}

// 单个动作的「怎么练」：文字步骤 + 示意图
function trainingFor(key, colors) {
  var t = TRAINING[key];
  var meta = null;
  MOTOR.forEach(function (cat) {
    cat.items.forEach(function (it) { if (it.key === key) meta = it; });
  });
  if (!t || !meta) return null;
  return {
    key: key,
    name: meta.name,
    month: meta.month,
    steps: t.steps,
    tip: t.tip,
    art: '/assets/motor/' + key + '.jpg'
  };
}

module.exports = {
  MOTOR: MOTOR,
  motorList: motorList,
  motorAgeMonths: motorAgeMonths,
  trainingFor: trainingFor
};

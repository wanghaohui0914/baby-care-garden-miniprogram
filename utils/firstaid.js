// 气道异物梗阻（海姆立克）急救图解：分步文案 + 简笔示意图（SVG data URI）
//
// 依据《中国红十字会救护师资培训教材》与 AHA 基础生命支持原则整理，
// 仅作科普；真实紧急情况请立即拨打 120 并听从调度员指导。
//
// 图是示意性的线条图（非解剖图），颜色随亮/暗主题传入，保证深色模式下也看得清。

var DISCLAIMER = '内容依据《中国红十字会救护师资培训教材》与 AHA 基础生命支持原则整理，仅作科普，不构成医疗建议。紧急情况请立即拨打 120，并听从急救调度员指导。';

function svg(inner, c) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="' + c.ink +
    '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'
  );
}

function icons(c) {
  var accent = c.accent;
  return {
    // 紧急呼救：警示三角
    alarm: svg('<path d="M32 10l21 38H11L32 10Z"/><path d="M32 25v10"/><path d="M32 40v1.5"/>', c),
    // 婴儿：掌根拍背（手 + 背部弧线 + 向下箭头，缩略时也读得懂）
    back: svg(
      '<path d="M10 50c10 6 34 6 44 0" stroke-width="4"/>' +
      '<path d="M22 18c4-4 12-4 16 0v9c0 5-16 5-16 0v-9Z" stroke="' + accent + '"/>' +
      '<path d="M30 33v6"/><path d="M26 36l4 4 4-4" stroke="' + accent + '"/>' +
      '<path d="M14 24l6 4M14 16l7 7" stroke-width="2.5"/>', c),
    // 婴儿：两指按压胸骨下半段（两指 + 胸部弧线 + 向下箭头）
    chest: svg(
      '<path d="M12 50c10 7 30 7 40 0" stroke-width="4"/>' +
      '<path d="M23 18v14" stroke="' + accent + '" stroke-width="6"/>' +
      '<path d="M31 18v14" stroke="' + accent + '" stroke-width="6"/>' +
      '<path d="M27 9v6"/><path d="M23 12l4 4 4-4" stroke="' + accent + '"/>', c),
    // 儿童：定位拳眼（十字准星，表示肚脐上方的着力点）
    target: svg(
      '<circle cx="32" cy="32" r="14" stroke-width="2.5" stroke-dasharray="6 5"/>' +
      '<circle cx="32" cy="32" r="4" fill="' + accent + '" stroke="none"/>' +
      '<path d="M32 11v7M32 46v7M11 32h7M46 32h7"/>', c),
    // 儿童 / 成人：腹部冲击
    abdomen: svg(
      '<circle cx="35" cy="11" r="6"/>' +
      '<path d="M35 18v17"/>' +
      '<path d="M35 35l-6 16M35 35l6 16"/>' +
      '<path d="M22 30c8-6 18-6 25 0"/>' +
      '<circle cx="32" cy="31" r="5" fill="' + accent + '" stroke="none"/>' +
      '<path d="M17 46V34"/><path d="M13 38l4-4 4 4" stroke="' + accent + '"/>', c),
    // 失去反应：心肺复苏
    cpr: svg(
      '<path d="M32 52S18 43 18 32.5A8 8 0 0 1 32 27a8 8 0 0 1 14 5.5C46 43 32 52 32 52Z"/>' +
      '<path d="M19 34h7l3-6 4 11 3-5h8" stroke="' + accent + '"/>', c),
    // 交替重复
    loop: svg(
      '<path d="M18 30a14 14 0 1 1 6 13"/>' +
      '<path d="M18 30l-4-6M18 30l7-3" stroke="' + accent + '"/>', c),
    // 禁止用手抠
    noSweep: svg(
      '<circle cx="32" cy="32" r="19"/>' +
      '<path d="M19 45l26-26" stroke="' + accent + '"/>', c),

  };
}

var INFANT = {
  title: '婴儿（1 岁以内）',
  warning: '1 岁以内禁止腹部冲击 · 看不到的异物不要用手指去掏',
  who: '适用：意识清醒、突然不能哭/咳/发声的婴儿',
  steps: [
    { icon: 'alarm', title: '先判断，再呼救', desc: '突然不能哭、不能咳、发不出声，脸涨红或发紫、双手抓喉——就是气道被堵住了。让身边的人马上拨打 120，你立刻施救，不要抱着孩子往医院跑。' },
    { icon: 'back', title: '拍背 5 次', desc: '让宝宝面朝下趴在你前臂上，头低脚高，手托住下颌；用掌根在两侧肩胛骨中间用力拍击 5 次。' },
    { icon: 'chest', title: '翻转压胸 5 次', desc: '把宝宝翻转成仰卧，仍然头低脚高；用两指在胸骨下半段（两乳头连线下方）快速按压 5 次，深度约 4 厘米。' },
    { icon: 'loop', title: '交替进行，直到排出', desc: '拍背与压胸交替，每轮各 5 次。若宝宝失去反应，立即开始婴儿心肺复苏（两指按压 + 人工呼吸），持续到急救人员接手。' }
  ]
};

var CHILD = {
  title: '儿童（1 岁以上）与成人',
  warning: '冲击要快速、向内向上 · 排出异物后仍建议就医检查',
  who: '适用：意识清醒、突然不能说话/咳嗽、双手抓喉的儿童或成人',
  steps: [
    { icon: 'alarm', title: '先判断，再呼救', desc: '能有力咳嗽时鼓励他继续咳，不要拍背或干预；完全不能发声、面色发紫时立即施救，同时让人拨打 120。' },
    { icon: 'target', title: '环抱并定位拳眼', desc: '让对方站立或坐直、身体略前倾；你站在身后，双臂环抱其腰部，一手握拳，拳眼放在肚脐上方、胸骨下方。' },
    { icon: 'abdomen', title: '腹部冲击 5 次', desc: '另一手包住拳头，快速向内、向上冲击 5 次；重复直到异物排出。孕妇或明显肥胖者改用胸部冲击。' },
    { icon: 'cpr', title: '失去反应就做心肺复苏', desc: '一旦倒下失去反应，立即放平开始心肺复苏，同时呼叫 120，持续到急救人员到达。' }
  ]
};

function stepsFor(kind, colors) {
  var pack = kind === 'child' ? CHILD : INFANT;
  var ic = icons(colors);
  return pack.steps.map(function (s) {
    return { title: s.title, desc: s.desc, icon: ic[s.icon] };
  });
}

function metaFor(kind) {
  var pack = kind === 'child' ? CHILD : INFANT;
  return { title: pack.title, warning: pack.warning, who: pack.who };
}

// 动作示意图：一张大图 + 一句姿势说明
function illustrationFor(kind, colors) {
  if (kind === 'child') {
    return {
      icon: '/assets/firstaid/child.jpg',
      caption: '站在身后环抱腰部，拳眼放在肚脐上方，快速向内、向上冲击 5 次'
    };
  }
  return {
    icon: '/assets/firstaid/infant.jpg',
    caption: '让宝宝面朝下趴在前臂上，头低脚高；掌根拍两侧肩胛骨中间 5 次'
  };
}

module.exports = {
  stepsFor: stepsFor,
  metaFor: metaFor,
  illustrationFor: illustrationFor,
  DISCLAIMER: DISCLAIMER
};

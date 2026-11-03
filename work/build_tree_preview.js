// 用浏览器本地渲染「小树」CSS 插画，快速核对 6 个阶段的样子（非小程序运行时，仅看造型）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

function css(file) {
  return fs.readFileSync(path.join(root, file), 'utf8')
    .replace(/(\d*\.?\d+)rpx/g, '$1px');
}

const plant = `
  <view class="ts-sun"></view>
  <view class="ts-hill h1"></view>
  <view class="ts-hill h2"></view>
  <view class="ts-plant">
    <view class="tp-stem"></view>
    <view class="tp-leaf l1"></view>
    <view class="tp-leaf l2"></view>
    <view class="tp-leaf l3"></view>
    <view class="tp-leaf l4"></view>
    <view class="tp-leaf l5"></view>
    <view class="tp-leaf l6"></view>
    <view class="tp-bloom b1"></view>
    <view class="tp-bloom b2"></view>
    <view class="tp-bloom b3"></view>
    <view class="tp-fruit f1"></view>
    <view class="tp-fruit f2"></view>
    <view class="tp-seed"></view>
  </view>`;

const stages = [
  ['seed', '种子', 0, '记录第一次照顾，种子就会醒来'],
  ['sprout', '发芽', 18, '再记录 9 次，就能抽出新叶'],
  ['leaf', '幼苗', 46, '再记录 20 次，就能长成小树'],
  ['branch', '小树', 74, '再记录 50 次，就能开出花朵'],
  ['bloom', '开花', 92, '再记录 120 次，就能结出果实'],
  ['fruit', '结果', 100, '照顾已是日常，继续陪宝宝慢慢长大']
];

const cards = stages.map(([key, name, pct, tip]) => `
  <div class="card tree-card" style="margin-top:20px">
    <div class="tree-scene st-${key}">
      ${plant.replace(/<view/g, '<div').replace(/<\/view>/g, '</div>')}
      <div class="ts-stage">${name}</div>
    </div>
    <div class="tree-info">
      <div class="ti-top">
        <div class="ti-title">${name}</div>
        <div class="ti-streak"><span class="ti-streak-n">7</span> 天连续</div>
      </div>
      <div class="ti-sub">累计 ${pct * 2} 次照顾 · 本周 32 次</div>
      <div class="ti-bar"><div class="ti-fill" style="width:${pct}%"></div></div>
      <div class="ti-next">${tip}</div>
    </div>
  </div>`).join('');

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:#F3EFE4;}
${css('app.wxss')}
${css('pages/garden/garden.wxss')}
.app{padding:10px 36px 40px;}
</style></head><body>
<div class="app">
${cards}
</div>
</body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'tree.html'), html, 'utf8');
console.log('written', path.join(out, 'tree.html'));

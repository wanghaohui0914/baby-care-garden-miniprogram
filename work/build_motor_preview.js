// 运动发育「怎么练」静态预览：多张动作示意图一起看
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const motor = require(path.join(root, 'utils/motor.js'));

function css(file) {
  return fs.readFileSync(path.join(root, file), 'utf8').replace(/(\d*\.?\d+)rpx/g, '$1px');
}
function darkTokens(src) {
  const key = '@media (prefers-color-scheme: dark){';
  const start = src.indexOf(key);
  if (start < 0) return '';
  let i = start + key.length, depth = 1;
  const from = i;
  while (i < src.length && depth > 0) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') depth--;
    i++;
  }
  return src.slice(from, i - 1);
}

const dark = process.argv.indexOf('--dark') >= 0;
const appCss = css('app.wxss');
const pageCss = css('pages/grow/grow.wxss');
const darkCss = dark ? (darkTokens(appCss) + darkTokens(pageCss)) : '';
const colors = { ink: dark ? '#EAE6D6' : '#3C4A3A', accent: dark ? '#EBC269' : '#E8B13A' };

const keys = process.argv.slice(2).filter(k => !k.startsWith('--'));
const list = keys.length ? keys : ['m1', 'm2', 'm3', 'm4', 'm7', 'f3'];

const cards = list.map(k => {
  const t = motor.trainingFor(k, colors);
  if (!t) return '';
  return `
  <div class="card" style="margin-top:16px;padding:20px;">
    <div style="font-size:18px;font-weight:800;margin-bottom:8px;">${t.name} · 怎么练</div>
    <div class="how-art"><img class="how-art-img" src="${t.art}" /></div>
    <div class="how-meta">参考月龄 ${t.month} 个月</div>
    ${t.steps.map((s, i) => `<div class="how-step"><span class="how-n">${i + 1}</span><span class="how-t">${s}</span></div>`).join('')}
    <div class="how-tip">注意：${t.tip}</div>
  </div>`;
}).join('');

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:12px 24px 40px;}
.how-art-img{height:190px;}
*{animation:none !important;}
</style></head><body><div class="app">${cards}</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'motor_dark.html' : 'motor.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

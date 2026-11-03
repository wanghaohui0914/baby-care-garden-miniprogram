// 急救卡（大图 + 步骤）静态预览
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const firstaid = require(path.join(root, 'utils/firstaid.js'));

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
const pageCss = css('pages/garden/garden.wxss');
const darkCss = dark ? (darkTokens(appCss) + darkTokens(pageCss)) : '';
const colors = { ink: dark ? '#EAE6D6' : '#3C4A3A', accent: dark ? '#E08A72' : '#C0654F' };

function card(kind) {
  const steps = firstaid.stepsFor(kind, colors);
  const art = firstaid.illustrationFor(kind, colors);
  const meta = firstaid.metaFor(kind);
  const on = kind === 'infant' ? ' on' : '';
  const on2 = kind === 'child' ? ' on' : '';
  return `
  <div class="fa-card">
    <div class="fa-head"><div class="fa-title">气道异物 · 海姆立克急救</div><div class="fa-tag">紧急</div></div>
    <div class="fa-tabs"><div class="fa-tab${on}">婴儿（1 岁内）</div><div class="fa-tab${on2}">儿童（1 岁以上）</div></div>
    <div class="fa-art">
      <img class="fa-art-img" src="${art.icon}" />
      <div class="fa-art-cap">${art.caption}</div>
    </div>
    <div class="fa-who">${meta.who}</div>
    <div class="fa-warn">${meta.warning}</div>
    ${steps.map((s, i) => `
      <div class="fa-step">
        <div class="fs-ico"><img src="${s.icon}" /></div>
        <div class="fs-main">
          <div class="fs-title"><span class="fs-n">${i + 1}</span>${s.title}</div>
          <div class="fs-desc">${s.desc}</div>
        </div>
      </div>`).join('')}
    <button class="fa-call">拨打 120</button>
    <div class="fa-disc">${firstaid.DISCLAIMER}</div>
  </div>`;
}

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:12px 24px 40px;}
.fs-ico img{display:block;width:32px;height:32px;}
*{animation:none !important;}
</style></head><body><div class="app">
${card('infant')}
<div style="height:24px"></div>
${card('child')}
</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'fa_dark.html' : 'fa.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

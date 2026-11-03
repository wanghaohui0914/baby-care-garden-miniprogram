// 接种完成 · 注意事项弹窗静态预览（真实健康提示数据 + 真实 WXSS）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const vaccine = require(path.join(root, 'utils/vaccine.js'));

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

const care = vaccine.aftercareFor('dtap', '第 1 剂');

const modal = `
<div class="modal vac-care">
  <div class="vc-head">
    <div class="vc-check">✓</div>
    <div class="vc-title">接种完成</div>
    <div class="vc-name">${care.vaccine} · ${care.dose}</div>
  </div>
  <div class="vc-fever-wrap"><div class="vc-fever lv-${care.level}">发热可能性：${care.fever}</div></div>
  <div class="vc-body">
    ${care.items.map(t => `<div class="vc-item">${t}</div>`).join('')}
    <div class="vc-reds">
      <div class="vc-sub">出现以下情况请及时就医</div>
      ${care.redFlags.map(t => `<div class="vc-red">${t}</div>`).join('')}
    </div>
  </div>
  <div class="vc-hint">内容较多时可上下滑动</div>
  <button class="btn btn-primary btn-block vc-btn">知道了</button>
  <div class="vc-disc">${care.disclaimer}</div>
</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:30px 24px;}
.modal-mask{position:static;opacity:1;background:transparent;display:block;}
.modal{width:auto;max-width:100%;margin:0;}
*{animation:none !important;}
</style></head><body><div class="app"><div class="modal-mask show">${modal}</div></div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'care_dark.html' : 'care.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

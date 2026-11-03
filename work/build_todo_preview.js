// 首页「今日待办」+ 记录页「补剂间隔管理」静态预览（真实 WXSS）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const icons = require(path.join(root, 'utils/icons.js'));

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
const homeCss = css('pages/home/home.wxss');
const logCss = css('pages/log/log.wxss');
const darkCss = dark ? (darkTokens(appCss) + darkTokens(homeCss) + darkTokens(logCss)) : '';
const C = dark
  ? { leafD: '#A9C88C', skyD: '#9CC6DB', blossomD: '#E0A3B2' }
  : { leafD: '#4A6B3A', skyD: '#5E8BA6', blossomD: '#CF8493' };

const todoItems = [
  { type: 'vac', name: '百白破疫苗', sub: '第 1 剂 · 今天接种', tag: '疫苗', done: false },
  { type: 'supp', name: '维生素 AD', sub: '每天一次', tag: '补剂', done: false },
  { type: 'supp', name: '维生素 D3', sub: '隔天一次 · 上次 2026-10-24', tag: '补剂', done: false },
  { type: 'supp', name: '益生菌', sub: '今天已吃', tag: '补剂', done: true }
];

const todo = `
<div class="section">
  <div class="zone-head"><div class="t">今日待办</div><div class="link">1/4 已完成</div></div>
  <div class="card todo-card">
    ${todoItems.map(it => `
      <div class="td-item ${it.done ? 'done' : ''}">
        <div class="td-check ${it.done ? 'on' : ''}">${it.done ? '✓' : ''}</div>
        <div class="td-main"><div class="td-name">${it.name}</div><div class="td-sub">${it.sub}</div></div>
        <div class="td-tag ${it.type}">${it.tag}</div>
        <div class="td-arrow">${it.type === 'vac' ? '去接种 ›' : ''}</div>
      </div>`).join('')}
  </div>
</div>`;

const suppItems = [
  { name: '维生素 AD', freqLabel: '每天', lastDone: '2026-10-26', done: true },
  { name: '维生素 D3', freqLabel: '隔天', lastDone: '2026-10-24', done: false },
  { name: '益生菌', freqLabel: '每周', lastDone: '', done: false }
];

const suppSheet = `
<div class="card" style="border-radius:24px;padding:24px 28px;">
  <div style="font-size:30px;font-weight:800;margin-bottom:16px;">补剂</div>
  ${suppItems.map(it => `
    <div class="check-item ${it.done ? 'done' : ''}">
      <div class="ci-main">
        <div class="ci-name">${it.name}</div>
        <div class="ci-sub">${it.freqLabel}${it.done ? ' · 今天已吃' : (it.lastDone ? ' · 上次 ' + it.lastDone : ' · 还没吃过')}</div>
      </div>
      <div class="ci-btn ${it.done ? 'done' : ''}">${it.done ? '<img src="' + icons.icon('check', '#ffffff') + '" />' : ''}</div>
    </div>`).join('')}

  <div class="check-mgr">
    ${suppItems.map(it => `
      <div class="cm-row">
        <div class="cm-name">${it.name}</div>
        <div class="cm-pick">${it.freqLabel} ›</div>
        <div class="cm-del">删除</div>
      </div>`).join('')}
    <div class="cm-tip">间隔按「上次服用日」计算：隔天 = 今天吃、明天不吃、后天再吃。</div>
  </div>
</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${homeCss}
${logCss}
${darkCss}
.app{padding:16px 36px 40px;}
.ci-btn img{width:15px;height:15px;display:block;}
*{animation:none !important;}
</style></head><body><div class="app">
${todo}
<div style="height:30px"></div>
${suppSheet}
</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'todo_dark.html' : 'todo.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

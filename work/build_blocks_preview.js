// 花园页区块静态预览：用真实 WXSS + 真实知识库/急救数据渲染，核对布局与配色
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const icons = require(path.join(root, 'utils/icons.js'));
const kb = require(path.join(root, 'utils/kb.js'));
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
const C = dark
  ? { leafD: '#A9C88C', skyD: '#9CC6DB', sun2: '#EBC269' }
  : { leafD: '#4A6B3A', skyD: '#5E8BA6', sun2: '#E8B13A' };
const img = (name, color) => `<img src="${icons.icon(name, color)}" />`;

/* ---------- 急救 ---------- */
const faColors = { ink: dark ? '#EAE6D6' : '#3C4A3A', accent: dark ? '#E08A72' : '#C0654F' };

function faCard(kind) {
  const steps = firstaid.stepsFor(kind, faColors);
  const meta = firstaid.metaFor(kind);
  const on = kind === 'infant' ? ' on' : '';
  const on2 = kind === 'child' ? ' on' : '';
  return `
<div class="fa-card">
  <div class="fa-head"><div class="fa-title">气道异物 · 海姆立克急救</div><div class="fa-tag">紧急</div></div>
  <div class="fa-tabs"><div class="fa-tab${on}">婴儿（1 岁内）</div><div class="fa-tab${on2}">儿童（1 岁以上）</div></div>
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
const fa = faCard('infant') + faCard('child');

/* ---------- 知识库 ---------- */
const hits = kb.search('发烧怎么处理', 3);
const hot = ['几个月加辅食', '发烧怎么处理', '夜里老醒', '湿疹保湿'];
const kbHtml = `
<div class="section">
  <div class="zone-head"><div class="t">问一问 · 育儿知识库</div><div class="link">${kb.count()} 条 · ${kb.SOURCES.length} 个权威来源</div></div>
  <div class="card kb-card">
    <div class="kb-search">
      <input class="kb-input" value="发烧怎么处理" />
      <div class="kb-go">查询</div>
    </div>
    <div class="kb-hot">${hot.map(h => `<span class="kb-chip">${h}</span>`).join('')}</div>
    ${hits.map(e => `
      <div class="kb-item">
        <div class="kb-top"><span class="kb-topic">${e.topic}</span><span class="kb-cat">${e.cat}</span></div>
        <div class="kb-a">${e.a}</div>
        ${e.tips.map(t => `<div class="kb-tip">· ${t}</div>`).join('')}
        <div class="kb-meta"><span class="kb-src">${e.src}</span>${e.medical ? '<span class="kb-med">科普参考</span>' : ''}</div>
      </div>`).join('')}
    <div class="kb-disc">以上为一般性科普，不能替代面诊；宝宝情况异常请及时就医。</div>
  </div>
</div>`;

/* ---------- 每日妙招 ---------- */
const day = kb.dailyTip('2026-10-26');
const tip = `
<div class="card tip-card">
  <div class="tip-head"><div class="tip-k">今日小妙招</div><div class="tip-next">换一条 ›</div></div>
  <div class="tip-text">${day.tip}</div>
  <div class="tip-src">${day.src}</div>
</div>`;

/* ---------- 本周节奏 ---------- */
const week = `
<div class="section">
  <div class="zone-head"><div class="t">本周节奏</div><div class="link">第 73 天 · 共 32 条</div></div>
  <div class="card week-card">
    <div class="bars">
      ${[['4', '一', 40], ['6', '二', 60], ['3', '三', 30], ['8', '四', 80], ['5', '五', 50], ['2', '六', 20], ['4', '日', 40]].map(([n, w, h]) => `
        <div class="bar-col"><div class="bar-track"><div class="bar-fill" style="height:${h}%"></div></div>
          <span class="bar-n">${n}</span><span class="bar-w">${w}</span></div>`).join('')}
    </div>
    <div class="dist-bar">
      <div class="dist-seg" style="width:62%;background:var(--leaf)"></div>
      <div class="dist-seg" style="width:22%;background:var(--sky)"></div>
      <div class="dist-seg" style="width:16%;background:var(--blossom)"></div>
    </div>
    <div class="dist-legend">
      <div class="dl"><span class="dl-dot" style="background:var(--leaf)"></span><span class="dl-k">喂养</span><span class="dl-n">20</span><span class="dl-p">62%</span></div>
      <div class="dl"><span class="dl-dot" style="background:var(--sky)"></span><span class="dl-k">睡眠</span><span class="dl-n">7</span><span class="dl-p">22%</span></div>
      <div class="dl"><span class="dl-dot" style="background:var(--blossom)"></span><span class="dl-k">尿布</span><span class="dl-n">5</span><span class="dl-p">16%</span></div>
    </div>
    <div class="week-anni">出生 73 天 · 距百天 26 天 · 1 岁生日还有 292 天</div>
  </div>
</div>`;

/* ---------- 入口 ---------- */
const grid = `
<div class="section">
  <div class="zone-head"><div class="t">花圃入口</div></div>
  <div class="f-grid">
    <div class="f-item f-leaf"><div class="f-ico">${img('history', C.leafD)}</div><div class="f-name">历史记录</div><div class="f-stat">全部 137 条</div></div>
    <div class="f-item f-sky"><div class="f-ico">${img('summary', C.skyD)}</div><div class="f-name">今日小结</div><div class="f-stat">喂养 · 睡眠 · 尿布</div></div>
    <div class="f-item f-sun"><div class="f-ico">${img('book', C.sun2)}</div><div class="f-name">花园月报</div><div class="f-stat">近 30 天回顾</div></div>
  </div>
</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:10px 36px 50px;}
.fs-ico img,.f-ico img{display:block;}
*{animation:none !important;}
</style></head><body><div class="app">
${fa}
${kbHtml}
${tip}
${week}
${grid}
</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'garden_dark.html' : 'garden.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

const fs = require('fs');
const path = require('path');
const ROOT = 'D:/workbuddy/Claw/baby-care-garden-miniprogram/';
const tl = require(ROOT + 'utils/timeline.js');

function css(f) {
  return fs.readFileSync(ROOT + f, 'utf8').replace(/(\d*\.?\d+)rpx/g, '$1px');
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
const now = Date.now();
const H = 3600000;
function d(offset) {
  const dt = new Date(now + offset);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}
const recs = [
  { id: '1', type: 'feed', kind: 'breast', dur: 15, durL: 8, durR: 7, title: '母乳亲喂 · 左 8 分 · 右 7 分', sub: '', t: now - 0.6 * H, date: d(0) },
  { id: '2', type: 'diaper', pee: 1, poop: 0, title: '尿片 · 小便', sub: '', t: now - 1.4 * H, date: d(0) },
  { id: '3', type: 'feed', kind: 'formula', amount: 90, title: '奶粉 90ml', sub: '状态好，喝了 90ml', t: now - 3.2 * H, date: d(0) },
  { id: '4', type: 'sleep', dur: 120, title: '睡眠 2 小时', sub: '', t: now - 5.5 * H, date: d(0) },
  { id: '5', type: 'feed', kind: 'bottle', amount: 110, title: '母乳瓶喂 110ml', sub: '', t: now - 27 * H, date: d(-24 * H) },
  { id: '6', type: 'food', title: '辅食 · 米粉', sub: '', t: now - 29 * H, date: d(-24 * H) }
];
const today = d(0);
const groups = tl.buildTimeline(recs, today);
const cd = tl.feedCountdown(recs, 3, now);
const sum = tl.daySummary(recs, today);
const sumHtml = sum.rows.length
  ? `<div class="sum-grid">${sum.rows.map(r => `<div class="sum-chip"><span class="sum-chip-k">${r.label}</span><span class="sum-chip-v">${r.value}</span></div>`).join('')}</div>`
  : `<div class="sum-empty">今天还没有记录</div>`;

const dayHtml = groups.map(g => `
  <div class="tl-day"><span class="tl-dlabel">${g.label}</span><span class="tl-dcount">${g.count} 条</span></div>
  ${g.dayGap ? `<div class="tl-gap-row"><span>间隔 ${g.dayGap}</span></div>` : ''}${g.items.map(it => `${it.gap ? `<div class="tl-gap-row"><span>间隔 ${it.gap}</span></div>` : ''}
    <div class="tl-item">
      <div class="tl-time">${it.time}</div>
      <div class="tl-rail"><div class="tl-node ${it.type}"></div></div>
      <div class="tl-body">
        <div class="tl-title">${it.title}</div>
        ${it.sub ? `<div class="tl-sub">${it.sub}</div>` : ''}
        <div class="tl-meta"><span class="tl-ago">${it.ago}</span></div>
      </div>
      <div class="tl-del">🗑</div>
    </div>`).join('')}`).join('');

const chips = [
  { k: 'feed', label: '喂养' }, { k: 'sleep', label: '睡眠' }, { k: 'diaper', label: '尿片' }
].map(c => `<div class="rc-chip">${c.label}</div>`).join('');

const body = `
  <div class="zone-head"><div class="t">最近记录</div><div class="link">共 ${recs.length} 条</div></div>
  <div class="cd-card ${cd.over ? 'over' : ''}">
    <div class="cd-head"><div class="cd-k">距下次喂奶</div><div class="cd-badge">${cd.badge}</div></div>
    <div class="cd-main">${cd.text}</div>
    <div class="cd-sub">${cd.sub}</div>
  </div>
  <div class="card sum-card">
    <div class="sum-head"><div class="sum-t">当日汇总 · 今天</div><div class="sum-c">共 ${sum.total} 条</div></div>
    ${sumHtml}
  </div>
  <div class="rec-filter">
    <div class="rf-chip">今天</div><div class="rf-chip on">近7天</div><div class="rf-chip">全部</div>
  </div>
  <div class="rec-chips"><div class="rc-chip on">全部</div>${chips}</div>
  <div class="card tl-card">${dayHtml}</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${css('app.wxss')}
${css('pages/log/log.wxss')}
${dark ? (darkTokens(css('app.wxss')) + darkTokens(css('pages/log/log.wxss'))) : ''}
.app{padding:16px 24px 40px;}
</style></head><body><div class="app">${body}</div></body></html>`;

fs.writeFileSync(ROOT + (dark ? 'work/preview/log_tl_dark.html' : 'work/preview/log_tl.html'), html, 'utf8');
console.log('written', dark, 'groups', groups.length, 'cd', cd.text);

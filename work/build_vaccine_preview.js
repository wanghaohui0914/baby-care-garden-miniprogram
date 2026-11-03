// 疫苗面板静态预览：真实排期数据 + 真实 WXSS，核对方案卡、统计条、自定义清单、排期行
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
const showCustom = process.argv.indexOf('--custom') >= 0;
const appCss = css('app.wxss');
const pageCss = css('pages/grow/grow.wxss');
const darkCss = dark ? (darkTokens(appCss) + darkTokens(pageCss)) : '';

const BIRTH = '2026-08-14';
const TODAY = '2026-10-26';
const done = { 'hepb-1': '2026-08-14', 'bcg-1': '2026-08-15', 'hepb-2': '2026-09-16' };
const dates = { 'dtap-1': TODAY };   // 制造「今天该打」
const sched = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: [], dates, doneMap: done, today: TODAY
});
const sums = vaccine.schemeSummaries(BIRTH);
const custom = vaccine.customCatalog(['pcv13', 'var', 'rv']);
const pending = sched.items.filter(x => !x.done);
const doneList = sched.items.filter(x => x.done);

const schemeHtml = sums.map(s => `
  <div class="vac-scheme${s.id === 'free' ? ' on' : ''}">
    <div class="vs-top"><span class="vs-name">${s.name}</span><span class="vs-tag">${s.tag}</span></div>
    <div class="vs-meta">${s.injects} 针${s.orals ? ' + ' + s.orals + ' 口服' : ''}</div>
    <div class="vs-meta">防 ${s.diseases} 种病 · 自费 ${s.paid} 剂</div>
  </div>`).join('') + `
  <div class="vac-scheme">
    <div class="vs-top"><span class="vs-name">自定义</span><span class="vs-tag">自选</span></div>
    <div class="vs-meta">3 种疫苗</div>
    <div class="vs-meta">自己勾选，随时加减</div>
  </div>`;

const rowHtml = (it, isDone) => `
  <div class="vac-row${isDone ? ' done' : ''}${it.overdue ? ' over' : ''}">
    <div class="vac-date">
      <span class="vdate">${isDone ? it.doneDate : it.dueDate}</span>
      ${it.isToday ? '<span class="vflag today">今天</span>' : ''}
      ${it.overdue && !isDone ? '<span class="vflag over">已过期</span>' : ''}
    </div>
    <div class="vac-main">
      <div class="vac-name">${it.name}</div>
      <div class="vac-sub">${it.label} · 约 ${it.month} 月龄</div>
    </div>
    <div class="vac-tag ${isDone ? 'done' : (it.free ? 'free' : 'paid')}">${isDone ? '已接种' : (it.free ? '免费' : '自费')}</div>
    <div class="vac-check${isDone ? ' on' : ''}">${isDone ? '✓' : ''}</div>
  </div>`;

const stats = sched.stats;
const body = `
  <div class="vac-due">
    <div class="vd-t">今天该打</div>
    <span class="vd-item">百白破疫苗 · 第 1 剂</span>
    <div class="vd-tip">记得带接种证；具体以接种门诊安排为准</div>
  </div>

  <div class="zone-head"><div class="t">接种方案</div><div class="link">点一下切换</div></div>
  <div class="vac-schemes">${schemeHtml}</div>

  <div class="vac-stats">
    <div class="vs-cell"><span class="vsc-n">${stats.doses}</span><span class="vsc-k">总剂次</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.injects}</span><span class="vsc-k">注射</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.orals}</span><span class="vsc-k">口服</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.free}</span><span class="vsc-k">免费</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.paid}</span><span class="vsc-k">自费</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.diseases}</span><span class="vsc-k">防病种</span></div>
  </div>
  <div class="vac-desc">一类疫苗全部打完，不花钱</div>

  ${showCustom ? `
  <div class="zone-head"><div class="t">选择疫苗（3）</div><div class="link">勾选即加入</div></div>
  ${custom.map(p => `
    <div class="vac-pick${p.checked ? ' on' : ''}">
      <div class="vp-check">${p.checked ? '✓' : ''}</div>
      <div class="vp-main">
        <div class="vp-name">${p.name}</div>
        <div class="vp-sub">${p.doses} 剂 · 防 ${p.diseases.length} 种病</div>
      </div>
      <div class="vp-tag ${p.free ? 'free' : 'paid'}">${p.free ? '免费' : '自费'}</div>
    </div>`).join('')}
  ` : ''}

  <div class="zone-head"><div class="t">待接种（${pending.length}）</div><div class="link">点日期可改</div></div>
  ${pending.slice(0, 8).map(it => rowHtml(it, false)).join('')}

  <div class="acc-head">
    <div class="ah-l">已接种（${doneList.length}）</div>
    <div class="ah-arrow">›</div>
  </div>

  <div class="plan-tip">排期依据《国家免疫规划疫苗儿童免疫程序及说明（2021 年版）》与常见疫苗说明书整理，仅作计划与提醒；具体以接种门诊安排为准。点日期可随时修改。</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:10px 24px 40px;}
.sheet{position:static;transform:none;max-height:none;border-radius:0;padding:10px 6px 30px;box-shadow:none;background:transparent;}
.sheet .s-body{max-height:none;overflow:visible;}
*{animation:none !important;}
</style></head><body><div class="app">
<div class="sheet show"><div class="s-body">${body}</div></div>
</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'vaccine_dark.html' : (showCustom ? 'vaccine_custom.html' : 'vaccine.html');
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

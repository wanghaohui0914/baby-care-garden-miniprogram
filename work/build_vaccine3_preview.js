// 疫苗面板 v3（方案收起 + 追加疫苗）静态预览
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

const BIRTH = '2026-08-14';
const TODAY = '2026-10-26';
const done = { 'hepb-1': '2026-08-14', 'bcg-1': '2026-08-15', 'hepb-2': '2026-09-16' };
const extras = ['var', 'ev71'];
const sched = vaccine.buildSchedule({
  birth: BIRTH, scheme: 'free', custom: extras, dates: { 'dtap-1': TODAY }, doneMap: done, today: TODAY
});
const stats = sched.stats;
const pending = sched.items.filter(x => !x.done);
const extraText = extras.map(id => vaccine.productById(id).name.replace(/（.*?）/, '')).join('、');

const rows = pending.slice(0, 6).map(it => `
  <div class="vac-row${it.overdue ? ' over' : ''}">
    <div class="vac-date">
      <span class="vdate">${it.dueDate}</span>
      ${it.isToday ? '<span class="vflag today">今天</span>' : ''}
      ${it.overdue ? '<span class="vflag over">已过期</span>' : ''}
    </div>
    <div class="vac-main">
      <div class="vac-name">${it.name}</div>
      <div class="vac-sub">${it.label} · 约 ${it.month} 月龄</div>
    </div>
    <div class="vac-tag ${it.free ? 'free' : 'paid'}">${it.free ? '免费' : '自费'}</div>
    <div class="vac-check"></div>
  </div>`).join('');

const body = `
  <div class="vac-due">
    <div class="vd-t">今天该打</div>
    <span class="vd-item">百白破疫苗 · 第 1 剂</span>
    <div class="vd-tip">记得带接种证；具体以接种门诊安排为准</div>
  </div>

  <div class="vac-current">
    <div class="vc-main">
      <div class="vc-name">免费基础</div>
      <div class="vc-sub">${stats.injects} 针 + ${stats.orals} 口服 · 防 ${stats.diseases} 种病 · 自费 ${stats.paid} 剂</div>
      <div class="vc-tip">点此可切换方案（免费 / 少打针 / 全覆盖 / 自定义）</div>
    </div>
  </div>

  <div class="vac-extra">
    <div class="ve-main">
      <div class="ve-title">追加疫苗</div>
      <div class="ve-sub">已追加 2 种：${extraText}</div>
    </div>
    <div class="ve-btn">管理 ›</div>
  </div>

  <div class="vac-stats">
    <div class="vs-cell"><span class="vsc-n">${stats.doses}</span><span class="vsc-k">总剂次</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.injects}</span><span class="vsc-k">注射</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.orals}</span><span class="vsc-k">口服</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.free}</span><span class="vsc-k">免费</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.paid}</span><span class="vsc-k">自费</span></div>
    <div class="vs-cell"><span class="vsc-n">${stats.diseases}</span><span class="vsc-k">防病种</span></div>
  </div>

  <div class="zone-head"><div class="t">待接种（${pending.length}）</div><div class="link">点日期可改</div></div>
  ${rows}

  <div class="acc-head"><div class="ah-l">已接种（3）</div><div class="ah-arrow">›</div></div>
  <div class="plan-tip">排期依据《国家免疫规划疫苗儿童免疫程序及说明（2021 年版）》与常见疫苗说明书整理，仅作计划与提醒；具体以接种门诊安排为准。点日期可随时修改。</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;background:${dark ? '#171D14' : '#F3EFE4'};}
${appCss}
${pageCss}
${darkCss}
.app{padding:12px 24px 40px;}
*{animation:none !important;}
</style></head><body><div class="app">${body}</div></body></html>`;

const out = path.join(__dirname, 'preview');
fs.mkdirSync(out, { recursive: true });
const name = dark ? 'vaccine3_dark.html' : 'vaccine3.html';
fs.writeFileSync(path.join(out, name), html, 'utf8');
console.log('written', name);

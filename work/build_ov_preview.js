/**
 * 今日概览卡 / 轻量倒计时行 / 日期行 的静态视觉预览（不是运行小程序，是拿真实 wxss 渲染的核对稿）
 * 目的：在模拟器自动化不可用的环境下，用真实样式在浏览器里 1:1（750px 视口，1rpx=1px）看排版
 * 用法：node work/build_ov_preview.js  → work/preview/ov_mock.html
 */
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
function css(file) {
  return fs.readFileSync(path.join(root, file), 'utf8')
    .replace(/(\d*\.?\d+)rpx/g, '$1px')
    .replace(/env\(safe-area-inset-bottom\)/g, '0px')
    .replace(/\bpage\s*\{/g, 'body{');
}
var APP = css('app.wxss');
var HOME = css('pages/home/home.wxss');
var LOG = css('pages/log/log.wxss');

function stats(items) {
  return items.map(function (it) {
    return '<div class="ov-cell sp-' + it.cls + '">' +
      '<div class="oc-v"><span class="oc-n">' + it.n + '</span>' +
      (it.u ? '<span class="oc-u">' + it.u + '</span>' : '') + '</div>' +
      '<div class="oc-l">' + it.label + '</div></div>';
  }).join('');
}
var S4 = stats([
  { n: '320', u: 'ml', label: '今日奶量', cls: 'sun' },
  { n: '5', u: '次', label: '喂奶次数', cls: 'leaf' },
  { n: '6.3', u: 'h', label: '睡眠时长', cls: 'sky' },
  { n: '4', u: '次', label: '尿布次数', cls: 'blossom' }
]);
var S4_EMPTY = stats([
  { n: '—', u: 'ml', label: '今日奶量', cls: 'sun' },
  { n: '0', u: '次', label: '喂奶次数', cls: 'leaf' },
  { n: '—', u: 'h', label: '睡眠时长', cls: 'sky' },
  { n: '0', u: '次', label: '尿布次数', cls: 'blossom' }
]);

function ovCard(grid, hour, min) {
  return '<div class="card ov-card">' +
    '<div class="ov-head"><div class="ov-t">今日概览</div>' +
    '<div class="ov-gap"><span class="og-ico">🕘</span><span class="og-txt">每 3 小时提醒</span><span class="og-arrow">›</span></div></div>' +
    '<div class="ov-body">' +
    '<div class="ring-wrap"><canvas class="ring-canvas" width="300" height="300"></canvas>' +
    '<div class="ring-center"><div class="rc-label">上次喂奶</div>' +
    '<div class="rc-value mono">' + hour + '<span class="rc-unit">h</span>' + min + '<span class="rc-unit">m</span></div></div></div>' +
    '<div class="ov-grid">' + grid + '</div></div>' +
    '<div class="legend"><div class="lg"><div class="lg-dot" style="background:#7BA05B"></div>喂奶</div>' +
    '<div class="lg"><div class="lg-dot" style="background:#5E8BA6"></div>睡眠</div>' +
    '<div class="lg"><div class="lg-dot" style="background:#CF8493"></div>尿布</div></div>' +
    '</div>';
}
function ftCard() {
  var kinds = ['母乳亲喂', '母乳瓶喂', '配方奶', '吸奶'];
  return '<div class="section ft-card"><div class="zone-head"><div class="t">喂奶计时</div>' +
    '<div class="link">点一下开始 · 结束自动记一条</div></div><div class="ft-kinds">' +
    kinds.map(function (k) { return '<div class="ft-kind"><span style="font-size:40px">🍼</span><span>' + k + '</span></div>'; }).join('') +
    '</div></div>';
}
function cdl(over) {
  return over
    ? '<div class="cdl over"><div class="cdl-dot"></div><span class="cdl-main">该喂了 · 已超过 25分钟</span><span class="cdl-side">建议间隔 3 小时</span></div>'
    : '<div class="cdl"><div class="cdl-dot"></div><span class="cdl-main">距下次约 42分钟</span><span class="cdl-side">预计 18:30 再喂</span></div>';
}
function quickRow() {
  return '<div class="section"><div class="zone-head"><div class="t">快捷记录</div><div class="link">一键记一笔</div></div>' +
    '<div class="quick">' + ['喂奶', '睡眠', '尿布', '外出'].map(function (t) {
      return '<button class="q"><span style="font-size:44px">🌱</span><span>' + t + '</span></button>';
    }).join('') + '</div></div>';
}
function sheetRow(label) {
  return '<div class="field-row time-row">' +
    '<div class="field date-field"><span class="label">日期</span>' +
    '<div class="input picker-val">2026-10-30</div></div>' +
    '<div class="field time-field"><span class="label">' + label + '</span>' +
    '<div class="input picker-val">15:30</div></div>' +
    '<div class="now-btn-wrap"><view class="now-btn" hover-class="now-btn-press">此刻</view></div></div>';
}
function numRow() {
  return '<div class="field"><span class="label">奶量</span><div class="input-unit">' +
    '<input class="input" value="120" /><span class="unit">ml</span></div></div>';
}

var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
  'body{width:750px;margin:0;}' +
  'div,span{margin:0;}' +
  'button{border:none;background:transparent;font-family:inherit;padding:0;margin:0;}' +
  APP + HOME + LOG +
  '.taglab{font-size:24px;color:#888;padding:12px 0 4px;font-family:monospace;}' +
  '.app{min-height:auto !important;}' +
  '.sheetdemo{background:var(--card);padding:20px 36px 30px;margin:0 -36px;}' +
  '</style></head><body>' +
  '<div class="app theme-spring">' +
  '<div class="taglab">A · 浅色 · 新首屏（今日概览 → 轻量倒计时 → 喂奶计时 → 快捷记录）</div>' +
  '<div class="topbar"><div class="sprout"></div><div class="topbar-main"><div class="brand-name">生长花园</div>' +
  '<div class="brand-sub">宝宝喂养台 · 第 68 天 · 10月30日</div></div></div>' +
  ovCard(S4, '2', '18') + cdl(false) + ftCard() + quickRow() +
  '<div class="taglab">B · 浅色 · 无记录态（概览卡数字为 —）+ 倒计时超时告警</div>' +
  ovCard(S4_EMPTY, '--', '--') + cdl(true) +
  '<div class="taglab">C · 浅色 · 录入面板「日期 / 时间 / 此刻」（与数值输入行比对高度）</div>' +
  '<div class="sheetdemo">' + numRow() + sheetRow('时间') + '</div>' +
  '<div class="taglab">D · 浅色 · 长标签「入睡时间」，日期取最长 2026-10-30</div>' +
  '<div class="sheetdemo">' + sheetRow('入睡时间') + '</div>' +
  '</div>' +
  '<div class="app theme-spring dark">' +
  '<div class="taglab">E · 暗色 · 概览卡 + 倒计时（正常 / 超时）</div>' +
  ovCard(S4, '2', '18') + cdl(false) + cdl(true) + ftCard() +
  '<div class="taglab">F · 暗色 · 日期行</div>' +
  '<div class="sheetdemo">' + sheetRow('时间') + '</div>' +
  '</div>' +
  '<script>' +
  'function drawRing(cv){var size=cv.width,s=size/260,cx=130*s,cy=130*s;var ctx=cv.getContext("2d");' +
  'ctx.clearRect(0,0,size,size);' +
  'ctx.strokeStyle="#E6E0CE";ctx.lineWidth=1.5*s;ctx.beginPath();ctx.arc(cx,cy,120*s,0,Math.PI*2);ctx.stroke();' +
  'ctx.strokeStyle="#F8F4E8";ctx.lineWidth=12*s;ctx.beginPath();ctx.arc(cx,cy,96*s,0,Math.PI*2);ctx.stroke();' +
  'function ang(hh){return (hh/24)*Math.PI*2-Math.PI/2;}' +
  'ctx.strokeStyle="#A9CFE3";ctx.lineWidth=12*s;ctx.lineCap="round";ctx.globalAlpha=.75;' +
  'ctx.beginPath();ctx.arc(cx,cy,96*s,ang(13),ang(14.5));ctx.stroke();' +
  'ctx.beginPath();ctx.arc(cx,cy,96*s,ang(21),ang(24));ctx.stroke();ctx.globalAlpha=1;' +
  'ctx.fillStyle="#7BA05B";[7,9.5,12,15.5,18].forEach(function(x){var a=ang(x);' +
  'ctx.beginPath();ctx.arc(cx+78*s*Math.cos(a),cy+78*s*Math.sin(a),6*s,0,Math.PI*2);ctx.fill();});' +
  'ctx.fillStyle="#CF8493";[8,11,16,19.5].forEach(function(x){var a=ang(x);' +
  'ctx.beginPath();ctx.arc(cx+88*s*Math.cos(a),cy+88*s*Math.sin(a),3.5*s,0,Math.PI*2);ctx.fill();});' +
  'var a2=ang(16.4);ctx.strokeStyle="#E8B13A";ctx.lineWidth=3*s;ctx.beginPath();' +
  'ctx.moveTo(cx+62*s*Math.cos(a2),cy+62*s*Math.sin(a2));ctx.lineTo(cx+96*s*Math.cos(a2),cy+96*s*Math.sin(a2));ctx.stroke();' +
  'ctx.fillStyle="#F2C14E";ctx.beginPath();ctx.arc(cx+96*s*Math.cos(a2),cy+96*s*Math.sin(a2),4.5*s,0,Math.PI*2);ctx.fill();}' +
  'document.querySelectorAll(".ring-canvas").forEach(function(c){drawRing(c);});' +
  'try{' +
  'var g=document.querySelector(".ov-grid"),c1=document.querySelector(".ov-cell"),b=document.querySelector(".ov-body"),w=document.querySelector(".ov-card"),n=document.querySelector(".oc-n"),inp=document.querySelector(".input"),nb=document.querySelector(".now-btn");' +
  'var dbg=document.createElement("div");dbg.id="dbg";dbg.style.cssText="position:fixed;top:0;left:0;background:#fff;color:#000;font-size:14px;z-index:99;padding:4px";' +
  'dbg.textContent="card="+w.offsetWidth+" body="+b.offsetWidth+" grid="+g.offsetWidth+" cell="+c1.offsetWidth+" num="+n.offsetWidth+" inputH="+inp.offsetHeight+" nowbtn="+nb.offsetWidth+"x"+nb.offsetHeight;' +
  'document.body.appendChild(dbg);document.title=dbg.textContent;}' +
  'catch(e){document.title="ERR:"+e.message;}' +
  '</script></body></html>';

var out = path.join(root, 'work/preview');
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true });
var f = path.join(out, 'ov_mock.html');
fs.writeFileSync(f, html);
console.log('written', f, html.length);

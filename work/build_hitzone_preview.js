/**
 * ①「此刻」触控热区示意稿  +  ② 保存按钮文案核对稿
 *
 * 目的：模拟器自动化不可用时，用【真实 wxss】在浏览器里按 750px 视口（1rpx = 1px）1:1 还原，
 *      并把微信小程序 button 的【官方基线样式】一起加载进来（button 自带 overflow:hidden，
 *      热区能不能真的撑出去，是这次要验证的关键点）。
 *
 * 用法：node work/build_hitzone_preview.js
 *      产物：work/preview/hz_hot_light.html / hz_hot_dark.html / hz_hot_se320.html
 *            work/preview/hz_save_light.html / hz_save_dark.html
 *      量到的数字：写进页面 <pre id="M">，用
 *            msedge --headless=new --dump-dom file:///.../hz_hot_light.html  读出来
 *
 * 核稿里给 ::before 上了半透明底色【只是为了让人看见热区边界】，真机代码里它是全透明的。
 */
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');

function rpxCss(text, scale) {
  return text
    .replace(/(\d*\.?\d+)rpx/g, function (m, v) { return (parseFloat(v) * scale).toFixed(3) + 'px'; })
    .replace(/env\(safe-area-inset-bottom\)/g, '0px')
    .replace(/\bpage\s*\{/g, 'body{');
}
function read(file, scale) {
  return rpxCss(fs.readFileSync(path.join(root, file), 'utf8'), scale || 1);
}

// 微信小程序 button 原生基线样式（真机上一定生效，核稿必须带上，否则 overflow:hidden 看不出来）
var WX_BUTTON_BASE =
  'button{position:relative;display:block;margin-left:auto;margin-right:auto;' +
  'padding-left:14px;padding-right:14px;box-sizing:border-box;font-size:18px;' +
  'text-align:center;text-decoration:none;line-height:2.55555556;border-radius:5px;' +
  '-webkit-tap-highlight-color:transparent;overflow:hidden;color:#000000;background-color:#f8f8f8;}';

// ===== 核稿专用样式 =====
var PREVIEW_CSS =
  // 让 sheet 落在文档流里，好整套录面板连 s-body 一起 1:1 还原（s-body 的 overflow 是这次的关键）
  // 核稿里 home.wxss 与 log.wxss 是同时加载的，两份都有 .field-row{gap:20rpx} / .time-row{gap:16rpx}，
  // 后加载的那份会把前一份的 .time-row 盖掉；真机上每页只加载自己那一份，间距是 16rpx —— 这里钉死，别让核稿失真
  '.mock .field-row.time-row{gap:16rpx;}' +
  // sheet 按真机宽度铺满（.app 自带 padding 会把 sheet 挤窄，导致这一行比真机还窄，看不出真实比例）
  '.app.mock{padding:0 !important;}' +
  '.mock .sheet{position:static !important;transform:none !important;border-radius:32rpx !important;' +
  '  max-height:none !important;}' +
  '.mock .s-head{margin-bottom:24rpx;}' +
  '.mock .s-body{max-height:none !important;}' +
  '.mock .sheet-mask{display:none;}' +
  // 把 ::before 热区染色画出来（真机是全透明），box-sizing 锁 border-box，画多少就是多少
  '.now-btn::before{box-sizing:border-box;}' +
  '.v1 .now-btn::before{background:rgba(122,160,91,.20);border:2rpx dashed rgba(90,120,66,.95);}' +
  '.v2 .now-btn::before{right:-16rpx;background:rgba(90,120,66,.14);border:2rpx dashed rgba(90,120,66,.6);}' +
  '.v3 .now-btn::before{left:-32rpx;background:rgba(196,86,76,.16);border:2rpx dashed rgba(196,86,76,.9);}' +
  // 时间格的右侧边界线：用来证明「往左扩 16rpx 刚好贴到边界、再扩就压住输入框」
  '.v1 .time-field .input,.v2 .time-field .input,.v3 .time-field .input{position:relative;}' +
  // s-body 内容右边界线：用来证明「往右扩多少都会被 overflow 裁掉」
  '.edgeR{position:relative;}' +
  '.edgeR::after{content:"";position:absolute;top:0;bottom:0;right:0;width:2rpx;background:#C4564C;z-index:5;}' +
  // 「罪证」标注
  '.crosshatch{position:absolute;z-index:6;pointer-events:none;' +
  '  background:repeating-linear-gradient(45deg,rgba(196,86,76,.35) 0 6rpx,rgba(196,86,76,0) 6rpx 12rpx);}' +
  '.note-box{position:absolute;z-index:7;font:19rpx/1.5 Consolas,monospace;color:#8a3b32;' +
  '  background:rgba(255,255,255,.92);border:1rpx solid #C4564C;border-radius:10rpx;padding:6rpx 10rpx;}' +
  '.ok-box{position:absolute;z-index:7;font:19rpx/1.5 Consolas,monospace;color:#41602c;' +
  '  background:rgba(255,255,255,.92);border:1rpx solid #7BA05B;border-radius:10rpx;padding:6rpx 10rpx;}' +
  '.lab{font-size:22px;font-weight:700;color:#111;background:#fffbe8;padding:8px 12px;margin:18px 0 0;' +
    'font-family:Consolas,monospace;border-left:6px solid #F2C14E;}' +
  '.lab b{color:#B4553F;}' +
  '.cap{font-size:19px;font-family:Consolas,monospace;color:#6b6b6b;padding:8px 4px 0;}' +
  '.app.dark .cap{color:#9aa88f;}' +
  '.tbl{width:100%;border-collapse:collapse;font:19px/1.6 Consolas,monospace;margin:10px 0 0;}' +
  '.tbl th,.tbl td{border:1px solid #ddd;padding:8px 10px;text-align:left;vertical-align:top;}' +
  '.tbl th{background:#F4F1E6;color:#334;font-weight:700;}' +
  '.app.dark .tbl th{background:#2b3129;color:#dfe7d8;}' +
  '.app.dark .tbl td{border-color:#4a5446;color:#dfe7d8;}' +
  '.del{color:#B4553F;text-decoration:line-through;}' +
  '.add{color:#3f6b2a;font-weight:700;}' +
  '.keep{color:#6b6b6b;}' +
  '#M{font:13px Consolas,monospace;background:#111;color:#8f8;padding:10px;white-space:pre;}';

function page(opts) {
  var scale = opts.scale || 1;
  var w = Math.round(750 * scale);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'html,body{margin:0;padding:0;}body{width:' + w + 'px;}' +
    'div,span,text{box-sizing:content-box;}' +
    'picker{display:block;}' +
    WX_BUTTON_BASE +
    read('app.wxss', scale) +
    read('pages/home/home.wxss', scale) + read('pages/log/log.wxss', scale) +
    read('pages/me/me.wxss', scale) + read('pages/garden/garden.wxss', scale) +
    read('components/save-feedback/index.wxss', scale) +
    rpxCss(PREVIEW_CSS, scale) +
    '.section,.ov-card,.baby-prompt,.feed-slide{animation:none !important;}' +
    '.app{min-height:auto !important;}' +
    '</style></head><body>' + opts.body.replace(/__SCALE__/g, String(scale)) + '</body></html>';
}

// ---------- 片段：与真机 wxml 同构的一行「日期 / 时间 / 此刻」 ----------
function box(t) { return '<div class="input picker-val">' + t + '</div>'; }
function timeRow(label, extraCls) {
  return '<div class="field-row time-row ' + (extraCls || '') + '">' +
    '<div class="field date-field"><span class="label">日期</span><picker>' +
    box('2026-10-30') + '</picker></div>' +
    '<div class="field time-field"><span class="label">' + (label || '时间') + '</span><picker>' +
    box('15:30') + '</picker></div>' +
    '<div class="now-btn-wrap"><button class="now-btn">此刻</button></div></div>';
}
function sfBtn(text, cls) {
  return '<div class="sf"><div class="sf-btn sf-btn--idle"><span class="sf-label ' + (cls || '') + '">' +
    text + '</span></div></div>';
}
// 完整的 sheet（连 s-body 一起，才有那个要命的 overflow）
function sheet(title, bodyHtml) {
  return '<div class="sheet show"><div class="grab"></div>' +
    '<div class="s-head"><div class="s-title">' + title + '</div>' +
    '<div class="s-close">✕</div></div>' +
    '<div class="s-body edgeR">' + bodyHtml + '</div></div>';
}
var foodField = '<div class="field"><span class="label">辅食内容</span>' +
  '<input class="input food-input" value="南瓜泥" /></div>';

// ---------- 量尺脚本 ----------
var MEASURE_LINES = [
  '<pre id="M">measuring…</pre><script>',
  'try{',
  'var out=[];function line(t){out.push(t);}',
  'function hot(k,sel){',
  ' var btn=document.querySelector(sel+" .now-btn");if(!btn)return null;',
  ' var b=btn.getBoundingClientRect();var cs=getComputedStyle(btn,"::before");',
  ' var L=parseFloat(cs.left),R=parseFloat(cs.right),T=parseFloat(cs.top),B=parseFloat(cs.bottom);',
  ' var ov=getComputedStyle(btn).overflow;',
  ' var W=Math.round((b.width-L-R)*10)/10,H=Math.round((b.height-T-B)*10)/10;',
  ' var row=document.querySelector(sel).getBoundingClientRect();',
  ' var ti=document.querySelector(sel+" .time-field .input").getBoundingClientRect();',
  ' var sb=document.querySelector(sel).closest(".s-body");',
  ' var sbr=sb?sb.getBoundingClientRect():null;',
  ' var sbrPad=sb?parseFloat(getComputedStyle(sb).paddingRight):0;',
  ' var next=document.querySelector(sel).nextElementSibling;',
  ' var nr=next?next.getBoundingClientRect():null;',
  ' line("["+k+"] 视觉按钮 "+Math.round(b.width*10)/10+"x"+Math.round(b.height*10)/10+"  overflow="+ov);',
  ' line("["+k+"] ::before L/R/T/B = "+L+"/"+R+"/"+T+"/"+B+"   热区 = "+W+"x"+H);',
  ' line("["+k+"] 热区左边界 - 时间格右边界 = "+Math.round((b.left+L-ti.right)*10)/10+"  (>=0 没压住时间输入框 / <0 压住了)");',
  ' if(sbr)line("["+k+"] 内容右边界 - 热区右边界 = "+Math.round((sbr.right-sbrPad-(b.right-R))*10)/10+"  (<0 被 .s-body 的 overflow 裁掉)");',
  ' line("["+k+"] 行顶 - 热区顶 = "+Math.round((b.top+T-row.top)*10)/10+"  (>=0 没超出这一行)");',
  ' if(nr)line("["+k+"] 下一个元素顶 - 热区底 = "+Math.round((nr.top-(b.bottom-B))*10)/10+"  (>=0 没压住下面的元素)");',
  'var S=__SCALE__;',
  ' [375,320].forEach(function(w){var fr=function(n){return (n/S*w/750).toFixed(1)};',
  '  line("["+k+"] "+w+"pt 屏：视觉 "+fr(b.width)+"x"+fr(b.height)+"pt   热区 "+fr(W)+"x"+fr(H)+"pt");});',
  ' return {b:b,W:W,H:H,L:L,R:R,T:T,B:B};',
  '}',
  '[["当前实现",".v1"],["否决·左右各扩",".v2"],["否决·左扩32",".v3"]].forEach(function(p){hot(p[0],p[1]);});',
  'document.querySelectorAll("[data-cap]").forEach(function(e){',
  ' var k=e.getAttribute("data-cap");var r=hot(k,"."+k);if(!r)return;',
  ' e.textContent="实测 · 此刻视觉 "+Math.round(r.b.width*10)/10+"x"+Math.round(r.b.height*10)/10+"  触控热区 "+r.W+"x"+r.H+"  左扩 "+(-r.L)+" 上扩 "+(-r.T)+" 右扩 "+(-r.R)+" 下扩 "+(-r.B);',
  '});',
  'document.getElementById("M").textContent=out.join("\\n");',
  '}catch(e){document.getElementById("M").textContent="ERR "+(e&&e.message);}',
  '</script>'
];
var MEASURE = MEASURE_LINES.join('');

// ================= 稿 1：热区示意 =================
function bodyHot() {
  return '<div class="app theme-spring mock">' +
    '<div class="lab">稿1-A · 亮色 · <b>当前实现</b>：视觉仍是 76×96 虚线框，半透明绿区 = 真机可点范围</div>' +
    sheet('记录辅食', foodField + timeRow('时间', 'v1') + sfBtn('保存')) +
    '<div class="cap" data-cap="v1"></div>' +
    '<div class="lab">稿1-B · 亮色 · <b>否决方案①</b>：左右各扩 16rpx —— 右边 16rpx 被 .s-body（overflow-y:auto ⇒ overflow-x 计算值变 auto）裁掉，点了没反应；红色竖线是内容右边界</div>' +
    sheet('记录辅食', foodField + timeRow('时间', 'v2') + sfBtn('保存')) +
    '<div class="cap" data-cap="v2"></div>' +
    '<div class="lab">稿1-C · 亮色 · <b>否决方案②</b>：左边扩 32rpx —— 红斜线区压住「时间」输入框，会抢掉它的点击</div>' +
    sheet('记录辅食', foodField + timeRow('时间', 'v3') + sfBtn('保存')) +
    '<div class="cap" data-cap="v3"></div>' +
    '</div>' +
    '<div class="app theme-spring dark mock">' +
    '<div class="lab">稿1-D · 暗色 · <b>当前实现</b>（视觉与亮色完全一致，热区是无形的，只影响可点范围）</div>' +
    sheet('记录辅食', foodField + timeRow('时间', 'v1') + sfBtn('保存')) +
    '</div>' + MEASURE;
}
var bodyHotSe320 = bodyHot;

// ================= 稿 2：保存文案核对 =================
function saveTable() {
  var rows = [
    ['home.wxml:279', '首页 · 喂养', "{{editing ? '保存修改' : '保存记录'}}", "{{editing ? '保存修改' : '保存'}}", '改'],
    ['home.wxml:334', '首页 · 睡眠（手工补录）', "{{editing ? '保存修改' : '保存记录'}}", "{{editing ? '保存修改' : '保存'}}", '改（清单外第 9 处）'],
    ['home.wxml:404', '首页 · 尿布', "{{editing ? '保存修改' : '保存'}}", "{{editing ? '保存修改' : '保存'}}", '原本就是 · 不动'],
    ['log.wxml:168', '记录页 · 辅食', "{{editing ? '保存修改' : '保存'}}", "{{editing ? '保存修改' : '保存'}}", '原本就是 · 不动'],
    ['log.wxml:216', '记录页 · 随手记', "{{editing ? '保存修改' : '保存'}}", "{{editing ? '保存修改' : '保存'}}", '原本就是 · 不动'],
    ['log.wxml:314', '记录页 · 喂养', '保存记录', '保存', '改'],
    ['log.wxml:359', '记录页 · 外出', '保存', '保存', '原本就是 · 不动'],
    ['log.wxml:401', '记录页 · 睡眠', '保存记录', '保存', '改'],
    ['log.wxml:456', '记录页 · 尿布', '保存记录', '保存', '改'],
    ['home.wxml:452', '首页 · 奶量 sheet 完成按钮（.ft-btn，不是 save-feedback）', '保存记录', '保存记录', '<span class="keep">未改 · 本次范围外</span>']
  ];
  return '<table class="tbl"><tr><th>位置</th><th>面板</th><th>改前</th><th>改后</th><th>处理</th></tr>' +
    rows.map(function (r) {
      var changed = r[4].indexOf('改') === 0;
      return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td>' +
        '<td class="' + (changed ? 'del' : '') + '">' + r[2].replace(/</g, '&lt;') + '</td>' +
        '<td class="' + (changed ? 'add' : '') + '">' + r[3].replace(/</g, '&lt;') + '</td>' +
        '<td>' + (r[4].indexOf('<') === 0 ? r[4] : (changed ? '<span class="add">已改</span>' : '<span class="keep">不动</span>')) +
        '</td></tr>';
    }).join('') + '</table>';
}
function bodySave() {
  return '<div class="app theme-spring mock">' +
    '<div class="lab">稿2-A · 亮色 · 保存按钮文案核对（10 处：9 处 save-feedback + 1 处范围外的 .ft-btn）</div>' +
    saveTable() +
    '<div class="lab">稿2-B · 亮色 · 非编辑态：改前「保存记录」→ 改后「保存」（用真机组件渲染，不是画出来的方块）</div>' +
    '<div style="padding:0 36rpx">' + sfBtn('保存记录', 'del') +
    '<div style="height:20rpx"></div>' + sfBtn('保存', 'add') + '</div>' +
    '<div class="lab">稿2-C · 亮色 · 编辑态：<b>保持「保存修改」不变</b></div>' +
    '<div style="padding:0 36rpx">' + sfBtn('保存修改') + '</div>' +
    '</div>' +
    '<div class="app theme-spring dark mock">' +
    '<div class="lab">稿2-D · 暗色 · 非编辑态（同上）/ 编辑态</div>' +
    '<div style="padding:0 36rpx">' + sfBtn('保存', 'add') +
    '<div style="height:20rpx"></div>' + sfBtn('保存修改') + '</div>' +
    saveTable() +
    '</div>' + MEASURE;
}

var out = path.join(root, 'work/preview');
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true });

// 亮/暗拆两张：拼在一张里截图会把两套主题压进同一张图
var DARK = '<div class="app theme-spring dark mock">';
function split(b) {
  var i = b.indexOf(DARK);
  if (i < 0) return { light: b, dark: b };
  return { light: b.slice(0, i) + MEASURE, dark: b.slice(i) };
}
var hL = split(bodyHot()), hS = split(bodySave());

var files = {
  'hz_hot_light.html': page({ body: hL.light }),
  'hz_hot_dark.html': page({ body: hL.dark }),
  'hz_hot_se320.html': page({ body: split(bodyHotSe320()).light, scale: 320 / 750 }),
  'hz_save_light.html': page({ body: hS.light }),
  'hz_save_dark.html': page({ body: hS.dark })
};
Object.keys(files).forEach(function (n) {
  fs.writeFileSync(path.join(out, n), files[n]);
  console.log('written', n, files[n].length);
});
console.log('取实测数字：msedge --headless=new --dump-dom file:///' +
  path.join(out, 'hz_hot_light.html').replace(/\\/g, '/') + ' | findstr /C:"热区"');

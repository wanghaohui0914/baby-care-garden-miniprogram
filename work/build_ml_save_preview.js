/**
 * 奶量 sheet 完成按钮文案核对稿（本次单点小改）
 * 目的：① 确认按钮文案已由「保存记录」变为「保存」
 *      ② 用真实 app.wxss + home.wxss 在 750px 视口（1rpx = 1px）1:1 还原按钮行，量出三个 .ft-btn 的实际宽度
 * 用法：node work/build_ml_save_preview.js
 *      产物：work/preview/ml_save.html  →  截图 work/preview/ml_save.png（750 宽）
 *      量测数字写在 <pre id="M">，用 msedge --headless=new --dump-dom 读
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

// 微信小程序 button 原生基线（真机一定生效）
var WX_BUTTON_BASE =
  'button{position:relative;display:block;margin-left:auto;margin-right:auto;' +
  'padding-left:14px;padding-right:14px;box-sizing:border-box;font-size:18px;' +
  'text-align:center;text-decoration:none;line-height:2.55555556;border-radius:5px;' +
  '-webkit-tap-highlight-color:transparent;overflow:hidden;color:#000000;background-color:#f8f8f8;}';

var PREVIEW_CSS =
  // sheet 落到文档流里，按真机宽度铺满
  '.app.mock{padding:0 !important;}' +
  '.mock .sheet{position:static !important;transform:none !important;border-radius:32rpx !important;max-height:none !important;margin-bottom:24rpx;}' +
  '.mock .s-head{margin-bottom:24rpx;}' +
  '.mock .s-body{max-height:none !important;}' +
  '.mock .sheet-mask{display:none;}' +
  '.lab{font-size:22px;font-weight:700;color:#111;background:#fffbe8;padding:8px 12px;margin:18px 0 0;' +
  'font-family:Consolas,monospace;border-left:6px solid #F2C14E;}' +
  '.lab b{color:#B4553F;}' +
  '.cap{font-size:19px;font-family:Consolas,monospace;color:#6b6b6b;padding:8px 4px 0;}' +
  '.ruler{position:relative;}' +
  '.ruler .ft-btn{outline:1rpx dashed rgba(90,120,66,.85);outline-offset:-2rpx;}' +
  '#M{font:13px Consolas,monospace;background:#111;color:#8f9;padding:10px;white-space:pre;}';

function page(body, scale) {
  scale = scale || 1;
  var w = Math.round(750 * scale);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'html,body{margin:0;padding:0;}body{width:' + w + 'px;}' +
    WX_BUTTON_BASE +
    read('app.wxss', scale) + read('pages/home/home.wxss', scale) +
    rpxCss(PREVIEW_CSS, scale) +
    '.section,.ov-card,.baby-prompt,.feed-slide{animation:none !important;}' +
    '.app{min-height:auto !important;}' +
    '</style></head><body>' + body + '</body></html>';
}

function sheet(title, bodyHtml) {
  return '<div class="sheet show"><div class="grab"></div>' +
    '<div class="s-head"><div class="s-title">' + title + '</div>' +
    '<div class="s-close">✕</div></div>' +
    '<div class="s-body">' + bodyHtml + '</div></div>';
}

function ftBtns() {
  return '<div class="ft-btns amt-btns ruler">' +
    '<button class="ft-btn ghost">暂停</button>' +
    '<button class="ft-btn ghost">继续计时</button>' +
    '<button class="ft-btn done">保存</button></div>';
}

function singleSide() {
  return '<div class="field"><span class="label">奶量</span>' +
    '<div class="input-unit"><input class="input" type="number" placeholder="0" />' +
    '<span class="unit">ml</span></div></div>' +
    '<div class="ft-quick">' +
    '<div class="ft-q">60</div><div class="ft-q">90</div>' +
    '<div class="ft-q">120</div><div class="ft-q">150</div></div>' +
    ftBtns();
}
function bothSides() {
  return '<div class="field"><span class="label">左侧</span>' +
    '<div class="input-unit"><input class="input" type="number" placeholder="0" /><span class="unit">ml</span></div></div>' +
    '<div class="field"><span class="label">右侧</span>' +
    '<div class="input-unit"><input class="input" type="number" placeholder="0" /><span class="unit">ml</span></div></div>' +
    '<div class="amt-hint">已填 → 左 80 · 右 未填（可只填一侧）</div>' +
    ftBtns();
}

var MEASURE = [
  '<pre id="M">measuring…</pre><script>',
  'try{var out=[];',
  'document.querySelectorAll(".ruler .ft-btn").forEach(function(b){',
  ' var r=b.getBoundingClientRect();',
  ' var cs=getComputedStyle(b);',
  ' out.push("[按钮] "+b.textContent+"  宽 "+Math.round(r.width*10)/10+"px  高 "+Math.round(r.height*10)/10+"px  flex="+cs.flex+"  文字宽="+Math.round(b.scrollWidth*10)/10+"px");',
  '});',
  'var row=document.querySelector(".ruler").getBoundingClientRect();',
  'out.push("[按钮行] 总宽 "+Math.round(row.width*10)/10+"px  gap="+getComputedStyle(document.querySelector(".ruler")).gap);',
  'document.getElementById("M").textContent=out.join("\\n");',
  '}catch(e){document.getElementById("M").textContent="ERR "+(e&&e.message);}',
  '<' + '/script>'
].join('');

var body =
  '<div class="app theme-spring mock">' +
  '<div class="lab">奶量 sheet · 单侧（默认态）· 完成按钮文案：<b>保存记录 → 保存</b></div>' +
  sheet('记录奶量', singleSide()) +
  '<div class="lab">奶量 sheet · 双侧（左/右）· 同一按钮行</div>' +
  sheet('记录奶量', bothSides()) +
  '</div>' + MEASURE;

var out = path.join(root, 'work/preview');
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true });
var html = page(body, 1);
fs.writeFileSync(path.join(out, 'ml_save.html'), html);
console.log('written work/preview/ml_save.html', html.length);
console.log('shot: msedge --headless=new --screenshot=work/preview/ml_save.png --window-size=750,1200 file:///...ml_save.html');

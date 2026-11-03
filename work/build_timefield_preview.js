/**
 * 录入面板「日期 / 时间 / 此刻」+「我的·数据备份」静态视觉核对稿
 *
 * 目的：模拟器自动化不可用时，用【真实 wxss】在浏览器里按 750px 视口（1rpx = 1px）1:1 还原，
 *      并且把微信小程序 button 的【官方基线样式】也一起加载进来 —— 上一版 ov_mock 把 button 样式
 *      全 reset 掉了，所以「导入备份」在核稿里看不出问题，真机上却是系统白底灰边。
 *
 * 用法：node work/build_timefield_preview.js
 *      产物：work/preview/tf_row.html / tf_row.png / tf_row_dark.png / tf_row_se320.png
 *            work/preview/tf_me.html  / tf_me.png  / tf_me_dark.png
 *            work/preview/tf_audit.html / tf_audit.png
 *      量到的数字：控制台打印，并写进页面顶部 <pre id="M">
 */
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');

// rpx → px：750rpx 视口 = 屏宽，故 1rpx = 1px；scale<1 用来模拟 iPhone SE（320pt）
function rpxCss(text, scale) {
  return text
    .replace(/(\d*\.?\d+)rpx/g, function (m, v) { return (parseFloat(v) * scale).toFixed(3) + 'px'; })
    .replace(/env\(safe-area-inset-bottom\)/g, '0px')
    .replace(/\bpage\s*\{/g, 'body{');
}
function read(file, scale) {
  return rpxCss(fs.readFileSync(path.join(root, file), 'utf8'), scale || 1);
}

// 微信小程序 button 原生基线样式（官方基础样式，真机上一定生效，核稿必须带上）
var WX_BUTTON_BASE =
  'button{position:relative;display:block;margin-left:auto;margin-right:auto;' +
  'padding-left:14px;padding-right:14px;box-sizing:border-box;font-size:18px;' +
  'text-align:center;text-decoration:none;line-height:2.55555556;border-radius:5px;' +
  '-webkit-tap-highlight-color:transparent;overflow:hidden;color:#000000;background-color:#f8f8f8;}';

// 改造前的「此刻」按钮（初始提交里的实现，作为对照组）
var OLD_NOW_BTN =
  '.old-row .input{height:auto;min-height:96rpx;padding:26rpx 28rpx;}' +
  '.now-btn-old{background:var(--card-2);color:var(--leaf-d);border-radius:24rpx;' +
  'padding:22rpx 32rpx;font-size:27rpx;font-weight:700;border:1rpx solid var(--line);line-height:1.4;}';

// 上一轮「已改」但客户看不出变化的那版（92×96，底色/边框/字重全没动）
var CUR_NOW_BTN =
  '.cur-row .input{height:auto;min-height:96rpx;padding:26rpx 28rpx;}' +
  '.now-btn-cur{width:92rpx;height:96rpx;box-sizing:border-box;padding:0;' +
  'display:flex;align-items:center;justify-content:center;' +
  'background:var(--card-2);color:var(--leaf-d);border:1rpx solid var(--line);border-radius:24rpx;' +
  'font-size:27rpx;font-weight:700;line-height:1;}';

// 备选方案（只进回传，不进代码）：把「此刻」挪到标签行右侧做文字链
var ALT_NOW_LINK =
  '.alt-lab{display:flex;align-items:center;justify-content:space-between;}' +
  '.alt-link{font-size:24rpx;font-weight:700;color:var(--leaf);}' +
  '.alt-row .field{flex:1;min-width:0;margin-bottom:0;}';

function page(opts) {
  var scale = opts.scale || 1;
  var w = Math.round(750 * scale);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'html,body{margin:0;padding:0;}body{width:' + w + 'px;}' +
    'div,span,text{box-sizing:content-box;}' +
    'picker{display:block;}' +
    WX_BUTTON_BASE +
    read('app.wxss', scale) + read('pages/home/home.wxss', scale) +
    read('pages/log/log.wxss', scale) + read('pages/me/me.wxss', scale) +
    read('components/save-feedback/index.wxss', scale) + read('pages/garden/garden.wxss', scale) +
    rpxCss(OLD_NOW_BTN, scale) + rpxCss(CUR_NOW_BTN, scale) + rpxCss(ALT_NOW_LINK, scale) +
    // 核稿专用：关掉入场动画（否则截图会拍在 opacity 0→1 的中间，整页发灰）
    '.section,.ov-card,.baby-prompt,.feed-slide{animation:none !important;}' +
    '.app{min-height:auto !important;}' +
    '.sheetdemo{background:var(--card);padding:24px 36px 30px;margin:0 -36px;}' +
    '.undo{position:static !important;left:auto !important;right:auto !important;bottom:auto !important;}' +
    '.lab{font-size:22px;font-weight:700;color:#111;background:#fffbe8;padding:8px 12px;margin:18px 0 0;' +
      'font-family:Consolas,monospace;border-left:6px solid #F2C14E;}' +
    '.lab b{color:#B4553F;}' +
    '.cap{font-size:19px;font-family:Consolas,monospace;color:#6b6b6b;padding:8px 4px 0;}' +
    '.app.dark .cap{color:#9aa88f;}' +
    '.sf-static .sf-check__short{transform:rotate(45deg) scaleX(1)!important;animation:none!important;}' +
    '.sf-static .sf-check__long{transform:rotate(-45deg) scaleX(1)!important;animation:none!important;}' +
    '.sf-static .sf-p{display:none;}' +
    '.sf-static.sf-btn--success::after{display:none;}' +
    '#M{font:13px Consolas,monospace;background:#111;color:#8f8;padding:10px;white-space:pre;}' +
    '</style></head><body>' + opts.body + '</body></html>';
}

// ---------- 片段 ----------
function numRow() {
  return '<div class="field"><span class="label">奶量</span><div class="input-unit">' +
    '<input class="input" value="120" /><span class="unit">ml</span></div></div>';
}
// 真机 DOM 里 picker 是一层真实元素（display:block），把它画出来，
// 否则核稿少一层，.input{width:100%} 的解析基准就和真机不一致。
function box(cls, text) {
  return '<div class="input picker-val">' + text + '</div>';
}
function rowOld(label) {
  return '<div class="field-row time-row old-row">' +
    '<div class="field date-field"><span class="label">日期</span><picker>' +
    box('', '2026-10-30') + '</picker></div>' +
    '<div class="field time-field"><span class="label">' + (label || '时间') + '</span><picker>' +
    box('', '15:30') + '</picker></div>' +
    '<div class="now-btn-wrap"><button class="now-btn-old">此刻</button></div></div>';
}
function rowCur(label) {
  return '<div class="field-row time-row cur-row">' +
    '<div class="field date-field"><span class="label">日期</span><picker>' +
    box('', '2026-10-30') + '</picker></div>' +
    '<div class="field time-field"><span class="label">' + (label || '时间') + '</span><picker>' +
    box('', '15:30') + '</picker></div>' +
    '<div class="now-btn-wrap"><button class="now-btn-cur">此刻</button></div></div>';
}
function rowNew(label) {
  return '<div class="field-row time-row">' +
    '<div class="field date-field"><span class="label">日期</span><picker>' +
    box('', '2026-10-30') + '</picker></div>' +
    '<div class="field time-field"><span class="label">' + (label || '时间') + '</span><picker>' +
    box('', '15:30') + '</picker></div>' +
    '<div class="now-btn-wrap"><button class="now-btn">此刻</button></div></div>';
}
function rowAlt(label) {
  return '<div class="field-row alt-row">' +
    '<div class="field date-field"><div class="alt-lab"><span class="label">日期</span>' +
    '<span class="alt-link">此刻 ›</span></div><picker>' +
    box('', '2026-10-30') + '</picker></div>' +
    '<div class="field time-field"><span class="label">' + (label || '时间') + '</span><picker>' +
    box('', '15:30') + '</picker></div></div>';
}
function undoBar() {
  return '<div class="undo"><span class="u-t">已删除「喂奶 120ml」</span>' +
    '<div class="u-btn">撤销</div></div>';
}

// ---------- 量尺脚本（结果写进 #M，供 --dump-dom 读） ----------
var MEASURE = '<pre id="M">measuring…</pre><script>' +
  'function R(el){if(!el)return "null";var r=el.getBoundingClientRect();' +
  'var cs=getComputedStyle(el);return {w:Math.round(r.width*10)/10,h:Math.round(r.height*10)/10,' +
  'top:Math.round(r.top*10)/10,bottom:Math.round(r.bottom*10)/10,' +
  'bg:cs.backgroundColor,bd:cs.borderTopStyle+" "+cs.borderTopWidth+" "+cs.borderTopColor,' +
  'rad:cs.borderRadius,col:cs.color,fs:cs.fontSize,fw:cs.fontWeight,lh:cs.lineHeight,' +
  'pad:cs.padding,ov:el.scrollWidth>el.clientWidth+1};}' +
  'var out=[];var G={};' +
  'function line(t){out.push(t);}' +
  'document.querySelectorAll("[data-grp]").forEach(function(g){' +
  ' var k=g.getAttribute("data-grp");' +
  ' var btn=g.querySelector("button"), date=g.querySelector(".date-field .input"),' +
  '  time=g.querySelector(".time-field .input"), wrap=g.querySelector(".now-btn-wrap");' +
  ' if(!btn){line("["+k+"] 无此刻按钮（备选方案）date="+R(date).w+" time="+R(time).w);return;}' +
  ' var b=R(btn),d=R(date),t=R(time);G[k]=[b,d,t];' +
  ' line("["+k+"] btn="+b.w+"x"+b.h+" bg="+b.bg+" bd="+b.bd+" rad="+b.rad+" fs="+b.fs+" lh="+b.lh+" pad="+b.pad);' +
  ' line("["+k+"] box="+b.top.toFixed(0)+","+btn.getBoundingClientRect().left.toFixed(0)+" size "+b.w+"x"+b.h);' +
  ' line("["+k+"] date="+d.w+"x"+d.h+" time="+t.w+"x"+t.h+"  btnTop-dateTop="+(b.top-d.top).toFixed(1)+"  btnBottom-dateBottom="+(b.bottom-d.bottom).toFixed(1)+"  overflow="+d.ov+"/"+t.ov);' +
  ' var c=document.createElement("div");c.className="cap";' +
  ' c.textContent="实测｜此刻按钮 "+b.w+"×"+b.h+"　日期格 "+d.w+"×"+d.h+"　时间格 "+t.w+"×"+t.h+' +
  ' "　顶边差 "+(b.top-d.top).toFixed(1)+"　底边差 "+(b.bottom-d.bottom).toFixed(1)+' +
  ' "　两格溢出 "+(d.ov||t.ov?"有":"无");' +
  ' g.parentNode.insertBefore(c,g.nextSibling);' +
  '});' +
  'function cap(sel,key,tag){var e=document.querySelector(sel);var v=G[key];if(!e||!v)return;' +
  ' e.textContent="实测 "+tag+"：此刻 "+v[0].w+"×"+v[0].h+"   日期格 "+v[1].w+"×"+v[1].h+"   时间格 "+v[2].w+"×"+v[2].h;}' +
  'cap("[data-cap=old]","旧-亮","改造前");cap("[data-cap=cur]","上一版-亮","上一版");cap("[data-cap=new]","当前-亮","当前代码");' +
  'var ib=document.querySelector(".input-unit .input"),uni=document.querySelector(".input-unit");' +
  'if(uni)line("[input-unit] h="+R(uni).h+" inner-input-h="+R(ib).h);' +
  'var imp=document.getElementById("impOld"),imp2=document.getElementById("impNew");' +
  'var sy=document.getElementById("bSync"),ex=document.getElementById("bExp");' +
  'if(sy)line("[me] 三颗按钮高度 立即同步="+R(sy).h+" 导出="+R(ex).h+" 导入="+R(imp2).h+" 宽度="+R(ex).w+"/"+R(imp2).w);' +
  'if(imp){var a=R(imp),b2=R(imp2);' +
  ' line("[me] 旧「导入备份」="+a.w+"x"+a.h+" bg="+a.bg+" bd="+a.bd+" rad="+a.rad+" col="+a.col+" lh="+a.lh);' +
  ' line("[me] 新「导入备份」="+b2.w+"x"+b2.h+" bg="+b2.bg+" bd="+b2.bd+" rad="+b2.rad+" col="+b2.col+" lh="+b2.lh);}' +
  'document.querySelectorAll("[data-w]").forEach(function(e){' +
  ' var n=e.getAttribute("data-w");var r=R(e);line("[w] "+n+"="+r.w+"x"+r.h+" overflow="+r.ov);});' +
  'line("pageH="+document.body.scrollHeight);document.getElementById("M").textContent=out.join("\\n");' +
  '</script>';

// ================= 稿 1：日期行（亮 / 暗 / 小屏） =================
function bodyRow() {
  return '<div class="app theme-spring">' +
    '<div class="lab">稿1-A · 亮色 · <b>改造前</b>（padding 22/32 撑出约 118×82，实心 chip，像第三个输入框）</div>' +
    '<div class="sheetdemo" data-grp="旧-亮">' + numRow() + rowOld() + '</div>' +
    '<div class="cap" data-cap="old"></div>' +
    '<div class="lab">稿1-B · 亮色 · <b>上一版</b>（92×96，底色/边框没动：宽度只省 26rpx，所以客户「看不出变化」）</div>' +
    '<div class="sheetdemo" data-grp="上一版-亮">' + rowCur() + '</div>' +
    '<div class="cap" data-cap="cur"></div>' +
    '<div class="lab">稿1-C · 亮色 · <b>当前代码</b>（76×96 透明底 + 虚线边，省下 42rpx 全给日期/时间）</div>' +
    '<div class="sheetdemo" data-grp="当前-亮">' + rowNew() + '</div>' +
    '<div class="cap" data-cap="new"></div>' +
    '<div class="lab">稿1-D · 亮色 · 备选（此刻做成标签行文字链，宽度全让给两个输入框）</div>' +
    '<div class="sheetdemo" data-grp="备选-亮">' + rowAlt() + numRow() + '</div>' +
    '<div class="lab">稿1-E · 亮色 · 长标签「入睡时间」极限检查</div>' +
    '<div class="sheetdemo" data-grp="长标签-亮">' + rowNew('入睡时间') + '</div>' +
    '</div>' +
    '<div class="app theme-spring dark">' +
    '<div class="lab">稿1-F · 暗色 · <b>当前代码</b>（透明底 + 虚线边，深色卡上不会变成一块白砖）</div>' +
    '<div class="sheetdemo" data-grp="当前-暗">' + rowNew() + '</div>' +
    '<div class="lab">稿1-G · 暗色 · 对照·上一版（实心 chip，在深色下明显比两个输入框还重）</div>' +
    '<div class="sheetdemo" data-grp="上一版-暗">' + rowCur() + '</div>' +
    '</div>' + MEASURE;
}

// ================= 稿 2：我的 · 数据备份 =================
function bodyMe() {
  var cloud = '<div class="backup-cloud">云端同步：已连接（家庭码 TESTFAM…）</div>' +
    '<div class="backup-stats">共 128 条记录 · 最近更新 10-30 10:12</div>';
  return '<div class="app theme-spring">' +
    '<div class="lab">稿2-A · 亮色 · <b>改造前</b>：导出(primary) / 导入(裸 .btn = 微信默认白底灰边) / 清空(danger) 三个零散按钮</div>' +
    '<div class="sheetdemo">' + cloud +
    '<button class="btn btn-primary btn-block" id="impPrev">导出 JSON 备份</button>' +
    '<button class="btn btn-block" id="impOld">导入备份</button>' +
    '<div class="fam-tip">导入：先复制备份 JSON 全文，再点「导入备份」…</div>' +
    '<button class="btn btn-block btn-danger">清空全部记录</button></div>' +
    '<div class="lab">稿2-B · 亮色 · <b>改造后</b>：导出(主要) + 导入(次要) 同一行成组，说明文字，清空单独拉开</div>' +
    '<div class="sheetdemo">' + cloud +
    '<div class="bk-actions"><button class="btn btn-secondary" id="bSync">立即同步</button></div>' +
    '<div class="bk-actions"><button class="btn btn-primary" id="bExp">导出 JSON 备份</button>' +
    '<button class="btn btn-secondary" id="impNew">导入备份</button></div>' +
    '<div class="fam-tip">导入：先复制备份 JSON 全文，再点「导入备份」…</div>' +
    '<button class="btn btn-block btn-danger">清空全部记录</button></div>' +
    '</div>' +
    '<div class="app theme-spring dark">' +
    '<div class="lab">稿2-C · 暗色 · 改造前（裸 .btn 落到微信默认白底，暗色下尤其刺眼）</div>' +
    '<div class="sheetdemo">' + cloud +
    '<button class="btn btn-primary btn-block">导出 JSON 备份</button>' +
    '<button class="btn btn-block">导入备份</button>' +
    '<button class="btn btn-block btn-danger">清空全部记录</button></div>' +
    '<div class="lab">稿2-D · 暗色 · 改造后</div>' +
    '<div class="sheetdemo">' + cloud +
    '<div class="bk-actions"><button class="btn btn-secondary">立即同步</button></div>' +
    '<div class="bk-actions"><button class="btn btn-primary">导出 JSON 备份</button>' +
    '<button class="btn btn-secondary">导入备份</button></div>' +
    '<div class="fam-tip">导入：先复制备份 JSON 全文，再点「导入备份」…</div>' +
    '<button class="btn btn-block btn-danger">清空全部记录</button></div>' +
    '</div>' + MEASURE;
}


// 今日概览卡（与 home.wxml 同结构：左节奏环 + 右 2×2 数字 + 图例）
function ovCard() {
  var cells = [
    { n: '320', u: 'ml', label: '今日奶量', cls: 'sun' },
    { n: '5', u: '次', label: '喂奶次数', cls: 'leaf' },
    { n: '6.3', u: 'h', label: '睡眠时长', cls: 'sky' },
    { n: '4', u: '次', label: '尿布次数', cls: 'blossom' }
  ];
  return '<div class="card ov-card"><div class="ov-head"><div class="ov-t">今日概览</div>' +
    '<div class="ov-gap"><span class="og-ico">🕘</span><span class="og-txt">每 3 小时提醒</span>' +
    '<span class="og-arrow">›</span></div></div>' +
    '<div class="ov-body"><div class="ring-wrap">' +
    '<div class="ring-canvas" style="border-radius:50%;border:12px solid #F8F4E8"></div>' +
    '<div class="ring-center"><div class="rc-label">上次喂奶</div>' +
    '<div class="rc-value mono">2<span class="rc-unit">h</span>18<span class="rc-unit">m</span></div></div></div>' +
    '<div class="ov-grid">' + cells.map(function (it) {
      return '<div class="ov-cell sp-' + it.cls + '"><div class="oc-v"><span class="oc-n">' + it.n +
        '</span><span class="oc-u">' + it.u + '</span></div><div class="oc-l">' + it.label + '</div></div>';
    }).join('') + '</div></div>' +
    '<div class="legend"><div class="lg"><div class="lg-dot" style="background:#7BA05B"></div>喂奶</div>' +
    '<div class="lg"><div class="lg-dot" style="background:#5E8BA6"></div>睡眠</div>' +
    '<div class="lg"><div class="lg-dot" style="background:#CF8493"></div>尿布</div></div></div>';
}

// ================= 稿 3：十处一致性走查用的拼版 =================
function bodyAudit() {
  return '<div class="app theme-spring">' +
    '<div class="lab">3-1 今日概览卡（新）：左节奏环 260rpx + 右 2×2 四格数字 + 卡头胶囊 + 一行图例</div>' +
    ovCard() +
    '<div class="lab">3-2 轻量倒计时行（正常 / 超时）：<b>已修</b>——正常态补上 card-2 底 + line 边，两态同形同尺寸，只换底色/描边/文字色</div>' +
    '<div class="cdl"><div class="cdl-dot"></div><span class="cdl-main">距下次约 42分钟</span>' +
    '<span class="cdl-side">预计 18:30 再喂</span></div>' +
    '<div class="cdl over"><div class="cdl-dot"></div><span class="cdl-main">该喂了 · 已超过 25分钟</span>' +
    '<span class="cdl-side">建议间隔 3 小时</span></div>' +
    '<div class="lab">3-4 删除撤销条</div>' +
    '<div class="sheetdemo" style="position:relative;height:110px">' + undoBar() + '</div>' +
    '<div class="lab">3-5 保存反馈（普通 / 加载 / 成功）：<b>与真机组件同构</b>——转圈与对勾元素都画出来，不是空圆</div>' +
    '<div class="sheetdemo">' +
    '<div class="sf"><div class="sf-btn sf-btn--idle"><span class="sf-label">保存记录</span></div></div>' +
    '<div style="height:16px"></div>' +
    '<div class="sf"><div class="sf-btn sf-btn--loading"><span class="sf-label">保存记录</span>' +
    '<span class="sf-spin"></span></div></div>' +
    '<div style="height:16px"></div>' +
    '<div class="sf"><div class="sf-btn sf-btn--success sf-static"><span class="sf-label">保存记录</span>' +
    '<div class="sf-check"><div class="sf-check__short"></div><div class="sf-check__long"></div></div></div></div>' +
    '</div>' +
    '<div class="lab">3-6 尿布性状 / 颜色 chips</div>' +
    '<div class="sheetdemo"><span class="label">便便性状（可选）</span>' +
    '<div class="food-quick"><div class="food-chip on">糊状</div><div class="food-chip">成形</div>' +
    '<div class="food-chip">偏稀</div><div class="food-chip">奶瓣</div><div class="food-chip">水样</div>' +
    '<div class="food-chip">干硬</div></div>' +
    '<span class="label poop-label2">颜色（可选）</span>' +
    '<div class="food-quick"><div class="food-chip">金黄</div><div class="food-chip on">黄绿</div>' +
    '<div class="food-chip">棕色</div><div class="food-chip">黑色</div><div class="food-chip">带血丝</div></div></div>' +
    '<div class="lab">3-8 首页底部折叠区（收起 / 展开）</div>' +
    '<div class="section fold-card"><div class="fold-head"><div class="fold-t">今日小妙招</div>' +
    '<div class="fold-hint">展开</div><div class="fold-arrow">▾</div></div></div>' +
    '<div class="section fold-card"><div class="fold-head"><div class="fold-t">今日待办</div>' +
    '<div class="fold-badge">1/3</div><div class="fold-hint">收起</div>' +
    '<div class="fold-arrow">▾</div></div>' +
    '<div class="fold-body"><div class="td-item"><div class="td-check on">✓</div>' +
    '<div class="td-main"><div class="td-name">维生素 D3</div><div class="td-sub">每天 400IU</div></div>' +
    '<div class="td-tag supp">补剂</div></div></div></div>' +
    '<div class="lab">3-7 花园页：加载失败 + 空态</div>' +
    '<div class="load-err"><div class="le-main"><div class="le-t">没拿到记录</div>' +
    '<div class="le-s">网络可能不太稳，再试一次就好</div></div>' +
    '<div class="le-btn">重试</div></div>' +
    '<div class="card" style="margin-top:14px"><div class="empty"><div class="e-ico">🌱</div>' +
    '<div class="e-t">还没有记录</div><div class="e-s">记满几天，这里就能看到月报</div>' +
    '</div></div>' +
    '</div>' +
    '<div class="app theme-spring dark">' +
    '<div class="lab">3-1/3-7 暗色 · 概览卡 + 加载失败（重试按钮已改深棕字，白字压浅橙的对比问题已修）</div>' +
    ovCard() +
    '<div class="load-err"><div class="le-main"><div class="le-t">没拿到记录</div>' +
    '<div class="le-s">网络可能不太稳，再试一次就好</div></div>' +
    '<div class="le-btn">重试</div></div>' +
    '<div class="lab">暗色 · 3-2 倒计时 / 3-4 撤销条</div>' +
    '<div class="cdl"><div class="cdl-dot"></div><span class="cdl-main">距下次约 42分钟</span>' +
    '<span class="cdl-side">预计 18:30 再喂</span></div>' +
    '<div class="cdl over"><div class="cdl-dot"></div><span class="cdl-main">该喂了 · 已超过 25分钟</span>' +
    '<span class="cdl-side">建议间隔 3 小时</span></div>' +
    '<div class="sheetdemo" style="position:relative;height:110px">' + undoBar() + '</div>' +
    '</div>' + MEASURE;
}

var out = path.join(root, 'work/preview');
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true });

// 亮/暗拆成两张独立的稿：拼在一张里截图会把两套主题压进同一张图，客户看不清对比
var DARK_MARK = '<div class="app theme-spring dark">';
function split(body) {
  var i = body.indexOf(DARK_MARK);
  if (i < 0) return { light: body, dark: body };
  return { light: body.slice(0, i) + MEASURE, dark: body.slice(i) };
}
var spRow = split(bodyRow());
var spMe = split(bodyMe());
var spAudit = split(bodyAudit());

var files = {
  'tf_row_light.html': page({ body: spRow.light }),
  'tf_row_dark.html': page({ body: spRow.dark }),
  'tf_row_se320.html': page({ body: split(bodyRow()).light, scale: 320 / 750 }),
  'tf_me_light.html': page({ body: spMe.light }),
  'tf_me_dark.html': page({ body: spMe.dark }),
  // 备份区单独出稿（客户点名要 bk_*.png）
  'bk_backup_light.html': page({ body: spMe.light }),
  'bk_backup_dark.html': page({ body: spMe.dark }),
  'tf_audit_light.html': page({ body: spAudit.light }),
  'tf_audit_dark.html': page({ body: spAudit.dark }),
  // 旧组合稿保留，方便对照
  'tf_row.html': page({ body: bodyRow() }),
  'tf_me.html': page({ body: bodyMe() }),
  'tf_audit.html': page({ body: bodyAudit() })
};
Object.keys(files).forEach(function (n) {
  fs.writeFileSync(path.join(out, n), files[n]);
  console.log('written', n, files[n].length);
});

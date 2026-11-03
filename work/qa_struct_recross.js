/**
 * QA 独立结构复核（严过关）—— 不复用 qa_pull_refresh_acceptance 的锚点算法
 *
 * 目的：
 *  1) 用「完整标签栈」重新定位每个弹层 / 顶栏 / 内容区的真实父链，
 *     独立复核主理人的结论：弹层是否真的仍在 .app 容器内（暗色变量能否继承）。
 *  2) 交叉校验 qa_pull_refresh_acceptance.js 第 62-79 行「深度配对求 scroll-view 闭合行」
 *     这个新锚点算法算出来的 svEnd 是否正确。
 *
 * 运行：node work/qa_struct_recross.js
 */
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
var PAGES = ['home', 'log', 'grow', 'garden', 'me'];

var pass = 0, fail = 0, failures = [];
function yes(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined && extra !== '' ? '（' + extra + '）' : '')); }
  else { fail++; failures.push(name); console.log('  FAIL ' + name + (extra !== undefined && extra !== '' ? '（' + extra + '）' : '')); }
}
function head(t) { console.log('\n=== ' + t + ' ==='); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

/* ---------- 极简 WXML 标签栈解析器 ---------- */
// 去掉注释
function stripComments(s) { return s.replace(/<!--[\s\S]*?-->/g, function (m) { return m.replace(/[^\n]/g, ' '); }); }

var VOID_TAGS = { 'image': 1, 'input': 1, 'icon': 1, 'import': 1, 'include': 1, 'wxs': 1, 'br': 1 };

// 返回 [{line, tag, selfClose, attrs, depth, path}]，path = 祖先 tag 序列
function parseWxml(src) {
  var text = stripComments(src);
  var stack = [];
  var nodes = [];
  var re = /<(\/?)([a-zA-Z][-a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  var m, line = 1, lastIdx = 0;
  function adv(upto) { var seg = text.slice(lastIdx, upto); var n = (seg.match(/\n/g) || []).length; line += n; lastIdx = upto; }
  while ((m = re.exec(text))) {
    adv(m.index);
    var closing = m[1] === '/';
    var tag = m[2];
    var attrs = m[3] || '';
    var self = m[4] === '/' || !!VOID_TAGS[tag];
    var node = { line: line, tag: tag, selfClose: self, attrs: attrs, path: stack.map(function (x) { return x.tag; }) };
    if (closing) {
      // 弹出最近同名（容错：找不到就忽略）
      for (var i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) { stack.splice(i, 1); break; }
      }
    } else if (!self) {
      node.depth = stack.length;
      stack.push(node);
    }
    nodes.push(node);
    adv(m.index + m[0].length);
  }
  return { nodes: nodes, unclosed: stack };
}

function clsOf(node) {
  var m = node.attrs.match(/class\s*=\s*"([^"]*)"/);
  return m ? m[1] : '';
}
function hasClass(node, c) {
  var cl = clsOf(node);
  return cl.split(/\s+/).indexOf(c) >= 0;
}

/* ---------- 1. .app 容器真实性复核（主理人结论 C） ---------- */
head('C. 弹层是否真的仍在 .app 容器内（独立标签栈复核）');

PAGES.forEach(function (pg) {
  var src = read('pages/' + pg + '/' + pg + '.wxml');
  var r = parseWxml(src);

  yes(pg + ' 标签栈完全闭合（无未闭合结点）', r.unclosed.length === 0,
      r.unclosed.length ? r.unclosed.map(function (n) { return n.tag + '@' + n.line; }).join(',') : '');

  var appNode = null, appEndLine = -1;
  r.nodes.forEach(function (n) {
    if (!appNode && n.tag === 'view' && hasClass(n, 'app') && !n.selfClose && n.path.length === 0) {
      appNode = n;
    }
  });
  yes(pg + ' 找到根容器 .app', !!appNode, appNode ? 'line ' + appNode.line : '未找到');

  if (!appNode) return;
  // .app 的闭合行：从 .app 起做深度配对（path.length 回到 .app 的 depth 且 tag 相同）
  var appDepth = appNode.path.length;         // 0
  var depth = 0, closed = false;
  for (var i = 0; i < r.nodes.length; i++) {
    var n = r.nodes[i];
    if (n === appNode) { depth = 1; continue; }
    if (!depth) continue;
    if (n.selfClose) continue;
    if (n.path.length >= appDepth && !isClose(n)) {
      // 是开标签（depth 已记录）
      if (n.path.length === depth + appDepth) depth++;
    }
  }
  function isClose(n) { return false; } // 解析器不区分，改用下面的行扫描
  // 改用行扫描定位 .app 闭合
  var lines = src.split('\n');
  var d2 = 0, started = false;
  for (var li = appNode.line - 1; li < lines.length; li++) {
    var lm = lines[li].match(/<(\/?)(view|scroll-view|block)\b/g);
    if (lm) {
      lm.forEach(function (t) {
        var isC = t.charAt(1) === '/';
        if (!started && !isC) { started = true; d2 = 1; return; }
        if (!started) return;
        d2 += isC ? -1 : 1;
      });
    }
    if (started && d2 === 0) { appEndLine = li + 1; break; }
  }
  yes(pg + ' .app 闭合行 = 文件最后一行', appEndLine === lines.length || appEndLine === lines.length - 1,
      'appClose@' + appEndLine + ' total=' + lines.length);

  // 目标弹层：逐个查其祖先链里有没有 .app
  var targets = ['sheet-mask', 'sheet', 'modal-mask', 'modal', 'toast', 'undo', 'ftbar'];
  var found = {};
  r.nodes.forEach(function (n) {
    targets.forEach(function (c) {
      if (hasClass(n, c)) {
        if (!found[c]) found[c] = [];
        found[c].push(n);
      }
    });
  });
  targets.forEach(function (c) {
    var list = found[c] || [];
    if (!list.length) { console.log('  --   ' + pg + ' 无 .' + c + ' 结点（跳过）'); return; }
    var allInApp = list.every(function (n) { return n.path.length > 0 && n.line >= appNode.line && n.line <= appEndLine; });
    var noneInScroll = list.every(function (n) { return n.path.indexOf('scroll-view') < 0; });
    yes(pg + ' 所有 .' + c + '（' + list.length + ' 个）都在 .app 内', allInApp,
        list.map(function (n) { return '@' + n.line; }).join(','));
    yes(pg + ' 所有 .' + c + ' 都不在 scroll-view 内', noneInScroll,
        list.filter(function (n) { return n.path.indexOf('scroll-view') >= 0; })
            .map(function (n) { return '@' + n.line; }).join(',') || '');
  });
});

/* ---------- 2. 交叉校验 svEnd 深度配对锚点（第 3 条） ---------- */
head('B3. 交叉校验 qa_pull_refresh_acceptance 的 scroll-view 闭合锚点');

PAGES.forEach(function (pg) {
  var src = read('pages/' + pg + '/' + pg + '.wxml');
  var lines = src.split('\n');

  // —— 被审脚本的算法（照抄第 62-79 行）——
  var svStart = -1, svEnd = -1;
  for (var i = 0; i < lines.length; i++) { if (/class="pr-scroll"/.test(lines[i])) { svStart = i; break; } }
  if (svStart >= 0) {
    var seg = lines.slice(svStart).join('\n');
    var tagRe = /<scroll-view\b|<\/scroll-view>/g, depth = 0, tm, endIdx = -1;
    while ((tm = tagRe.exec(seg))) {
      depth += (tm[0].charAt(1) === '/') ? -1 : 1;
      if (depth === 0) { endIdx = tm.index; break; }
    }
    if (endIdx >= 0) svEnd = svStart + seg.slice(0, endIdx).split('\n').length - 1;
  }

  // —— 独立算法：标签栈里找 class 含 pr-scroll 的 scroll-view，取其闭合行 ——
  var r = parseWxml(src);
  var svNode = null;
  r.nodes.forEach(function (n) { if (!svNode && n.tag === 'scroll-view' && hasClass(n, 'pr-scroll')) svNode = n; });
  var refEnd = -1;
  if (svNode) {
    var st = [], done = false;
    for (var k = 0; k < r.nodes.length; k++) {
      var n = r.nodes[k];
      if (st.length === 0 && n !== svNode) continue;
      if (n === svNode) { st.push(n); continue; }
      if (n.selfClose) continue;
      // 判断开/闭：闭标签没有 attrs 中的 class，且形如 </tag>
      var raw = src.split('\n')[n.line - 1] || '';
      var isCloseTag = new RegExp('</' + n.tag + '\\s*>').test(raw) && n.attrs.trim() === '';
      if (isCloseTag) { st.pop(); if (st.length === 0) { refEnd = n.line - 1; done = true; break; } }
      else if (n.path.length > 0) { st.push(n); }
    }
  }
  // 简化：直接用行级深度扫描求 pr-scroll 闭合行
  var d = 0, started = false, independent = -1;
  for (var li = 0; li < lines.length; li++) {
    if (li === svStart) { started = true; d = 1; continue; }
    if (!started) continue;
    var lm = lines[li].match(/<(\/?)(scroll-view)\b/g);
    if (lm) lm.forEach(function (t) { d += (t.charAt(1) === '/') ? -1 : 1; });
    if (d === 0) { independent = li; break; }
  }

  yes(pg + ' 被审算法 svEnd 与独立算法一致', svEnd === independent,
      'script=' + svEnd + ' independent=' + independent + ' (0-based)');

  // 该行确实就是 </scroll-view>
  yes(pg + ' 闭合行确实是 </scroll-view>', svEnd >= 0 && /<\/scroll-view>/.test(lines[svEnd] || ''),
      (lines[svEnd] || '').trim());

  // 放宽了吗？——反向验证：闭合行之后必须还能找到弹层，且 topbar 必须在 svStart 之前
  var after = lines.slice(svEnd + 1).join('\n');
  var body = lines.slice(svStart, svEnd + 1).join('\n');
  var topbarLine = -1;
  for (var k2 = 0; k2 < lines.length; k2++) if (/class="topbar"/.test(lines[k2])) { topbarLine = k2; break; }
  yes(pg + ' topbar 在 pr-scroll 之前（钉住）', topbarLine >= 0 && topbarLine < svStart,
      'topbar@' + (topbarLine + 1) + ' sv@' + (svStart + 1));
  yes(pg + ' pr-body 在 pr-scroll 内', /class="pr-body"/.test(body));

  var slotM = body.match(/[^\n]*slot="refresher"[^\n]*/);
  yes(pg + ' refresher slot 无 wx:if（常驻）', !!slotM && !/wx:if/.test(slotM[0]),
      slotM ? slotM[0].trim().slice(0, 50) : '无');

  ['pr-band', 'pr-drop', 'pr-stem', 'pr-leaf-l', 'pr-leaf-r', 'pr-vine'].forEach(function (c) {
    yes(pg + ' slot 内含常驻 .' + c, new RegExp('class="[^"]*\\b' + c + '\\b').test(body));
  });

  // 弹层必须在闭合行之后 —— 用独立算出的范围再验一遍
  ['sheet-mask', 'modal-mask', 'toast', 'undo', 'ftbar'].forEach(function (c) {
    var re = new RegExp('class="[^"]*\\b' + c + '\\b');
    if (!re.test(src)) return; // 该页没有
    yes(pg + ' .' + c + ' 在 scroll-view 闭合之后', !re.test(body) && re.test(after),
        re.test(body) ? '误落在滚动区内' : '');
  });
});

console.log('\n==============================================');
console.log('QA 结构独立复核：通过 ' + pass + ' 项，失败 ' + fail + ' 项');
if (fail) { console.log('失败项：'); failures.forEach(function (f) { console.log('  - ' + f); }); }
console.log('==============================================');
process.exit(fail ? 1 : 0);

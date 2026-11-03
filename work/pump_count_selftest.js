/**
 * 吸奶计数口径自检（记一笔「今天 N 次」）
 *
 * 背景：吸奶保存为 { type:'feed', kind:'pump' }（跨端互通，不能改 type）。
 *       pages/log/log.js 的 _renderRecords 里按 kind 细分计数后：
 *         喂奶格 counts.feed  = 亲喂/瓶喂/配方奶
 *         吸奶格 counts.pump  = 吸奶
 *         外出格 counts.out   = 外出（feed + kind:'out'）
 *
 * 做法：把 log.js 里那段计数代码原样抄一份下来跑（不 require 页面文件，
 *       页面文件依赖 wx 全局，Node 里跑不起来），一旦页面改了口径这里会红。
 *
 * 用法：node work/pump_count_selftest.js
 */
var fs = require('fs')
var path = require('path')

var pass = 0
var fail = 0
function yes(name, cond) {
  if (cond) { pass++; console.log('  [OK] ' + name) }
  else { fail++; console.log('  [NG] ' + name) }
}

// ---- 从 pages/log/log.js 抽出计数逻辑，保证测的就是页面那份实现 ----
var src = fs.readFileSync(path.join(__dirname, '..', 'pages', 'log', 'log.js'), 'utf8')
var start = src.indexOf('var counts = {};')
if (start < 0) { console.error('没找到 var counts = {}; —— 页面计数代码位置变了，请同步本脚本'); process.exit(1) }
var endMark = 'this._buildFlowers(counts);'
var end = src.indexOf(endMark, start)
if (end < 0) { console.error('没找到 this._buildFlowers(counts); —— 页面计数代码位置变了，请同步本脚本'); process.exit(1) }
var snippet = src.slice(start, end)
if (snippet.indexOf("r.kind === 'pump'") < 0) {
  console.error('页面计数代码里没有 pump 分支 —— 口径退回旧版了')
  process.exit(1)
}

// this._buildFlowers 在抽出片段里被删掉了（end 之前），这里补个桩
var countFn = new Function('list', 't0', snippet.replace(/this\._buildFlowers\(counts\);?\s*$/, '') + '\n return counts;')

function ts(h) { var d = new Date(); d.setHours(h, 0, 0, 0); return d.getTime() }
function dayStart() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
function yesterday(h) { var d = new Date(); d.setDate(d.getDate() - 1); d.setHours(h, 0, 0, 0); return d.getTime() }

console.log('\n== 1. 2 条亲喂 + 1 条吸奶 ==')
var list = [
  { id: '1', type: 'feed', kind: 'breast', t: ts(9) },
  { id: '2', type: 'feed', kind: 'breast', t: ts(12) },
  { id: '3', type: 'feed', kind: 'pump', t: ts(15) }
]
var c = countFn(list, dayStart())
yes('counts.feed = 2（喂奶格「今天 2 次」）', c.feed === 2)
yes('counts.pump = 1（吸奶格「今天 1 次」）', c.pump === 1)
yes('counts 里没有多出 counts.out', !c.out)

console.log('\n== 2. 瓶喂 / 配方奶 / 吸奶 / 外出 混合 ==')
list = [
  { id: '1', type: 'feed', kind: 'bottle', t: ts(8) },
  { id: '2', type: 'feed', kind: 'formula', t: ts(9) },
  { id: '3', type: 'feed', kind: 'pump', t: ts(10) },
  { id: '4', type: 'feed', kind: 'pump', t: ts(11) },
  { id: '5', type: 'feed', kind: 'out', t: ts(13) }
]
c = countFn(list, dayStart())
yes('counts.feed = 2（瓶喂 + 配方奶）', c.feed === 2)
yes('counts.pump = 2', c.pump === 2)
yes('counts.out = 1（外出不混进喂奶，也没被算两次）', c.out === 1)

console.log('\n== 3. 无 kind 的老记录 / 只有吸奶 / 跨天 ==')
c = countFn([{ id: '1', type: 'feed', t: ts(9) }], dayStart())
yes('老记录（没有 kind）算喂奶', c.feed === 1)
c = countFn([{ id: '1', type: 'feed', kind: 'pump', t: ts(9) }], dayStart())
yes('只有吸奶时 counts.feed 不存在（喂奶格显示兜底文案）', c.feed === undefined && c.pump === 1)
c = countFn([
  { id: '1', type: 'feed', kind: 'breast', t: yesterday(20) },
  { id: '2', type: 'feed', kind: 'pump', t: yesterday(21) },
  { id: '3', type: 'feed', kind: 'breast', t: ts(7) }
], dayStart())
yes('昨天的记录不计入（喂奶 = 1）', c.feed === 1)
yes('昨天的吸奶不计入（pump 不存在）', c.pump === undefined)

console.log('\n== 4. 其它类型不受影响 ==')
c = countFn([
  { id: '1', type: 'sleep', t: ts(9) },
  { id: '2', type: 'diaper', t: ts(10) },
  { id: '3', type: 'note', t: ts(11) }
], dayStart())
yes('sleep / diaper / note 照旧按 type 计', c.sleep === 1 && c.diaper === 1 && c.note === 1)

console.log('\n==============================================')
console.log('吸奶计数口径自检: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项')
console.log('==============================================\n')
process.exit(fail ? 1 : 0)

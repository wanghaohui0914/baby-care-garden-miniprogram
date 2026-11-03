/**
 * wxml 标签配对检查（标签未闭合数必须为 0）
 *
 * 目的：wxml 不是标准 html，但配对规则一致 —— 少一个 </view> 编译器会报。
 *      这里在提交前自己先扫一遍，避免把「1 处未闭合」带到编译器里才发现。
 *
 * 用法：node work/wxml_pair_check.js [文件...]
 *      不传文件则扫全部 pages/**\/*.wxml + components/**\/*.wxml
 */
var fs = require('fs')
var path = require('path')
var root = path.join(__dirname, '..')

function walk(dir, out) {
  fs.readdirSync(dir).forEach(function (n) {
    var p = path.join(dir, n)
    if (fs.statSync(p).isDirectory()) walk(p, out)
    else if (/\.wxml$/.test(p)) out.push(p)
  })
  return out
}

var files = process.argv.slice(2)
if (!files.length) {
  files = []
  ;['pages', 'components'].forEach(function (d) {
    walk(path.join(root, d), files)
  })
}

var totalBad = 0
files.forEach(function (f) {
  var src = fs.readFileSync(f, 'utf8')
  // 去掉注释、去掉 {{ }} 里的表达式（里面不会有标签，但可能有 > < 比较符）
  src = src.replace(/<!--[\s\S]*?-->/g, ' ')
  src = src.replace(/\{\{[\s\S]*?\}\}/g, '·')

  var stack = []
  var bad = []
  var re = /<(\/?)([a-zA-Z][\w-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  var m
  while ((m = re.exec(src))) {
    var close = m[1] === '/'
    var name = m[2]
    var self = m[4] === '/'
    if (self) continue
    if (!close) {
      stack.push({ name: name, line: src.slice(0, m.index).split('\n').length })
    } else {
      if (!stack.length) {
        bad.push('多余闭合 </' + name + '> @' + src.slice(0, m.index).split('\n').length)
      } else if (stack[stack.length - 1].name !== name) {
        bad.push('期望 </' + stack[stack.length - 1].name + '>（打开于第 ' +
          stack[stack.length - 1].line + ' 行）却遇到 </' + name + '> @' +
          src.slice(0, m.index).split('\n').length)
        // 尽力恢复：往上找同名
        for (var i = stack.length - 1; i >= 0; i--) {
          if (stack[i].name === name) { stack.length = i; break }
        }
      } else {
        stack.pop()
      }
    }
  }
  stack.forEach(function (s) { bad.push('未闭合 <' + s.name + '> 打开于第 ' + s.line + ' 行') })

  totalBad += bad.length
  console.log((bad.length ? '[NG ] ' : '[OK ] ') + path.relative(root, f).replace(/\\/g, '/') +
    '  标签未闭合/不匹配 = ' + bad.length)
  bad.forEach(function (b) { console.log('        - ' + b) })
})

console.log('----------------------------------------------')
console.log(totalBad === 0 ? '结论：wxml 标签配对未闭合 = 0' : '结论：发现 ' + totalBad + ' 处问题')
process.exit(totalBad === 0 ? 0 : 1)

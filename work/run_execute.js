// 以参数数组方式调用 execute.mjs，避免 PowerShell 传 JSON 时丢引号
const { spawnSync } = require('child_process')
const path = require('path')

const NODE = 'C:\\Users\\Admin\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe'
const EXE = 'C:\\Users\\Admin\\.dsh\\skills\\wxa-skills-validate\\scripts\\execute.mjs'
const PROJECT = 'D:\\workbuddy\\Claw\\baby-care-garden-miniprogram'
const CLI = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'

const name = process.argv[2]
const pairs = process.argv.slice(3)
if (!name) { console.error('usage: node run_execute.js <apiName> [k=v ...]'); process.exit(2) }

const argsObj = {}
for (const p of pairs) {
  const i = p.indexOf('=')
  if (i < 0) continue
  const k = p.slice(0, i)
  const v = p.slice(i + 1)
  argsObj[k] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v
}
const argsJson = Object.keys(argsObj).length ? JSON.stringify(argsObj) : ''

const out = path.join(PROJECT, 'cli-agent-run', `execute-result.${name}.json`)
const argv = [EXE, '--project', PROJECT, '--name', name, '--cli-path', CLI, '--timeout', '90000', '--output', out]
if (argsJson) argv.push('--args', argsJson)

const r = spawnSync(NODE, argv, { stdio: 'inherit' })
process.exit(r.status === null ? 1 : r.status)

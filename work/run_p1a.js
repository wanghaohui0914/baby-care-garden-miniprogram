/**
 * P1 五项增强 · 模拟器定向验证一键启动器（与 run_auto.js 同套路）
 * 用法: node work/run_p1a.js   （AUTO_PORT=9421 可换端口）
 */
const { spawn } = require('child_process')
const net = require('net')
const path = require('path')

const CLI = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const PROJ = 'D:\\workbuddy\\Claw\\baby-care-garden-miniprogram'
const NODE = 'C:\\Users\\Admin\\.workbuddy\\binaries\\node\\versions\\22.22.2-6\\node.exe'
const NODE_PATH = 'C:\\Users\\Admin\\.workbuddy\\binaries\\node\\workspace\\node_modules'
const AUTO_PORT = process.env.AUTO_PORT || '9420'
const TEST = path.join(__dirname, 'p1a_verify.js')

function sh(cmdStr, env) {
  return new Promise((resolve) => {
    const opts = { shell: true, stdio: ['ignore', 'pipe', 'pipe'] }
    if (env) opts.env = { ...process.env, ...env }
    const c = spawn(cmdStr, opts)
    c.stdout.on('data', d => process.stdout.write(d))
    c.stderr.on('data', d => process.stderr.write(d))
    c.on('error', e => { console.error('SPAWN_ERROR:', e.message); resolve(1) })
    c.on('exit', code => resolve(code == null ? 1 : code))
  })
}

function waitPort(port, timeoutMs = 60000) {
  const start = Date.now()
  return new Promise((resolve) => {
    const tryOnce = () => {
      const s = net.connect(Number(port), '127.0.0.1')
      s.once('connect', () => { s.destroy(); resolve(true) })
      s.once('error', () => {
        if (Date.now() - start > timeoutMs) resolve(false)
        else setTimeout(tryOnce, 500)
      })
    }
    tryOnce()
  })
}

async function main() {
  console.log('>>> 1/3 开启自动化（端口 ' + AUTO_PORT + '）...')
  await sh(`"${CLI}" auto --project "${PROJ}" --auto-port ${AUTO_PORT} --trust-project`)
  const ok = await waitPort(AUTO_PORT)
  if (!ok) { console.error('✗ 自动化端口未就绪'); await sh(`"${CLI}" quit`); process.exit(1) }

  console.log('>>> 2/3 运行 P1 定向验证 ...')
  const code = await sh(`"${NODE}" "${TEST}"`, { NODE_PATH, AUTO_WS: `ws://127.0.0.1:${AUTO_PORT}` })

  console.log('>>> 3/3 退出 IDE ...')
  await sh(`"${CLI}" quit`)
  process.exit(code)
}

main().catch(e => { console.error('FATAL:', e); process.exit(1) })

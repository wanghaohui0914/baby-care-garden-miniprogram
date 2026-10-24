/**
 * 生长花园 · 模拟器自动化测试 一键启动器
 * 在同一个 Node 进程内完成: 启动 IDE + 开启自动化 + 跑测试 + 退出 IDE
 * 用法: node run_auto.js          (默认端口 9420)
 *       AUTO_PORT=9421 node run_auto.js
 *       SHOTS=1 node run_auto.js  (附带截图, 截图偶发破坏会话, 慎用)
 */
const { spawn } = require('child_process')
const net = require('net')
const path = require('path')

const CLI = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const PROJ = 'D:\\workbuddy\\Claw\\baby-care-garden-miniprogram'
const NODE = 'C:\\Users\\Admin\\.workbuddy\\binaries\\node\\versions\\22.22.2-6\\node.exe'
const NODE_PATH = 'C:\\Users\\Admin\\.workbuddy\\binaries\\node\\workspace\\node_modules'
const AUTO_PORT = process.env.AUTO_PORT || '9420'
const TEST = path.join(__dirname, 'auto_test.js')

function sh(cmdStr, env) {
  return new Promise((resolve) => {
    const opts = { shell: true, stdio: ['ignore', 'pipe', 'pipe'] }
    if (env) opts.env = { ...process.env, ...env }
    const c = spawn(cmdStr, opts)
    let out = ''
    c.stdout.on('data', d => { out += d; process.stdout.write(d) })
    c.stderr.on('data', d => { out += d; process.stderr.write(d) })
    c.on('error', e => { console.error('SPAWN_ERROR:', e.message); resolve(1) })
    c.on('exit', code => resolve(code == null ? 1 : code))
  })
}

// 等待端口监听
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
  console.log('==============================================')
  console.log('生长花园 · 模拟器自动化测试  端口 ' + AUTO_PORT + (process.env.SHOTS === '1' ? ' (含截图)' : ''))
  console.log('==============================================')

  console.log('\n>>> 1/3 开启自动化 ...')
  await sh(`"${CLI}" auto --project "${PROJ}" --auto-port ${AUTO_PORT} --trust-project`)

  console.log('>>> 等待自动化端口 ' + AUTO_PORT + ' ...')
  const ok = await waitPort(AUTO_PORT)
  if (!ok) {
    console.error('✗ 自动化端口未就绪, 请检查 IDE 是否正常启动')
    await sh(`"${CLI}" quit`)
    process.exit(1)
  }
  console.log('✓ 端口就绪')

  console.log('\n>>> 2/3 运行测试 ...')
  const code = await sh(`"${NODE}" "${TEST}"`, {
    NODE_PATH,
    AUTO_WS: `ws://127.0.0.1:${AUTO_PORT}`,
  })

  console.log('\n>>> 3/3 退出 IDE ...')
  await sh(`"${CLI}" quit`)
  process.exit(code)
}

main().catch(e => { console.error('FATAL:', e); process.exit(1) })

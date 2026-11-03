/**
 * 自动化环境体检：只做「连得上 + 模拟器能应答」这一件事，不跑任何业务用例。
 * 用法: NODE_PATH=<workspace node_modules> AUTO_WS=ws://127.0.0.1:9420 node work/env_probe.js
 */
const automator = require('miniprogram-automator')

function withTimeout(p, ms, label) {
  return Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error(label + ' 超时 ' + ms + 'ms')), ms))
  ])
}

;(async () => {
  console.log('[1/3] 连接自动化端口 ...', process.env.AUTO_WS)
  const mp = await withTimeout(automator.connect({ wsEndpoint: process.env.AUTO_WS }), 30000, 'connect')
  console.log('[2/3] 已连接，查询模拟器信息 ...')
  const info = await withTimeout(mp.systemInfo(), 45000, 'systemInfo')
  console.log('[3/3] 模拟器应答正常:', JSON.stringify(info))
  await mp.disconnect()
  process.exit(0)
})().catch(e => {
  console.error('环境体检失败:', e && e.message ? e.message : e)
  process.exit(1)
})

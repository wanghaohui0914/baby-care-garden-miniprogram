/**
 * 备用体检：让 automator 自己拉起 IDE（而不是连已开实例），验证模拟器能否应答。
 * 用法: NODE_PATH=<workspace node_modules> node work/env_probe2.js
 */
const automator = require('miniprogram-automator')
const PROJ = 'D:\\workbuddy\\Claw\\baby-care-garden-miniprogram'

;(async () => {
  console.log('[1/3] automator.launch 拉起 IDE（最长等 90s）...')
  const mp = await automator.launch({
    projectPath: PROJ,
    cliPath: 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
    timeout: 90000
  })
  console.log('[2/3] 已启动，查询模拟器信息 ...')
  const info = await mp.systemInfo()
  console.log('[3/3] 模拟器应答正常:', JSON.stringify(info))
  await mp.disconnect()
  process.exit(0)
})().catch(e => {
  console.error('launch 方式失败:', e && e.message ? e.message : e)
  process.exit(1)
})

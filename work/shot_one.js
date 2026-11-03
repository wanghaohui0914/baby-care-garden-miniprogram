// 单页截图：每次独立连接，截完即断开（screenshot 偶发破坏会话，故一页一进程）
const automator = require('miniprogram-automator')
const path = require('path')
const fs = require('fs')

const WS = process.env.AUTO_WS || 'ws://127.0.0.1:9420'
const url = process.argv[2] || '/pages/home/home'
const name = process.argv[3] || 'page.png'
const outDir = path.join(__dirname, 'shots')
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
  let mp
  for (let i = 0; i < 40; i++) {
    try { mp = await automator.connect({ wsEndpoint: WS }); break } catch (e) { await sleep(1000) }
  }
  if (!mp) throw new Error('connect failed')
  for (let i = 0; i < 20; i++) {
    try { await mp.systemInfo(); break } catch (e) { await sleep(1000) }
  }
  try {
    await mp.switchTab(url)
  } catch (e) {
    try { await mp.reLaunch(url) } catch (e2) { console.error('nav fail', e2 && e2.message) }
  }
  await sleep(5000)
  await mp.screenshot({ path: path.join(outDir, name) })
  console.log('shot ->', path.join(outDir, name))
  try { await mp.disconnect() } catch (e) {}
  process.exit(0)
})().catch(e => { console.error('FATAL', e && e.message); process.exit(1) })

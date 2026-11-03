const automator = require('miniprogram-automator')
const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  let mp
  for (let i = 0; i < 40; i++) {
    try { mp = await automator.connect({ wsEndpoint: process.env.AUTO_WS || 'ws://127.0.0.1:9420' }); break }
    catch (e) { console.log('retry connect', i, e.message); await sleep(1000) }
  }
  if (!mp) { console.log('no connect'); process.exit(1) }
  for (let i = 0; i < 30; i++) {
    try { const s = await mp.systemInfo(); console.log('systemInfo OK', JSON.stringify(s)); break }
    catch (e) { console.log('sysinfo try', i, e && e.message); await sleep(2000) }
  }
  try { console.log('page:', JSON.stringify(await mp.currentPage())) } catch (e) { console.log('page err', e.message) }
  try { mp.disconnect() } catch (e) {}
  process.exit(0)
})()

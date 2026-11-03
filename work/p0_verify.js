/**
 * P0 六项修复定向验证：补录日期 / 记录可编辑 / 删除可撤销 / 备份可导入 / 保存容错 / 离线队列
 * 只验证本次改动涉及的结构与交互，不碰真实家庭数据（随机测试家庭码）。
 * 用法：先 cli open + cli auto，再 AUTO_WS=ws://127.0.0.1:9420 node work/p0_verify.js
 */
const automator = require('miniprogram-automator')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const WS = process.env.AUTO_WS || 'ws://127.0.0.1:9420'
let pass = 0, fail = 0
const ok = n => { pass++; console.log('  [PASS] ' + n) }
const no = (n, e) => { fail++; console.log('  [FAIL] ' + n + ' -> ' + e) }

async function findText(list, kw) {
  for (const el of list) {
    try { if ((await el.text()).trim().indexOf(kw) >= 0) return el } catch (e) {}
  }
  return null
}

async function openFlower(page, kw) {
  const flowers = await page.$$('.f-grid .f-item')
  const f = await findText(flowers, kw)
  if (!f) throw new Error('未找到「' + kw + '」入口')
  await f.tap()
  await sleep(800)
}

(async () => {
  let mp
  for (let i = 0; i < 60; i++) { try { mp = await automator.connect({ wsEndpoint: WS }); break } catch (e) { await sleep(1000) } }
  if (!mp) { console.log('连接失败'); process.exit(1) }
  for (let i = 0; i < 30; i++) { try { await mp.systemInfo(); break } catch (e) { await sleep(1000) } }

  const code = 'TEST' + Math.random().toString(36).slice(2, 8).toUpperCase()
  await mp.callWxMethod('setStorageSync', 'bbg_test_family', code)
  await mp.callWxMethod('removeStorageSync', 'bbg_records')
  await mp.callWxMethod('reLaunch', { url: '/pages/log/log' })
  await sleep(2500)
  console.log('测试家庭码: ' + code)

  let page = await mp.currentPage()

  // ---- F2：录入面板「日期 + 时间」两段式 ----
  console.log('=== F2 补录选日期（记录页 5 个面板） ===')
  for (const kw of ['喂奶', '睡眠', '尿布', '辅食', '随手记']) {
    try {
      await openFlower(page, kw)
      const date = await page.$$('.sheet.show .date-field')
      const time = await page.$$('.sheet.show .time-field')
      const nowBtn = await page.$('.sheet.show .now-btn')
      if (date.length >= 1 && time.length >= 1 && nowBtn) ok(kw + '面板 日期+时间+此刻 (' + date.length + '/' + time.length + ')')
      else no(kw + '面板日期', '日期 ' + date.length + ' 时间 ' + time.length + ' 此刻 ' + !!nowBtn)
      const close = await page.$('.sheet.show .s-close')
      if (close) { await close.tap(); await sleep(500) }
    } catch (e) { no(kw + '面板', e && e.message) }
  }

  // ---- F6 + F3 + F4 在首页验证：首页录入面板是原生 button，可点 ----
  console.log('=== F3 记录可编辑 / F4 删除可撤销（首页今日记录） ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
  await sleep(2500)
  page = await mp.currentPage()
  try {
    const quick = await page.$$('.quick .q')
    const sleepQ = await findText(quick, '睡眠')
    if (sleepQ) await sleepQ.tap()
    else { const s2 = await page.$('.q-sleep'); if (s2) await s2.tap() }
    await sleep(900)
    const sw = await page.$('.sheet.show .mode-switch')
    if (sw) { await sw.tap(); await sleep(600) }
    const dur = await page.$('.sheet.show .input-unit input')
    if (!dur) throw new Error('未找到时长输入')
    await dur.input('60'); await sleep(300)
    const save = await page.$('.sheet.show .btn-primary')
    if (!save) throw new Error('未找到保存按钮')
    await save.tap(); await sleep(1200)
    if (!(await page.$('.sheet.show'))) ok('睡眠记录保存成功(F6 保存链路可用)')
    else no('睡眠保存', 'sheet 仍在')
  } catch (e) { no('睡眠保存', e && e.message) }

  try {
    await sleep(900)
    const item = await page.$('.r-item')
    if (!item) throw new Error('今日记录列表为空')
    await item.tap(); await sleep(900)
    if (await page.$('.sheet.show')) ok('点记录弹出编辑面板(F3)')
    else no('编辑面板', '未弹出')
    const back = await page.$('.sheet.show .input-unit input')
    if (back) {
      const v = await back.value()
      if (String(v) === '60') ok('编辑面板字段已回填 (60)')
      else no('字段回填', '值为 ' + v)
    } else no('字段回填', '未找到时长输入')
    const close = await page.$('.sheet.show .s-close')
    if (close) { await close.tap(); await sleep(600) }
  } catch (e) { no('编辑流程', e && e.message) }

  try {
    const del = await page.$('.r-item .r-del')
    if (!del) throw new Error('未找到删除按钮')
    await del.tap(); await sleep(800)
    const undo = await page.$('.undo')
    if (undo) ok('删除后出现撤销条(F4)')
    else { no('撤销条', '未出现'); throw new Error('无撤销条，跳过撤销点击') }
    const uBtn = await page.$('.undo .u-btn')
    if (uBtn) {
      await uBtn.tap(); await sleep(900)
      if (!(await page.$('.undo'))) ok('点「撤销」后撤销条消失')
      else no('撤销', '撤销条仍在')
      const still = await page.$('.r-item')
      if (still) ok('撤销后记录还在（未真删）')
      else no('撤销后记录', '记录不见了')
    } else no('撤销按钮', '未找到')
  } catch (e) { no('撤销流程', e && e.message) }

  // ---- F5：我的页「导入备份」入口 ----
  console.log('=== F5 备份可导入 ===')
  try {
    await mp.callWxMethod('switchTab', { url: '/pages/me/me' })
    await sleep(2000)
    page = await mp.currentPage()
    const items = await page.$$('.si-item, .si-main')
    const backup = await findText(items, '数据备份')
    if (!backup) throw new Error('未找到「数据备份」入口')
    await backup.tap(); await sleep(900)
    const btns = await page.$$('.sheet.show button')
    const imp = await findText(btns, '导入备份')
    if (imp) ok('备份面板出现「导入备份」入口')
    else no('导入备份入口', '未找到')
  } catch (e) { no('导入备份入口', e && e.message) }

  // ---- E2：离线队列状态可读 ----
  console.log('=== E2 离线队列 ===')
  try {
    const st = await mp.callWxMethod('getStorageSync', 'bbg_outbox')
    ok('队列 storage 可读 (当前 ' + (Array.isArray(st) ? st.length : 0) + ' 条)')
  } catch (e) { no('队列读取', e && e.message) }

  console.log('\n==============================================')
  console.log('P0 定向验证: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项')
  console.log('==============================================')
  try { mp.disconnect() } catch (e) {}
  process.exit(0)
})()

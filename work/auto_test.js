/**
 * 生长花园·宝宝喂养台 —— 模拟器自动化点击测试 (v4)
 * 通过 miniprogram-automator 连接已开启自动化的微信开发者工具
 * 覆盖: 首页 / Tab切换 / 喂奶 / 睡眠 / 尿布 / 记录页 / 我的页
 *       + 1.2.0 新增: 宝宝资料编辑 / 家庭码 / 数据备份 / 疫苗 / 运动发育 / 护理打卡 / 补剂打卡
 * 注意: mp.screenshot() 会偶发破坏自动化会话, 默认关闭; 需要视觉证据时 SHOTS=1 单独跑。
 *       toggle 类操作(疫苗/运动发育/护理/补剂)测试前快照 storage, 测试后恢复, 保证可重复运行。
 */
const automator = require('miniprogram-automator')
const fs = require('fs')
const path = require('path')

const WS = process.env.AUTO_WS || 'ws://127.0.0.1:9420'
const SHOT_DIR = path.join(__dirname, 'shots')

const results = []
let passed = 0, failed = 0
const sleep = ms => new Promise(r => setTimeout(r, ms))

function log(msg) { const s = String(msg); console.log(s); results.push(s) }
function pass(name) { passed++; log(`  [PASS] ${name}`) }
function fail(name, e) { failed++; log(`  [FAIL] ${name}  ->  ${e && e.message ? e.message : e}`) }

async function connect(retries = 60) {
  let lastErr
  for (let i = 0; i < retries; i++) {
    try { return await automator.connect({ wsEndpoint: WS }) }
    catch (e) { lastErr = e; await sleep(1000) }
  }
  throw new Error('connect failed: ' + (lastErr && lastErr.message))
}

// 切换到 tab 页
async function goto(mp, url) {
  await mp.callWxMethod('switchTab', { url })
  await sleep(2000)
  return mp.currentPage()
}

// 点击当前可见 sheet 的关闭按钮 (✕)
async function closeVisibleSheet(page) {
  const c = await page.$('.sheet.show .s-close')
  if (c) await c.tap()
}

// 在元素列表里按文本匹配返回第一个命中的元素
async function findText(list, kw) {
  for (const el of list) {
    try {
      const t = (await el.text()).trim()
      if (t.indexOf(kw) >= 0) return el
    } catch (e) { /* 忽略单个元素读取失败 */ }
  }
  return null
}

// 截图(可选, 默认关闭)
async function shot(mp, name) {
  if (process.env.SHOTS !== '1') return
  if (!fs.existsSync(SHOT_DIR)) fs.mkdirSync(SHOT_DIR, { recursive: true })
  try {
    await mp.screenshot({ path: path.join(SHOT_DIR, name) })
    log(`  [截图] ${name}`)
  } catch (e) {
    log(`  [截图失败] ${name}: ${e && e.message}`)
  }
  await sleep(600)
}

// 快照 toggle 类存储, 测试后恢复
const SNAP_KEYS = ['bbg_vaccine', 'bbg_motor', 'bbg_checks', 'bbg_growth']
async function snapshot(mp) {
  const snap = {}
  for (const k of SNAP_KEYS) {
    try { snap[k] = await mp.callWxMethod('getStorageSync', k) } catch (e) { snap[k] = undefined }
  }
  return snap
}
async function restore(mp, snap) {
  for (const k of SNAP_KEYS) {
    if (snap[k] !== undefined) {
      try { await mp.callWxMethod('setStorageSync', k, snap[k]) } catch (e) {}
    }
  }
}

async function main() {
  const mp = await connect()
  log('=== 连接成功 ===')
  pass('automator.connect')

  // 连接后小程序运行时还需数秒加载, 预热等待直到能正常响应
  log('  预热等待小程序运行时 ...')
  let info = null
  for (let i = 0; i < 20; i++) {
    try { info = await mp.systemInfo(); break }
    catch (e) { await sleep(1000) }
  }
  if (!info) { fail('小程序运行时就绪', '预热超时'); return report() }
  log(`  环境: ${info.brand} ${info.model} | 微信 ${info.version} | SDK ${info.SDKVersion}`)

  // 清除残留计时状态
  try { await mp.callWxMethod('removeStorageSync', 'bbg_sleepState') } catch (e) {}
  try { await mp.callWxMethod('removeStorageSync', 'bbg_feedTimer') } catch (e) {}

  // ---- 测试数据隔离：切换到随机测试家庭码，绝不触碰真实家庭(WANGHH)云端数据 ----
  log('  测试数据隔离 ...')
  try {
    // 备份本地记录缓存与版本游标，测试后恢复
    const realRecords = await mp.callWxMethod('getStorageSync', 'bbg_records')
    const realVer = await mp.callWxMethod('getStorageSync', 'bbg_sync_ver')
    await mp.callWxMethod('setStorageSync', 'bbg_test_bak_records', realRecords || [])
    await mp.callWxMethod('setStorageSync', 'bbg_test_bak_ver', realVer || '')
    // 设置随机测试家庭码（babysync 会优先使用该 key，覆盖真实家庭码）
    const code = 'TEST' + Math.random().toString(36).slice(2, 8).toUpperCase()
    await mp.callWxMethod('setStorageSync', 'bbg_test_family', code)
    log('  测试家庭码: ' + code)
    // 清空本地记录缓存/游标，让页面以空房间重新加载
    await mp.callWxMethod('removeStorageSync', 'bbg_records')
    await mp.callWxMethod('removeStorageSync', 'bbg_sync_ver')
    pass('测试家庭码隔离(不触碰真实数据)')
    // 重进首页，用测试房间重新拉取
    await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
    await sleep(2200)
  } catch (e) { fail('测试数据隔离', e) }

  // 快照 toggle 类数据
  const snap = await snapshot(mp)

  // ---- 首页 ----
  log('=== 1. 首页 ===')
  let page = await mp.currentPage()
  if (page.path === 'pages/home/home') pass('首页加载')
  else fail('首页加载', page.path)
  const quick = await page.$$('.quick .q')
  if (quick.length >= 3) pass('喂奶/睡眠/尿布 快捷按钮 (' + quick.length + ' 个)')
  else fail('快捷按钮', '仅 ' + quick.length)
  // 喂奶计时卡片
  const ftCard = await page.$('.ft-card')
  if (ftCard) {
    const ftKinds = await page.$$('.ft-card .ft-kind')
    if (ftKinds.length >= 4) pass('喂奶计时卡片 (' + ftKinds.length + ' 种喂养方式)')
    else fail('喂奶计时卡片', '仅 ' + ftKinds.length + ' 种')
  } else fail('喂奶计时卡片', '未找到 .ft-card')
  await shot(mp, '01_home.png')

  // ---- Tab 切换 ----
  log('=== 2. Tab 切换 ===')
  const tabs = [
    ['/pages/log/log', '记录'],
    ['/pages/grow/grow', '生长'],
    ['/pages/garden/garden', '花园'],
    ['/pages/me/me', '我的'],
    ['/pages/home/home', '今天'],
  ]
  for (const [url, name] of tabs) {
    try {
      page = await goto(mp, url)
      if (page.path === url.slice(1)) pass('切换 Tab -> ' + name)
      else fail('切换 Tab -> ' + name, page.path)
      await shot(mp, '02_tab_' + name + '.png')
    } catch (e) { fail('切换 Tab -> ' + name, e) }
  }

  // ---- 喂奶记录（直接录入：奶量/时间/备注，对齐 H5） ----
  log('=== 3. 喂奶记录 ===')
  try {
    page = await mp.currentPage()
    const feedBtn = await page.$('.quick .q.feed')
    if (!feedBtn) throw new Error('喂奶按钮未找到')
    await feedBtn.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('喂奶 sheet 打开')
    else fail('喂奶 sheet', '未显示')

    const kinds = await page.$$('.sheet.show .seg button')
    if (kinds.length >= 5) pass('喂养方式 (' + kinds.length + ' 种)')
    else fail('喂养方式', kinds.length + ' 种')

    // 默认母乳亲喂：左右侧时长输入框
    const durInputs = await page.$$('.sheet.show .field.half input')
    if (durInputs.length >= 2) pass('亲喂左右侧时长输入框 (' + durInputs.length + ' 个)')
    else fail('亲喂时长输入框', durInputs.length + ' 个')

    // 切「母乳瓶喂」→ 奶量输入 + 快捷按钮
    let bottleBtn = null
    for (const b of kinds) { const t = await b.text(); if (t.indexOf('瓶喂') >= 0) { bottleBtn = b; break } }
    if (bottleBtn) {
      await bottleBtn.tap(); await sleep(600)
      const amountInput = await page.$('.sheet.show .input-unit input')
      if (amountInput) pass('瓶喂奶量输入框显示')
      else fail('瓶喂奶量输入框', '未显示')
      const qBtns = await page.$$('.sheet.show .ft-quick .ft-q')
      if (qBtns.length >= 4) pass('奶量快捷按钮 (' + qBtns.length + ' 个)')
      else fail('奶量快捷按钮', '仅 ' + qBtns.length)
    }

    // 切「吸奶」→ 时长 + 吸出奶量
    let pumpBtn = null
    for (const b of kinds) { const t = await b.text(); if (t.trim() === '吸奶') { pumpBtn = b; break } }
    if (pumpBtn) {
      await pumpBtn.tap(); await sleep(600)
      const pumpInputs = await page.$$('.sheet.show .field.half input')
      if (pumpInputs.length >= 2) pass('吸奶时长+吸出奶量 (' + pumpInputs.length + ' 个)')
      else fail('吸奶字段', pumpInputs.length + ' 个')
    }

    // 时间选择器 + 此刻按钮 + 备注
    const timePicker = await page.$('.sheet.show .picker-val')
    if (timePicker) pass('时间选择器显示')
    else fail('时间选择器', '未显示')
    const nowBtn = await page.$('.sheet.show .now-btn')
    if (nowBtn) pass('「此刻」按钮显示')
    else fail('此刻按钮', '未显示')
    const noteInput = await page.$('.sheet.show .feed-note')
    if (noteInput) pass('备注输入框显示')
    else fail('备注输入框', '未显示')

    await shot(mp, '03_feed.png')
    await closeVisibleSheet(page); await sleep(400)
    if (!(await page.$('.sheet.show'))) pass('喂奶 sheet 关闭')
    else fail('喂奶 sheet 关闭', '仍显示')
  } catch (e) { fail('喂奶记录', e) }

  // ---- 喂奶录入保存（瓶喂奶量 + 备注 + 时间，保存后清理） ----
  log('=== 3.2 喂奶录入保存（瓶喂） ===')
  try {
    page = await mp.currentPage()
    const feedBtn = await page.$('.quick .q.feed')
    await feedBtn.tap(); await sleep(800)
    const kinds = await page.$$('.sheet.show .seg button')
    let bottleBtn = null
    for (const b of kinds) { const t = await b.text(); if (t.indexOf('瓶喂') >= 0) { bottleBtn = b; break } }
    if (!bottleBtn) throw new Error('瓶喂按钮未找到')
    await bottleBtn.tap(); await sleep(600)

    const amountInput = await page.$('.sheet.show .input-unit input')
    await amountInput.input('120'); await sleep(300)
    const noteInput = await page.$('.sheet.show .feed-note')
    await noteInput.input('测试'); await sleep(300)
    const saveBtn = await page.$('.sheet.show .btn-primary')
    await saveBtn.tap(); await sleep(900)
    if (!(await page.$('.sheet.show'))) pass('瓶喂保存成功(sheet 关闭)')
    else fail('瓶喂保存', 'sheet 仍在')

    // 清理：删除刚保存的测试记录（今日记录第一条）
    await sleep(600)
    const firstDel = await page.$('.r-item .r-del')
    if (firstDel) {
      await firstDel.tap(); await sleep(500)
      pass('测试记录已清理')
    } else {
      log('  (提示) 未找到删除按钮')
    }
  } catch (e) { fail('喂奶录入保存', e) }

  // ---- 喂奶计时器（对齐 H5：卡片计时 + 两侧时长 + 换侧 + 暂停/取消） ----
  log('=== 3.5 喂奶计时器 ===')

  // 亲喂计时流程：选侧别 sheet → 计时 → 两侧块 → 换侧 → 暂停 → 继续 → 暂停 → 取消
  try {
    page = await mp.currentPage()
    const ftKinds = await page.$$('.ft-card .ft-kind')
    if (ftKinds.length < 1) throw new Error('喂奶计时类型未找到')
    await ftKinds[0].tap(); await sleep(800) // 母乳亲喂 → 弹侧别 sheet
    if (await page.$('.sheet.show .side-seg')) pass('亲喂侧别选择 sheet 弹出')
    else fail('侧别 sheet', '未弹出')
    const sideBtns = await page.$$('.sheet.show .side-seg button')
    if (sideBtns.length >= 2) { await sideBtns[0].tap(); await sleep(800) } // 选左侧
    if (await page.$('.ftbar')) pass('亲喂悬浮计时条出现')
    else fail('亲喂悬浮条', '未出现')
    if (await page.$('.ftbar .ft-sides')) pass('亲喂两侧时长块显示')
    else fail('两侧时长块', '未显示')
    const swapBtn = await page.$('.ftbar .ft-btn.swap')
    if (swapBtn) {
      await swapBtn.tap(); await sleep(600)
      const swapAfter = await page.$('.ftbar .ft-btn.swap')
      if (!swapAfter) pass('换侧生效(仅一次)')
      else fail('换侧', '换侧按钮仍在')
    }
    await shot(mp, '03_5_feedtimer_breast.png')

    // 暂停 → 弹确认框
    const pauseBtn = await page.$('.ftbar .ft-btn.ghost')
    if (!pauseBtn) throw new Error('暂停按钮未找到')
    await pauseBtn.tap(); await sleep(600)
    if (await page.$('.modal-mask.show .modal')) pass('暂停确认框弹出')
    else fail('暂停框', '未弹出')

    // 继续计时（确认框内「继续计时」按钮）
    const resumeBtn = await page.$('.modal .m-btns .cancel')
    if (resumeBtn) { await resumeBtn.tap(); await sleep(600) }
    if (!(await page.$('.modal-mask.show')) && await page.$('.ftbar')) pass('继续计时(确认框关闭，计时恢复)')
    else fail('继续计时', '未恢复')

    // 再暂停 → 取消计时
    const pauseBtn2 = await page.$('.ftbar .ft-btn.ghost')
    if (pauseBtn2) { await pauseBtn2.tap(); await sleep(600) }
    const dangerBtn = await page.$('.modal .m-btns .danger')
    if (dangerBtn) { await dangerBtn.tap(); await sleep(800) }
    if (!(await page.$('.ftbar'))) pass('取消计时，悬浮条消失')
    else fail('取消计时', '悬浮条仍在')
  } catch (e) { fail('喂奶计时(亲喂)', e) }

  // 瓶喂计时 + 奶量 sheet（快捷按钮 + 继续计时 + 暂停取消）
  try {
    page = await mp.currentPage()
    const ftKinds = await page.$$('.ft-card .ft-kind')
    if (ftKinds.length < 2) throw new Error('瓶喂类型未找到')
    await ftKinds[1].tap(); await sleep(1000) // 母乳瓶喂 → 直接开始
    if (await page.$('.ftbar')) pass('瓶喂悬浮计时条出现')
    else fail('瓶喂悬浮条', '未出现')
    const finishBtn = await page.$('.ftbar .ft-btn.done')
    await finishBtn.tap(); await sleep(800)
    if (await page.$('.sheet.show .ft-quick')) pass('奶量 sheet 弹出(快捷按钮)')
    else fail('奶量 sheet', '未显示')
    const qBtns = await page.$$('.sheet.show .ft-quick .ft-q')
    if (qBtns.length >= 4) pass('奶量快捷按钮 (' + qBtns.length + ' 个)')
    else fail('奶量快捷按钮', '仅 ' + qBtns.length)
    await shot(mp, '03_5_amount.png')
    // 奶量 sheet「继续计时」（第 2 个 ghost 按钮）
    const ghostBtns = await page.$$('.sheet.show .ft-btns .ft-btn.ghost')
    if (ghostBtns.length >= 2) { await ghostBtns[1].tap(); await sleep(600) }
    if (!(await page.$('.sheet.show'))) pass('继续计时关闭奶量 sheet')
    else fail('继续计时', '奶量 sheet 仍在')
    // 暂停 → 取消计时
    const pauseBtn = await page.$('.ftbar .ft-btn.ghost')
    if (pauseBtn) { await pauseBtn.tap(); await sleep(600) }
    const dangerBtn = await page.$('.modal .m-btns .danger')
    if (dangerBtn) { await dangerBtn.tap(); await sleep(800) }
    if (!(await page.$('.ftbar'))) pass('瓶喂取消计时，悬浮条消失')
    else fail('瓶喂取消', '悬浮条仍在')
  } catch (e) { fail('喂奶计时(瓶喂+奶量)', e) }

  // ---- 睡眠 sheet ----
  log('=== 4. 睡眠记录 ===')
  try {
    page = await mp.currentPage()
    const sleepBtn = await page.$('.quick .q.sleep')
    if (!sleepBtn) throw new Error('睡眠按钮未找到')
    await sleepBtn.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('睡眠 sheet 打开')
    else fail('睡眠 sheet', '未显示')

    const startBtn = await page.$('.sleep-idle .btn-primary')
    if (startBtn) {
      await startBtn.tap(); await sleep(800)
      if (await page.$('.sleep-running')) pass('睡眠计时开始')
      else fail('睡眠开始', '未进入运行态')
      await shot(mp, '04_sleep_running.png')
      const cancelBtn = await page.$('.sleep-running .btn-ghost')
      if (cancelBtn) { await cancelBtn.tap(); await sleep(500) }
    } else {
      log('  (跳过) 无 idle 态')
    }
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('睡眠记录', e) }

  // ---- 尿布 sheet ----
  log('=== 5. 尿布记录 ===')
  try {
    page = await mp.currentPage()
    const diaBtn = await page.$('.quick .q.diaper')
    if (!diaBtn) throw new Error('尿布按钮未找到')
    await diaBtn.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('尿布 sheet 打开')
    else fail('尿布 sheet', '未显示')

    const diaKinds = await page.$$('.sheet .seg button')
    log(`  尿布选项 ${diaKinds.length} 个`)
    for (const b of diaKinds) { const t = await b.text(); if (t.trim() === '便') { await b.tap(); await sleep(400); break } }
    await shot(mp, '05_diaper.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('尿布记录', e) }

  // ---- 记录页 ----
  log('=== 6. 记录页 ===')
  try {
    page = await goto(mp, '/pages/log/log')
    const items = await page.$$('.r-item, .log-item')
    log(`  记录条目 ${items.length} 条`)
    pass('记录页可访问')
    await shot(mp, '06_log.png')
  } catch (e) { fail('记录页', e) }

  // ---- 6.5 记录页完整录入（喂奶/睡眠/尿布，对齐 H5 / 今天页） ----
  log('=== 6.5 记录页完整录入 ===')

  // 6.5.1 喂奶 sheet：字段完整性
  try {
    page = await mp.currentPage()
    const flowers = await page.$$('.f-grid .f-item')
    const feedFlower = await findText(flowers, '喂奶')
    if (!feedFlower) throw new Error('未找到「喂奶」花圃入口')
    await feedFlower.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('记录页喂奶 sheet 打开')
    else fail('记录页喂奶 sheet', '未显示')

    const kinds = await page.$$('.sheet.show .seg button')
    if (kinds.length >= 4) pass('喂养方式 (' + kinds.length + ' 种)')
    else fail('喂养方式', kinds.length + ' 种')

    // 默认亲喂：左右侧时长输入框
    const durInputs = await page.$$('.sheet.show .field.half input')
    if (durInputs.length >= 2) pass('亲喂左右侧时长输入框 (' + durInputs.length + ' 个)')
    else fail('亲喂时长输入框', durInputs.length + ' 个')

    // 切瓶喂 → 奶量 + 快捷按钮
    let bottleBtn = null
    for (const b of kinds) { const t = await b.text(); if (t.indexOf('瓶喂') >= 0) { bottleBtn = b; break } }
    if (bottleBtn) {
      await bottleBtn.tap(); await sleep(600)
      const amountInput = await page.$('.sheet.show .input-unit input')
      if (amountInput) pass('瓶喂奶量输入框显示')
      else fail('瓶喂奶量输入框', '未显示')
      const qBtns = await page.$$('.sheet.show .ft-quick .ft-q')
      if (qBtns.length >= 4) pass('奶量快捷按钮 (' + qBtns.length + ' 个)')
      else fail('奶量快捷按钮', '仅 ' + qBtns.length)
    }

    // 切吸奶 → 时长 + 吸出奶量
    let pumpBtn = null
    for (const b of kinds) { const t = await b.text(); if (t.trim() === '吸奶') { pumpBtn = b; break } }
    if (pumpBtn) {
      await pumpBtn.tap(); await sleep(600)
      const pumpInputs = await page.$$('.sheet.show .field.half input')
      if (pumpInputs.length >= 2) pass('吸奶时长+吸出奶量 (' + pumpInputs.length + ' 个)')
      else fail('吸奶字段', pumpInputs.length + ' 个')
    }

    // 时间选择器 + 此刻 + 备注
    const timePicker = await page.$('.sheet.show .picker-val')
    if (timePicker) pass('时间选择器显示')
    else fail('时间选择器', '未显示')
    const nowBtn = await page.$('.sheet.show .now-btn')
    if (nowBtn) pass('「此刻」按钮显示')
    else fail('此刻按钮', '未显示')
    const noteInput = await page.$('.sheet.show .feed-note')
    if (noteInput) pass('备注输入框显示')
    else fail('备注输入框', '未显示')

    await shot(mp, '06_5_log_feed.png')
    await closeVisibleSheet(page); await sleep(400)
    if (!(await page.$('.sheet.show'))) pass('记录页喂奶 sheet 关闭')
    else fail('记录页喂奶 sheet 关闭', '仍显示')
  } catch (e) { fail('记录页喂奶录入', e) }

  // 6.5.2 睡眠 sheet：时长 + 时间 + 备注 + 保存 + 清理
  try {
    page = await mp.currentPage()
    const flowers = await page.$$('.f-grid .f-item')
    const sleepFlower = await findText(flowers, '睡眠')
    if (!sleepFlower) throw new Error('未找到「睡眠」花圃入口')
    await sleepFlower.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('记录页睡眠 sheet 打开')
    else fail('记录页睡眠 sheet', '未显示')

    const durInput = await page.$('.sheet.show .input-unit input')
    if (durInput) pass('睡眠时长输入框显示')
    else fail('睡眠时长输入框', '未显示')
    const timePicker = await page.$('.sheet.show .picker-val')
    if (timePicker) pass('睡眠时间选择器显示')
    else fail('睡眠时间选择器', '未显示')
    const noteInput = await page.$('.sheet.show .sleep-note')
    if (noteInput) pass('睡眠备注输入框显示')
    else fail('睡眠备注输入框', '未显示')

    await shot(mp, '06_5_log_sleep.png')

    // 保存验证
    await durInput.input('60'); await sleep(300)
    const saveBtn = await page.$('.sheet.show .btn-primary')
    await saveBtn.tap(); await sleep(900)
    if (!(await page.$('.sheet.show'))) pass('睡眠保存成功(sheet 关闭)')
    else fail('睡眠保存', 'sheet 仍在')

    // 清理：删除刚保存的测试记录
    await sleep(600)
    const firstDel = await page.$('.r-item .r-del')
    if (firstDel) { await firstDel.tap(); await sleep(500); pass('睡眠测试记录已清理') }
    else log('  (提示) 未找到删除按钮')
  } catch (e) { fail('记录页睡眠录入', e) }

  // 6.5.3 尿布 sheet：尿/便 + 时间 + 备注 + 保存 + 清理
  try {
    page = await mp.currentPage()
    const flowers = await page.$$('.f-grid .f-item')
    const diaFlower = await findText(flowers, '尿布')
    if (!diaFlower) throw new Error('未找到「尿布」花圃入口')
    await diaFlower.tap(); await sleep(800)
    if (await page.$('.sheet.show')) pass('记录页尿布 sheet 打开')
    else fail('记录页尿布 sheet', '未显示')

    const segBtns = await page.$$('.sheet.show .seg button')
    if (segBtns.length >= 2) pass('尿布尿/便选项 (' + segBtns.length + ' 个)')
    else fail('尿布选项', segBtns.length + ' 个')
    const timePicker = await page.$('.sheet.show .picker-val')
    if (timePicker) pass('尿布时间选择器显示')
    else fail('尿布时间选择器', '未显示')
    const noteInput = await page.$('.sheet.show .diaper-note')
    if (noteInput) pass('尿布备注输入框显示')
    else fail('尿布备注输入框', '未显示')

    await shot(mp, '06_5_log_diaper.png')

    const saveBtn = await page.$('.sheet.show .btn-primary')
    await saveBtn.tap(); await sleep(900)
    if (!(await page.$('.sheet.show'))) pass('尿布保存成功(sheet 关闭)')
    else fail('尿布保存', 'sheet 仍在')

    await sleep(600)
    const firstDel = await page.$('.r-item .r-del')
    if (firstDel) { await firstDel.tap(); await sleep(500); pass('尿布测试记录已清理') }
    else log('  (提示) 未找到删除按钮')
  } catch (e) { fail('记录页尿布录入', e) }

  // ---- 我的页 ----
  log('=== 7. 我的页 ===')
  try {
    page = await goto(mp, '/pages/me/me')
    pass('我的页可访问')
    await shot(mp, '07_me.png')
  } catch (e) { fail('我的页', e) }

  // ---- 8. 我的页: 宝宝资料编辑 / 家庭码 / 数据备份 ----
  log('=== 8. 我的页详细功能 ===')

  // 8.1 宝宝资料编辑
  try {
    page = await mp.currentPage()
    const setItems = await page.$$('.set-item')
    const babyItem = await findText(setItems, '宝宝资料')
    if (!babyItem) throw new Error('未找到「宝宝资料」入口')
    await babyItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('宝宝资料 sheet 打开')
    else fail('宝宝资料 sheet', '未显示')
    const fields = await page.$$('.sheet .field')
    if (fields.length >= 3) pass('宝宝资料字段齐全 (' + fields.length + ' 组)')
    else fail('宝宝资料字段', '仅 ' + fields.length)
    const seg = await page.$$('.sheet .seg button')
    if (seg.length >= 2) pass('性别选项(女/男)')
    await shot(mp, '08_baby_edit.png')
    await closeVisibleSheet(page); await sleep(400)
    if (!(await page.$('.sheet.show'))) pass('宝宝资料 sheet 关闭')
  } catch (e) { fail('宝宝资料编辑', e) }

  // 8.2 家庭码
  try {
    page = await mp.currentPage()
    const famItem = await findText(await page.$$('.set-item'), '家庭码')
    if (!famItem) throw new Error('未找到「家庭码」入口')
    await famItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('家庭码 sheet 打开')
    else fail('家庭码 sheet', '未显示')
    const famCodeEl = await page.$('.fam-code')
    if (famCodeEl) {
      const code = (await famCodeEl.text()).trim()
      if (code) pass('家庭码显示 (' + code + ')')
      else fail('家庭码', '为空')
    } else fail('家庭码', '未找到 .fam-code')
    const famBtns = await page.$$('.fam-btn')
    if (famBtns.length >= 2) pass('生成/切换 按钮')
    await shot(mp, '08_family.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('家庭码', e) }

  // 8.3 数据备份
  try {
    page = await mp.currentPage()
    const bkItem = await findText(await page.$$('.set-item'), '数据备份')
    if (!bkItem) throw new Error('未找到「数据备份」入口')
    await bkItem.tap(); await sleep(1000)
    if (await page.$('.sheet.show')) pass('数据备份 sheet 打开')
    else fail('数据备份 sheet', '未显示')
    const stats = await page.$('.backup-stats')
    if (stats) {
      const s = (await stats.text()).trim()
      if (s) pass('备份统计显示: ' + s)
      else fail('备份统计', '为空')
    } else fail('备份统计', '未找到 .backup-stats')
    await shot(mp, '08_backup.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('数据备份', e) }

  // ---- 9. 生长页: 疫苗 / 运动发育 ----
  log('=== 9. 生长页: 生长数据 / 疫苗 / 运动发育 ===')

  // 9.0 生长数据录入
  try {
    page = await goto(mp, '/pages/grow/grow')
    const growthItem = await page.$('.f-item.f-leaf')
    if (!growthItem) throw new Error('未找到「生长数据」入口')
    await growthItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('生长数据 sheet 打开')
    else fail('生长数据 sheet', '未显示')

    const datePicker = await page.$('.sheet.show .picker-val')
    if (datePicker) pass('测量日期选择器显示')
    else fail('测量日期选择器', '未显示')

    const inputs = await page.$$('.sheet.show input')
    if (inputs.length >= 3) pass('体重/身高/头围 输入框 (' + inputs.length + ' 个)')
    else fail('输入框', '仅 ' + inputs.length)

    // 录入体重后保存
    const weightInput = await page.$('.sheet.show .field.half input')
    if (weightInput) {
      await weightInput.input('6.6'); await sleep(300)
      const saveBtn = await page.$('.sheet.show .btn-primary')
      if (saveBtn) { await saveBtn.tap(); await sleep(600) }
      if (!(await page.$('.sheet.show'))) pass('生长数据保存成功(sheet 关闭)')
      else fail('生长数据保存', 'sheet 仍在')
    } else {
      fail('体重输入框', '未找到')
    }
    await shot(mp, '09_growth.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('生长数据录入', e) }

  // 9.1 疫苗
  try {
    page = await goto(mp, '/pages/grow/grow')
    const vacItem = await page.$('.f-item.f-sky')
    if (!vacItem) throw new Error('未找到「疫苗」入口')
    await vacItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('疫苗 sheet 打开')
    else fail('疫苗 sheet', '未显示')

    if (await page.$('.sheet.show .next-card')) pass('下一针卡片显示')
    else fail('下一针卡片', '未显示')

    const pendingBefore = (await page.$$('.sheet.show .plan-item .pi-check')).length
    if (pendingBefore > 0) pass('待接种列表 (' + pendingBefore + ' 项)')
    else log('  (提示) 无待接种项')

    // 勾选第一针 -> 待接种应 -1
    const firstCheck = await page.$('.sheet.show .plan-item .pi-check')
    if (firstCheck) {
      await firstCheck.tap(); await sleep(600)
      const pendingAfter = (await page.$$('.sheet.show .plan-item .pi-check')).length
      if (pendingAfter === pendingBefore - 1) pass('疫苗勾选生效 (' + pendingBefore + '->' + pendingAfter + ')')
      else fail('疫苗勾选', pendingBefore + '->' + pendingAfter)
    }
    await shot(mp, '09_vaccine.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('疫苗计划', e) }

  // 9.2 运动发育
  try {
    page = await mp.currentPage()
    const motorItem = await page.$('.f-item.f-sun')
    if (!motorItem) throw new Error('未找到「运动发育」入口')
    await motorItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('运动发育 sheet 打开')
    else fail('运动发育 sheet', '未显示')

    const totalItems = (await page.$$('.sheet.show .plan-item')).length
    if (totalItems > 0) pass('里程碑列表 (' + totalItems + ' 项)')
    else fail('里程碑列表', '为空')

    const doneBefore = (await page.$$('.sheet.show .plan-item.done')).length
    const mc = await page.$('.sheet.show .plan-item .pi-check')
    if (mc) {
      await mc.tap(); await sleep(500)
      const doneAfter = (await page.$$('.sheet.show .plan-item.done')).length
      if (doneAfter !== doneBefore) pass('里程碑勾选生效 (' + doneBefore + '->' + doneAfter + ')')
      else fail('里程碑勾选', 'done 数量未变化')
    }
    await shot(mp, '09_motor.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('运动发育', e) }

  // ---- 10. 记录页花圃: 护理打卡 / 补剂打卡 ----
  log('=== 10. 记录页花圃: 护理 / 补剂打卡 ===')

  // 10.1 护理打卡
  try {
    page = await goto(mp, '/pages/log/log')
    const flowers = await page.$$('.f-grid .f-item')
    const careItem = await findText(flowers, '护理')
    if (!careItem) throw new Error('未找到「护理」入口')
    await careItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('护理打卡 sheet 打开')
    else fail('护理打卡 sheet', '未显示')

    const careItems = await page.$$('.sheet.show .check-item')
    if (careItems.length >= 4) pass('护理项目 (' + careItems.length + ' 项)')
    else fail('护理项目', '仅 ' + careItems.length)

    const cc = await page.$('.sheet.show .check-item .ci-btn')
    if (cc) {
      await cc.tap(); await sleep(500)
      const doneAfterCare = (await page.$$('.sheet.show .check-item.done')).length
      if (doneAfterCare >= 1) pass('护理打卡生效')
      else fail('护理打卡', '无 done 项')
    }
    await shot(mp, '10_care.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('护理打卡', e) }

  // 10.2 补剂打卡
  try {
    page = await mp.currentPage()
    const flowers = await page.$$('.f-grid .f-item')
    const suppItem = await findText(flowers, '补剂')
    if (!suppItem) throw new Error('未找到「补剂」入口')
    await suppItem.tap(); await sleep(600)
    if (await page.$('.sheet.show')) pass('补剂打卡 sheet 打开')
    else fail('补剂打卡 sheet', '未显示')

    const suppItems = await page.$$('.sheet.show .check-item')
    if (suppItems.length >= 3) pass('补剂项目 (' + suppItems.length + ' 项)')
    else fail('补剂项目', '仅 ' + suppItems.length)

    const sc = await page.$('.sheet.show .check-item .ci-btn')
    if (sc) {
      await sc.tap(); await sleep(500)
      const doneAfterSupp = (await page.$$('.sheet.show .check-item.done')).length
      if (doneAfterSupp >= 1) pass('补剂打卡生效')
      else fail('补剂打卡', '无 done 项')
    }
    await shot(mp, '10_supp.png')
    await closeVisibleSheet(page); await sleep(400)
  } catch (e) { fail('补剂打卡', e) }

  // ---- 恢复真实家庭数据（移除测试家庭码 + 恢复本地缓存） ----
  try {
    const realRecords = await mp.callWxMethod('getStorageSync', 'bbg_test_bak_records')
    const realVer = await mp.callWxMethod('getStorageSync', 'bbg_test_bak_ver')
    if (realRecords !== undefined && realRecords !== null && realRecords !== '') {
      await mp.callWxMethod('setStorageSync', 'bbg_records', realRecords)
    } else {
      await mp.callWxMethod('removeStorageSync', 'bbg_records')
    }
    if (realVer !== undefined && realVer !== null && realVer !== '') {
      await mp.callWxMethod('setStorageSync', 'bbg_sync_ver', realVer)
    } else {
      await mp.callWxMethod('removeStorageSync', 'bbg_sync_ver')
    }
    await mp.callWxMethod('removeStorageSync', 'bbg_test_family')
    await mp.callWxMethod('removeStorageSync', 'bbg_test_bak_records')
    await mp.callWxMethod('removeStorageSync', 'bbg_test_bak_ver')
    pass('恢复真实家庭数据')
  } catch (e) { fail('恢复真实家庭数据', e) }

  // ---- 恢复 toggle 类数据 ----
  await restore(mp, snap)

  // ---- 清理 ----
  try { await mp.disconnect(); pass('断开连接') } catch (e) { fail('断开连接', e) }
  report()
}

function report() {
  console.log('\n' + '='.repeat(50))
  console.log(`测试结果: 通过 ${passed} 项, 失败 ${failed} 项`)
  console.log('='.repeat(50))
  const out = path.join(__dirname, 'auto_test_report.txt')
  fs.writeFileSync(out, results.join('\n') + `\n\n通过 ${passed} / 失败 ${failed}\n`, 'utf8')
  console.log('报告: ' + out)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch(e => { console.error('FATAL:', e); failed++; report() })

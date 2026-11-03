/**
 * P1-B 四项体验优化 · 真机/模拟器定向验证（微信开发者工具 automator）
 *
 * ⚠️ 状态：本机 automator 环境不可用时未实跑（连最小空白项目调 mp.systemInfo 都会 10s 超时，
 *    且 miniprogram-automator 未安装在项目里）。脚本按现有验证脚本的写法写好，环境恢复后直接跑。
 *
 * 用法（先打开微信开发者工具 → 设置 → 安全 → 打开服务端口）：
 *   npm i miniprogram-automator（若项目内没有）
 *   AUTO_WS=ws://127.0.0.1:9420 node work/p1b_verify.js
 *
 * 隔离：测试数据写在随机家庭码下（bbg_test_family），绝不碰真实家庭码。
 */
const automator = require('miniprogram-automator')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const WS = process.env.AUTO_WS || 'ws://127.0.0.1:9420'
let pass = 0, fail = 0
const ok = n => { pass++; console.log('  [PASS] ' + n) }
const no = (n, e) => { fail++; console.log('  [FAIL] ' + n + ' -> ' + e) }

async function warmup(mp) {
  for (let i = 0; i < 40; i++) {
    try {
      await mp.systemInfo()
      await mp.callWxMethod('getStorageSync', '__p1b_probe')
      return true
    } catch (e) { await sleep(1500) }
  }
  return false
}

async function setup(mp) {
  const code = 'TEST' + Math.random().toString(36).slice(2, 8).toUpperCase()
  await mp.callWxMethod('setStorageSync', 'bbg_test_family', code)
  await mp.callWxMethod('removeStorageSync', 'bbg_records')
  await mp.callWxMethod('removeStorageSync', 'bbg_home_fold')
  console.log('测试家庭码: ' + code + '（真实家庭数据不动）')
}

async function records(mp) {
  return (await mp.callWxMethod('getStorageSync', 'bbg_records')) || []
}

async function texts(list) {
  const out = []
  for (const el of list) { try { out.push((await el.text()).trim()) } catch (e) {} }
  return out
}

(async () => {
  let mp
  for (let i = 0; i < 60; i++) { try { mp = await automator.connect({ wsEndpoint: WS }); break } catch (e) { await sleep(1000) } }
  if (!mp) { console.log('连接失败（automator 未就绪）'); process.exit(1) }
  if (!(await warmup(mp))) { console.log('小程序运行时预热超时'); process.exit(1) }
  try { await setup(mp) } catch (e) { console.log('初始化失败: ' + (e && e.message)); process.exit(1) }

  /* ==================== 1. 首页信息降噪 ==================== */
  console.log('=== P1-B1 首页次要信息收纳 ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
  await sleep(2500)
  let page = await mp.currentPage()

  let folds = await page.$$('.fold-card')
  if (folds.length >= 1) ok('存在折叠收纳区（' + folds.length + ' 个）'); else no('折叠收纳区不存在')

  // 默认收起：不应该有展开后的正文
  let bodies = await page.$$('.fold-card .fold-body')
  if (bodies.length === 0) ok('默认收起（首屏不铺开次要信息）'); else no('默认没收起，正文可见 ' + bodies.length + ' 处')

  // 折叠区排在「今日记录」之后
  const recordZone = await page.$('.section:last-of-type')
  const foldBox = folds.length ? await folds[0].boundingBox() : null
  const recBox = recordZone ? await recordZone.boundingBox() : null
  if (foldBox && recBox && foldBox.top >= recBox.top) ok('折叠区排在主要内容之后'); else if (foldBox) no('折叠区位置异常')

  // 展开 / 收起
  const heads = await page.$$('.fold-card .fold-head')
  if (heads.length) {
    await heads[0].tap()
    await sleep(600)
    const opened = await page.$$('.fold-card .fold-body')
    if (opened.length >= 1) ok('点标题能展开'); else no('点标题没展开')
    await heads[0].tap()
    await sleep(600)
    const closed = await page.$$('.fold-card .fold-body')
    if (closed.length === 0) ok('再点能收起'); else no('再点没收起')
  } else no('折叠标题不存在')

  // 记住上次选择：展开后重进页面应保持展开
  if (heads.length) {
    await heads[0].tap()
    await sleep(600)
    await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
    await sleep(2500)
    page = await mp.currentPage()
    const kept = await page.$$('.fold-card .fold-body')
    if (kept.length >= 1) ok('重进页面记住上次的展开状态'); else no('展开状态没被记住')
  }

  /* ==================== 2. 两套录入面板一致 ==================== */
  console.log('=== P1-B2 录入面板保存（防重复提交 / 成功后关面板） ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
  await sleep(2500)
  page = await mp.currentPage()
  const before = (await records(mp)).length

  const feedBtn = await page.$('.quick .q.feed')
  if (!feedBtn) { no('首页没有喂奶快捷入口') } else {
    await feedBtn.tap()
    await sleep(800)
    // 切到「母乳瓶喂」→ 填奶量
    const segs = await page.$$('.feed-seg button')
    const segTexts = await texts(segs)
    const idx = segTexts.indexOf('母乳瓶喂')
    if (idx >= 0) { await segs[idx].tap(); await sleep(400) }
    const inputs = await page.$$('.sheet.show .input')
    if (inputs.length) { await inputs[0].input('120'); await sleep(300) }
    const saveBtn = await page.$('.sheet.show .sf-btn')
    if (!saveBtn) {
      no('首页保存按钮不是公共组件 save-feedback')
    } else {
      ok('首页保存按钮已换成公共组件')
      await saveBtn.tap()
      await saveBtn.tap() // 连点第二下应被拦下
      await sleep(2500)
      const after = (await records(mp)).length
      if (after - before === 1) ok('连点两次只存一条（防重复提交生效）'); else no('连点写入了 ' + (after - before) + ' 条')
      const stillOpen = await page.$('.sheet.show')
      if (!stillOpen) ok('保存成功后面板自动关闭'); else no('保存成功后面板没关')
    }
  }

  /* ==================== 3. 花园页空态 ==================== */
  console.log('=== P1-B3 花园页空态（图标 + 引导语） ===')
  await mp.callWxMethod('removeStorageSync', 'bbg_records')
  await mp.callWxMethod('reLaunch', { url: '/pages/garden/garden' })
  await sleep(2500)
  page = await mp.currentPage()
  const hisItem = await page.$('.f-grid .f-item')
  if (hisItem) {
    await hisItem.tap()
    await sleep(1200)
    const ico = await page.$('.sheet.show .empty .e-ico')
    const emptyTxt = await page.$('.sheet.show .empty')
    if (ico) ok('空态有图标'); else no('空态缺图标')
    if (emptyTxt) {
      const t = (await emptyTxt.text()) || ''
      if (t.indexOf('去首页记一笔') >= 0) ok('空态有引导语'); else no('空态引导语缺失，实际：' + t.trim())
    } else no('空态区块不存在')
  } else no('花园页回顾入口不存在')

  /* ==================== 4. 文案小修 ==================== */
  console.log('=== P1-B4 文案小修 ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/garden/garden' })
  await sleep(2000)
  page = await mp.currentPage()
  const stats = await texts(await page.$$('.f-stat'))
  if (stats.join('|').indexOf('默认看昨天') >= 0) ok('小结说明改成一眼能懂'); else no('小结说明未改，实际：' + stats.join('|'))
  await mp.callWxMethod('reLaunch', { url: '/pages/me/me' })
  await sleep(2000)
  page = await mp.currentPage()
  const about = await page.$('.about-desc')
  if (about) {
    const t = (await about.text()) || ''
    if (t.indexOf('\\n') < 0 && t.indexOf('用浇灌记录每一次照顾') >= 0) ok('关于文案正常换行'); else no('关于文案仍异常：' + t.trim())
  } else no('关于区块不存在')

  console.log('\n==============================================')
  console.log('P1-B 定向验证: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项')
  console.log('==============================================')
  try { mp.disconnect() } catch (e) {}
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log('脚本异常: ' + (e && e.stack)); process.exit(1) })

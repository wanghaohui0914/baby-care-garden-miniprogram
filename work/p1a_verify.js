/**
 * P1 五项增强定向验证：外出快捷 / 尿布性状颜色 / 辅食随手记补录时间 / 跨夜睡眠拆段 / 统计深度 + 月报趋势
 * 只验证「真的能用」，不是验证代码存在。测试数据走随机家庭码，绝不碰真实家庭。
 * 用法：先 cli open + cli auto，再 AUTO_WS=ws://127.0.0.1:9420 node work/p1a_verify.js
 */
const automator = require('miniprogram-automator')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const WS = process.env.AUTO_WS || 'ws://127.0.0.1:9420'
let pass = 0, fail = 0
const ok = n => { pass++; console.log('  [PASS] ' + n) }
const no = (n, e) => { fail++; console.log('  [FAIL] ' + n + ' -> ' + e) }

async function findExact(list, kw) {
  for (const el of list) {
    try { if ((await el.text()).trim() === kw) return el } catch (e) {}
  }
  return null
}
async function findHas(list, kw) {
  for (const el of list) {
    try { if ((await el.text()).trim().indexOf(kw) >= 0) return el } catch (e) {}
  }
  return null
}
function pad2(n) { return n < 10 ? '0' + n : '' + n }
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function addDays(ds, n) {
  const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d)
}
const TODAY = ymd(new Date())
const YESTERDAY = addDays(TODAY, -1)
const DAY_BEFORE = addDays(TODAY, -2)

async function getRecords(mp) {
  return (await mp.callWxMethod('getStorageSync', 'bbg_records')) || []
}
async function setRecords(mp, list) {
  await mp.callWxMethod('setStorageSync', 'bbg_records', list)
}

// 连接后小程序运行时还要几秒才响应：轮询到「能读 storage」为止，避免第一条指令超时
async function warmup(mp) {
  for (let i = 0; i < 40; i++) {
    try {
      await mp.systemInfo()
      await mp.callWxMethod('getStorageSync', '__p1a_probe')
      return true
    } catch (e) { await sleep(1500) }
  }
  return false
}

async function setup(mp) {
  const code = 'TEST' + Math.random().toString(36).slice(2, 8).toUpperCase()
  await mp.callWxMethod('setStorageSync', 'bbg_test_family', code)
  await mp.callWxMethod('removeStorageSync', 'bbg_records')
  console.log('测试家庭码: ' + code + '（真实家庭数据不动）')
}

(async () => {
  let mp
  for (let i = 0; i < 60; i++) { try { mp = await automator.connect({ wsEndpoint: WS }); break } catch (e) { await sleep(1000) } }
  if (!mp) { console.log('连接失败'); process.exit(1) }
  if (!(await warmup(mp))) { console.log('小程序运行时预热超时'); process.exit(1) }
  try { await setup(mp) } catch (e) { console.log('初始化失败: ' + (e && e.message)); process.exit(1) }

  /* ==================== 3. 辅食 / 随手记 补录时间（记录页） ==================== */
  console.log('=== P1-3 辅食 / 随手记 支持选时间（补录） ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/log/log' })
  await sleep(2500)
  let page = await mp.currentPage()

  async function openFlower(kw) {
    const items = await page.$$('.f-grid .f-item')
    const el = await findHas(items, kw)
    if (!el) throw new Error('未找到「' + kw + '」入口')
    await el.tap()
    await sleep(800)
  }

  try {
    await openFlower('辅食')
    await page.setData({ foodName: '南瓜泥' })
    await page.callMethod('onFoodDate', { detail: { value: DAY_BEFORE } })
    await page.callMethod('onFoodTime', { detail: { value: '08:30' } })
    await sleep(300)
    await page.callMethod('saveFood')
    await sleep(1400)
    const recs = await getRecords(mp)
    const food = recs.filter(r => r.type === 'food')[0]
    if (!food) throw new Error('没存进辅食记录')
    const hhmm = pad2(new Date(food.t).getHours()) + ':' + pad2(new Date(food.t).getMinutes())
    if (food.date === DAY_BEFORE && hhmm === '08:30') ok('辅食补录用选定时间（date=' + food.date + ' ' + hhmm + '）')
    else no('辅食补录时间', 'date=' + food.date + ' time=' + hhmm + ' 期望 ' + DAY_BEFORE + ' 08:30')
  } catch (e) { no('辅食补录时间', e && e.message) }

  try {
    await page.callMethod('closeSheet')
    await sleep(400)
    await openFlower('随手记')
    await page.setData({ noteType: 'observe', noteText: '补录测试' })
    await page.callMethod('onNoteDate', { detail: { value: DAY_BEFORE } })
    await page.callMethod('onNoteTime', { detail: { value: '21:15' } })
    await sleep(300)
    await page.callMethod('saveNote')
    await sleep(1400)
    const recs = await getRecords(mp)
    const note = recs.filter(r => r.type === 'note')[0]
    if (!note) throw new Error('没存进随手记')
    const hhmm = pad2(new Date(note.t).getHours()) + ':' + pad2(new Date(note.t).getMinutes())
    if (note.date === DAY_BEFORE && hhmm === '21:15') ok('随手记补录用选定时间（date=' + note.date + ' ' + hhmm + '）')
    else no('随手记补录时间', 'date=' + note.date + ' time=' + hhmm)
  } catch (e) { no('随手记补录时间', e && e.message) }

  /* ==================== 首页：外出快捷 + 尿布性状 ==================== */
  console.log('=== P1-4 首页快捷记录补「外出」 ===')
  await mp.callWxMethod('reLaunch', { url: '/pages/home/home' })
  await sleep(2500)
  page = await mp.currentPage()

  try {
    const quick = await page.$$('.quick .q')
    if (quick.length !== 4) throw new Error('快捷区不是 4 个（' + quick.length + '）')
    const outBtn = await findExact(quick, '外出')
    if (!outBtn) throw new Error('快捷区没有「外出」')
    ok('快捷区 4 个入口且含「外出」')
    await outBtn.tap()
    await sleep(900)
    const segs = await page.$$('.sheet.show .feed-seg button')
    const on = await findExact(segs, '外出')
    const cls = on ? await on.attribute('class') : ''
    if (cls.indexOf('on') >= 0) ok('点「外出」直接打开外出档（面板选中外出）')
    else no('外出档选中', 'class=' + cls)
    const dur = await page.$('.sheet.show .feed-slide .input-unit input')
    if (!dur) throw new Error('未找到时长输入')
    await dur.input('30')
    await sleep(300)
    const save = await page.$('.sheet.show .btn-primary')
    await save.tap()
    await sleep(1400)
    const recs = await getRecords(mp)
    const out = recs.filter(r => r.type === 'feed' && r.kind === 'out')[0]
    if (out && Number(out.dur) === 30) ok('外出保存成功（kind=out, 30 分钟）')
    else no('外出保存', JSON.stringify(out || {}))
  } catch (e) { no('外出快捷', e && e.message) }

  console.log('=== P1-5 尿布加性状与颜色 ===')
  try {
    await page.callMethod('openDiaper')
    await sleep(600)
    // 一键快录不变：只选「便」就能保存；性状区是补充
    const segBtns = await page.$$('.sheet.show .seg button')
    const pooBtn = await findExact(segBtns, '便')
    if (!pooBtn) throw new Error('未找到「便」按钮')
    await pooBtn.tap()
    await sleep(600)
    const chips = await page.$$('.sheet.show .poop-chip')
    if (chips.length < 11) throw new Error('性状/颜色 chip 只有 ' + chips.length + ' 个（期望 5+6）')
    ok('尿布面板出现性状 5 + 颜色 6（' + chips.length + ' 个）')
    const loose = await findExact(chips, '稀糊')
    const golden = await findExact(chips, '金黄')
    if (!loose || !golden) throw new Error('未找到「稀糊」或「金黄」')
    await loose.tap(); await sleep(400)
    const chips2 = await page.$$('.sheet.show .poop-chip')
    const golden2 = await findExact(chips2, '金黄')
    await golden2.tap(); await sleep(400)
    const save = await page.$('.sheet.show .btn-primary')
    await save.tap()
    await sleep(1500)
    const recs = await getRecords(mp)
    const dp = recs.filter(r => r.type === 'diaper')[0]
    if (dp && dp.poopTexture === 'loose' && dp.poopColor === 'golden') ok('性状/颜色存进了这条尿布记录')
    else no('性状颜色入库', JSON.stringify(dp || {}))
    const sub = (dp && dp.sub) || ''
    if (sub.indexOf('稀糊') >= 0 && sub.indexOf('金黄') >= 0) ok('记录列表可见（sub="' + sub + '"）')
    else no('列表展示', 'sub=' + sub)
  } catch (e) { no('尿布性状颜色', e && e.message) }

  /* ==================== 跨夜睡眠 + 统计深度 + 月报趋势（花园页） ==================== */
  console.log('=== P1-2 跨夜睡眠归属 / P1-1 统计深度（花园页） ===')
  // 造数据：昨晚 23:00 睡到今早 6:30（450 分钟）+ 今天 3 次喂养（8:00/11:00/15:00）
  const y23 = new Date(YESTERDAY + 'T23:00:00').getTime()
  const t8 = new Date(TODAY + 'T08:00:00').getTime()
  const t11 = new Date(TODAY + 'T11:00:00').getTime()
  const t15 = new Date(TODAY + 'T15:00:00').getTime()
  await setRecords(mp, [
    { id: 'p1a-sleep', type: 'sleep', dur: 450, t: y23, date: YESTERDAY, title: '睡眠', sub: '450 分钟' },
    { id: 'p1a-f1', type: 'feed', kind: 'bottle', amount: 120, t: t8, date: TODAY, title: '母乳瓶喂', sub: '120 ml' },
    { id: 'p1a-f2', type: 'feed', kind: 'formula', amount: 90, t: t11, date: TODAY, title: '配方奶', sub: '90 ml' },
    { id: 'p1a-f3', type: 'feed', kind: 'breast', dur: 20, t: t15, date: TODAY, title: '母乳 · 左侧', sub: '20 分钟' }
  ])
  await mp.callWxMethod('reLaunch', { url: '/pages/garden/garden' })
  await sleep(2800)
  page = await mp.currentPage()

  try {
    await page.callMethod('_loadSummary', TODAY)
    await sleep(600)
    const sleepToday = await page.data('sumSleep')
    if (sleepToday === '6 小时 30 分钟') ok('跨夜睡眠：今天只算次日段（6 小时 30 分钟）')
    else no('今日睡眠拆段', 'sumSleep=' + sleepToday + ' 期望 6 小时 30 分钟')
    await page.callMethod('_loadSummary', YESTERDAY)
    await sleep(600)
    const sleepY = await page.data('sumSleep')
    if (sleepY === '1 小时 0 分钟') ok('跨夜睡眠：昨天只算当晚段（1 小时 0 分钟）')
    else no('昨日睡眠拆段', 'sumSleep=' + sleepY + ' 期望 1 小时 0 分钟')
  } catch (e) { no('跨夜睡眠拆段', e && e.message) }

  try {
    await page.callMethod('openHistory')
    await sleep(800)
    const groups = (await page.data('historyGroups')) || []
    let hit = ''
    groups.forEach(g => (g.items || []).forEach(it => { if ((it.sub || '').indexOf('跨夜') >= 0) hit = it.sub }))
    if (hit) ok('历史记录展示拆段（sub 含「跨夜 ' + hit.replace(/^.*跨夜 /, '') + '」）')
    else no('历史拆段展示', '没有带「跨夜」的记录')
    await page.callMethod('closeSheet')
    await sleep(400)
  } catch (e) { no('历史拆段展示', e && e.message) }

  try {
    await page.callMethod('_loadSummary', TODAY)
    await sleep(600)
    const milk = await page.data('sumMilk')
    const gap = await page.data('sumGap')
    if (milk === '210 ml') ok('小结新增「今日总奶量」= 210 ml')
    else no('总奶量', 'sumMilk=' + milk)
    if (gap.indexOf('最长 4小时') >= 0 && gap.indexOf('最短 3小时') >= 0) ok('小结新增「最长/最短喂奶间隔」= ' + gap)
    else no('喂奶间隔', 'sumGap=' + gap)
  } catch (e) { no('小结统计项', e && e.message) }

  try {
    await page.callMethod('openReport')
    await sleep(1200)
    const trend = await page.data('trend')
    if (trend && trend.days && trend.days.length === 30) ok('月报趋势 30 天数据点已算好')
    else no('趋势数据', JSON.stringify(trend && { n: (trend.days || []).length }))
    const last = trend.days[trend.days.length - 1]
    const prev = trend.days[trend.days.length - 2]
    if (last.milk === 210 && last.sleepMin === 390 && prev.sleepMin === 60) ok('趋势按天归属正确（今天 210ml/390min，昨天 60min）')
    else no('趋势按天归属', JSON.stringify({ last, prev }))
    const cv = await page.$('.trend-canvas')
    if (cv) ok('月报里趋势 canvas 已渲染')
    else no('趋势 canvas', '未找到 .trend-canvas')
    await page.callMethod('closeSheet')
    await sleep(400)
  } catch (e) { no('月报趋势', e && e.message) }

  // 空数据兜底：不能出现 undefined / NaN
  try {
    await setRecords(mp, [])
    await mp.callWxMethod('reLaunch', { url: '/pages/garden/garden' })
    await sleep(2500)
    page = await mp.currentPage()
    await page.callMethod('openSummary', TODAY)
    await sleep(700)
    const d = await page.data()
    const bad = []
    ;['sumMilk', 'sumGap', 'sumSleep'].forEach(k => {
      const v = String(d[k] || '')
      if (v.indexOf('undefined') >= 0 || v.indexOf('NaN') >= 0) bad.push(k + '=' + v)
    })
    if (!bad.length && d.sumMilk === '—' && d.sumGap === '—' && d.sumSleep === '—') ok('无数据时显示「—」（sumMilk/sumGap/sumSleep）')
    else no('空数据兜底', bad.join(',') || JSON.stringify({ m: d.sumMilk, g: d.sumGap, s: d.sumSleep }))
    await page.callMethod('openReport')
    await sleep(900)
    const trend = await page.data('trend')
    if (trend && trend.hasData === false) ok('无数据时月报显示空态而不是画空折线')
    else no('月报空态', JSON.stringify({ hasData: trend && trend.hasData }))
  } catch (e) { no('空数据兜底', e && e.message) }

  console.log('\n==============================================')
  console.log('P1 定向验证: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项')
  console.log('==============================================')
  try { mp.disconnect() } catch (e) {}
  process.exit(0)
})()

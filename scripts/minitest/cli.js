#!/usr/bin/env node
'use strict'

/**
 * 云测（MiniTest）命令行入口。
 *
 * 常用：
 *   node scripts/minitest/cli.js check                 验证 token / group_en_id
 *   node scripts/minitest/cli.js tasks --limit 10      最近任务
 *   node scripts/minitest/cli.js preview               生成预览版本（开发版）
 *   node scripts/minitest/cli.js submit --plan 123 --yes
 *   node scripts/minitest/cli.js status 456 --watch    跟踪任务
 *   node scripts/minitest/cli.js report 456            报告链接 + 截图 zip
 *   node scripts/minitest/cli.js run --plan 123 --yes  预览后立即提测
 *
 * 注意：token 不会出现在任何输出里；提交任务会消耗云测测试时长。
 */

const fs = require('fs')
const path = require('path')

const { ROOT, loadConfig, mask, requireCredentials } = require('./config')
const { MiniTestApi, statusText } = require('./api')
const { preview } = require('./preview')

const EXIT_OK = 0
const EXIT_FAIL = 1
const EXIT_USAGE = 2

function parseArgs(argv) {
  const flags = {}
  const positional = []
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) {
      positional.push(token)
      continue
    }
    const key = token.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) {
      flags[key] = true
      continue
    }
    flags[key] = next
    i += 1
  }
  return { flags, positional }
}

function toInt(value, label) {
  const number = Number(value)
  if (!Number.isInteger(number) || number <= 0) throw new Error(`${label} 需要正整数，收到：${value}`)
  return number
}

function timestamp() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
}

function printTable(rows, headers) {
  if (rows.length === 0) {
    console.log('（空）')
    return
  }
  const widths = headers.map((header, index) =>
    Math.max(String(header).length, ...rows.map((row) => String(row[index] === undefined ? '' : row[index]).length)),
  )
  const line = (cells) => cells.map((cell, index) => String(cell === undefined ? '' : cell).padEnd(widths[index])).join('  ')
  console.log(line(headers))
  console.log(widths.map((width) => '-'.repeat(width)).join('  '))
  for (const row of rows) console.log(line(row))
}

function apiFromConfig(config) {
  requireCredentials(config)
  return new MiniTestApi({ token: config.token, groupEnId: config.groupEnId, baseUrl: config.baseUrl })
}

/* --------------------------------------------------------------- commands */

async function check(config) {
  console.log(`配置文件：${config.file}`)
  console.log(`token：${mask(config.token)}`)
  console.log(`group_en_id：${config.groupEnId}`)
  console.log(`appid：${config.appid || '（未填写）'}`)

  const api = apiFromConfig(config)
  const data = await api.listPlans({ pageIndex: 1, pageSize: 1 })
  console.log(`接口连通：正常（项目任务总数 ${data.data.total_num}）`)
  return EXIT_OK
}

async function tasks(config, flags) {
  const api = apiFromConfig(config)
  const limit = flags.limit ? toInt(flags.limit, '--limit') : 10
  const data = await api.listPlans({ pageIndex: 1, pageSize: limit, testType: flags.type ? toInt(flags.type, '--type') : undefined })
  const list = data.data.plan_list || []
  printTable(
    list.map((item) => [
      item.id,
      item.test_type_info,
      item.wx_version_info,
      item.platforms,
      item.status_info || statusText(item.status),
      item.success_rate == null ? '' : `${Math.round(item.success_rate * 100)}%`,
      item.create_time,
      item.desc,
    ]),
    ['ID', '类型', '版本', '平台', '状态', '通过率', '创建时间', '描述'],
  )
  console.log(`\n共 ${data.data.total_num} 个任务（显示最近 ${list.length} 个）`)
  return EXIT_OK
}

function buildSubmitBody(config, flags) {
  const defaults = config.defaults
  const testType = flags.type ? toInt(flags.type, '--type') : defaults.testType
  const wxVersion = flags['wx-version'] ? toInt(flags['wx-version'], '--wx-version') : 3
  const planId = flags.plan ? toInt(flags.plan, '--plan') : defaults.testPlanId
  const platforms = String(flags.platforms || defaults.platforms)
  const devAccountNo = flags['dev-account-no'] ? toInt(flags['dev-account-no'], '--dev-account-no') : defaults.devAccountNo
  const devAccount = flags['dev-account'] ? String(flags['dev-account']) : defaults.devAccount

  if ([2, 3].includes(testType) && !planId) {
    throw new Error('Minium / 录制回放任务必须指定测试计划：--plan <test_plan_id>（在云测控制台「测试用例管理 / 测试计划」查看）')
  }
  if (![1, 2, 3, 5].includes(testType)) {
    throw new Error(`不支持的 --type：${testType}（1 Monkey / 2 Minium / 3 录制回放 / 5 启动性能）`)
  }

  const prefix = defaults.descPrefix ? `${defaults.descPrefix} ` : ''
  const body = {
    test_type: testType,
    wx_version: wxVersion,
    platforms,
    desc: String(flags.desc || `${prefix}${timestamp()}`).slice(0, 200),
  }
  if (planId) body.test_plan_id = planId
  if (devAccountNo) body.dev_account_no = devAccountNo
  if (devAccount) body.dev_account = devAccount
  if (flags['run-mode']) body.run_mode = toInt(flags['run-mode'], '--run-mode')
  if (flags['minium-config']) body.minium_config = JSON.parse(String(flags['minium-config']))
  if (wxVersion === 3 && !devAccountNo && !devAccount) {
    body.__warn = '未指定 dev_account_no / dev_account；若云测拒绝，请补 --dev-account <预览账号昵称>'
  }
  return body
}

async function submit(config, flags) {
  const body = buildSubmitBody(config, flags)
  const warning = body.__warn
  delete body.__warn

  const previewBody = { ...body, token: mask(config.token), group_en_id: config.groupEnId }
  console.log('将提交：')
  console.log(JSON.stringify(previewBody, null, 2))
  if (warning) console.log(`\n提示：${warning}`)

  if (!flags.yes) {
    console.log('\n未提交。确认无误后加 --yes 真正提测（会消耗云测测试时长）。')
    return EXIT_OK
  }

  const api = apiFromConfig(config)
  const data = await api.submitPlan(body)
  const planId = data.data.plan_id
  console.log(`\n已提交：plan_id = ${planId}`)

  if (flags.wait) {
    const final = await waitForPlan(api, planId, flags)
    if (final.status !== 12) return EXIT_FAIL
    return EXIT_OK
  }

  console.log(`跟踪：node scripts/minitest/cli.js status ${planId} --watch`)
  return EXIT_OK
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 轮询到任务结束（status > 10），返回最后一次 data。 */
async function waitForPlan(api, planId, flags = {}) {
  const interval = (flags.interval ? toInt(flags.interval, '--interval') : 10) * 1000
  const deadline = Date.now() + (flags.timeout ? toInt(flags.timeout, '--timeout') : 1800) * 1000

  for (;;) {
    const data = await api.getPlan(planId)
    const status = data.data.status
    const text = data.data.status_text || statusText(status)
    console.log(`[${new Date().toLocaleTimeString()}] plan ${planId}：${status} ${text}`)
    if (status > 10) {
      if (status === 12) {
        console.log('结果：测试结束（通过率见报告）')
      } else {
        console.log(`结果：未正常结束（${text}）`)
        if (status === 29) {
          console.log('提示：创建失败通常是因为开发版没有匹配的账号/预览版本。')
          console.log('     请在云测「账号管理」确认账号已添加，并用该账号重新 preview 后再提测（--dev-account <昵称>）。')
        }
      }
      return { status, data: data.data }
    }
    if (Date.now() > deadline) {
      console.log('等待超时，任务仍在云测运行；稍后再查。')
      return { status, data: data.data }
    }
    await sleep(interval)
  }
}

async function status(config, flags, positional) {
  const planId = toInt(positional[0] || flags.plan, 'plan_id')
  const api = apiFromConfig(config)
  if (flags.watch) {
    await waitForPlan(api, planId, flags)
    return EXIT_OK
  }
  const data = await api.getPlan(planId, { fullInfo: Boolean(flags.full) })
  const status = data.data.status
  const text = data.data.status_text || statusText(status)
  console.log(`plan ${planId}：${status} ${text}`)
  if (flags.full) {
    console.log(JSON.stringify(data.data, null, 2))
  }
  return EXIT_OK
}

async function report(config, flags, positional) {
  const planId = toInt(positional[0] || flags.plan, 'plan_id')
  const api = apiFromConfig(config)

  const share = await api.shareUrl(planId)
  console.log(`报告链接（30 天有效）：${share.data.share_url}`)
  if (share.data.expired_time) console.log(`过期时间：${share.data.expired_time}`)

  let resource = null
  try {
    resource = await api.staticResource(planId, { needImage: true, needLog: Boolean(flags.logs) })
  } catch (error) {
    // 启动性能等任务类型没有截图/日志资源，这里只提示，不当成失败。
    console.log(`结果资源不可用：${error.message}`)
    return EXIT_OK
  }

  const url = resource.data.download_url
  console.log(`结果资源：${url}`)

  if (flags.download !== false) {
    const dir = path.join(ROOT, 'work', 'minitest', String(planId))
    fs.mkdirSync(dir, { recursive: true })
    const zipPath = path.join(dir, 'resource.zip')
    const response = await fetch(url)
    if (!response.ok) throw new Error(`下载结果资源失败：HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    fs.writeFileSync(zipPath, buffer)
    console.log(`已保存：${path.relative(ROOT, zipPath)}（${(buffer.length / 1024).toFixed(0)} KB，解压后按用例名+设备 id 归类）`)
  }
  return EXIT_OK
}

async function doPreview(config, flags) {
  const projectPath = path.resolve(flags.project || ROOT)
  console.log(`项目：${projectPath}`)
  const result = await preview({
    projectPath,
    cliPath: config.preview.cliPath,
    timeoutMs: config.preview.timeoutMs,
    outDir: flags['out-dir'] ? path.resolve(String(flags['out-dir'])) : undefined,
  })
  console.log(`二维码：${path.relative(ROOT, result.qrPath)}（${(result.durationMs / 1000).toFixed(1)}s）`)
  if (result.info && result.info.size) {
    console.log(`包大小：${(result.info.size.total / 1024).toFixed(0)} KB`)
  }
  return result
}

async function run(config, flags) {
  await doPreview(config, flags)
  return submit(config, flags)
}

/* ------------------------------------------------------------------- main */

const USAGE = `用法：
  node scripts/minitest/cli.js check
  node scripts/minitest/cli.js tasks [--limit 10] [--type 2]
  node scripts/minitest/cli.js preview [--out-dir <dir>]
  node scripts/minitest/cli.js submit --plan <id> [--type 2] [--platforms android,ios] [--dev-account <昵称>] [--yes]
  node scripts/minitest/cli.js status <planId> [--watch] [--interval 10]
  node scripts/minitest/cli.js report <planId> [--logs]
  node scripts/minitest/cli.js run --plan <id> [--yes]`

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  const command = positional.shift()
  const config = loadConfig()

  switch (command) {
    case 'check':
      return check(config)
    case 'tasks':
      return tasks(config, flags)
    case 'preview':
      await doPreview(config, flags)
      return EXIT_OK
    case 'submit':
      return submit(config, flags)
    case 'status':
      return status(config, flags, positional)
    case 'report':
      return report(config, flags, positional)
    case 'run':
      return run(config, flags)
    case undefined:
    case 'help':
      console.log(USAGE)
      return EXIT_OK
    default:
      console.error(`未知命令：${command}\n\n${USAGE}`)
      return EXIT_USAGE
  }
}

main()
  .then((code) => {
    process.exitCode = code || EXIT_OK
  })
  .catch((error) => {
    console.error(`\n[失败] ${error && error.message ? error.message : error}`)
    process.exitCode = EXIT_FAIL
  })

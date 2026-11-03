'use strict'

/**
 * 生成「预览版本」（开发版），供云测提测 wx_version=3 使用。
 *
 * 当前实现走微信开发者工具 CLI（需要 IDE 运行并已登录）：
 *   cli.bat preview --project <dir> --qr-format image --qr-output <jpg> --info-output <json>
 *
 * 说明：
 * - 这条路径生成的是「登录账号」的预览版本，云测提测时用 dev_account（真实账号昵称）匹配；
 * - 若要用 ci 机器人（dev_account_no 1~10），需要 miniprogram-ci + 上传私钥，
 *   本项目暂未内置私钥，故不默认启用。
 */

const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const DEFAULT_CLI_CANDIDATES = [
  'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
  'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
  'C:\\Program Files\\Tencent\\微信开发者工具\\cli.bat',
  'C:\\Program Files\\Tencent\\微信web开发者工具\\cli.bat',
]

function findCli(configured) {
  const candidates = [configured, process.env.WECHAT_DEVTOOLS_CLI, ...DEFAULT_CLI_CANDIDATES].filter(Boolean)
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      // ignore
    }
  }
  return null
}

function runCli(cliPath, args, options = {}) {
  const timeoutMs = options.timeoutMs || 240000
  const isWindows = process.platform === 'win32'
  const command = isWindows ? process.env.ComSpec || 'cmd.exe' : cliPath
  const commandArgs = isWindows ? ['/d', '/c', 'call', cliPath, ...args] : args

  return new Promise((resolve) => {
    let child
    try {
      child = spawn(command, commandArgs, {
        cwd: options.cwd,
        windowsHide: true,
        env: { ...process.env, FORCE_COLOR: '0' },
      })
    } catch (error) {
      resolve({ code: null, output: '', error: error.message, timedOut: false })
      return
    }

    let output = ''
    let settled = false
    let timer = null

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ ...result, output })
    }

    timer = setTimeout(() => {
      if (settled) return
      try {
        if (isWindows) {
          spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'taskkill', '/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
          })
        } else {
          child.kill('SIGTERM')
        }
      } catch {
        // 尽力而为，下面仍会 settle
      }
      finish({ code: null, timedOut: true })
    }, timeoutMs)

    child.stdout.on('data', (chunk) => {
      output += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      output += chunk.toString('utf8')
    })
    child.on('error', (error) => finish({ code: null, error: error.message, timedOut: false }))
    child.on('close', (code) => finish({ code, timedOut: false }))
  })
}

/**
 * 生成预览二维码。
 * @returns {Promise<{qrPath: string, infoPath: string, info: object|null, output: string, durationMs: number}>}
 */
async function preview({ projectPath, cliPath, outDir, timeoutMs }) {
  const cli = findCli(cliPath)
  if (!cli) {
    throw new Error('未找到微信开发者工具 CLI：请在 minitest.config.json 的 preview.cliPath 中指定 cli.bat 路径')
  }
  const dir = outDir || path.join(projectPath, 'work', 'minitest', `preview-${Date.now()}`)
  fs.mkdirSync(dir, { recursive: true })
  const qrPath = path.join(dir, 'qr.jpg')
  const infoPath = path.join(dir, 'info.json')

  const started = Date.now()
  const result = await runCli(
    cli,
    ['preview', '--project', projectPath, '--qr-format', 'image', '--qr-output', qrPath, '--info-output', infoPath, '--lang', 'zh'],
    { timeoutMs, cwd: projectPath },
  )

  if (result.timedOut) throw new Error('预览超时：请确认微信开发者工具已启动并登录，且已开启服务端口')
  if (result.code !== 0) {
    const hint = /is not login|未登录|login/i.test(result.output)
      ? '（看起来开发者工具未登录，请先在 IDE 中扫码登录）'
      : ''
    throw new Error(`预览失败${hint}：${result.output.replace(/\s+/g, ' ').slice(-400)}`)
  }
  if (!fs.existsSync(qrPath)) throw new Error('预览命令已执行，但没有生成二维码文件')

  let info = null
  try {
    info = JSON.parse(fs.readFileSync(infoPath, 'utf8'))
  } catch {
    info = null
  }
  return { qrPath, infoPath, info, output: result.output, durationMs: Date.now() - started }
}

module.exports = { preview, findCli, runCli, DEFAULT_CLI_CANDIDATES }

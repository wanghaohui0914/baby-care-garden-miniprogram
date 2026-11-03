'use strict'

/**
 * 云测（MiniTest）本地配置读取。
 *
 * 配置优先级：环境变量 > minitest.config.json > 默认值。
 * token 只在本进程内存里使用，任何输出都必须先经过 mask()。
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const DEFAULT_CONFIG_PATH = path.join(ROOT, 'minitest.config.json')
const DEFAULT_BASE_URL = 'https://minitest.weixin.qq.com/thirdapi'

function configPath() {
  return process.env.MINITEST_CONFIG || DEFAULT_CONFIG_PATH
}

function loadConfig() {
  const file = configPath()
  let raw = {}
  if (fs.existsSync(file)) {
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      throw new Error(`配置文件不是有效 JSON：${file}（${error.message}）`)
    }
  }

  const defaults = raw.defaults || {}
  const preview = raw.preview || {}

  return {
    file,
    token: process.env.MINITEST_TOKEN || raw.token || '',
    groupEnId: process.env.MINITEST_GROUP_EN_ID || raw.groupEnId || '',
    appid: raw.appid || '',
    baseUrl: process.env.MINITEST_BASE_URL || raw.baseUrl || DEFAULT_BASE_URL,
    defaults: {
      testType: Number(defaults.testType == null ? 2 : defaults.testType),
      testPlanId: defaults.testPlanId == null ? null : Number(defaults.testPlanId),
      platforms: String(defaults.platforms || 'android,ios'),
      devAccountNo: defaults.devAccountNo == null ? null : Number(defaults.devAccountNo),
      devAccount: String(defaults.devAccount || ''),
      descPrefix: String(defaults.descPrefix || ''),
    },
    preview: {
      cliPath: String(preview.cliPath || ''),
      timeoutMs: Number(preview.timeoutMs || 240000),
    },
  }
}

/** 只保留可辨识的前后各 4 位，避免 token 进入日志。 */
function mask(value) {
  const text = String(value || '')
  if (!text) return ''
  if (text.length <= 8) return '****'
  return `${text.slice(0, 4)}…${text.slice(-4)}（${text.length} 位）`
}

function requireCredentials(config) {
  const missing = []
  if (!config.token) missing.push('token')
  if (!config.groupEnId) missing.push('groupEnId')
  if (missing.length) {
    throw new Error(
      `缺少 ${missing.join('、')}：请在 ${config.file} 中填写，` +
        '或用环境变量 MINITEST_TOKEN / MINITEST_GROUP_EN_ID 提供。',
    )
  }
}

module.exports = { ROOT, configPath, loadConfig, mask, requireCredentials }

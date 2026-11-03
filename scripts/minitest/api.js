'use strict'

/**
 * 微信云测（MiniTest）第三方接口封装。
 *
 * 文档：
 *   https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/api_plan
 *   https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/api_exe
 *
 * 约定：
 * - GET 请求把 token / group_en_id 放在 query；
 * - POST 请求用 JSON body（官方 api_demo.py 的写法）；
 * - 所有失败都抛 MiniTestApiError，message 不包含带 token 的完整 URL。
 */

const DEFAULT_TIMEOUT_MS = 30000
const RESOURCE_TIMEOUT_MS = 120000

class MiniTestApiError extends Error {
  constructor(message, response) {
    super(message)
    this.name = 'MiniTestApiError'
    this.response = response
  }
}

class MiniTestApi {
  constructor(options) {
    this.token = options.token || ''
    this.groupEnId = options.groupEnId || ''
    this.baseUrl = String(options.baseUrl || '').replace(/\/+$/, '')
    this.fetchImpl = options.fetch || globalThis.fetch
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('当前 Node 不支持 fetch，请使用 Node 18 及以上版本')
    }
  }

  async request(method, pathname, options = {}) {
    const { query = {}, body = null, timeoutMs = DEFAULT_TIMEOUT_MS } = options
    const url = new URL(this.baseUrl + pathname)

    if (method === 'GET') {
      url.searchParams.set('token', this.token)
      url.searchParams.set('group_en_id', this.groupEnId)
    }
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(key, String(value))
    }

    const payload = method === 'GET' ? null : { token: this.token, group_en_id: this.groupEnId, ...body }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response
    try {
      response = await this.fetchImpl(url, {
        method,
        headers: payload ? { 'content-type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      })
    } catch (error) {
      const reason = error && error.name === 'AbortError' ? `超时（${timeoutMs}ms）` : (error && error.message) || String(error)
      throw new MiniTestApiError(`请求云测失败：${method} ${pathname} — ${reason}`)
    } finally {
      clearTimeout(timer)
    }

    const text = await response.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      throw new MiniTestApiError(
        `云测返回非 JSON：${method} ${pathname}，HTTP ${response.status}，${text.slice(0, 200)}`,
      )
    }
    if (!data || data.rtn !== 0) {
      const message = (data && data.msg) || `HTTP ${response.status}`
      throw new MiniTestApiError(`云测接口返回失败：${pathname} — ${message}`, data)
    }
    return data
  }

  /** 任务列表（GET /plan_list） */
  listPlans(options = {}) {
    const {
      pageIndex = 1,
      pageSize = 10,
      testType,
      testPlanId,
      keyword,
      createByMe,
      platform,
      createStartDay,
      createEndDay,
    } = options
    return this.request('GET', '/plan_list', {
      query: {
        page_index: pageIndex,
        page_size: pageSize,
        test_type: testType,
        test_plan_id: testPlanId,
        keyword_in_desc: keyword,
        create_by_me: createByMe,
        platform,
        create_start_day: createStartDay,
        create_end_day: createEndDay,
      },
    })
  }

  /**
   * 提交测试任务（POST /plan）。
   * wxVersion: 1 线上 / 2 体验 / 3 开发（预览版本）
   */
  submitPlan(options = {}) {
    return this.request('POST', '/plan', { body: options })
  }

  /** 任务状态（GET /plan），状态 >10 表示结束 */
  getPlan(planId, options = {}) {
    return this.request('GET', '/plan', {
      query: { plan_id: Number(planId), full_info: options.fullInfo ? 1 : 0 },
    })
  }

  /** 报告分享链接（GET /share_url，30 天有效） */
  shareUrl(planId) {
    return this.request('GET', '/share_url', { query: { plan_id: Number(planId) } })
  }

  /** 结果资源 zip（截图/日志），返回下载地址 */
  staticResource(planId, options = {}) {
    return this.request('GET', '/report/static_resource', {
      query: {
        plan_id: Number(planId),
        need_image: options.needImage === false ? 0 : 1,
        need_log: options.needLog ? 1 : 0,
      },
      timeoutMs: RESOURCE_TIMEOUT_MS,
    })
  }

  /** 取消任务（POST /plan/cancel），仅创建后 1~5 分钟内可取消 */
  cancelPlan(planId) {
    return this.request('POST', '/plan/cancel', { body: { plan_id: Number(planId) } })
  }

  /** 删除任务（POST /plan/delete），仅已结束任务可删 */
  deletePlan(planId) {
    return this.request('POST', '/plan/delete', { body: { plan_id: Number(planId) } })
  }
}

const STATUS_TEXT = {
  0: '未知',
  1: '排队中',
  2: '测试中',
  11: '未发现 Case',
  12: '测试结束',
  15: '任务超时',
}

function statusText(status) {
  if (STATUS_TEXT[status]) return STATUS_TEXT[status]
  return status > 10 ? `已结束（${status}）` : `进行中（${status}）`
}

module.exports = { MiniTestApi, MiniTestApiError, statusText, STATUS_TEXT }

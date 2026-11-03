'use strict'

const test = require('node:test')
const assert = require('node:assert')
const http = require('node:http')

const { MiniTestApi, MiniTestApiError, statusText } = require('../api')

const TOKEN = 'test-token-0123456789'
const GROUP = 'test-group-abcdef'

async function startServer(handler) {
  const calls = []
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      const call = {
        method: req.method,
        pathname: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        body: body ? JSON.parse(body) : null,
        contentType: req.headers['content-type'],
      }
      calls.push(call)
      const result = handler(call)
      if (result === undefined) {
        res.writeHead(500)
        res.end('no handler result')
        return
      }
      res.writeHead(result.status || 200, { 'content-type': result.contentType || 'application/json' })
      res.end(result.body)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    baseUrl: `http://127.0.0.1:${port}/thirdapi`,
    calls,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function apiFor(baseUrl) {
  return new MiniTestApi({ token: TOKEN, groupEnId: GROUP, baseUrl })
}

test('GET /plan_list 带上 token、group_en_id 与分页参数', async () => {
  const server = await startServer(() => ({
    body: JSON.stringify({ rtn: 0, data: { total_num: 3, plan_list: [] } }),
  }))
  try {
    const data = await apiFor(server.baseUrl).listPlans({ pageIndex: 2, pageSize: 5 })
    assert.equal(data.data.total_num, 3)
    const call = server.calls[0]
    assert.equal(call.method, 'GET')
    assert.equal(call.pathname, '/thirdapi/plan_list')
    assert.equal(call.query.token, TOKEN)
    assert.equal(call.query.group_en_id, GROUP)
    assert.equal(call.query.page_index, '2')
    assert.equal(call.query.page_size, '5')
  } finally {
    await server.close()
  }
})

test('POST /plan 使用 JSON body 提交开发版任务', async () => {
  const server = await startServer((call) => {
    assert.equal(call.contentType, 'application/json')
    return {
      body: JSON.stringify({ rtn: 0, data: { plan_id: 4321 }, msg: '添加成功' }),
    }
  })
  try {
    const api = apiFor(server.baseUrl)
    const data = await api.submitPlan({
      test_type: 2,
      wx_version: 3,
      platforms: 'android,ios',
      test_plan_id: 77,
      dev_account_no: 1,
      desc: 'ci',
    })
    assert.equal(data.data.plan_id, 4321)
    const { body } = server.calls[0]
    assert.equal(server.calls[0].pathname, '/thirdapi/plan')
    assert.equal(body.token, TOKEN)
    assert.equal(body.group_en_id, GROUP)
    assert.equal(body.wx_version, 3)
    assert.equal(body.test_plan_id, 77)
    assert.equal(body.dev_account_no, 1)
  } finally {
    await server.close()
  }
})

test('rtn 非 0 时抛出可读错误，且不泄露 token', async () => {
  const server = await startServer(() => ({
    body: JSON.stringify({ rtn: -1, msg: '测试计划不存在', data: null }),
  }))
  try {
    const api = apiFor(server.baseUrl)
    await assert.rejects(
      () => api.getPlan(1),
      (error) => {
        assert.ok(error instanceof MiniTestApiError)
        assert.match(error.message, /测试计划不存在/)
        assert.doesNotMatch(error.message, new RegExp(TOKEN))
        return true
      },
    )
  } finally {
    await server.close()
  }
})

test('非 JSON 响应给出 HTTP 状态和片段', async () => {
  const server = await startServer(() => ({ status: 502, body: '<html>bad gateway</html>', contentType: 'text/html' }))
  try {
    await assert.rejects(
      () => apiFor(server.baseUrl).shareUrl(9),
      /云测返回非 JSON.*502/,
    )
  } finally {
    await server.close()
  }
})

test('状态文案覆盖官方状态码', () => {
  assert.equal(statusText(1), '排队中')
  assert.equal(statusText(2), '测试中')
  assert.equal(statusText(11), '未发现 Case')
  assert.equal(statusText(12), '测试结束')
  assert.equal(statusText(15), '任务超时')
  assert.match(statusText(99), /已结束/)
})

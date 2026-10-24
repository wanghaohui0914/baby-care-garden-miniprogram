const APPID = 'wxdd4c7c1fdfdd418e'
const SECRET = 'c8e80d1988eb30c36a5dd7ee5ebbeb56'

function get(url) {
  return fetch(url).then(r => r.text())
}
function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body
  }).then(r => r.text())
}

async function main() {
  const t = JSON.parse(await get(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${APPID}&secret=${SECRET}`))
  if (!t.access_token) { console.log('token失败:', JSON.stringify(t)); return }
  console.log('=== 1. 账号基本信息(找第三方托管线索) ===')
  try {
    const info = await get(`https://api.weixin.qq.com/cgi-bin/account/getaccountbasicinfo?access_token=${t.access_token}`)
    console.log(info)
  } catch (e) { console.log('异常:', e.message) }

  console.log('=== 2. submit_audit 错误码复核 ===')
  try {
    const r = await post(`https://api.weixin.qq.com/wxa/submit_audit?access_token=${t.access_token}`, '{}')
    console.log(r)
  } catch (e) { console.log('异常:', e.message) }
}
main()

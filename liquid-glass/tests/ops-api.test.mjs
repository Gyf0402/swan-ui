import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminSessionGuard, opsFetch, request } from '../src/site/ops/api.ts'

test('运营登录和修改配置只向本站发送根地址，读取继续沿用页面隐私策略', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init])
    return Response.json({ ok: true })
  })
  await opsFetch('/api/login', { method: 'POST' })
  await request('/api/admin/settings', { registration: false }, 'demo')
  await request('/api/admin/settings')
  assert.deepEqual(calls.map(([path, init]) => [path, init.method ?? 'GET']), [
    ['/api/login', 'POST'], ['/api/admin/settings', 'PATCH'], ['/api/admin/settings', 'GET'],
  ])
  for (const [, init] of calls.slice(0, 2)) {
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.redirect, 'error')
    assert.equal(init.referrer, '/')
    assert.equal(init.referrerPolicy, 'same-origin')
  }
  assert.equal(calls[1][1].headers['X-Swan-Account'], 'demo')
  assert.equal(calls[2][1].referrer, undefined)
  assert.equal(calls[2][1].referrerPolicy, undefined)
})

test('复检自身 401 只发一次，保留已登录页，晚到的错误不能覆盖新会话', async t => {
  const prior = globalThis.window
  globalThis.window = new EventTarget()
  t.after(() => {
    if (prior === undefined) delete globalThis.window
    else globalThis.window = prior
  })
  let count = 0, retries = 0, pending
  const users = [], fatal = []
  const failed = () => new Response('', {status:401})
  let reply = failed
  t.mock.method(globalThis, 'fetch', async () => { count++; return reply() })
  const guard = createAdminSessionGuard(() => request('/api/me'), v => users.push(v), v => fatal.push(v))
  window.addEventListener('swan-role-check', () => {
    if (++retries <= 3) pending = guard.check()
  })
  await guard.check()
  assert.equal(count, 1)
  assert.deepEqual(fatal, [true])
  const user = {id:'member'}
  reply = () => Response.json({user})
  await guard.check()
  reply = failed
  await assert.rejects(request('/api/admin/settings'), /服务暂时不可用/)
  await pending
  assert.equal(retries, 1)
  assert.equal(count, 4)
  assert.deepEqual(users, [user])
  assert.deepEqual(fatal, [true, false])
  let release
  reply = () => new Promise(resolve => { release = resolve })
  const stale = guard.check()
  reply = () => Response.json({user:null})
  const latest = guard.check()
  release(new Response('<h1>401</h1>', {status:401}))
  await Promise.all([stale, latest])
  assert.equal(retries, 1)
  assert.deepEqual(users, [user, null])
  reply = () => { throw new TypeError('fetch failed') }
  await assert.rejects(request('/api/me'), /检查网络/)
  guard.dispose()
})

test('ops request 遇到非 JSON 响应体时返回可读中文提示并仍触发权限重检', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  let roleChecks = 0
  globalThis.window = {
    dispatchEvent(event) {
      if (event?.type === 'swan-role-check') roleChecks += 1
      return true
    },
  }
  try {
    // 502 HTML 错误页
    globalThis.fetch = async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })
    await assert.rejects(request('/api/admin/roles'), { message: '服务暂时不可用' })
    assert.equal(roleChecks, 0)

    // 空体 401 仍需派发 swan-role-check
    globalThis.fetch = async () => new Response('', { status: 401 })
    await assert.rejects(request('/api/admin/roles'), { message: '服务暂时不可用' })
    assert.equal(roleChecks, 1)

    // 非 JSON 403 管理接口仍需派发 swan-role-check
    globalThis.fetch = async () => new Response('Forbidden', { status: 403 })
    await assert.rejects(request('/api/admin/users'), { message: '服务暂时不可用' })
    assert.equal(roleChecks, 2)

    // 200 但响应体非合法 JSON
    globalThis.fetch = async () => new Response('not-json', { status: 200 })
    await assert.rejects(request('/api/admin/roles'), { message: '服务暂时不可用' })

    // 正常 JSON 业务错误保留中文错误文案
    globalThis.fetch = async () => new Response(JSON.stringify({ error: '权限不足' }), { status: 403 })
    await assert.rejects(request('/api/admin/roles'), { message: '权限不足' })
    assert.equal(roleChecks, 3)
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from '../src/site/ops/api.ts'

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

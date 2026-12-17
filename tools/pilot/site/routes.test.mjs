import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verifyRoutes } from './routes.mjs'

// All fetches below are intercepted, including those made by the CLI client.
const site = 'http://127.0.0.1:51001'
const upstream = 'http://127.0.0.1:51002'
const overview = { total: 1, counts: { glass: 1 }, mcp: site + '/mcp', index: site + '/llms.txt' }
const item = { id: 'button', title: 'Button', path: '/button', preview: site + '/button',
  file: 'demo.md', files: ['demo.md'], total: 2 }

function respond({ path, method, headers, body, origin, query }) {
  const out = new Headers()
  if (headers.has('origin')) return new Response('Forbidden', { status: 403 })
  const go = method === 'GET' && ['/api/roadmap', '/api/gallery', '/api/popular'].includes(path)
  if (origin === site) out.set('x-swan-handler', go ? 'go' : 'node')
  const reply = (status, data = { error: 'denied' }) => {
    out.set('Content-Type', 'application/json')
    return new Response(method === 'HEAD' ? null : JSON.stringify(data), { status, headers: out })
  }
  if (path.startsWith('/preview-assets/')) {
    if (method === 'OPTIONS' || !path.endsWith('.hdr')) return new Response(null, { status: 404, headers: out })
    out.set('Content-Type', 'application/octet-stream')
    return new Response(method === 'GET' ? new Uint8Array([1]) : null, { headers: out })
  }
  if (path === '/mcp') {
    if (method === 'OPTIONS') {
      out.set('Allow', 'POST')
      return new Response(null, { status: 405, headers: out })
    }
    const { id, method: rpc } = JSON.parse(body)
    assert.equal(headers.get('mcp-method'), rpc)
    const tools = ['swan_overview', 'swan_search', 'swan_get'].map(name => ({ name }))
    const result = rpc === 'tools/list' ? { tools } : { isError: false, structuredContent: overview }
    return reply(200, { jsonrpc: '2.0', id, result: { ...result, resultType: 'complete' } })
  }
  if (method === 'OPTIONS') return reply(path === '/api/roadmap' ? 404 : 405)
  if (method === 'POST' || method === 'PATCH') {
    const parser = /^\/api\/(login|register|reset|state|visit|engagement|work-event|admin\/(invitations|users|review|settings|resources))$/
    return reply(parser.test(path) ? 415 : 401)
  }
  if (path === '/api/policy') return reply(200, { demo: true })
  if (path === '/api/health') return reply(200, { ok: true })
  if (path === '/api/upstream/liquid-glass') return reply(200, { status: 'disabled' })
  if (path === '/api/me') return reply(200, { user: null })
  if (path === '/api/roadmap') return reply(200, [{ name: 'Demo', status: 'active' }])
  if (path === '/api/popular') return reply(200, ['card', 'scene-login'])
  if (path === '/api/ai/overview') return reply(200, overview)
  if (path === '/api/ai/search') return reply(200, { total: 1, items: [item] })
  if (path === '/api/ai/item' && query) return reply(200, item)
  if (path === '/api/ai/file' && query) {
    out.set('Content-Disposition', 'attachment')
    return new Response('ok', { headers: out })
  }
  if (/^\/api\/(admin\/|account|boards|desk|network|inbox|studio|generation|insights|feedback|rights|market)/.test(path) ||
    path.endsWith('/draft')) return reply(401)
  if (['/api/21st/tiles', '/api/ai/item', '/api/ai/file'].includes(path)) return reply(400)
  if (path.includes('0'.repeat(20)) || ['/api/board', '/api/creator', '/api/related', '/api/site-missing'].includes(path)) {
    return reply(404)
  }
  return reply(200, { revision: 1, items: [], refreshIn: origin === site ? 20 : 10 })
}

function intercept(t, patch) {
  const calls = []
  t.mock.method(console, 'log', () => {})
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { origin, pathname: path, search: query } = new URL(url)
    const call = { ...options, origin, path, query, headers: new Headers(options.headers) }
    calls.push(call)
    const response = respond(call)
    return patch?.(call, response) ?? response
  })
  return calls
}

test('only distinct loopback demo origins may receive requests', async t => {
  const calls = intercept(t)
  for (const invalid of ['https://example.invalid', 'http://localhost:51001', 'http://127.0.0.1:4186',
    'http://127.0.0.1:4196', 'http://127.0.0.1:65536', site + '/', site + '@other.invalid', upstream]) {
    await assert.rejects(verifyRoutes({ site: invalid, upstream }), { code: 'SITE_ROUTE_ORIGIN' })
  }
  assert.equal(calls.length, 0)
})

test('all methods accounted for, only reads reach the comparison origin, no write replay', async t => {
  const calls = intercept(t)
  const verifySession = t.mock.fn(async () => {})
  assert.deepEqual(await verifyRoutes({ site, upstream, verifySession }), { paths: 82, methods: 119, checked: 119, skipped: [] })
  assert.equal(verifySession.mock.callCount(), 1)
  const writes = new Set()
  for (const { origin, path, method, headers, body, redirect, credentials } of calls) {
    assert.equal(redirect, 'error')
    assert.equal(credentials, 'omit')
    assert(!path.includes(':') && !path.endsWith('.auto'))
    for (const header of ['authorization', 'cookie', 'x-swan-account']) assert(!headers.has(header))
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) continue
    assert.equal(origin, site)
    if (path === '/mcp') {
      const { method: rpc, params } = JSON.parse(body)
      assert(rpc === 'tools/list' || (rpc === 'tools/call' && params.name === 'swan_overview'))
      continue
    }
    assert.notEqual(path, '/api/logout')
    assert(!writes.has(path))
    writes.add(path)
    assert.equal(body, undefined)
    assert(!headers.has('content-type'))
    assert.equal(headers.get('dnt'), '1')
    assert.equal(headers.get('sec-gpc'), '1')
  }
  assert.equal(writes.size, 36)
  assert.equal(calls.filter(call => call.origin === site && call.method === 'OPTIONS').length, 82)
})

test('no session closure means no logout claim', async t => {
  intercept(t)
  const result = await verifyRoutes({ site, upstream })
  assert.equal(result.checked, 118)
  assert.deepEqual(result.skipped, ['POST /api/logout'])
})

for (const [name, method, path, change, code] of [
  ['non-demo policy', 'GET', '/api/policy', res => Response.json({ demo: false }, { headers: res.headers }), 'DEMO'],
  ['wrong owner', 'GET', '/api/roadmap', res => res.headers.set('x-swan-handler', 'node'), 'HANDLER'],
  ['HTML fallback', 'GET', '/api/health', res => res.headers.set('content-type', 'text/html'), 'TYPE'],
  ['enabled upstream monitor', 'GET', '/api/upstream/liquid-glass', res => Response.json({ status: 'checking' }, { headers: res.headers }), 'MONITOR'],
  ['changed result', 'GET', '/api/gallery', res => Response.json({ revision: 2 }, { headers: res.headers }), 'DATA'],
  ['rank served by Node', 'GET', '/api/popular', res => res.headers.set('x-swan-handler', 'node'), 'HANDLER'],
  ['rank with extra fields', 'GET', '/api/popular', res => Response.json([{id:'card'}, 'scene-login'], {headers:res.headers}), 'RANK'],
  ['reordered rank', 'GET', '/api/popular', res => Response.json(['scene-login','card'], {headers:res.headers}), 'DATA'],
  ['wrong method', 'OPTIONS', '/mcp', res => res.headers.set('Allow', 'GET'), 'ALLOW'],
  ['unexpected success', 'POST', '/api/register', res => Response.json({}, { headers: res.headers }), 'STATUS'],
]) {
  test('rejects ' + name, async t => {
    const calls = intercept(t, (call, res) => {
      if (call.origin === site && call.method === method && call.path === path) return change(res)
    })
    await assert.rejects(verifyRoutes({ site, upstream }), error => error.code?.endsWith('_' + code))
    if (path === '/api/policy') assert(calls.every(call => call.method === 'GET'))
  })
}

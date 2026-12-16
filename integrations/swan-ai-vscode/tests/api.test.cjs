'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  ApiError,
  createClient,
  fetchJson,
  normalizeApiBase,
  normalizeSafeUrl,
} = require('../lib/api.cjs')
const { startApiFixture } = require('./fixture-server.cjs')

test('normalizeApiBase accepts secure and loopback development URLs only', () => {
  assert.deepEqual(normalizeApiBase('https://swan.example.com/'), {
    origin: 'https://swan.example.com',
    pathname: '',
    href: 'https://swan.example.com',
    loopback: false,
    secure: true,
  })
  assert.equal(normalizeApiBase('https://swan.example.com/base/').href, 'https://swan.example.com/base')
  assert.equal(normalizeApiBase('http://localhost:4186').loopback, true)
  assert.equal(normalizeApiBase('http://127.0.0.1:4186').origin, 'http://127.0.0.1:4186')
  assert.equal(normalizeApiBase('http://[::1]:4186').loopback, true)
  for (const bad of [
    'http://swan.example.com', 'ftp://swan.example.com', 'https://user:' + 'pass' + '@swan.example.com',
    'https://swan.example.com/?x=1', 'https://swan.example.com/#hash', 'https://swan.example.com/a/../b',
    'https://swan.example.com/a/./b', 'https://swan.example.com/a%2f..%2fb', 'https://swan.example.com\\evil',
    'https://swan.example.com//evil', 'https://swan.example.com/%0d%0aHeader',
    'https://swan.example.com/bad path', 'file:///tmp/api',
  ]) {
    assert.throws(() => normalizeApiBase(bad), error => error instanceof ApiError && error.code === 'invalid-url', bad)
  }
  for (const empty of ['', '   ']) {
    assert.throws(() => normalizeApiBase(empty), error => error instanceof ApiError && error.code === 'not-configured')
  }
})

test('normalizeSafeUrl rejects script schemes, credentials and remote plain HTTP', () => {
  assert.equal(normalizeSafeUrl('https://swan.example.com/path?x=1#y'), 'https://swan.example.com/path?x=1#y')
  assert.equal(normalizeSafeUrl('http://127.0.0.1:4186/preview'), 'http://127.0.0.1:4186/preview')
  assert.equal(normalizeSafeUrl('http://localhost:4186/preview'), 'http://localhost:4186/preview')
  assert.equal(normalizeSafeUrl('http://example.com/preview'), null)
  assert.equal(normalizeSafeUrl('javascript:alert(1)'), null)
  assert.equal(normalizeSafeUrl('https://user:' + 'pass' + '@example.com/'), null)
  assert.equal(normalizeSafeUrl('data:text/html,hello'), null)
})

test('client uses GET only and sends bounded search parameters', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const client = createClient(fixture.url + '/swan/', { timeoutMs: 2000 })
  const results = await client.search({ q: '玻璃按钮', locale: 'zh', source: 'all', offset: 0, limit: 12 })
  assert.equal(results.total, 2)
  assert.equal(results.items[0].id, '21st-demo')
  const request = fixture.state.requests.at(-1)
  assert.equal(request.method, 'GET')
  const url = new URL(request.url, fixture.url)
  assert.equal(url.pathname, '/swan/api/ai/search')
  assert.equal(url.searchParams.get('q'), '玻璃按钮')
  assert.equal(url.searchParams.get('limit'), '12')
  assert.equal(url.searchParams.get('locale'), 'zh')
  await assert.rejects(
    client.search({ q: 'x'.repeat(161), locale: 'zh' }),
    error => error instanceof ApiError && error.code === 'invalid-parameter',
  )
  await assert.rejects(
    client.search({ q: 'x', locale: 'fr' }),
    error => error instanceof ApiError && error.code === 'invalid-parameter',
  )
  await assert.rejects(
    client.search({ q: 'x', source: 'unknown-source' }),
    error => error instanceof ApiError && error.code === 'invalid-parameter',
  )
})

test('client source paginates until total and enforces exact offsets', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const client = createClient(fixture.url, { timeoutMs: 2000 })
  const result = await client.source({ id: 'long', locale: 'en' })
  assert.equal(result.file, 'long.tsx')
  assert.equal(result.total, 50000)
  assert.equal(result.content, fixture.state.longContent)
  const itemRequests = fixture.state.requests.filter(request => request.url.startsWith('/api/ai/item'))
  assert.equal(itemRequests.length, 2)
  assert.match(itemRequests[0].url, /offset=0/)
  assert.match(itemRequests[1].url, /offset=40000/)
  assert.equal(itemRequests.every(request => request.method === 'GET'), true)
})

test('client reports HTTP, redirect, malformed JSON, wrong content type and size errors', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const client = createClient(fixture.url, { timeoutMs: 2000 })
  fixture.setMode('error')
  await assert.rejects(
    client.overview(),
    error => error.code === 'http' && error.status === 403 && /Permission denied/.test(error.detail),
  )
  fixture.setMode('redirect')
  await assert.rejects(client.overview(), error => error.code === 'redirect')
  fixture.setMode('badjson')
  await assert.rejects(client.overview(), error => error.code === 'invalid-json')
  fixture.setMode('text')
  await assert.rejects(client.overview(), error => error.code === 'invalid-json')
  fixture.setMode('huge')
  await assert.rejects(client.overview(), error => error.code === 'too-large')
})

test('timeout and custom response cap return deterministic errors', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const base = normalizeApiBase(fixture.url)
  fixture.setMode('slow')
  await assert.rejects(
    fetchJson(base, '/api/ai/overview', {}, { timeoutMs: 500, maxBytes: 1024 }),
    error => error.code === 'timeout',
  )
  fixture.setMode('huge')
  await assert.rejects(
    fetchJson(base, '/api/ai/overview', {}, { timeoutMs: 2000, maxBytes: 1024 }),
    error => error.code === 'too-large',
  )
})

test('client passes exact item file names without local path access', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const client = createClient(fixture.url, { timeoutMs: 2000 })
  const result = await client.item({ id: '21st-demo', locale: 'zh', file: '../../etc/passwd', offset: 0, limit: 1 })
  assert.equal(result.file, '../../etc/passwd')
  const request = new URL(fixture.state.requests.at(-1).url, fixture.url)
  assert.equal(request.searchParams.get('file'), '../../etc/passwd')
  // The server only maps catalogue keys; the extension writes no local path from this value.
  const status = await client.item({ id: 'missing', locale: 'zh', offset: 0, limit: 1 }).catch(error => error)
  assert.equal(status.code, 'http')
  assert.equal(status.status, 404)
})

import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { test } from 'node:test'
import { readProject } from '../../../liquid-glass/src/site/space/lab-project.ts'
import { verifyStudio } from './studio.mjs'

// No listener is opened. Every request, including rejected origins, is intercepted.
function fixture(t, change) {
  const port = randomInt(49152, 65536)
  const site = 'http://127.0.0.1:' + port
  const name = 'swan_site_' + port + '='
  const cookie = name + 'synthetic'
  const user = { id: 'creator', staff: false }
  const runtimeId = 'f'.repeat(64)
  const counts = { started: 4, completed: 4, active: 0, lost: 0 }
  const calls = [], built = new Set()
  let active = false, serial = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { origin, pathname, search } = new URL(url)
    const headers = new Headers(options.headers)
    const data = options.body && JSON.parse(options.body)
    assert(origin === site && !search && options.redirect === 'error' && options.credentials === 'omit')
    assert(headers.get('origin') === site && headers.get('sec-fetch-site') === 'same-origin')
    assert(!headers.has('authorization') && options.signal instanceof AbortSignal)
    assert(pathname === '/api/policy' ? options.method === 'GET' && !data :
      options.method === 'POST' && headers.get('content-type') === 'application/json')
    function reply(step, body, status = 200, setCookie) {
      calls.push(step)
      const out = new Headers({ 'x-swan-handler': 'node' })
      if (setCookie) out.set('set-cookie', setCookie + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=' + (active ? 60 : 0))
      const result = { body, status, headers: out, counts }
      const override = change?.(step, result)
      return override ?? Response.json(result.body, { status: result.status, headers: out })
    }
    if (!headers.has('cookie')) {
      assert(!headers.has('x-swan-account'))
      if (pathname === '/api/policy') return reply('policy', { demo: true })
      if (pathname === '/api/login') {
        assert(data.preview === 'creator' && Object.keys(data).length === 1)
        active = true
        return reply('login', { user }, 200, cookie)
      }
      assert(pathname === '/api/studio/preview' && readProject(data.code))
      return reply('anonymous', { error: 'denied' }, 401)
    }
    assert(headers.get('cookie') === cookie)
    if (!headers.has('x-swan-account')) {
      assert(active && pathname === '/api/studio/preview' && built.has(data.code))
      return reply('account', { error: 'changed' }, 409)
    }
    assert(headers.get('x-swan-account') === user.id)
    if (pathname === '/api/logout') {
      assert(active && !Object.keys(data).length)
      active = false
      return reply('logout', { user: null }, 200, name)
    }
    assert(pathname === '/api/studio/preview')
    if (!active) {
      assert(built.has(data.code))
      return reply('revoked', { error: 'expired' }, 401)
    }
    if (data.format === 'html') {
      if (data.code.includes('<script')) return reply('script', { error: 'invalid' }, 400)
      return reply('html', { preview: "default-src 'none'" + data.code })
    }
    const { entry, files } = readProject(data.code)
    assert(data.format === 'code' && entry === 'src/App.tsx' && files.length === 3)
    assert(files[0].content.includes("'./Badge'") && files[0].content.includes("'./badge.css'"))
    assert(files[1].content.includes("from 'clsx'") && files[2].content.includes('.studio-badge'))
    if (!built.has(data.code)) {
      counts.started++
      counts.completed++
      built.add(data.code)
    }
    if (files[1].content.includes('</span>')) {
      return reply('diagnostic', { issue: { kind: 'syntax', file: files[1].path, line: 3, column: 7 } })
    }
    const token = String(++serial).padStart(36, '0')
    const script = '<script nonce="' + serial + '">'
    const step = data.code.includes('PilotTwo') ? 'edited' : !data.known ? 'first' : data.known === runtimeId ? 'known' : 'stale'
    return reply(step, {
      token, runtimeId,
      ...(data.known === runtimeId ? {} : { runtime: 'clsx' + ' '.repeat(10000) }),
      prefix: "script-src 'nonce-" + serial + "'; connect-src 'none'; " + files[2].content + script,
      suffix: script + JSON.stringify({ token, clsx: 'clsx', files }),
    })
  })
  return { site, stats: () => counts, calls }
}

test('only the current synthetic loopback site and parent counters can start the exercise', async t => {
  const { site, stats, calls } = fixture(t)
  for (const invalid of [site + '/', site + '@else.invalid', site + '?x', site + '\n', site.replace('127.0.0.1', 'localhost'),
    site.replace('http:', 'https:'), ...[1023, 4186, 4196, 65536].map(port => 'http://127.0.0.1:' + port)]) {
    await assert.rejects(verifyStudio({ site: invalid, stats }), { code: 'SITE_STUDIO_ORIGIN' })
  }
  for (const value of [undefined, () => ({}), () => { throw Error('sensitive') }]) {
    await assert.rejects(verifyStudio({ site, stats: value }), { code: 'SITE_STUDIO_STATS' })
  }
  assert.equal(calls.length, 0)
})

test('creator preview verifies cache, runtime, edits and logout with three compiler completions', async t => {
  const run = fixture(t)
  await verifyStudio(run)
  assert.deepEqual(run.calls, ['policy', 'anonymous', 'login', 'html', 'script', 'first', 'account', 'known', 'stale',
    'diagnostic', 'edited', 'logout', 'revoked'])
  assert.equal(run.stats().completed, 7)
})

for (const [step, code, change] of [
  ['policy', 'DEMO', r => { r.body.demo = false }],
  ['policy', 'HTTP', r => { r.headers.delete('x-swan-handler') }],
  ['login', 'COOKIE', r => { r.headers.set('set-cookie', 'swan_demo=synthetic') }],
  ['anonymous', 'JOBS', r => { r.counts.started++ }],
  ['html', 'HTML', r => { r.body.preview += '<script></script>' }],
  ['script', 'JOBS', r => { r.counts.completed++ }],
  ['first', 'JOBS', r => { r.counts.completed-- }],
  ['first', 'STATS', r => { r.counts.active++ }],
  ['first', 'RUNTIME', r => { delete r.body.runtime }],
  ['known', 'JOBS', r => { r.counts.started++ }],
  ['known', 'KNOWN', r => { r.body.runtime = 'duplicate' }],
  ['known', 'TOKEN', r => { r.body.token = '1'.padStart(36, '0') }],
  ['known', 'NONCE', r => { r.body.prefix = r.body.prefix.replace("nonce-2", "nonce-1") }],
  ['stale', 'STALE', r => { delete r.body.runtime }],
  ['diagnostic', 'DIAGNOSTIC', r => { r.body.issue.line++ }],
  ['diagnostic', 'JOBS', r => { r.counts.lost++ }],
  ['edited', 'EDIT', r => { r.body.suffix += 'PilotOne' }],
  ['edited', 'PROJECT', r => { r.body.suffix = r.body.suffix.replace('PilotTwo', 'PilotOne') }],
  ['revoked', 'HTTP', r => { r.status = 200 }],
  ['revoked', 'DENIED', r => { r.body.runtime = 'unexpected' }],
]) {
  test('rejects ' + step + ' regression in ' + code, async t => {
    const run = fixture(t, (at, result) => { if (step === at) change(result) })
    await assert.rejects(verifyStudio(run), { code: 'SITE_STUDIO_' + code })
    if (step === 'policy') assert.deepEqual(run.calls, ['policy'])
    if (run.calls.includes('html')) assert(run.calls.includes('logout'))
  })
}

test('parser and transport failures discard response fragments and still log out', async t => {
  for (const fail of [() => new Response('private-fragment'), () => { throw Error('private-fragment') }]) {
    const run = fixture(t, step => { if (step === 'first') return fail() })
    await assert.rejects(verifyStudio(run), error => error.code === 'SITE_STUDIO_RESPONSE' &&
      !error.stack.includes('private-fragment') && !error.cause)
    assert.equal(run.calls.at(-1), 'logout')
    t.mock.restoreAll()
  }
})

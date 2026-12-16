import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { termsVersion } from '../src/community-store.mjs'
import { openLibrary } from '../src/snapshot-store.mjs'
import { openMotion } from '../src/motion-store.mjs'

const workspace = await mkdtemp(join(tmpdir(), 'swan-security-boundaries-'))
after(() => rm(workspace, { recursive: true, force: true, maxRetries: 5 }))
process.env.SWAN_ASSET_DIR = join(workspace, 'preview-assets')
delete process.env.SWAN_ASSET_BASE
delete process.env.SWAN_CSP_MODE
const { createSwanServer } = await import('../server.mjs')

const HOST = 'security.swan.example.org'
const ORIGIN = 'https://' + HOST
const MOTION_ID = 'ms-' + 'a1'.repeat(10)
const SECRET_SOURCE = '<main data-private="SOURCE_LEAK_CANARY">PRIVATE_LAYOUT_CANARY</main>'
const SECRET_PROMPT = 'PROMPT_LEAK_CANARY'

async function fixture(t, { owner = false, motion = false } = {}) {
  const dir = await mkdtemp(join(workspace, 'case-'))
  const options = {
    publicOrigin: ORIGIN,
    webSources: 'motionsites',
    publicSources: 'motionsites',
    site: join(dir, 'site'),
    dist: join(dir, 'dist'),
    database: join(dir, 'accounts.db'),
    opsFile: join(dir, 'ops.db'),
    libraryFile: join(dir, 'library.db'),
    motionFile: join(dir, 'motion.db'),
  }
  const pages = ['/', '/404', '/ja/404', '/components', '/components/button', '/sites', '/docs/ai']
  for (const path of pages) {
    const file = join(options.site, path === '/' ? 'index.html' : path + '.html')
    await mkdir(dirname(file), { recursive: true })
    const script = path === '/' ? '<script>window.__swanInline=1</script>' : ''
    await writeFile(file, '<!doctype html><html><head><title>' + path + '</title></head><body>' + script + '</body></html>')
  }
  await writeFile(join(options.site, 'sitemap.xml'),
    '<urlset>' + pages.map(path => '<url><loc>' + ORIGIN + path + '</loc></url>').join('') + '</urlset>')
  openLibrary(options.libraryFile).close()
  openMotion(options.motionFile).close()
  if (motion) {
    const db = new DatabaseSync(options.motionFile)
    try {
      const summary = {
        id: MOTION_ID,
        importedAt: Date.now(),
        title: 'VISIBLE_TITLE_CANARY',
        category: 'Portfolio',
        type: 'website',
        image: '',
        html: true,
        slug: 'private-layout',
      }
      db.prepare('INSERT INTO motion VALUES(?,?,?,?,1)').run(
        MOTION_ID, JSON.stringify(summary), SECRET_PROMPT, ORIGIN + '/private-layout')
      db.prepare('INSERT INTO motion_html VALUES(?,?)').run(MOTION_ID, SECRET_SOURCE)
    } finally {
      db.close()
    }
  }
  let server
  async function close() {
    if (!server?.listening) return
    const done = once(server, 'close')
    server.close()
    await done
  }
  server = createSwanServer(options)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await close()
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  })
  const port = server.address().port

  function raw(path, { method = 'GET', data, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const payload = data === undefined ? undefined : Buffer.from(JSON.stringify(data))
      const requestHeaders = { host: HOST, ...headers }
      if (payload && requestHeaders['content-length'] === undefined) requestHeaders['content-length'] = payload.length
      const req = request({ host: '127.0.0.1', port, path, method, headers: requestHeaders })
      req.on('error', reject)
      req.on('response', async res => {
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        const text = Buffer.concat(chunks).toString('utf8')
        let body = text
        if ((res.headers['content-type'] || '').startsWith('application/json')) {
          try { body = JSON.parse(text) } catch { body = text }
        }
        resolve({ status: res.statusCode, headers: res.headers, body, text })
      })
      req.end(payload)
    })
  }

  function client() {
    let cookie
    let account
    return {
      get cookie() { return cookie },
      get account() { return account },
      async call(path, opts = {}) {
        const method = opts.method || (opts.data === undefined ? 'GET' : 'POST')
        const headers = { ...(opts.headers || {}) }
        if (opts.cookie !== undefined) {
          if (opts.cookie !== null) headers.cookie = opts.cookie
        } else if (cookie) headers.cookie = cookie
        if (opts.accountHeader !== undefined) {
          if (opts.accountHeader !== null) headers['x-swan-account'] = opts.accountHeader
        } else if (account && !['GET', 'HEAD'].includes(method)) {
          headers['x-swan-account'] = account
        }
        if (opts.origin !== undefined) {
          if (opts.origin !== null) headers.origin = opts.origin
        } else if (!['GET', 'HEAD'].includes(method)) headers.origin = ORIGIN
        if (opts.data !== undefined) headers['content-type'] = 'application/json'
        const data = path === '/api/register' && opts.data
          ? { consent: termsVersion, ...opts.data } : opts.data
        const result = await raw(path, { method, data, headers })
        if (opts.status !== undefined) {
          if (Array.isArray(opts.status)) assert.ok(opts.status.includes(result.status), path + ' ' + result.status)
          else assert.equal(result.status, opts.status, path + ' ' + result.status + ' ' + result.text)
        }
        if (opts.storeCookie !== false && result.headers['set-cookie']?.[0]) {
          cookie = result.headers['set-cookie'][0].split(';')[0]
        }
        if (result.body?.user?.id) account = result.body.user.id
        else if (path === '/api/logout' && result.status === 200 && result.body?.user === null) account = null
        return result
      },
    }
  }

  const ownerDetails = owner ? { name: '安全边界站长', password: randomUUID() } : null
  let admin = null
  if (owner) {
    const register = client()
    await register.call('/api/register', { data: ownerDetails, status: 200 })
    const helper = join(import.meta.dirname, '../src/operations.mjs')
    const boot = spawnSync(process.execPath, [helper, 'bootstrap', ownerDetails.name], {
      env: { ...process.env, SWAN_DB: options.database, SWAN_OPS: options.opsFile },
      windowsHide: true,
      encoding: 'utf8',
    })
    assert.equal(boot.status, 0, boot.stderr)
    admin = client()
    const login = await admin.call('/api/login', { data: ownerDetails, status: 200 })
    assert.equal(login.body.user.role, 'owner')
  }

  return { raw, client, admin, options, close, port }
}

test('登出只接受带精确同源与账号绑定的 POST，失败不会撤销会话', async t => {
  const f = await fixture(t)
  const account = { name: '登出边界测试', password: randomUUID() }
  const user = f.client()
  const registered = await user.call('/api/register', { data: account, status: 200 })
  assert.ok(registered.headers['set-cookie'][0].startsWith('swan_session='))
  assert.match(registered.headers['set-cookie'][0], /; Secure\b/)
  assert.equal((await user.call('/api/me', { status: 200 })).body.user.id, user.account)

  const getLogout = await user.call('/api/logout', { method: 'GET', status: 405 })
  assert.match(getLogout.body.error, /请求方式|支持/)
  assert.equal((await user.call('/api/me', { status: 200 })).body.user.id, user.account)

  const externalOrigin = await user.call('/api/logout', {
    method: 'POST', origin: 'https://attacker.example', status: 403,
  })
  assert.equal(externalOrigin.status, 403)
  const crossSite = await user.call('/api/logout', {
    method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, status: 403,
  })
  assert.equal(crossSite.status, 403)
  assert.equal((await user.call('/api/me', { status: 200 })).body.user.id, user.account)

  const missingHeader = await user.call('/api/logout', {
    method: 'POST', accountHeader: null, status: 409,
  })
  assert.match(missingHeader.body.error, /当前账号已改变/)
  const wrongHeader = await user.call('/api/logout', {
    method: 'POST', accountHeader: 'wrong-account', status: 409,
  })
  assert.match(wrongHeader.body.error, /当前账号已改变/)
  assert.equal((await user.call('/api/me', { status: 200 })).body.user.id, user.account)

  const oldCookie = user.cookie
  const oldAccount = user.account
  const logout = await user.call('/api/logout', { method: 'POST', storeCookie: false, status: 200 })
  assert.deepEqual(logout.body, { user: null })
  assert.match(logout.headers['set-cookie'][0], /^swan_session=;/)
  assert.match(logout.headers['set-cookie'][0], /Max-Age=0/i)
  assert.equal((await user.call('/api/me', { cookie: oldCookie, status: 200 })).body.user, null)
  await user.call('/api/state', {
    method: 'PATCH', cookie: oldCookie, accountHeader: oldAccount,
    data: { bookmark: 'button' }, status: 401,
  })
})

test('下架后 ms-* 案例在列表、详情、源码、HTML、概念页和 AI 都不可见', async t => {
  const f = await fixture(t, { owner: true, motion: true })
  const visitor = f.client()
  const listed = await visitor.call('/api/sites', { status: 200 })
  assert.deepEqual(listed.body.map(item => item.id), [MOTION_ID])
  assert.equal(listed.text.includes('VISIBLE_TITLE_CANARY'), true)
  const source = await visitor.call('/api/sites/' + MOTION_ID + '/source', { status: 200 })
  assert.equal(source.text, SECRET_SOURCE)
  const detail = await visitor.call('/api/sites/' + MOTION_ID, { status: 200 })
  assert.equal(detail.body.title, 'VISIBLE_TITLE_CANARY')

  const hidden = await f.admin.call('/api/admin/resources', {
    method: 'PATCH', data: { ids: [MOTION_ID], published: false }, status: 200,
  })
  assert.equal(hidden.status, 200)
  const iframeHeaders = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' }
  const checks = [
    await visitor.call('/api/sites', { status: 200 }),
    await visitor.call('/api/sites/' + MOTION_ID, { status: 404 }),
    await visitor.call('/api/sites/' + MOTION_ID + '/source', { status: 404 }),
    await visitor.call('/api/sites/' + MOTION_ID + '/html', { headers: iframeHeaders, status: 404 }),
    await visitor.call('/api/sites/' + MOTION_ID + '/concept', { headers: iframeHeaders, status: 404 }),
    await visitor.call('/api/ai/search?source=motionsites', { status: 200 }),
    await visitor.call('/api/ai/item?id=' + MOTION_ID, { status: 404 }),
  ]
  assert.deepEqual(checks[0].body, [])
  assert.deepEqual(checks[5].body.items, [])
  for (const response of checks) {
    assert.equal(response.text.includes('PRIVATE_LAYOUT_CANARY'), false)
    assert.equal(response.text.includes('PROMPT_LEAK_CANARY'), false)
  }
  const overview = await visitor.call('/api/ai/overview', { status: 200 })
  assert.equal(overview.body.counts.motionsites, 0)
})

test('公开 HTML 与 API 响应带 CSP、安全头、HTTPS 加固，管理健康报告仅站长可见', async t => {
  const f = await fixture(t, { owner: true })
  const page = await f.raw('/', { method: 'GET' })
  assert.equal(page.status, 200)
  assert.equal(page.headers['content-type'], 'text/html; charset=utf-8')
  assert.equal(page.headers['x-content-type-options'], 'nosniff')
  assert.equal(page.headers['x-frame-options'], 'DENY')
  assert.equal(page.headers['referrer-policy'], 'no-referrer')
  assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin')
  assert.equal(page.headers['origin-agent-cluster'], '?1')
  assert.equal(page.headers['x-permitted-cross-domain-policies'], 'none')
  assert.match(page.headers['strict-transport-security'], /max-age=31536000/)
  assert.match(page.headers['permissions-policy'], /camera=\(\)/)
  assert.match(page.headers['permissions-policy'], /microphone=\(\)/)
  assert.match(page.headers['permissions-policy'], /geolocation=\(\)/)
  const policy = page.headers['content-security-policy']
  for (const directive of [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
    "form-action 'self'", "script-src 'self' 'unsafe-inline'", "connect-src 'self'",
    "worker-src 'self' blob:", "upgrade-insecure-requests",
  ]) assert.ok(policy.split(';').map(item => item.trim()).includes(directive), directive)

  const visitor = f.client()
  const api = await visitor.call('/api/publication', { status: 200 })
  assert.match(api.headers['content-security-policy'], /object-src 'none'/)
  assert.equal(api.headers['x-frame-options'], 'DENY')
  assert.match(api.headers['strict-transport-security'], /max-age=31536000/)

  await visitor.call('/api/admin/health', { status: 401 })
  const health = await f.admin.call('/api/admin/health', { status: 200 })
  assert.equal(health.body.schema, 'swan-health-v1')
  const backup = health.body.dependencies.checks.find(item => item.id === 'backup')
  assert.equal(backup.code, 'backup_not_configured')
  assert.equal(health.text.includes(f.options.database), false)
})

test('匿名 AI 接口按请求者限流并返回标准头，超限为带 Retry-After 的 429', async t => {
  const f = await fixture(t)
  const visitor = f.client()
  let first
  for (let index = 0; index < 30; index += 1) {
    const response = await visitor.call('/api/ai/overview', { status: 200 })
    first ??= response
  }
  assert.equal(first.headers['ratelimit-limit'], '30')
  assert.equal(first.headers['ratelimit-remaining'], '29')
  const blocked = await visitor.call('/api/ai/overview', { status: 429 })
  assert.equal(blocked.headers['ratelimit-limit'], '30')
  assert.equal(blocked.headers['ratelimit-remaining'], '0')
  assert.ok(Number(blocked.headers['retry-after']) >= 1)
  assert.match(blocked.body.error, /过于频繁/)
  assert.match(blocked.headers['content-security-policy'], /default-src 'self'/)
})

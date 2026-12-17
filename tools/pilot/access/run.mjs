import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { createAccessReader } from '../../../prototype/src/access-pilot.mjs'
import { termsVersion } from '../../../prototype/src/community-store.mjs'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { routes } from '../roadmap/routes.mjs'
import { batches } from './scenarios.mjs'
import { fixtureAvatar, identityCases, IdentityCaseError, observeRead } from './identity-cases.mjs'

// preview-assets resolves its scan directory at module load. Both isolated
// servers run without any archive, so give it an unused path under the test root.
async function loadServer() {
  const previous = process.env.SWAN_ASSET_DIR
  process.env.SWAN_ASSET_DIR = join(tmpdir(), 'swan-access-assets-' + randomUUID())
  try {
    return await import('../../../prototype/server.mjs')
  } finally {
    if (previous === undefined) delete process.env.SWAN_ASSET_DIR
    else process.env.SWAN_ASSET_DIR = previous
  }
}
const { createSwanServer } = await loadServer()

// Preserve identity relationships across independent databases, including IDs
// embedded in links. Keep versions, counts, nulls and ordered arrays intact.
function normalizer() {
  const aliases = new Map()
  const ids = /[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|[a-f0-9]{48}|(?:sw-)?[a-f0-9]{20}/g
  return value => JSON.stringify(value, (key, field) => {
    // counts.published is an integer counter, while work.published is a date.
    if (typeof field === 'number' && field >= 1e12 &&
        ['published', 'updated', 'sent', 'opened', 'time', 'added', 'agreed', 'created'].includes(key)) {
      assert.ok(Number.isSafeInteger(field) && field < 1e13, key)
      return '<milliseconds>'
    }
    if (typeof field !== 'string') return field
    return field.replace(ids, id => {
      if (!aliases.has(id)) aliases.set(id, '<id-' + aliases.size + '>')
      return aliases.get(id)
    }).replace(/\?v=\d{13}/g, '?v=<milliseconds>')
  })
}

const full = new Set(['/api/register', '/api/login', '/api/me', '/api/creator', '/api/community',
  '/api/board', '/api/inbox', '/api/admin/audit', '/api/admin/review', '/api/account', '/api/state', '/api/studio'])

function harness(origin, options, observations, exportCases) {
  const normalize = normalizer()
  let collector
  function client(name) {
    const auth = { name, password: randomUUID() }
    let cookie = ''
    async function call(path, data, expected = 200, account = call.id) {
      const route = path.split('?')[0]
      const method = data === undefined ? 'GET' :
        route.startsWith('/api/admin/') || ['/api/desk', '/api/state'].includes(route) ? 'PATCH' : 'POST'
      const headers = { origin, cookie }
      if (data !== undefined) headers['content-type'] = 'application/json'
      if (data !== undefined && account) headers['x-swan-account'] = account
      async function request() {
        const response = await fetch(origin + path, {
          method, headers, body: JSON.stringify(data), redirect: 'error',
        })
        const body = route === '/community' ? await response.text() : await response.json()
        return { response, body }
      }
      const capture = collector && method === 'GET' && (route === '/api/me' || route === '/api/creator')
      const { response, body } = capture ? await observeRead(options, request) : await request()
      const type = response.headers.get('content-type')
      const label = `${name} ${method} ${route} ${data?.action ?? ''}`
      if (capture) collector.record(call, path, response.status, body)
      assert.equal(response.status, expected, label)
      if (expected >= 400 && route !== '/community') assert.equal(typeof body.error, 'string', label)
      if (route === '/api/me' || route === '/api/creator') {
        assert.equal(response.headers.get('cache-control'), 'no-store')
        assert.equal(response.headers.has('set-cookie'), false)
      }
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      if (route === '/api/register') call.id = body.user.id
      observations.push({
        label, route, method, action: data?.action, path: normalize(path), status: response.status, type,
        body: full.has(route) || body.error ? normalize(body) : undefined,
      })
      return body
    }
    call.login = status => call('/api/login', auth, status)
    call.register = () => call('/api/register', { ...auth, consent: termsVersion })
    return call
  }

  function withDatabase(fn) {
    const db = new DatabaseSync(options.database)
    try { return fn(db) } finally { db.close() }
  }

  async function member(name) {
    const user = client(name)
    await user.register()
    return user
  }

  async function provision() {
    const owner = await member('站长')
    withDatabase(db => openOperations({ db, file: options.opsFile }).bootstrap(owner.id))
    await owner.login()
    const author = await member('作者登录名')
    const other = await member('其他成员')
    const disabled = await member('停用成员')
    const prior = await disabled('/api/network', { action: 'profile', nickname: '停用主页' })
    await owner('/api/admin/users', { id: disabled.id, disabled: true })
    const { profile } = await author('/api/network', {
      action: 'profile', nickname: '蓝屿', theme: 'iris', ...(exportCases && { avatar: fixtureAvatar() }),
    })
    const actors = {
      guest: client('访客'), author, other, owner, disabled, member, handle: profile.handle,
      disabledHandle: prior.profile.handle,
      expire: user => withDatabase(db => {
        assert.equal(db.prepare('UPDATE sessions SET expires=0 WHERE account=?').run(user.id).changes, 1)
      }),
    }
    if (exportCases) collector = identityCases(actors)
    return { actors, collector }
  }
  return provision
}

async function exercise(selected, reader, port, exportCases) {
  const root = await mkdtemp(join(tmpdir(), 'swan-access-'))
  const observations = [], reads = { '/api/me': 0, '/api/creator': 0 }
  const options = {
    database: join(root, 'accounts.db'), opsFile: join(root, 'ops.db'),
    site: join(root, 'site'), dist: join(root, 'dist'), roadmap: join(root, 'roadmap.json'),
    libraryFile: ':memory:', motionFile: ':memory:', autoSources: false,
    publicOrigin: '', publicSources: '', webSources: '',
  }
  if (reader) options.accessReader = context => {
    const candidate = reader(context)
    const changes = context.db.prepare('SELECT total_changes() AS count')
    return {
      accepts: candidate.accepts,
      read(path, params, viewer) {
        const before = changes.get().count
        reads[path]++
        try { return candidate.read(path, params, viewer) }
        finally { assert.equal(changes.get().count, before, '只读候选发生写入') }
      },
    }
  }
  let server
  try {
    await mkdir(options.site)
    const shell = '<html><head><title>社区</title><meta name="description" content="社区"/></head></html>'
    for (const page of ['index', 'community', '404']) await writeFile(join(options.site, page + '.html'), shell)
    server = createSwanServer(options)
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    const provision = harness('http://127.0.0.1:' + server.address().port, options, observations, exportCases)
    const { actors, collector } = await provision()
    for (const name of selected) await batches[name](actors)
    if (reader) for (const path of Object.keys(reads)) {
      const expected = observations.filter(row => row.method === 'GET' && row.route === path).length
      assert.equal(reads[path], expected, '未正确分发 ' + path)
    }
    return { observations, reads, cases: collector?.finish() }
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function verify({ batch, baseline, port, exportCases }) {
  const selected = batch === 'all' ? Object.keys(batches) : [batch]
  for (const name of selected) assert.ok(Object.hasOwn(batches, name), '未知批次 ' + name)
  assert.ok(Number.isInteger(port) && port >= 0 && port <= 65535, '无效端口')
  // Each pass owns its entire lifecycle. No request is forwarded to a second writer.
  const { observations, cases } = await exercise(selected, null, port, exportCases)
  for (const row of observations) {
    if (!row.route.startsWith('/api/')) continue
    const entry = routes.find(r => r.path === row.route)
    assert.ok(entry?.methods.includes(row.method), '请核对 #53 的接口清单 ' + row.label)
    if (row.action) assert.ok(entry.actions.includes(row.action), '请核对 #53 的 action ' + row.label)
  }
  const summary = { batches: selected, requestsPerRun: observations.length, baseline }
  if (exportCases) summary.cases = cases
  if (baseline) return summary
  const candidate = await exercise(selected, createAccessReader, port, exportCases)
  if (!isDeepStrictEqual(candidate.cases, cases)) throw new IdentityCaseError('身份样本不一致')
  assert.equal(candidate.observations.length, observations.length)
  observations.forEach((row, i) => {
    if (!isDeepStrictEqual(candidate.observations[i], row)) throw new Error('对照不一致，请求序号 ' + (i + 1))
  })
  return { ...summary, reads: candidate.reads, differences: 0 }
}

export async function verifyAccess({ exportCases = false, batch = exportCases ? 'identity' : 'all',
  baseline = false, port = 0 } = {}) {
  if (exportCases && batch !== 'identity') throw new Error('身份样本仅支持 --batch=identity')
  try {
    return await verify({ batch, baseline, port, exportCases })
  } catch (error) {
    if (!exportCases || error instanceof IdentityCaseError) throw error
    // Scenario assertions may contain raw HTTP values. Do not forward their diff or cause.
    throw new Error('身份样本检查失败，请复查响应契约、状态码与只读边界')
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    batch: { type: 'string' }, baseline: { type: 'boolean' }, port: { type: 'string' },
    'identity-cases': { type: 'boolean' },
  } })
  console.log(JSON.stringify(await verifyAccess({
    ...values, exportCases: values['identity-cases'], port: Number(values.port ?? 0),
  })))
}

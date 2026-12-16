import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import { createAccessReader } from '../../../prototype/src/access-pilot.mjs'
import { termsVersion } from '../../../prototype/src/community-store.mjs'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { routes } from '../roadmap/routes.mjs'
import { batches } from './scenarios.mjs'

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

function harness(origin, options, observations) {
  const normalize = normalizer()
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
      const response = await fetch(origin + path, {
        method, headers, body: JSON.stringify(data), redirect: 'error',
      })
      const type = response.headers.get('content-type')
      const body = route === '/community' ? await response.text() : await response.json()
      const label = `${name} ${method} ${route} ${data?.action ?? ''}`
      assert.equal(response.status, expected, label + ' ' + (body.error ?? ''))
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
    const { profile } = await author('/api/network', { action: 'profile', nickname: '蓝屿', theme: 'iris' })
    return {
      guest: client('访客'), author, other, owner, disabled, member, handle: profile.handle,
      disabledHandle: prior.profile.handle,
      expire: user => withDatabase(db => {
        assert.equal(db.prepare('UPDATE sessions SET expires=0 WHERE account=?').run(user.id).changes, 1)
      }),
    }
  }
  return provision
}

async function exercise(selected, reader, port) {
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
    const provision = harness('http://127.0.0.1:' + server.address().port, options, observations)
    const actors = await provision()
    for (const name of selected) await batches[name](actors)
    if (reader) for (const path of Object.keys(reads)) {
      const expected = observations.filter(row => row.method === 'GET' && row.route === path).length
      assert.equal(reads[path], expected, '未正确分发 ' + path)
    }
    return { observations, reads }
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  }
}

export async function verifyAccess({ batch = 'all', baseline = false, port = 0 } = {}) {
  const selected = batch === 'all' ? Object.keys(batches) : [batch]
  for (const name of selected) assert.ok(Object.hasOwn(batches, name), '未知批次 ' + name)
  assert.ok(Number.isInteger(port) && port >= 0 && port <= 65535, '无效端口')
  // Each pass owns its entire lifecycle. No request is forwarded to a second writer.
  const { observations } = await exercise(selected, null, port)
  for (const row of observations) {
    if (!row.route.startsWith('/api/')) continue
    const entry = routes.find(r => r.path === row.route)
    assert.ok(entry?.methods.includes(row.method), '请核对 #53 的接口清单 ' + row.label)
    if (row.action) assert.ok(entry.actions.includes(row.action), '请核对 #53 的 action ' + row.label)
  }
  const summary = { batches: selected, requestsPerRun: observations.length, baseline }
  if (baseline) return summary
  const candidate = await exercise(selected, createAccessReader, port)
  assert.equal(candidate.observations.length, observations.length)
  observations.forEach((row, i) => assert.deepEqual(candidate.observations[i], row, row.label))
  return { ...summary, reads: candidate.reads, differences: 0 }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    batch: { type: 'string' }, baseline: { type: 'boolean' }, port: { type: 'string' },
  } })
  console.log(JSON.stringify(await verifyAccess({ ...values, port: Number(values.port ?? 0) })))
}

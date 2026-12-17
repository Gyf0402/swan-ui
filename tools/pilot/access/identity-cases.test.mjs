import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { identityCases, observeRead } from './identity-cases.mjs'
import { verifyAccess } from './run.mjs'

const script = fileURLToPath(new URL('./run.mjs', import.meta.url))
function run(...args) {
  return JSON.parse(execFileSync(process.execPath, [script, '--batch=identity', ...args], { encoding: 'utf8' }))
}

test('原命令保留摘要；独立空库的基线与双端对照导出相同样本', () => {
  const summary = run()
  assert.deepEqual(summary, {
    batches: ['identity'], requestsPerRun: 29, baseline: false,
    reads: { '/api/me': 4, '/api/creator': 12 }, differences: 0,
  })
  const { cases, ...result } = run('--identity-cases')
  assert.deepEqual(result, summary)
  assert.equal(cases.length, 16)
  assert.equal(new Set(cases.map(row => row.scenario)).size, cases.length)
  assert.ok(cases.every(row => row.version === 1 && row.method === 'GET' &&
    ['/api/me', '/api/creator'].includes(row.route)))
  const serialized = JSON.stringify(cases)
  assert.doesNotMatch(serialized, /cookie|password|session|token|share|private|[a-f0-9]{20}|\d{13}|[a-f0-9]{8}-[a-f0-9]{4}-/i)
  assert.equal(serialized, JSON.stringify(run('--baseline', '--identity-cases').cases))
  const byName = Object.fromEntries(cases.map(row => [row.scenario, row]))
  assert.deepEqual(byName['me-disabled'].body, { user: null })
  assert.equal(byName['me-author'].body.user.id, 'account-author')
  assert.equal(Object.hasOwn(byName['me-author'].body.user, 'role'), false)
  assert.deepEqual(byName['me-author'].body.state.saved, [])
  assert.equal(byName['public-author'].body.mine, true)
  assert.equal(byName['public-other'].body.mine, false)
  assert.equal(byName['hidden-other'].status, 404)
  assert.equal(byName['disabled-profile-guest'].status, 404)
  assert.equal(byName['hidden-author'].body.growth.visibility, 'hidden')
  assert.equal(byName['republished-guest'].body.growth.visibility, 'public')
  for (const [rank, name] of ['public-other', 'hidden-author', 'republished-guest'].entries()) {
    const { query, body } = byName[name]
    assert.equal(query.id, body.handle)
    assert.equal(body.avatar, '/api/avatar/profile-author?v=t' + rank)
  }
})

test('字段增加、缺失、空值、列表换序和状态码变化均失败，不打印响应值', () => {
  const actors = { guest: {}, author: { id: 'synthetic-id' } }
  const user = { id: actors.author.id, name: '作者登录名', roles: [], permissions: [], staff: false }
  const state = { saved: [], recent: [], resources: ['glass', 'studio'], preferences: {} }
  const collector = identityCases(actors)
  const guest = body => collector.record(actors.guest, '/api/me', 200, body)
  for (const body of [{}, { user: [] }, { user: null, token: 'secret-marker' }]) {
    assert.throws(() => guest(body), { message: '身份契约不匹配：me-guest' })
  }
  guest({ user: null })
  const author = (value, status = 200) => collector.record(actors.author, '/api/me', status, value)
  for (const value of [
    { user, state: { ...state, saved: null } },
    { user, state: { ...state, resources: state.resources.toReversed() } },
    { user: { ...user, role: null }, state },
    { user, state: { ...state, preferences: { nested: 'secret-marker' } } },
    { user: { ...user, id: 'other' }, state },
  ]) assert.throws(() => author(value), { message: '身份契约不匹配：me-author' })
  assert.throws(() => author({ user, state }, 403), /me-author/)
  assert.throws(() => collector.finish(), /不完整/)
})

test('候选 HTTP 响应新增私有字段时中止，不返回断言差异或原始正文', async t => {
  const original = globalThis.fetch
  let guests = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const response = await original(url, options)
    if (new URL(url).pathname !== '/api/me' || options.headers.cookie || ++guests !== 2) return response
    const body = await response.json()
    return Response.json({ ...body, private: 'secret-marker' }, { headers: response.headers })
  })
  await assert.rejects(verifyAccess({ exportCases: true }), error => {
    assert.equal(error.message, '身份契约不匹配：me-guest')
    assert.equal(error.cause, undefined)
    assert.doesNotMatch(error.stack, /secret-marker/)
    return true
  })
  assert.equal(guests, 2)
})

test('隐藏主页仍返回旧头像版本时不能把时间差异归一化掉', async t => {
  const original = globalThis.fetch
  let firstAvatar
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const response = await original(url, options)
    if (new URL(url).pathname !== '/api/creator' || !response.ok) return response
    const body = await response.json()
    firstAvatar ??= body.avatar
    if (body.growth.visibility === 'hidden') body.avatar = firstAvatar
    return Response.json(body, { headers: response.headers })
  })
  await assert.rejects(verifyAccess({ exportCases: true, baseline: true }), /身份契约不匹配：hidden-author/)
})

test('检测两个库中来自独立连接的写入，读取本身不改变状态', async t => {
  const root = mkdtempSync(join(tmpdir(), 'identity-guard-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const files = { database: join(root, 'accounts.db'), opsFile: join(root, 'ops.db') }
  const writers = Object.values(files).map(file => new DatabaseSync(file))
  try {
    for (const db of writers) db.exec('CREATE TABLE sample (id INTEGER)')
    await observeRead(files, () => writers[0].prepare('SELECT count(*) FROM sample').get())
    for (const db of writers) {
      await assert.rejects(observeRead(files, () => db.exec('INSERT INTO sample VALUES (1)')), /改变了业务状态/)
    }
  } finally {
    for (const db of writers) db.close()
  }
})

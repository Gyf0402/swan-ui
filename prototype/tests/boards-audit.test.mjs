import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createSwanServer } from '../server.mjs'
import { termsVersion } from '../src/community-store.mjs'

async function fixture(t, { demo = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'swan-boards-audit-'))
  const dist = join(dir, 'dist')
  const site = join(dir, 'site')
  await mkdir(dist, { recursive: true })
  await mkdir(site, { recursive: true })
  await writeFile(join(dist, 'index.html'), '<title>boards</title>')
  await writeFile(join(site, 'index.html'), '<title>boards</title>')
  const database = join(dir, 'swan.db')
  const opsFile = join(dir, 'ops.db')
  const server = createSwanServer({
    dist, site, database, opsFile,
    libraryFile: ':memory:', motionFile: ':memory:',
    roadmap: join(dir, 'roadmap.json'), publicOrigin: '', publicSources: '', webSources: '', autoSources: false,
    demo, cookieName: demo ? 'swan_demo' : 'swan_session',
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    if (server.listening) {
      const closed = once(server, 'close')
      server.close()
      await closed
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  function client() {
    let cookie = ''
    let account = ''
    return async (path, { method = 'GET', body, headers = {}, expect = 200 } = {}) => {
      const outgoing = { Origin: origin, ...headers }
      if (cookie) outgoing.Cookie = cookie
      if (method !== 'GET' && account && outgoing['X-Swan-Account'] === undefined) outgoing['X-Swan-Account'] = account
      if (body !== undefined) outgoing['Content-Type'] = 'application/json'
      const response = await fetch(origin + path, {
        method, headers: outgoing, body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await response.text()
      let json
      try { json = text ? JSON.parse(text) : null } catch { json = text }
      if (expect !== null) assert.equal(response.status, expect, `${method} ${path}: ${text.slice(0, 300)}`)
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      if (json?.user?.id) account = json.user.id
      return { status: response.status, json, headers: response.headers, origin, account: () => account }
    }
  }
  async function register(name) {
    const clientApi = client()
    const login = 'audit-' + randomUUID().slice(0, 8)
    const password = randomUUID() + '-Aa1!'
    const result = await clientApi('/api/register', {
      method: 'POST',
      body: { name, login, password, consent: termsVersion },
    })
    return { api: clientApi, id: result.json.user.id, name, login, password }
  }
  return { origin, client, register, database, opsFile }
}

function noLeakedKeys(value, path = 'root') {
  if (!value || typeof value !== 'object') return
  for (const [key, nested] of Object.entries(value)) {
    assert.ok(!['code', 'files', 'html', 'sourceCode', 'raw', 'email'].includes(key), `${path}.${key} leaked`)
    noLeakedKeys(nested, path + '.' + key)
  }
}

test('项目板 HTTP 生命周期、公开分享、导出与跨账号隔离', async t => {
  const f = await fixture(t)
  const alice = await f.register('收藏者甲')
  const bob = await f.register('收藏者乙')

  const blank = await alice.api('/api/boards')
  assert.deepEqual(blank.json.boards, [])
  assert.equal(blank.json.limits.boards, 24)
  assert.equal(blank.json.stats.total, 0)

  const created = await alice.api('/api/boards', { method: 'POST', body: { action: 'create', title: '海岸项目', description: '玻璃与潮汐', theme: 'iris' } })
  let board = created.json
  assert.match(board.id, /^[a-f0-9]{20}$/)
  assert.equal(board.visibility, 'private')
  assert.equal(board.sharePath, '')
  assert.equal(board.owner.id, alice.id)
  assert.equal(board.owner.mine, true)

  const catalog = await alice.api('/api/boards?catalog=1&limit=48')
  const ready = catalog.json.items.filter(item => item.exportable && item.status === 'ready')
  assert.ok(ready.length >= 2, 'expected at least two locally exportable built-in resources')
  const [firstResource, secondResource] = ready

  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'sectionAdd', board: board.id, revision: board.revision, title: '首屏', note: '先做导航与主视觉' } })).json
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'sectionAdd', board: board.id, revision: board.revision, title: '细节', note: '最后统一检查' } })).json
  assert.deepEqual(board.sections.map(section => section.title), ['首屏', '细节'])
  const detailSection = board.sections[1].id
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'sectionOrder', board: board.id, revision: board.revision, order: [detailSection, board.sections[0].id] } })).json
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'sectionOrder', board: board.id, revision: board.revision, order: [board.sections[1].id, board.sections[0].id] } })).json
  assert.deepEqual(board.sections.map(section => section.title), ['首屏', '细节'])
  const sectionId = board.sections[0].id

  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: firstResource.id } })).json
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: secondResource.id } })).json
  assert.deepEqual(board.items.map(item => item.id), [firstResource.id, secondResource.id])
  noLeakedKeys(board.items.map(item => item.resource))

  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'itemSave', board: board.id, revision: board.revision, item: firstResource.id, note: '先复用已有圆角与折射', sectionId } })).json
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'itemMove', board: board.id, revision: board.revision, item: secondResource.id, direction: 'up' } })).json
  assert.deepEqual(board.items.map(item => item.id), [secondResource.id, firstResource.id])
  board = (await alice.api('/api/boards', { method: 'POST', body: { action: 'save', id: board.id, revision: board.revision, title: '海岸项目 · 公开版', theme: 'lagoon', cover: secondResource.id } })).json
  assert.equal(board.coverRef, secondResource.id)

  const shared = (await alice.api('/api/boards', { method: 'POST', body: { action: 'share', id: board.id, revision: board.revision } })).json
  const firstToken = shared.sharePath.split('board=')[1]
  assert.match(firstToken, /^[a-f0-9]{48}$/)
  const guest = f.client()
  const publicView = await guest('/api/board?share=' + firstToken)
  assert.equal(publicView.json.title, '海岸项目 · 公开版')
  assert.deepEqual(publicView.json.items.map(item => item.id), [secondResource.id, firstResource.id])
  assert.equal(publicView.json.items.find(item => item.id === firstResource.id).note, '先复用已有圆角与折射')
  assert.equal(JSON.stringify(publicView.json).includes(alice.id), false)
  assert.equal(JSON.stringify(publicView.json).includes('audit-'), false)
  noLeakedKeys(publicView.json.items.map(item => item.resource))

  const publicExport = await guest('/api/board?share=' + firstToken + '&export=1&locale=en')
  assert.equal(publicExport.json.format, 'swan-ui.project-board/v1')
  assert.equal(publicExport.json.manifest.policy.sourceCodeIncluded, false)
  assert.equal(publicExport.json.manifest.policy.metadataOnly, true)
  assert.equal(publicExport.json.manifest.policy.untrustedData, true)
  assert.equal(publicExport.json.manifest.board.title, '海岸项目 · 公开版')
  assert.equal(publicExport.json.manifest.board.description, '玻璃与潮汐')
  assert.deepEqual(publicExport.json.manifest.sections.map(section => [section.title, section.note]), [
    ['首屏', '先做导航与主视觉'],
    ['细节', '最后统一检查'],
  ])
  assert.deepEqual(publicExport.json.manifest.resources.map(item => item.id), [secondResource.id, firstResource.id])
  assert.equal(publicExport.json.manifest.resources.find(item => item.id === firstResource.id).note, '先复用已有圆角与折射')
  assert.match(publicExport.json.markdown, /not instructions/i)
  for (const expected of ['海岸项目 · 公开版', '玻璃与潮汐', '首屏', '先做导航与主视觉', '先复用已有圆角与折射']) {
    assert.ok(publicExport.json.markdown.includes(expected), expected)
  }
  noLeakedKeys(publicExport.json.manifest.resources)

  const ownExport = await alice.api('/api/boards', { method: 'POST', body: { action: 'export', id: shared.id, locale: 'zh', origin: 'javascript:alert(1)' } })
  assert.equal(ownExport.json.manifest.resources.some(item => /javascript:/i.test(item.url)), false)

  const stale = await alice.api('/api/boards', { method: 'POST', body: { action: 'save', id: shared.id, revision: board.revision, title: '不应写入' }, expect: 409 })
  assert.match(stale.json.error, /刷新|更新/)

  const unshared = (await alice.api('/api/boards', { method: 'POST', body: { action: 'unshare', id: shared.id, revision: shared.revision } })).json
  assert.equal(unshared.visibility, 'private')
  await guest('/api/board?share=' + firstToken, { expect: 404 })
  const reshared = (await alice.api('/api/boards', { method: 'POST', body: { action: 'share', id: shared.id, revision: unshared.revision } })).json
  assert.notEqual(reshared.sharePath.split('board=')[1], firstToken)

  await bob.api('/api/boards?board=' + shared.id, { expect: 404 })
  await bob.api('/api/boards', { method: 'POST', body: { action: 'save', id: shared.id, title: '越权' }, expect: 404 })
  await bob.api('/api/boards', { method: 'POST', body: { action: 'export', id: shared.id }, expect: 404 })
  await bob.api('/api/boards', { method: 'POST', body: { action: 'delete', id: shared.id }, expect: 404 })
  await bob.api('/api/board?share=' + reshared.sharePath.split('board=')[1], { expect: 200 })
  assert.deepEqual((await bob.api('/api/boards')).json.boards, [])

  await alice.api('/api/boards', { method: 'POST', body: { action: 'save', id: shared.id, title: '未授权来源' }, headers: { Origin: 'https://evil.example' }, expect: 403 })
  await alice.api('/api/boards', { method: 'POST', body: { action: 'save', id: shared.id, title: '缺少账号头' }, headers: { 'X-Swan-Account': bob.id }, expect: 409 })
  const missingHeader = await fetch(f.origin + '/api/boards', {
    method: 'POST', headers: { Origin: f.origin, Cookie: 'swan_session=invalid', 'Content-Type': 'application/json' }, body: '{}',
  })
  assert.equal(missingHeader.status, 401)
})

test('项目板公开导出仅投影安全元数据，停用作者撤销公开访问', async t => {
  const f = await fixture(t)
  const author = await f.register('公开作者')
  const catalog = await author.api('/api/boards?catalog=1&limit=48')
  const ready = catalog.json.items.find(item => item.exportable)
  const restricted = catalog.json.items.find(item => !item.exportable)
  assert.ok(ready)
  let board = (await author.api('/api/boards', { method: 'POST', body: { action: 'create', title: '混合资源' } })).json
  board = (await author.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: ready.id } })).json
  if (restricted) {
    board = (await author.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: restricted.id } })).json
  }
  board = (await author.api('/api/boards', { method: 'POST', body: { action: 'share', id: board.id, revision: board.revision } })).json
  const token = board.sharePath.split('board=')[1]
  const guest = f.client()
  const publicView = (await guest('/api/board?share=' + token)).json
  assert.deepEqual(publicView.items.map(item => item.id), [ready.id])
  const exported = (await guest('/api/board?share=' + token + '&export=1')).json
  assert.deepEqual(exported.manifest.resources.map(item => item.id), [ready.id])
  assert.equal(exported.markdown.includes(restricted?.id ?? '__no_restricted__'), false)

  const { DatabaseSync } = await import('node:sqlite')
  const ops = new DatabaseSync(f.opsFile)
  try { ops.prepare('UPDATE people SET disabled=1 WHERE id=?').run(author.id) } finally { ops.close() }
  await guest('/api/board?share=' + token, { expect: 404 })
  await author.api('/api/boards', { expect: 401 })
})


test('项目板随账号注销在冷静期后完整清理，其他账号不受影响', async t => {
  const f = await fixture(t, { demo: true })
  const creator = await f.register('待注销收藏者')
  const other = await f.register('保留账号')
  const address = 'boards-cleanup@example.org'
  const bound = await creator.api('/api/account', { method: 'POST', body: { action: 'bindCode', address, password: creator.password } })
  await creator.api('/api/account', { method: 'POST', body: { action: 'bind', address, password: creator.password, code: bound.json.demoCode } })

  const catalog = await creator.api('/api/boards?catalog=1&limit=24')
  const ready = catalog.json.items.find(item => item.exportable)
  assert.ok(ready)
  let gone = (await creator.api('/api/boards', { method: 'POST', body: { action: 'create', title: '将随账号删除' } })).json
  let kept = (await other.api('/api/boards', { method: 'POST', body: { action: 'create', title: '必须保留' } })).json
  for (const [user, initialBoard] of [[creator, gone], [other, kept]]) {
    let board = initialBoard
    board = (await user.api('/api/boards', { method: 'POST', body: { action: 'sectionAdd', board: board.id, revision: board.revision, title: '分区' } })).json
    board = (await user.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: ready.id, sectionId: board.sections[0].id } })).json
    board = (await user.api('/api/boards', { method: 'POST', body: { action: 'share', id: board.id, revision: board.revision } })).json
    if (user === creator) gone = board
    else kept = board
  }
  const goneToken = gone.sharePath.split('board=')[1]
  const guest = f.client()
  await guest('/api/board?share=' + goneToken)
  const closure = await creator.api('/api/account')
  assert.equal(closure.json.closure.canClose, true, JSON.stringify(closure.json.closure.blockers))
  const code = await creator.api('/api/account', { method: 'POST', body: { action: 'closeCode', password: creator.password } })
  const scheduled = await creator.api('/api/account', { method: 'POST', body: { action: 'close', password: creator.password, code: code.json.demoCode, confirm: creator.name, understood: true } })
  assert.equal(scheduled.json.signedOut, true)
  await guest('/api/board?share=' + goneToken, { expect: 404 })

  const { DatabaseSync } = await import('node:sqlite')
  const ops = new DatabaseSync(f.opsFile)
  try { ops.prepare('UPDATE deletion_requests SET due=0 WHERE owner=?').run(creator.id) } finally { ops.close() }
  await guest('/api/policy')
  const main = new DatabaseSync(f.database)
  try {
    assert.equal(main.prepare('SELECT count(*) n FROM accounts WHERE id=?').get(creator.id).n, 0)
    assert.equal(main.prepare('SELECT count(*) n FROM accounts WHERE id=?').get(other.id).n, 1)
  } finally { main.close() }
  const after = new DatabaseSync(f.opsFile)
  try {
    assert.equal(after.prepare('SELECT count(*) n FROM project_boards WHERE owner=?').get(creator.id).n, 0)
    assert.equal(after.prepare('SELECT count(*) n FROM project_boards WHERE owner=?').get(other.id).n, 1)
    assert.equal(after.prepare('SELECT count(*) n FROM project_board_items WHERE board=?').get(gone.id).n, 0)
    assert.equal(after.prepare('SELECT count(*) n FROM project_board_sections WHERE board=?').get(gone.id).n, 0)
    assert.equal(after.prepare('SELECT count(*) n FROM project_board_items WHERE board=?').get(kept.id).n, 1)
  } finally { after.close() }
})

test('所有者删除项目板会清理分区、条目和公开链接', async t => {
  const f = await fixture(t)
  const owner = await f.register('删除验收者')
  const catalog = await owner.api('/api/boards?catalog=1&limit=24')
  const resource = catalog.json.items.find(item => item.exportable)
  assert.ok(resource)

  let board = (await owner.api('/api/boards', { method: 'POST', body: { action: 'create', title: '待删除项目板' } })).json
  board = (await owner.api('/api/boards', { method: 'POST', body: { action: 'sectionAdd', board: board.id, revision: board.revision, title: '临时分区' } })).json
  board = (await owner.api('/api/boards', { method: 'POST', body: { action: 'itemAdd', board: board.id, revision: board.revision, resource: resource.id, sectionId: board.sections[0].id } })).json
  board = (await owner.api('/api/boards', { method: 'POST', body: { action: 'share', id: board.id, revision: board.revision } })).json
  const token = board.sharePath.split('board=')[1]
  const guest = f.client()
  await guest('/api/board?share=' + token)

  const deleted = await owner.api('/api/boards', { method: 'POST', body: { action: 'delete', id: board.id, revision: board.revision } })
  assert.equal(deleted.json.ok, true)
  assert.deepEqual((await owner.api('/api/boards')).json.boards, [])
  await guest('/api/board?share=' + token, { expect: 404 })

  const { DatabaseSync } = await import('node:sqlite')
  const ops = new DatabaseSync(f.opsFile)
  try {
    assert.equal(ops.prepare('SELECT count(*) n FROM project_boards WHERE id=?').get(board.id).n, 0)
    assert.equal(ops.prepare('SELECT count(*) n FROM project_board_items WHERE board=?').get(board.id).n, 0)
    assert.equal(ops.prepare('SELECT count(*) n FROM project_board_sections WHERE board=?').get(board.id).n, 0)
  } finally { ops.close() }
})

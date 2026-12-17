import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { rm } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { mkdtemp } from 'node:fs/promises'
import { after } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { termsVersion } from '../src/community-store.mjs'
import { openLibrary } from '../src/snapshot-store.mjs'
import { openMotion } from '../src/motion-store.mjs'
import { openOperations } from '../src/operations.mjs'

// Keep media writes inside this test process, never the repository data dir.
const assetRoot = await mkdtemp(join(tmpdir(), 'swan-ai-matrix-assets-'))
process.env.SWAN_ASSET_DIR = join(assetRoot, 'preview-assets')
delete process.env.SWAN_ASSET_BASE
delete process.env.SWAN_CSP_MODE
const { createSwanServer } = await import('../server.mjs')
after(async () => {
  await rm(assetRoot, { recursive: true, force: true, maxRetries: 5 })
})

// All identifiers, titles and source text below are synthetic placeholders.
// The matrix maps each limitation to its owner:
// - publicSources/webSources: 21st and MotionSites presence on web vs AI.
// - work grant (published edition + ai + free + original/remix): creator AI.
// - source licence (work.license, reference excluded): separate source limit.
// - ops.hidden/admin resources: full takedown shared by web and AI.
export const synthetic = Object.freeze({
  publicOrigin: 'https://swan-ai-matrix.example.test',
  builtin: { id: 'button', title: '按钮', query: '玻璃按钮', file: 'docs/button.md' },
  component: {
    id: '21st-' + '1'.repeat(20),
    title: 'Synthetic swanmatrix21stalpha record',
    query: 'swanmatrix21stalpha',
    file: 'Sample.tsx',
    content: 'export default "SYNTHETIC_21ST_SOURCE_MATRIX_4f1a"',
  },
  motion: {
    id: 'ms-' + '2'.repeat(20),
    title: 'Synthetic swanmatrixmotionalpha site',
    query: 'swanmatrixmotionalpha',
    file: 'index.html',
    content: '<main>SYNTHETIC_MOTION_HTML_MATRIX_7c2b</main>',
    prompt: 'SYNTHETIC_MOTION_PROMPT_MATRIX_9d3e',
  },
  work: {
    token: 'swanmatrixcreatoralpha',
    title: 'Synthetic swanmatrixcreatoralpha work',
    canary: 'SYNTHETIC_CREATOR_SOURCE_MATRIX_5a8c',
    file: 'index.html',
  },
  reference: {
    token: 'swanmatrixreferencealpha',
    title: 'Synthetic swanmatrixreferencealpha work',
    canary: 'SYNTHETIC_REFERENCE_SOURCE_MATRIX_2b7d',
    file: 'index.html',
  },
})

export function workInput(spec, overrides = {}) {
  return {
    title: spec.title,
    credit: 'Synthetic Matrix Maker',
    description: 'Synthetic work for the publication visibility matrix.',
    kind: 'component',
    origin: 'original',
    category: 'buttons',
    tags: 'matrix synthetic',
    format: 'html',
    license: 'MIT',
    ai: false,
    rights: true,
    code: `<main>${spec.canary}</main>`,
    ...overrides,
  }
}

function seedImported(libraryFile, motionFile) {
  openLibrary(libraryFile).close()
  openMotion(motionFile).close()
  const library = new DatabaseSync(libraryFile)
  try {
    library.prepare('INSERT INTO components VALUES (?,?,?,?,?,1)').run(
      synthetic.component.id,
      JSON.stringify({
        id: synthetic.component.id, title: synthetic.component.title,
        author: 'Synthetic 21st Author', category: 'buttons', tags: ['synthetic'],
        count: 1, image: false,
      }),
      JSON.stringify({
        url: 'https://example.invalid/21st', description: 'Synthetic 21st description',
        license: 'MIT', dependencies: [],
        files: [{ path: synthetic.component.file, content: synthetic.component.content }],
        originalCategory: 'buttons', sourceId: 'synthetic-21st',
      }),
      null, null,
    )
  } finally { library.close() }
  const motion = new DatabaseSync(motionFile)
  try {
    motion.prepare('INSERT INTO motion VALUES (?,?,?,?,1)').run(
      synthetic.motion.id,
      JSON.stringify({
        id: synthetic.motion.id, title: synthetic.motion.title, category: 'Portfolio',
        tags: ['synthetic'], type: 'website', image: '', html: true,
        slug: 'synthetic-motion',
      }),
      synthetic.motion.prompt, 'https://example.invalid/motion',
    )
    motion.prepare('INSERT INTO motion_html VALUES (?,?)').run(synthetic.motion.id, synthetic.motion.content)
  } finally { motion.close() }
}

export async function startMatrixFixture(t, {
  publicOrigin = '', webSources = '', publicSources = '', imported = false,
} = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'swan-ai-matrix-'))
  const files = {
    database: join(folder, 'accounts.db'), opsFile: join(folder, 'ops.db'),
    libraryFile: join(folder, 'library.db'), motionFile: join(folder, 'motion.db'),
    site: join(folder, 'site'), dist: join(folder, 'dist'),
  }
  if (imported) seedImported(files.libraryFile, files.motionFile)
  else {
    openLibrary(files.libraryFile).close()
    openMotion(files.motionFile).close()
  }

  const local = !publicOrigin
  let server, port, host, origin
  async function start() {
    server = createSwanServer({
      ...files, publicOrigin, cookieName: 'swan_matrix_test', demo: false, autoSources: false,
      webSources, publicSources,
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    port = server.address().port
    host = local ? `127.0.0.1:${port}` : new URL(publicOrigin).host
    origin = local ? `http://${host}` : publicOrigin
  }
  async function stop() {
    if (!server?.listening) return
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections?.()
    await closed
  }
  t.after(async () => {
    await stop()
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  await start()

  async function raw(path, { method = 'GET', data, headers = {}, status } = {}) {
    const payload = data === undefined ? undefined : Buffer.from(JSON.stringify(data))
    const h = { host, origin, ...headers }
    if (payload) {
      if (!h['content-type']) h['content-type'] = 'application/json'
      if (h['content-length'] === undefined) h['content-length'] = payload.length
    }
    const response = await new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port, path, method, headers: h }, async res => {
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        const text = Buffer.concat(chunks).toString('utf8')
        resolve({ status: res.statusCode, headers: res.headers, text })
      })
      req.on('error', reject)
      req.end(payload)
    })
    let body = response.text
    if ((response.headers['content-type'] || '').startsWith('application/json')) {
      try { body = JSON.parse(response.text) } catch { /* keep text */ }
    }
    if (status !== undefined) {
      if (Array.isArray(status)) assert.ok(status.includes(response.status), `${method} ${path}: ${response.status}`)
      else assert.equal(response.status, status, `${method} ${path}: ${response.status} ${response.text.slice(0, 200)}`)
    }
    return { ...response, body }
  }

  function session() {
    let cookie = '', account = ''
    async function call(path, { method, data, status, headers = {} } = {}) {
      const verb = method || (data === undefined ? 'GET' :
        path.startsWith('/api/admin/') || path === '/api/state' || path === '/api/desk' ? 'PATCH' : 'POST')
      const h = { ...headers }
      if (cookie) h.cookie = cookie
      if (account) h['x-swan-account'] = account
      const res = await raw(path, { method: verb, data, status, headers: h })
      if (res.headers['set-cookie']?.[0]) cookie = res.headers['set-cookie'][0].split(';')[0]
      if (res.body?.user?.id) account = res.body.user.id
      else if (path === '/api/logout' && res.body?.user === null) account = ''
      return res
    }
    return call
  }

  async function register(name) {
    const call = session()
    const auth = { name, password: randomUUID(), consent: termsVersion }
    const res = await call('/api/register', { data: auth, status: 200 })
    assert.equal(typeof res.body.user?.id, 'string')
    return { call, auth, id: res.body.user.id }
  }

  const admin = await register('矩阵运营账号')
  const creator = await register('矩阵作者账号')
  const database = new DatabaseSync(files.database)
  try {
    openOperations({ db: database, file: files.opsFile }).bootstrap(admin.id)
  } finally { database.close() }
  await admin.call('/api/login', { data: admin.auth, status: 200 })

  async function publish(actor, work) {
    const post = await actor('/api/studio', { data: { action: 'submit', work }, status: 200 })
    await admin.call('/api/admin/review', {
      data: { action: 'approve', id: post.body.id, version: post.body.version }, status: 200,
    })
    return post.body.id
  }

  async function update(actor, id, work) {
    const current = await actor('/api/studio?item=' + encodeURIComponent(id), { status: 200 })
    const post = await actor('/api/studio', {
      data: { action: 'submit', id, version: current.body.version, work }, status: 200,
    })
    await admin.call('/api/admin/review', {
      data: { action: 'approve', id: post.body.id, version: post.body.version }, status: 200,
    })
    return post.body.id
  }

  async function hide(id) {
    await admin.call('/api/admin/resources', { data: { ids: [id], published: false }, status: 200 })
  }
  async function restore(id) {
    await admin.call('/api/admin/resources', { data: { ids: [id], published: true }, status: 200 })
  }

  async function mcp(method, params = {}, id = 1) {
    const res = await raw('/mcp', {
      method: 'POST', data: { jsonrpc: '2.0', id, method, params }, status: 200,
    })
    return res.body
  }

  return {
    folder, local, raw, get: (path, opts) => raw(path, opts), mcp,
    admin: admin.call, creator: creator.call,
    publish, update, hide, restore,
    counts: async () => (await raw('/api/ai/overview', { status: 200 })).body.counts,
  }
}

function assertNoRestricted(text, forbidden, label) {
  for (const value of forbidden) {
    if (!value) continue
    assert.equal(String(text).includes(value), false, `${label} must not contain restricted content`)
  }
}

// Checks the same record through HTTP list/search/detail/download and MCP
// search/get in one probe, including pagination totals and absent content.
// Sources with many built-ins pass unique:false, so search presence is checked
// without assuming a short query matches only this record.
export async function assertAiRecord(f, {
  source, id, query, expected, count, title, file, content, license, untrusted, forbid = [], unique = true,
}) {
  const restricted = [title, ...forbid]
  const overview = await f.get('/api/ai/overview', { status: 200 })
  assert.equal(overview.body.counts[source], count, `${source} overview count`)

  const list = await f.get('/api/ai/search?' + new URLSearchParams({ source, limit: 30, offset: 0 }), { status: 200 })
  assert.equal(list.body.total, count, `${source} list total`)
  assert.ok(list.body.items.length <= 30)
  assertNoRestricted(JSON.stringify(list.body), forbid, 'search list')
  let listed = list.body.items.some(item => item.id === id)
  for (let offset = list.body.items.length; !listed && offset > 0 && offset < list.body.total && offset < 300;) {
    const page = await f.get('/api/ai/search?' + new URLSearchParams({ source, limit: 30, offset }), { status: 200 })
    assert.equal(page.body.total, count, `${source} list page total`)
    assert.ok(page.body.items.length <= 30)
    assertNoRestricted(JSON.stringify(page.body), forbid, 'search list page')
    listed = page.body.items.some(item => item.id === id)
    if (!page.body.items.length) break
    offset += page.body.items.length
  }
  assert.equal(listed, expected, `${source} list id`)

  const args = { q: query, source, limit: unique ? 1 : 30, offset: 0 }
  const search = await f.get('/api/ai/search?' + new URLSearchParams(args), { status: 200 })
  if (unique) {
    assert.equal(search.body.total, expected ? 1 : 0, `${query} search total`)
    assert.equal(search.body.items.length, expected ? 1 : 0)
  } else {
    assert.equal(search.body.items.some(item => item.id === id), expected, `${query} search id`)
    assertNoRestricted(JSON.stringify(search.body), forbid, 'search token')
    const end = await f.get('/api/ai/search?' + new URLSearchParams({ ...args, offset: search.body.total }), { status: 200 })
    assert.equal(end.body.total, search.body.total)
    assert.deepEqual(end.body.items, [])
  }
  const hit = search.body.items.find(item => item.id === id)
  if (expected) {
    assert.ok(hit)
    assert.equal(hit.id, id)
    assert.equal(hit.source, source)
    assert.equal(hit.title, title)
    assert.deepEqual(Object.keys(hit).sort(), ['description', 'id', 'path', 'preview', 'source', 'title'])
    assert.ok(hit.preview.endsWith(hit.path))
    if (content !== undefined) assert.equal(JSON.stringify(hit).includes(content), false, 'search summary must not include source')
    if (unique) {
      const next = await f.get('/api/ai/search?' + new URLSearchParams({ ...args, offset: 1 }), { status: 200 })
      assert.equal(next.body.total, 1)
      assert.deepEqual(next.body.items, [])
      const mcpNext = await f.mcp('tools/call', { name: 'swan_search', arguments: { ...args, offset: 1 } })
      assert.deepEqual(mcpNext.result.structuredContent, next.body)
    }
  } else {
    assertNoRestricted(JSON.stringify(search.body), unique ? restricted : forbid, 'search token')
  }
  const mcpSearch = await f.mcp('tools/call', { name: 'swan_search', arguments: args })
  assert.equal(mcpSearch.result.isError, false)
  assert.deepEqual(mcpSearch.result.structuredContent, search.body)
  if (!expected) assertNoRestricted(JSON.stringify(mcpSearch), unique ? restricted : forbid, 'mcp search')

  const itemArgs = { id, file, locale: 'zh' }
  const item = await f.get('/api/ai/item?' + new URLSearchParams(itemArgs), { status: expected ? 200 : 404 })
  if (expected) {
    assert.equal(item.body.id, id)
    assert.equal(item.body.source, source)
    assert.equal(item.body.title, title)
    assert.equal(item.body.file, file)
    assert.ok(item.body.files.includes(file))
    assert.equal(typeof item.body.content, 'string')
    assert.ok(item.body.content.length > 0)
    if (content !== undefined) assert.equal(item.body.content, content)
    assert.equal(item.body.offset, 0)
    assert.equal(item.body.total, item.body.content.length)
    if (license !== undefined) assert.equal(item.body.license, license)
    if (untrusted !== undefined) assert.equal(item.body.untrustedContent, untrusted)
    assert.equal(JSON.stringify(search.body).includes(item.body.content), false, 'search summary must not include content')
  } else {
    assertNoRestricted(item.text, restricted, 'item detail')
  }

  const download = await f.get('/api/ai/file?' + new URLSearchParams(itemArgs), { status: expected ? 200 : 404 })
  if (expected) {
    assert.equal(download.headers['content-type'], 'text/plain; charset=utf-8')
    assert.match(download.headers['content-disposition'], /^attachment; filename="/)
    assert.equal(download.headers['x-content-type-options'], 'nosniff')
    assert.equal(download.headers['cache-control'], 'private, no-store')
    assert.equal(download.text, item.body.content)
  } else {
    assertNoRestricted(download.text, restricted, 'file download')
  }

  const mcpGet = await f.mcp('tools/call', { name: 'swan_get', arguments: itemArgs })
  if (expected) {
    assert.equal(mcpGet.result.isError, false)
    assert.deepEqual(mcpGet.result.structuredContent, item.body)
    assert.deepEqual(JSON.parse(mcpGet.result.content[0].text), item.body)
  } else {
    assert.equal(mcpGet.result.isError, true)
    assertNoRestricted(JSON.stringify(mcpGet), restricted, 'mcp get')
  }
  return { title: item.body?.title, content: item.body?.content }
}

export async function assertWebWork(f, id, { visible, title, canary }) {
  const detail = await f.get('/api/community?item=' + encodeURIComponent(id), { status: visible ? 200 : 404 })
  if (visible) {
    assert.equal(detail.body.id, id)
    assert.equal(detail.body.title, title)
    assert.ok(detail.body.code.includes(canary), 'web detail exposes published work code')
  } else {
    assertNoRestricted(detail.text, [title, canary], 'web work detail')
  }
  const social = await f.get('/api/creator?id=' + encodeURIComponent('work:' + id), { status: visible ? 200 : 404 })
  if (visible) {
    assert.equal(social.body.work.id, id)
    assert.equal(social.body.work.title, title)
  } else {
    assertNoRestricted(social.text, [title, canary], 'web work social detail')
  }
}

export async function assertWebBuiltin(f, { visible }) {
  const gallery = await f.get('/api/gallery?group=glass', { status: 200 })
  assert.equal(gallery.body.items.some(item => item.id === synthetic.builtin.id), visible)
}

export async function assertWebImported(f, source, { visible }) {
  const record = source === '21st' ? synthetic.component : synthetic.motion
  if (source === '21st') {
    const list = await f.get('/api/21st', { status: 200 })
    assert.equal(list.body.some(item => item.id === record.id), visible)
    const detail = await f.get('/api/21st/' + record.id, { status: visible ? 200 : 404 })
    if (visible) {
      assert.equal(detail.body.title, record.title)
      assert.equal(detail.body.files.find(file => file.path === record.file)?.content, record.content)
    } else assertNoRestricted(detail.text, [record.title, record.content], '21st web detail')
  } else {
    const list = await f.get('/api/sites', { status: 200 })
    assert.equal(list.body.some(item => item.id === record.id), visible)
    const detail = await f.get('/api/sites/' + record.id, { status: visible ? 200 : 404 })
    if (visible) assert.equal(detail.body.title, record.title)
    else assertNoRestricted(detail.text, [record.title, record.content, record.prompt], 'motion web detail')
    const sourceFile = await f.get('/api/sites/' + record.id + '/source', { status: visible ? 200 : 404 })
    if (visible) assert.equal(sourceFile.text, record.content)
    else assertNoRestricted(sourceFile.text, [record.title, record.content, record.prompt], 'motion web source')
  }
}

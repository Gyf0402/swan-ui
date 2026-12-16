import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createSwanServer } from '../server.mjs'
import { openMotion, importMotion } from '../src/motion-store.mjs'

async function setup(t) {
  const parent = resolve(tmpdir())
  const dir = await mkdtemp(join(parent, 'motion-test-'))
  const zip = join(dir, '本地快照.zip')
  const db = join(dir, 'motion.db')
  const library = openMotion(db)
  t.after(async () => {
    library.close()
    assert.equal(dirname(resolve(dir)), parent)
    assert.match(basename(dir), /^motion-test-/)
    await rm(dir, { recursive: true, force: true, maxRetries: 4 })
  })
  function load(records) {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-S', '-X', 'utf8', '-c', `
import json,sys,zipfile
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as archive:
    for name,text in json.load(sys.stdin).items():
        archive.writestr('motionsites/' + name,text)
`, zip], { input: JSON.stringify(records), windowsHide: true })
    return importMotion(zip, db)
  }
  return { library, load, zip, db }
}

const md = (title, image = 'https://example.com/p.jpg') => [
  '# ' + title, '- **分类**：E-commerce', '- **类型**：website', '- **权限**：premium',
  '- **上游页面**：https://example.com/?prompt=sample', '- **预览图**：' + image,
  '', '## 提示词', '', '````text', 'fixture', '```', 'sample', '```', '````',
].join('\r\n')

test('MotionSites 只读入本地文本，列表不包含正文，更新保留标识并刷新缓存', async t => {
  const { library, load } = await setup(t)
  assert.equal(library.index(), '[]')
  const stats = await load({
    'prompts/foo.md': md('示例'),
    'html/foo.html': '<p>Sample</p>',
    'prompts/bar.md': md('Demo', 'http://example.com/preview'),
    'README.md': 'Sample data',
  })
  assert.equal(stats.imported, 2)
  assert.equal(stats.withHtml, 1)
  assert.equal(stats.previews, 1)
  assert.deepEqual(stats.categories, { 'E-commerce': 2 })
  const [a, b] = JSON.parse(library.index())
  assert.match(a.id, /^ms-[a-f0-9]{20}$/)
  assert.ok(Number.isSafeInteger(a.importedAt)&&a.importedAt>0&&a.importedAt<=Date.now())
  assert.deepEqual(a, { id:a.id, importedAt:a.importedAt, title:'示例', category:'E-commerce', type:'website',
    image:'https://example.com/p.jpg', html:true, slug:'foo' })
  assert.equal(b.image, '')
  assert.equal(library.get(a.id).prompt, 'fixture\n```\nsample\n```')
  assert.equal(library.get(a.id).url, 'https://example.com/?prompt=sample')
  assert.equal(library.html(a.id), '<p>Sample</p>')
  assert.equal(library.has(b.id), true)
  assert.equal(library.html(b.id), undefined)
  assert.equal(library.has(1), false)
  await load({ 'prompts/foo.md': md('更新') })
  const next = JSON.parse(library.index())
  assert.equal(next.length, 1)
  assert.equal(next[0].id, a.id)
  assert.equal(next[0].importedAt,a.importedAt)
  assert.equal(library.html(a.id), undefined)
  assert.equal(library.get(b.id), undefined)
  assert.deepEqual(library.names([a.id, b.id, 'sample']), { [a.id]: '更新', [b.id]: 'Demo' })
})

test('MotionSites 源码以纯文本提供，网页仅允许在本站隔离的 iframe 中预览', async t => {
  const { library, load, db } = await setup(t)
  const html = '<p>测试页面</p><script>document.title = "Preview"</script>'
  await load({
    'prompts/page.md': md('Page'), 'html/page.html': html,
    'prompts/text.md': md('Prompt only'),
  })
  const rows = JSON.parse(library.index())
  const page = rows.find(row => row.html)
  const prompt = rows.find(row => !row.html)
  t.mock.property(process, 'env', { ...process.env, SWAN_MOTION: db })
  const server = createSwanServer({ database: ':memory:', libraryFile: ':memory:', site: dirname(db) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const base = 'http://127.0.0.1:' + server.address().port + '/api/sites/'
    const preview = base + page.id + '/html'
    const headers = { 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Site': 'same-origin' }
    const source = await fetch(base + page.id + '/source')
    assert.equal(source.status, 200)
    assert.match(source.headers.get('content-type'), /^text\/plain/)
    assert.equal(source.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(await source.text(), html)
    assert.equal((await fetch(preview)).status, 403)
    assert.equal((await fetch(preview, { headers: { ...headers, Origin: 'https://example.com' } })).status, 403)
    assert.equal((await fetch(preview, { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
    assert.equal((await fetch(base + prompt.id + '/html', { headers })).status, 404)

    const response = await fetch(preview, { headers })
    assert.equal(response.status, 200)
    const prepared = await response.text()
    assert.match(prepared,/测试页面/)
    assert.match(prepared,/swan:fit/)
    assert.match(response.headers.get('content-type'), /^text\/html/)
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
    const rules = response.headers.get('content-security-policy').split(';').map(rule => rule.trim())
    for (const rule of ['sandbox allow-scripts', "frame-ancestors 'self'", "default-src 'none'",
      "base-uri 'none'", "form-action 'none'", "script-src 'unsafe-inline' 'wasm-unsafe-eval'"]) {
      assert.ok(rules.includes(rule), rule)
    }
  } finally {
    const closed = once(server, 'close')
    server.close()
    await closed
  }
})

test('MotionSites 未完成或不可读的快照不覆盖旧目录', async t => {
  const { library, load, db, zip } = await setup(t)
  await load({ 'prompts/first.md': md('First') })
  const previous = library.index()
  await assert.rejects(load({ 'prompts/bad.md': '### header' }), /未找到有效/)
  await assert.rejects(load({ 'README.md': 'fixture' }), /未发现/)
  await writeFile(zip + '.crswap', 'pending')
  await assert.rejects(importMotion(zip, db), /仍在下载/)
  assert.equal(library.index(), previous)
})

test('motion-store 的 has() 和 html() 仅放行 active=1 记录，names() 仍保留历史标题', async t => {
  const { db } = await setup(t)
  const { DatabaseSync } = await import('node:sqlite')
  const activeId = 'ms-' + 'a'.repeat(20)
  const retiredId = 'ms-' + 'b'.repeat(20)
  const raw = new DatabaseSync(db)
  try {
    const insert = raw.prepare('INSERT INTO motion (id, summary, prompt, url, active) VALUES (?,?,?,?,?)')
    const insertHtml = raw.prepare('INSERT INTO motion_html (id, html) VALUES (?,?)')
    insert.run(activeId, JSON.stringify({ id: activeId, title: '仍在架案例' }), '', 'https://example.invalid/a', 1)
    insertHtml.run(activeId, '<h1>Active</h1>')
    insert.run(retiredId, JSON.stringify({ id: retiredId, title: '已移除历史案例' }), '', 'https://example.invalid/b', 0)
    insertHtml.run(retiredId, '<h1>Retired</h1>')
  } finally {
    raw.close()
  }
  const store = openMotion(db)
  try {
    assert.equal(store.has(activeId), true)
    assert.equal(store.html(activeId), '<h1>Active</h1>')
    assert.equal(store.get(activeId)?.title, '仍在架案例')
    assert.equal(store.has(retiredId), false)
    assert.equal(store.html(retiredId), undefined)
    assert.equal(store.get(retiredId), undefined)
    assert.deepEqual(store.names([activeId, retiredId]), {
      [activeId]: '仍在架案例',
      [retiredId]: '已移除历史案例',
    })
  } finally {
    store.close()
  }
})

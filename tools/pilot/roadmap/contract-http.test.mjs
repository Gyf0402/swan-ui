import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import spec from '../../../packages/contracts/http/openapi.v1.json' with { type: 'json' }
import { categories } from '../../../liquid-glass/src/site/collection/classify.ts'
import { groups, pageSize } from '../../../liquid-glass/src/site/collection/grid.ts'

const { fromJSONSchema } = createRequire(new URL('../../../prototype/package.json', import.meta.url))('zod')
const resolve = entry => entry.$ref ? entry.$ref.split('/').slice(1).reduce((value, key) => value[key], spec) : entry
const roadmap = '/api/roadmap', health = '/api/health', gallery = '/api/gallery'

test('合成请求逐项核验 Node 响应和 OpenAPI 示例', async t => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'swan-http-'))
  const root = temp.path
  const file = join(root, 'tasks.json')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^SWAN_/i.test(key)))
  // The preview store resolves its directory when the server module loads.
  t.mock.property(process, 'env', { ...env, NODE_ENV: 'test', SWAN_ASSET_DIR: join(root, 'assets') })
  const { createSwanServer } = await import('../../../prototype/server.mjs')
  for (const folder of ['docs', 'r']) mkdirSync(join(root, folder))
  for (const asset of ['index.html', 'components.html', 'sites.html', 'inspiration.html', 'docs/ai.html',
    'admin.html', 'community.html', 'privacy.html', 'copyright.html', 'r/button.json',
    'llms.txt', 'sitemap.xml', 'robots.txt']) writeFileSync(join(root, asset), '{}')
  const db = ':memory:'
  const server = createSwanServer({
    database: db, opsFile: db, libraryFile: db, motionFile: db, autoSources: false,
    site: root, dist: root, roadmap: file, publicOrigin: '', publicSources: '', webSources: '',
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const covered = new Set()

  async function sample(path, method, status, params, headers) {
    const url = new URL(path, origin)
    url.search = new URLSearchParams(params)
    const req = request(url, { method, headers, signal: AbortSignal.timeout(5000) })
    req.end()
    const [res] = await once(req, 'response')
    const text = Buffer.concat(await res.toArray()).toString('utf8')
    const label = method + ' ' + path + ' ' + status
    assert.equal(res.statusCode, status, label)
    assert.equal(res.headers['content-type'], 'application/json; charset=utf-8', label)
    assert.equal(res.headers['cache-control'], 'no-store', label)
    if (method === 'HEAD') assert.equal(text, '', label)
    const item = spec.paths[path]
    const operation = item[method.toLowerCase()]
    if (!operation) {
      assert.equal(status, item['x-unsupported-method-status'], label)
      return
    }
    const response = resolve(operation.responses[status])
    covered.add(label)
    assert.equal(resolve(response.headers['Cache-Control']).schema.const, res.headers['cache-control'])
    if (method === 'HEAD') return assert.equal(response.content, undefined)
    const json = response.content['application/json']
    const schema = fromJSONSchema(resolve(json.schema))
    const body = JSON.parse(text)
    assert.ok(schema.safeParse(body).success, label)
    if (json.example) assert.ok(schema.safeParse(json.example).success, label + ' example')
    return body
  }

  try {
    await t.test('进展清单保留顺序和名称，只投影两个字段，区分读取和解析错误', async () => {
      const read = status => sample(roadmap, 'GET', status)
      assert.deepEqual(await read(503), { error: '请先运行 npm run build 生成页面' })
      const tasks = ['active', 'planned', 'done'].map((status, i) => ({ name: ' 任务 ' + i + ' ', status }))
      writeFileSync(file, '\uFEFF' + JSON.stringify(tasks.map(row => ({ ...row, ignored: true }))))
      assert.deepEqual(await read(200), tasks)
      for (const input of [[], {}, [{ name: ' ', status: 'done' }], [{ name: 'A', status: 'unknown' }]]) {
        writeFileSync(file, JSON.stringify(input))
        assert.deepEqual(await read(503), { error: '进展清单暂时不可用' })
      }
      writeFileSync(file, '[')
      t.mock.method(console, 'error', () => {}, { times: 1 })
      assert.deepEqual(await read(500), { error: '服务暂时不可用，请稍后重试' })
      await sample(roadmap, 'HEAD', 404)
    })

    await t.test('健康检查从缺失构建文件恢复，HEAD 与 GET 同状态且无正文', async () => {
      for (const ok of [false, true]) {
        if (ok) writeFileSync(join(root, 'dashboard.html'), 'ready')
        const status = ok ? 200 : 503
        assert.deepEqual(await sample(health, 'GET', status), { ok })
        await sample(health, 'HEAD', status)
      }
    })

    await t.test('图库分页、参数和来源检查，断言失败时不打印请求或条目', async () => {
      const parameters = spec.paths[gallery].get.parameters
      const values = name => parameters.find(param => param.name === name).schema.enum
      assert.deepEqual(values('category'), Object.keys(categories))
      assert.deepEqual(values('group'), groups)
      const browse = (params, status = 200, headers) => sample(gallery, 'GET', status, params, headers)
      const first = await browse()
      assert.equal(first.items.length, Math.min(pageSize, first.total))
      assert.equal(first.page, 1)
      assert.equal(first.total, first.sources.all)
      assert.equal(first.refreshIn, null)
      const last = await browse({ page: Number.MAX_SAFE_INTEGER, sort: 'latest' }, 200, { Origin: origin })
      assert.equal(last.page, Math.ceil(first.total / pageSize))
      const empty = await browse({ group: '21st', category: 'buttons', sort: 'popular', preview: 1, page: 2 })
      assert.equal(empty.page, 1)
      assert.equal(empty.items.length, 0)
      await browse([['page', ''], ['page', '0']], 200, { 'Sec-Fetch-Site': 'none' })
      for (const bad of [{ page: 0 }, { page: 1.5 }, { page: Number.MAX_SAFE_INTEGER + 1 },
        { group: 'invalid' }, { category: 'invalid' }, { sort: 'invalid' }]) await browse(bad, 400)
      await browse({}, 403, { Origin: 'https://example.invalid' })
      await browse({}, 403, { 'Sec-Fetch-Site': 'cross-site' })
      await sample(gallery, 'HEAD', 405)
    })

    for (const [path, item] of Object.entries(spec.paths)) {
      await sample(path, 'POST', path === roadmap ? 404 : 405)
      for (const verb of Object.keys(item).filter(key => !key.startsWith('x-'))) {
        const method = verb.toUpperCase()
        await sample(path, method, 403, undefined, { host: 'example.invalid' })
        for (const status of Object.keys(item[verb].responses)) {
          const label = method + ' ' + path + ' ' + status
          assert.ok(covered.has(label), label)
        }
      }
    }
  } finally {
    const closed = once(server, 'close')
    server.close()
    await closed
  }
})

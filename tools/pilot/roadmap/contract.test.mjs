import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkOpenAPI, contract } from './contract.mjs'
import { checkRoutes, routes } from './routes.mjs'
import spec from '../../../packages/contracts/http/openapi.v1.json' with { type: 'json' }

const saved = readFileSync(new URL('../../../packages/contracts/http/index.v1.json', import.meta.url))
const index = JSON.parse(saved)
const find = (data, path) => data.routes.find(row => row.path === path)
const run = (...args) => spawnSync(process.execPath, ['contract.mjs', ...args], {
  cwd: import.meta.dirname, windowsHide: true, timeout: 30000,
})

test('两次导出与已审基线逐字节一致，源行顺序不影响索引', () => {
  for (const mode of ['--print', '--print', '--check']) {
    const result = run(mode)
    assert.equal(result.status, 0, result.stderr.toString())
    if (mode === '--print') assert.ok(result.stdout.equals(saved))
  }
  assert.deepEqual(contract(routes.toReversed()), index)
  assert.deepEqual(index.counts, checkRoutes())
  assert.deepEqual(find(index, '/api/admin/users').permissions, { GET: 'members.read', PATCH: 'owner' })
  assert.deepEqual(find(index, '/api/admin/quality').actionPermissions, { note: 'quality.note' })
  assert.deepEqual(find(index, '/api/admin/business').actionPermissions, { settings: 'finance.settings' })
  assert.equal(find(index, '/mcp').auth, 'MCP')
})

test('删改基线会报告路径及具体差异，检查进程失败且保留输入', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'swan-index-'))
  const file = join(temp.path, 'review.json')
  for (const [path, mutate, message] of [
    ['/api/health', row => row.methods.pop(), /methods .*HEAD/],
    ['/api/gallery', row => delete row.auth, /auth .*同源/],
    ['/api/admin/users', row => delete row.permissions.PATCH, /permissions .*owner/],
    ['/api/admin/quality', row => delete row.actionPermissions.note, /actionPermissions .*quality.note/],
    ['/api/desk', row => row.actions.splice(row.actions.indexOf('save'), 1), /actions .*"save"/],
    ['/api/roadmap', row => row.statuses.pop(), /statuses .*503/],
    ['/api/register', row => { row.module = 'other' }, /module .*server/],
    ['/api/gallery', (row, copy) => copy.routes.splice(copy.routes.indexOf(row), 1), /新增路径.*[\s\S]*--update/],
  ]) {
    const copy = structuredClone(index)
    mutate(find(copy, path), copy)
    const input = JSON.stringify(copy, null, 2) + '\n'
    writeFileSync(file, input)
    const result = run('--check', file)
    assert.equal(result.status, 1)
    const stderr = result.stderr.toString()
    assert.ok(stderr.includes(path), stderr)
    assert.match(stderr, message)
    assert.equal(readFileSync(file, 'utf8'), input)
  }
})

test('清单自身漏掉动作或新增路径时，在总数变化之外指出具体变更', () => {
  const copy = structuredClone(routes)
  copy.find(row => row.path === '/api/desk').actions.pop()
  assert.throws(() => contract(copy, index), /\/api\/desk actions .*"file"/)
  const added = { ...routes[0], path: '/api/fixture' }
  assert.throws(() => contract([...routes, added], index), /新增路径 \/api\/fixture/)
})

test('OpenAPI 只允许审阅过的四个操作，校验授权、状态和 HEAD 空正文', () => {
  checkOpenAPI(spec, index)
  for (const mutate of [
    paths => { paths['/mcp'] = {} },
    paths => { paths['/api/gallery']['x-inventory-auth'] = '公开' },
    paths => { paths['/api/gallery'].post = {} },
    paths => delete paths['/api/roadmap'].get.responses[503],
    paths => { paths['/api/health'].head.responses[200].content = {} },
  ]) {
    const copy = structuredClone(spec)
    mutate(copy.paths)
    assert.throws(() => checkOpenAPI(copy, index))
  }
})

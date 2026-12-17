import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { check, checkCallers, checkIsolated, checkPages, checkSite, lookup, readDomains, reconcile } from './check.mjs'
import { routes, isolated, tasks, pages } from './inventory.mjs'

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8')
const index = JSON.parse(read('packages/contracts/http/index.v1.json'))
const at = (rows, path) => rows.find(row => row.path === path)
const candidates = () => structuredClone(routes)

test('the isolated site maps every method and background task without claiming forwarded writes', () => {
  const report = check()
  assert.equal(report.site.methods.length, report.counts.methods)
  assert.equal(Object.keys(report.site.tasks).length, tasks.length)
  assert.equal(report.site.tasks['verification delivery'], 'disabled')
  assert.equal(report.site.tasks['order expiry'], 'node')
  assert.equal(report.site.tasks['mock job expiry'], 'disabled')
  assert.deepEqual(report.site.checkTasks, { ...report.site.tasks, 'mock job expiry':'node' })
  assert.equal(report.site.tasks['signed restore'], 'offline')
  assert.equal(lookup(report, '/api/gallery').site[0].handler, 'go')
  assert.equal(lookup(report, '/api/popular').site[0].handler, 'go')
  assert.equal(report.site.methods.filter(row => row.handler === 'go').length, 3)
  for (const row of report.site.methods.filter(row => row.method !== 'GET')) assert.equal(row.handler, 'node')
  assert.throws(() => checkSite(report.routes, tasks.slice(1)), /site task/)
  assert.throws(() => checkSite(report.routes, tasks, file => read(file).replace('"/api/gallery":', '"/api/other":')), /site reads/)
  assert.throws(() => checkSite(report.routes, tasks, file => read(file).replace('read != nil', 'true')), /site methods/)
})

test('every Node contract entry belongs to one documented domain with references in both languages', () => {
  const report = check()
  assert.equal(report.routes.length, index.routes.length)
  assert.equal(report.counts.actions, index.counts.actions)
  assert.equal(report.counts.methods, index.routes.reduce((sum, row) => sum + row.methods.length, 0))
  assert.equal(at(report.routes, '/api/admin/quality').actionMethod, 'PATCH')
  assert.equal(at(report.routes, '/api/studio').actionMethod, 'POST')
  assert.equal(at(report.routes, '/mcp').actionMethod, null)
  assert.equal(at(report.routes, '/api/admin/business').actionPermissions.settings, 'finance.settings')
  assert.ok(report.domains.every(domain => domain.owner === 'Node'))
  assert.deepEqual(report.pages.map(group => group.methods), pages.map(() => ['GET', 'HEAD']))
  for (const id of ['pages', 'recovery', 'generation', 'account', 'metrics', 'preview']) {
    assert.ok(report.tasks.some(task => task.domain === id), id)
  }
})

test('a new contract route, a missing assignment or an obsolete assignment requires review', () => {
  const next = structuredClone(index)
  next.routes.push({ ...next.routes[0], path: '/api/new' })
  assert.throws(() => reconcile(next, routes), /Unassigned path \/api\/new/)
  assert.throws(() => reconcile(index, routes.slice(1)), /Unassigned path \/api\/roadmap/)
  assert.throws(() => reconcile(index, [...routes, { ...routes[0], path: '/api/old' }]), /Unknown path \/api\/old/)
  assert.throws(() => reconcile(index, [...routes, routes[0]]), /Duplicate path/)
  next.routes.push(next.routes[0])
  assert.throws(() => reconcile(next, routes), /Duplicate path/)
})

test('check verbs and actions per path, including additions, omissions, duplicates and swaps with equal totals', () => {
  for (const [path, key, change] of [
    ['/api/health', 'methods', values => values.pop()],
    ['/api/roadmap', 'methods', values => values.push('HEAD')],
    ['/mcp', 'methods', values => values.push('POST')],
    ['/api/admin/quality', 'actions', values => values.pop()],
    ['/api/register', 'actions', values => values.push('extra')],
    ['/api/studio', 'actions', values => values.push('save')],
    ['/api/boards', 'actions', values => { values[0] = 'recover' }],
  ]) {
    const copy = candidates()
    change(at(copy, path)[key])
    assert.throws(() => reconcile(index, copy), error => error.message.includes(path + ' ' + key))
  }
  const next = structuredClone(index)
  const me = at(next.routes, '/api/me')
  const login = at(next.routes, '/api/login')
  const original = me.methods
  me.methods = login.methods
  login.methods = original
  assert.throws(() => reconcile(next, routes), /\/api\/(login|me) methods/)
})

test('clients, MCP methods and Go registrations are checked independently', () => {
  const copy = candidates()
  at(copy, '/api/ai/file').callers = at(copy, '/api/ai/file').callers.filter(call => call.client !== 'cli')
  assert.throws(() => checkCallers(copy), /cli endpoints changed/)
  assert.throws(() => checkCallers(routes, file => read(file).replace("case 'tools/list'", "case 'tools/changed'")), /MCP methods/)
  assert.throws(() => checkCallers(routes, file => read(file).replace("tool('swan_get'", "tool('other'")), /MCP tools/)
  assert.throws(() => checkIsolated(isolated, routes, file => read(file).replace('g.GET("/pilot/catalog"', 'g.POST("/pilot/catalog"')),
    /registrations changed/)
  assert.throws(() => checkIsolated(isolated, [...routes, { path: '/readyz', methods: ['GET'] }]), /overlap/)
})

test('static route changes need attention even though they are outside the HTTP index', () => {
  const mutate = (file, before, after) => name => name === file ? read(name).replace(before, after) : read(name)
  assert.throws(() => checkPages(pages, mutate('liquid-glass/vite.config.ts', "'/sponsors'", "'/extra'")), /Localized pages/)
  assert.throws(() => checkPages(pages, mutate('prototype/server.mjs', "'/legacy.html'", "'/other.html'")), /Fixed pages/)
  assert.throws(() => checkPages(pages, mutate('liquid-glass/src/site/i18n.ts', "['zh',", "['fr',")), /locales/)
  const changed = structuredClone(pages)
  changed[0].methods.pop()
  assert.throws(() => checkPages(changed), /page methods/)
})

test('lookup uses Node templates and keeps pilot paths out of the public inventory', () => {
  const report = check()
  const { route, domain, domainTasks } = lookup(report, '/api/account')
  assert.equal(route.handler, 'prototype/src/member-life.mjs')
  assert.equal(domain.mode, 'RW+')
  assert.ok(domainTasks.some(task => task.name === 'pending deletion sweep'))
  assert.equal(lookup(report, '/api/roadmap').route.handler, 'prototype/server.mjs')
  for (const path of ['/readyz', '/livez', '/pilot/catalog', '/pilot/preview/:id']) {
    assert.throws(() => lookup(report, path), /exact Node HTTP/)
  }
})

test('a domain cannot disappear, lose its evidence link or acquire a second owner silently', () => {
  const document = read('docs/backend/migration-map.md')
  const ids = [...new Set([...routes, ...tasks].map(row => row.domain))]
  const removeAccount = document.split('\n').filter(line => !line.startsWith('| `account`')).join('\n')
  assert.throws(() => readDomains(removeAccount, ids, 'zh'), /domain coverage/)
  assert.throws(() => readDomains(document.replace('Node · R+', 'Node + Go · R+'), ids, 'zh'), /invalid domain/)
  assert.throws(() => readDomains(document.replace(/\[HTTP\]\([^)]+\)/, 'pending'), ids, 'zh'), /missing evidence/)
  assert.throws(() => readDomains(document.replace('id="evidence"', 'id="old"'), ids, 'zh'), /anchor/)
  assert.equal(readDomains(document + '\n| `future` | pending |', ids, 'zh').length, ids.length)
})

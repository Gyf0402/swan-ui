import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { requiredPermission } from '../../../prototype/src/ops-roles.mjs'
import { checkRoutes, routes } from './routes.mjs'

const directory = new URL('../../../packages/contracts/http/', import.meta.url)
const baseline = new URL('index.v1.json', directory)
const specification = new URL('openapi.v1.json', directory)
const encode = value => JSON.stringify(value, null, 2) + '\n'

// Only project inventory fields. Free-form notes and request data stay out of the index.
function project({ path, methods, auth, actions, module, status }) {
  const row = {
    path, methods: methods.toSorted(), auth, actions: actions.toSorted(), module,
    statuses: status.split(' ').map(Number).sort((a, b) => a - b),
  }
  if (path.startsWith('/api/admin/')) {
    row.permissions = Object.fromEntries(row.methods.map(method => [method, requiredPermission(method, path, {})]))
    const overrides = row.actions.map(action => [action, requiredPermission('PATCH', path, { action })])
      .filter(([, permission]) => permission !== row.permissions.PATCH)
    if (overrides.length) row.actionPermissions = Object.fromEntries(overrides)
  }
  return row
}

// Compare by path before checking dispatch, so a missing verb or action is named
// even when the inventory itself no longer matches the server.
function compare(saved, current) {
  const previous = new Map(saved.map(row => [row.path, row]))
  const changes = []
  for (const row of current) {
    const before = previous.get(row.path)
    if (!before) changes.push('新增路径 ' + row.path)
    else {
      for (const key of new Set([...Object.keys(before), ...Object.keys(row)])) {
        if (!isDeepStrictEqual(before[key], row[key])) {
          changes.push(row.path + ' ' + key + ' ' + JSON.stringify(before[key]) + ' → ' + JSON.stringify(row[key]))
        }
      }
    }
    previous.delete(row.path)
  }
  for (const path of previous.keys()) changes.push('移除路径 ' + path)
  if (changes.length) throw Error(changes.join('\n') + '\n请核对分发与清单，审阅后显式运行 --update。')
}

export function contract(rows = routes, saved) {
  const published = rows.map(project).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  if (saved) compare(saved.routes, published)
  return { version: 1, counts: checkRoutes(rows), routes: published }
}

// The reviewed OpenAPI subset is intentionally smaller than the inventory.
export function checkOpenAPI(spec, index) {
  assert.match(spec.openapi, /^3\.1\.\d+$/)
  assert.equal(spec.info.version, '1.0.0')
  assert.deepEqual(Object.keys(spec.paths).sort(), ['/api/gallery', '/api/health', '/api/roadmap'])
  for (const [path, item] of Object.entries(spec.paths)) {
    const row = index.routes.find(route => route.path === path)
    const verbs = Object.keys(item).filter(key => !key.startsWith('x-')).sort()
    assert.deepEqual(verbs, row.methods.map(method => method.toLowerCase()), path + ' methods')
    assert.equal(item['x-inventory-auth'], row.auth, path + ' auth')
    for (const verb of verbs) {
      const operation = item[verb]
      assert.deepEqual(operation.security, [], path + ' security')
      // A non-GET roadmap request falls through to 404. It is not a GET response.
      const expected = row.statuses.filter(code => code !== item['x-unsupported-method-status'])
      assert.deepEqual(Object.keys(operation.responses).map(Number), [...expected, 403].sort(), path + ' responses')
      if (verb === 'head') {
        for (const response of Object.values(operation.responses)) {
          assert.ok(!('content' in response), path + ' HEAD 不应有正文')
        }
      }
    }
  }
}

if (import.meta.main) {
  try {
    const [mode = '--check', file, ...extra] = process.argv.slice(2)
    if (extra.length || (file && mode !== '--check') || !['--check', '--print', '--update'].includes(mode)) {
      throw Error('Usage: node contract.mjs [--check [index.json] | --print | --update]')
    }
    const saved = mode === '--check' ? readFileSync(file ?? baseline, 'utf8') : undefined
    const index = contract(routes, saved === undefined ? undefined : JSON.parse(saved))
    if (mode === '--print') process.stdout.write(encode(index))
    else {
      checkOpenAPI(JSON.parse(readFileSync(specification, 'utf8')), index)
      if (mode === '--update') writeFileSync(baseline, encode(index))
      else if (saved !== encode(index)) throw Error('索引版本、统计、顺序或格式与生成结果不一致，请审阅后运行 --update。')
      console.log('HTTP v' + index.version, index.counts)
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

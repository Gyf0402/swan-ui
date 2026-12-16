// docs/pilot/53.md is the inventory. Compare it to the actual dispatchers without
// starting a server, opening a database or importing any application entry point.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { requiredPermission } from '../../../prototype/src/ops-roles.mjs'

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8')
const document = read('docs/pilot/53.md')
export const routes = document.split(/\r?\n/).filter(line => line.startsWith('| /')).map(line => {
  const cells = line.split('|').slice(1, -1).map(cell => cell.trim())
  assert.ok(cells.length === 7 && cells.every(Boolean), line)
  const [path, methods, auth, status, module, actions, notes] = cells
  return { path, methods: methods.split(' '), auth, status, module,
    actions: actions === '—' ? [] : actions.split(' '), notes }
})

const strings = text => Array.from(text.matchAll(/['"]([^'"]+)['"]/g), m => m[1])
const same = (actual, expected, label) => assert.deepEqual([...actual].sort(), [...expected].sort(), label)
const source = name => read(name === 'server' ? 'prototype/server.mjs' : 'prototype/src/' + name + '.mjs')

// Expand the literal alternatives used by the server's .exec(path) handlers.
// Unknown regex shapes must be reviewed instead of silently dropping a route.
function expand(pattern) {
  const template = pattern.replace(/^\^|\$$/g, '').replaceAll('\\/', '/').replaceAll('\\.', '.')
    .replace(/\((?:sw-|ms-|21st-)?\[a-f(?:0-9|\\d)\]\{20\}\)/g, ':id')
    .replace('([a-f0-9]{24})', ':tag').replace('(zh|en|ko|ja|tr)', ':lang')
  function alternatives(path) {
    const group = /\((?:\?:)?([^()]+)\)(\?)?/.exec(path)
    if (!group) {
      assert.match(path, /^\/api\/[\w./:-]+$/, '未识别的路由正则 ' + pattern)
      return [path]
    }
    const options = group[1].split('|')
    if (group[2]) options.push('')
    return options.flatMap(value => alternatives(path.replace(group[0], value)))
  }
  return new Set(alternatives(template))
}

function nodeMethods() {
  const server = source('server'), platform = source('platform'), ai = source('ai-api')
  const ops = source('operations')
  const table = server.match(/const methods\s*=\s*new Map\(\[([\s\S]*?)\n\]\)/)[1]
  const result = new Map()
  const add = (path, methods) => {
    assert.ok(!result.has(path), '重复分发 ' + path)
    result.set(path, methods.split(' '))
  }
  for (const [, path, methods] of table.matchAll(/\[\s*['"](\/api\/[^'"]+)['"]\s*,\s*['"]([A-Z ]+)['"]\s*\]/g)) {
    add(path, methods)
  }
  const members = strings(platform.match(/memberPaths\s*=\s*(\[[^\]]+\])/)[1])
  const staff = strings(platform.match(/staffPaths\s*=\s*(\[[^\]]+\])/)[1])
  const [, special, read, write] = table.match(/path\s*===\s*'([^']+)'\s*\?\s*'([^']+)'\s*:\s*'([^']+)'/)
  for (const name of members) add('/api/' + name, '/api/' + name === special ? read : write)
  const admin = '/api/admin/'
  assert.match(server, /req.method\s*===\s*'GET'\s*\|\|\s*req.method\s*===\s*'PATCH'/)
  assert.match(source('operations-center'), /check\(!body,[^\n]+405\)/)
  for (const name of staff) add(admin + name, name === 'today' ? 'GET' : 'GET PATCH')
  const lists = Array.from(ops.matchAll(/(\[[^\]\n]+\])\.includes\(name\)/g), m => strings(m[1]))
  const all = lists.find(names => names.includes('overview'))
  const mutations = strings(ops.match(/method\s*===\s*'PATCH'\s*&&\s*(\[[^\]]+\])\.includes\(name\)/)[1])
  for (const name of all) add(admin + name, mutations.includes(name) ? 'GET PATCH' : 'GET')
  assert.match(server, /check\(!data,[^\n]+405\)/)
  add(admin + 'engagement', 'GET')
  add(admin + 'review', 'GET PATCH')

  // Non-table branches have their own method checks.
  const verbs = block => [...new Set(Array.from(block.matchAll(/req.method\s*===\s*'([A-Z]+)'/g), m => m[1]))].join(' ')
  const firstCheck = text => verbs(text.match(/check\(([^,\n]*req.method[^,\n]*),/)[1])
  for (const path of ['publication', 'health', 'upstream/liquid-glass']) {
    const block = server.split("if (path === '/api/" + path + "')")[1]
    add('/api/' + path, firstCheck(block))
  }
  add('/api/roadmap', verbs(server.match(/if \(path === '\/api\/roadmap'[^\n]*/)[0]))
  const measurement = server.match(/const measurement\s*=\s*([^\n]+)/)[1]
  for (const path of strings(measurement)) add(path, firstCheck(server.split('if (measurement)')[1]))
  const libraryVerbs = firstCheck(server.split("limits.consume('previews'")[1])
  for (const path of ['/api/21st', '/api/21st/visual', '/api/21st/tiles', '/api/sites']) {
    assert.ok(server.includes("path === '" + path + "'") || server.includes("path==='" + path + "'"), path)
    add(path, libraryVerbs)
  }
  for (const match of server.matchAll(/\/(\^\\\/api\\\/[^\n]+?)\/\.exec\(path\)/g)) {
    for (const path of expand(match[1])) {
      const library = /^\/api\/(21st|sites)\//.test(path)
      add(path, library ? libraryVerbs : firstCheck(server.slice(match.index)))
    }
  }
  for (const path of new Set(ai.match(/\/api\/ai\/[\w-]+/g))) {
    add(path, path.endsWith('/access') ? firstCheck(ai) : firstCheck(ai.split('return serveMcp')[1]))
  }
  add('/mcp', source('ai-mcp').match(/if \(req.method !== '([A-Z]+)'/)[1])
  const assets = source('preview-assets')
  const assetVerbs = Array.from(assets.matchAll(/(\[[A-Z', ]+\])\.includes\(req.method\)/g),
    m => strings(m[1]).sort().join(' '))
  assert.match(assets, /\\\/preview-assets\\\/hdri/)
  assert.match(assets, /namePattern\.exec\(path\.slice\('\/preview-assets\//)
  add('/preview-assets/hdri/:name.hdr', assetVerbs[0])
  add('/preview-assets/:key.:format', assetVerbs[1])

  // Detect newly introduced literal branches outside known dispatch tables.
  for (const file of [server, platform, ai]) {
    for (const [, path] of file.matchAll(/['"](\/(?:api\/[\w/-]*[\w-]|mcp))['"]/g)) {
      assert.ok(result.has(path), '缺少路径或方法提取规则 ' + path)
    }
  }
  for (const path of result.keys()) {
    if (path.includes(':')) continue
    assert.ok([server, platform, ai, ops].some(file => file.includes("'" + path + "'") ||
      (path.startsWith(admin) && file.includes("'" + path.slice(admin.length) + "'"))), path)
  }
  return result
}

// Modules shared by multiple routes dispatch on action in different functions.
const functions = {
  '/api/studio/preview': 'compile', '/api/admin/roles': 'save',
  '/api/reset': 'reset', '/api/account': 'handle', '/api/admin/delivery': 'configure',
  '/api/desk': 'editDesk', '/api/studio': 'save', '/api/admin/review': 'decide',
  '/api/network': 'update', '/api/admin/badges': 'badges', '/api/inbox': 'messages',
  '/api/rights': 'submit', '/api/admin/cases': 'review', '/api/market': 'handle',
  '/api/admin/business': 'admin', '/api/admin/quality': 'parseAction',
}

function actionsFor(route, parse) {
  const actions = new Set()
  const selector = node => (node?.name ?? node?.property?.name) === 'action'
  const scope = functions[route.path]
  const staff = route.path.startsWith('/api/admin/')
  function walk(node, inside = !scope) {
    if (!node || !node.type) return
    if (node.type === 'FunctionDeclaration' && node.id?.name === scope) inside = true
    if (inside) {
      if (node.type === 'BinaryExpression' && selector(node.left) && node.right.type === 'StringLiteral') {
        actions.add(node.right.value)
      }
      if (node.type === 'CallExpression' && node.callee.property?.name === 'includes' &&
          selector(node.arguments[0]) && node.callee.object.type === 'ArrayExpression') {
        for (const item of node.callee.object.elements) actions.add(item.value)
      }
      if (node.type === 'SwitchStatement' && selector(node.discriminant)) {
        for (const branch of node.cases) if (branch.test) actions.add(branch.test.value)
      }
      if (node.type === 'MemberExpression' && selector(node.property) && node.object.type === 'ObjectExpression') {
        for (const item of node.object.properties) actions.add(item.key.name ?? item.key.value)
      }
      if (route.module === 'support' && node.type === 'IfStatement') {
        if (node.test.name === 'staff') return walk(staff ? node.consequent : node.alternate)
        if (staff && node.test.left?.operator === '!' && node.test.left.argument.name === 'staff') return
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) for (const item of value) walk(item, inside)
      else if (value?.type) walk(value, inside)
    }
  }
  walk(parse(source(route.module), { sourceType: 'module' }))
  return actions
}

export function checkRoutes(rows = routes) {
  const { parse } = createRequire(new URL('../../../prototype/package.json', import.meta.url))('@babel/parser')
  const dispatch = nodeMethods()
  same(rows.map(row => row.path), dispatch.keys(), '路径清单与实际分发不一致')
  for (const row of rows) {
    const { path, methods, auth, module, status, actions, notes } = row
    same(methods, dispatch.get(path), path + ' 方法')
    assert.match(status, /^2\d\d( \d{3})*$/, path + ' 状态')
    assert.match(module, /^[a-z0-9-]+$/)
    source(module)
    if (path.startsWith('/api/admin/')) {
      const permissions = methods.map(method => requiredPermission(method, path, {}))
      assert.equal(auth, [...new Set(permissions)].join(' / '), path + ' 后台权限')
      for (const action of actions) {
        const permission = requiredPermission('PATCH', path, { action })
        assert.ok(auth.includes(permission) || notes.includes(action + ' 改用 ' + permission), path + ' ' + action)
      }
    }
    if (methods.some(method => ['POST', 'PATCH'].includes(method)) && module !== 'server') {
      same(actions, actionsFor(row, parse), path + ' action')
    } else {
      assert.deepEqual(actions, [], path)
    }
  }
  const api = rows.filter(row => row.path.startsWith('/api/')).length
  return { api, other: rows.length - api, actions: rows.reduce((sum, row) => sum + row.actions.length, 0) }
}

if (import.meta.main) console.log(checkRoutes())

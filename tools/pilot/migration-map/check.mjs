import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import * as inventory from './inventory.mjs'

const root = new URL('../../../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')
const equalSet = (actual, expected, label) => assert.deepEqual(actual.toSorted(), expected.toSorted(), label)
function unique(values, label) {
  const seen = new Set()
  for (const value of values) {
    assert.ok(!seen.has(value), 'Duplicate ' + label + ' ' + value)
    seen.add(value)
  }
}

// The roadmap contract check separately compares the index with Node dispatch.
// A second, independent list here makes an intentional contract change require
// an explicit migration decision, including when an action moves between paths.
export function reconcile(index, rows) {
  assert.equal(index.version, 1, 'Unsupported HTTP contract version')
  for (const list of [index.routes, rows]) unique(list.map(row => row.path), 'path')
  const contracts = new Map(index.routes.map(row => [row.path, row]))
  const paths = new Set(rows.map(row => row.path))
  for (const path of contracts.keys()) assert.ok(paths.has(path), 'Unassigned path ' + path)
  const routes = rows.map(row => {
    const { path, methods, actions, domain, callers } = row
    assert.ok(contracts.has(path), 'Unknown path ' + path)
    assert.ok(domain && callers.length, 'Missing domain or caller for ' + path)
    const contract = contracts.get(path)
    for (const [key, list] of Object.entries({ methods, actions })) {
      unique(list, path + ' ' + key)
      equalSet(list, contract[key], path + ' ' + key + ' changed')
    }
    const writes = methods.filter(method => method === 'POST' || method === 'PATCH')
    if (actions.length) assert.equal(writes.length, 1, path + ' must specify an unambiguous action method')
    const handler = contract.module === 'server' ? 'prototype/server.mjs' : 'prototype/src/' + contract.module + '.mjs'
    return { ...contract, domain, handler, callers, actionMethod: actions.length ? writes[0] : null }
  })
  const api = routes.filter(row => row.path.startsWith('/api/')).length
  const actions = routes.reduce((n, row) => n + row.actions.length, 0)
  const methods = routes.reduce((n, row) => n + row.methods.length, 0)
  assert.deepEqual(index.counts, { api, other: routes.length - api, actions }, 'HTTP contract counts changed')
  return { routes, counts: { ...index.counts, methods } }
}

export function checkCallers(rows, source = read) {
  for (const { path, callers } of rows) {
    for (const { client, file, marker } of callers) {
      const content = source(file)
      const expected = marker ?? path.split(':')[0]
      assert.ok(client && expected && content.includes(expected), path + ' caller changed in ' + file)
      if (marker && path.includes(':')) assert.ok(content.includes(path.split(':')[0]), path + ' prefix changed in ' + file)
    }
  }
  // The extension reconstructs files with item offsets. The CLI downloads
  // attachments. Compare both ways to catch extensions of either API client.
  for (const client of ['cli', 'vscode']) {
    const calls = rows.filter(row => row.callers.some(item => item.client === client))
    const files = new Set(calls.flatMap(row => row.callers.filter(item => item.client === client).map(item => item.file)))
    assert.ok(files.size, 'Missing ' + client + ' calls')
    const paths = [...files].flatMap(file => [...source(file).matchAll(/['"](\/api\/ai\/[\w-]+)['"]/g)].map(m => m[1]))
    equalSet(calls.map(row => row.path), [...new Set(paths)], client + ' endpoints changed')
  }
  const mcp = source('prototype/src/ai-mcp.mjs')
  equalSet([...mcp.matchAll(/case '([^']+)'/g)].map(m => m[1]), inventory.mcp.methods, 'MCP methods changed')
  equalSet([...mcp.matchAll(/tool\('([^']+)'/g)].map(m => m[1]), inventory.mcp.tools, 'MCP tools changed')
}

// Review new literal pages in the build and fallback router independently
// of the HTTP contract. Slugs and generated files remain families.
export function checkPages(groups, source = read) {
  const families = groups.flatMap(row => row.families)
  unique(families, 'page family')
  const vite = source('liquid-glass/vite.config.ts')
  const catalog = source('liquid-glass/src/site/collection/catalog.ts')
  const router = source('prototype/server.mjs')
  const literals = text => [...text.matchAll(/['"](\/[\w./-]*)['"]/g)].map(m => m[1])
  const locales = source('liquid-glass/src/site/i18n.ts').match(/const LOCALES = \[([^\]]+)\]/)?.[1] ?? ''
  equalSet([...locales.matchAll(/['"](\w+)['"]/g)].map(m => m[1]), ['zh', 'en', 'ko', 'ja', 'tr'], 'Review locales')
  const paths = vite.match(/const paths = LOCALES\.flatMap\([\s\S]*?\]\.map\(/)?.[0] ?? ''
  const collection = catalog.match(/export const routes = \[[^\]]+\]/)?.[0] ?? ''
  const literalPages = [...literals(paths), ...literals(collection)].filter(path => path !== '/ai/')
  const localized = groups.find(row => row.name === 'prerender').families
  equalSet(localized.filter(path => !path.slice('/:locale?'.length).includes(':')),
    literalPages.map(path => '/:locale?' + (path === '/' ? '' : path)), 'Localized pages changed')
  for (const token of ['...routes', '...readerPages', '...PAGES']) assert.ok(paths.includes(token), 'Missing ' + token)
  const fallbacks = router.match(/const pages = new Map\(\[([\s\S]*?)\]\)/)?.[1] ?? ''
  const fixed = [...vite.matchAll(/\{\s*path:\s*['"](\/[^'"]+)['"]/g)].map(m => m[1])
  const distribution = groups.find(row => row.name === 'distribution').families
  const fixedPages = distribution.filter(path => !/[*:]/.test(path))
  equalSet(fixedPages, [...new Set([...fixed, ...literals(fallbacks)])].filter(path => path !== '/'), 'Fixed pages changed')
  const guards = [...router.matchAll(/if \((?:files\.size|pages\.has\(path\))[^\n]*\n\s*check\(([^,]+)/g)]
  assert.equal(guards.length, 2, 'Review Node page method guards')
  for (const [, guard] of guards) {
    const methods = [...guard.matchAll(/req\.method === '([A-Z]+)'/g)].map(m => m[1])
    for (const group of groups) equalSet(methods, group.methods, group.name + ' page methods changed')
  }
}

// Check the current registration idioms. Review this extraction when changing
// routers. The pilot registers Any for roadmap so non-GET requests can yield 404.
export function checkIsolated(isolated, routes, source = read) {
  const platform = source('backend/apps/api/internal/platform/server.go')
  const pilot = source('backend/apps/api/internal/pilot/pilot.go')
  const main = source('backend/apps/api/cmd/swan-api/main.go')
  assert.doesNotMatch(main, /internal\/pilot|NewWithRoutes/, 'Review swan-api registration')
  const verbs = platform.match(/for _, method := range \[\]string\{([^}]+)\}/)?.[1] ?? ''
  const methods = [...verbs.matchAll(/http\.Method(\w+)/g)].map(m => m[1].toUpperCase())
  assert.match(pilot, /c\.Request\.Method != http\.MethodGet \|\| c\.Request\.URL\.EscapedPath\(\) != "\/api\/roadmap"/)
  const registered = []
  for (const [scope, content] of [['internal', platform], ['pilot', pilot]]) {
    for (const [, verb, path] of content.matchAll(/\bg\.(\w+)\((?:method,\s*)?"(\/[^"]*)"/g)) {
      if (verb === 'Any') assert.equal(path, '/api/roadmap', 'Unexpected wildcard registration')
      const accepted = verb === 'Handle' ? methods : [verb === 'Any' ? 'GET' : verb]
      registered.push({ scope, path, methods: accepted })
    }
  }
  assert.deepEqual(registered, isolated, 'Internal or pilot registrations changed')
  const shared = routes.filter(row => isolated.some(entry => entry.path === row.path))
  assert.deepEqual(shared.map(row => [row.path, row.methods]), [['/api/roadmap', ['GET']]], 'Unexpected Node and Go overlap')
}

export function checkSite(routes, tasks, source = read) {
  const app = source('backend/apps/api/cmd/swan-pilot/site.go')
  const bridge = source('backend/apps/api/internal/sitebridge/bridge.go')
  const direct = [...app.matchAll(/^\s*"(\/[^"]+)":\s*secureRead\(/gm)].map(m => m[1])
  equalSet(direct, inventory.siteReads, 'Go site reads changed')
  assert.ok(bridge.includes('if read != nil && r.Method == http.MethodGet {'), 'Review site methods')
  for (const path of direct) {
    const route = routes.find(entry => entry.path === path)
    assert.ok(route && route.methods.includes('GET') && !route.actionMethod, 'Unexpected site read ' + path)
  }
  const plan = Object.entries(inventory.siteTasks)
  equalSet(plan.map(([name]) => name), ['disabled','offline','node'], 'Site task categories changed')
  const rows = plan.flatMap(([mode, names]) => names.map(name => [name, mode]))
  equalSet(rows.map(([name]) => name), tasks.map(row => row.name), 'Missing, repeated or stale site task')
  // The automated exercise adds a local generator with its own expiry timer.
  // Keep the interactive rehearsal's task inventory unchanged.
  const regular = Object.fromEntries(rows)
  assert.equal(regular['mock job expiry'], 'disabled')
  return {
    methods: routes.flatMap(({ path, methods }) => methods.map(method => ({
      path, method, handler: method === 'GET' && direct.includes(path) ? 'go' : 'node',
    }))),
    tasks: regular,
    checkTasks: { ...regular, 'mock job expiry': 'node' },
  }
}

export function readDomains(document, expected, language) {
  const [table, records] = document.split('<a id="evidence"></a>')
  assert.ok(records, language + ' missing evidence anchor')
  const rows = table.split(/\r?\n/).filter(line => line.startsWith('| `')).map(line => {
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim())
    assert.ok(cells.length === 6 && cells.every(Boolean), language + ' incomplete migration row ' + line)
    const [key, current, inputsAndEffects, targetAndGate, rollback, evidence] = cells
    const id = key.match(/^`([a-z]+)`$/)?.[1]
    const mode = current.match(/^Node · (R|RW|R\+|RW\+)$/)?.[1]
    assert.ok(id && mode, language + ' invalid domain or current owner ' + key)
    assert.match(evidence, /^\[[^\]]+\]\(\.\.\/\.\.\/[^)]+\)$/, language + ' missing evidence for ' + id)
    return { id, owner: 'Node', mode, inputsAndEffects, targetAndGate, rollback, evidence }
  })
  equalSet(rows.map(row => row.id), expected, language + ' domain coverage')
  return rows
}

function guide(file, expected, language) {
  const document = read(file)
  for (const [, href] of document.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^https:\/\//.test(href)) continue
    const target = new URL(href, new URL(file, root))
    assert.ok(target.href.startsWith(root.href) && statSync(target, { throwIfNoEntry: false })?.isFile(),
      'Missing local reference in ' + file + ' ' + href)
  }
  return readDomains(document, expected, language)
}

export function check() {
  const index = JSON.parse(read('packages/contracts/http/index.v1.json'))
  const { routes, counts } = reconcile(index, inventory.routes)
  checkCallers(routes)
  const { tasks, pages, mcp, isolated } = inventory
  checkIsolated(isolated, routes)
  checkPages(pages)
  const site = checkSite(routes, tasks)
  unique([...tasks, ...pages].map(row => row.name), 'task or page group')
  for (const { name, file, marker } of [...tasks, ...pages]) {
    assert.ok(read(file).includes(marker), name + ' reference changed in ' + file)
  }
  const expected = [...new Set([...routes, ...tasks, ...pages].map(row => row.domain))]
  const zh = guide('docs/backend/migration-map.md', expected, 'zh')
  const en = guide('docs/backend/migration-map.en.md', expected, 'en')
  const domains = zh.map(row => {
    const other = en.find(entry => entry.id === row.id)
    assert.equal(other.mode, row.mode, row.id + ' access mode differs between guides')
    assert.equal(other.evidence.split('](')[1], row.evidence.split('](')[1], row.id + ' evidence differs between guides')
    return { id: row.id, owner: row.owner, mode: row.mode, zh: row, en: other }
  })
  return { counts: { ...counts, domains: domains.length, tasks: tasks.length, pageGroups: pages.length },
    domains, routes, mcp, tasks, pages, isolated, site }
}

export function lookup(report, path) {
  const route = report.routes.find(row => row.path === path)
  if (!route) throw Error('Expected an exact Node HTTP path template from index.v1.json')
  const domain = report.domains.find(row => row.id === route.domain)
  const site = report.site.methods.filter(row => row.path === path)
  return { route, domain, site, domainTasks: report.tasks.filter(row => row.domain === route.domain) }
}

if (import.meta.main) {
  try {
    const [mode = '--check', ...args] = process.argv.slice(2)
    if (!['--check', '--json', '--path'].includes(mode) || args.length !== (mode === '--path' ? 1 : 0)) {
      throw Error('Usage: node check.mjs [--check | --json | --path <template>]')
    }
    const result = check()
    if (mode === '--check') console.log('Node migration map', result.counts)
    else process.stdout.write(JSON.stringify(mode === '--path' ? lookup(result, args[0]) : result, null, 2) + '\n')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

// Synthetic --check-site only. This exercises the HTTP boundary, not the
// inventory's individual actions, authenticated workflows or static pages.
import { isDeepStrictEqual } from 'node:util'
import { ApiClient, normalizeApiUrl } from '../../../integrations/swan-ai-cli/src/core.mjs'
import { check } from '../migration-map/check.mjs'
import { siteReads } from '../migration-map/inventory.mjs'

const goReads = new Set(siteReads)
const json = 'application/json'
const timeout = 8000

function requireCheck(ok, code) {
  // Never include response bodies, cookies, request headers or URLs in errors.
  if (!ok) throw Object.assign(new Error('Site route check failed'), { code: 'SITE_ROUTE_' + code })
}

function local(origin) {
  const port = typeof origin === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(origin)?.[1]
  return port >= 1024 && port <= 65535 && !['4186', '4196'].includes(port)
}

function sample(path) {
  // Valid but absent IDs hit the real dispatcher. A fixed image extension
  // avoids the media cache's on-demand network retrieval for .auto.
  const prefixes = { '21st': '21st-', sites: 'ms-', showcase: 'sw-' }
  const id = (prefixes[path.split('/')[2]] ?? '') + '0'.repeat(20)
  const result = path.replace(':id', id).replace(':tag', '0'.repeat(24)).replace(':lang', 'zh')
    .replace(':key.:format', '0'.repeat(64) + '.webp').replace(':name', 'lebombo_1k')
  requireCheck(/^\/(?:api\/|preview-assets\/|mcp$)[\w./-]*$/.test(result) && !result.includes('..'), 'TEMPLATE')
  return result
}

// Only these reviewed method/path pairs may receive an empty request. A
// missing Content-Type stops the parser before login, registration, recovery
// or analytics. Member handlers that authenticate first reject with 401.
const empty = new Map()
for (const [method, status, names] of [
  ['POST', 415, 'login register reset visit engagement work-event'],
  ['POST', 401, 'studio/preview account boards network inbox studio generation feedback rights market'],
  ['PATCH', 415, 'state admin/invitations admin/users admin/review admin/settings admin/resources'],
  ['PATCH', 401, 'desk admin/roles admin/delivery admin/member admin/badges admin/health admin/readiness'],
  ['PATCH', 401, 'admin/quality admin/curate admin/features admin/recommend admin/cases admin/feedback admin/business'],
]) {
  for (const name of names.split(' ')) empty.set(method + ' /api/' + name, status)
}

function readStatus({ path, auth }) {
  if (path.startsWith('/api/admin/') || auth.startsWith('会员')) return 401
  if (['/api/21st/tiles', '/api/ai/item', '/api/ai/file'].includes(path)) return 400
  if (path.includes(':id') || path.includes(':key') || ['/api/related', '/api/creator', '/api/board'].includes(path)) return 404
  return 200
}

async function request(base, path, method, options = {}) {
  return fetch(base + path, {
    method, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(timeout), ...options,
  })
}

function verifyResponse(response, status, handler, label) {
  const headers = response.headers
  requireCheck(response.status === status, label + '_STATUS')
  requireCheck(headers.get('x-swan-handler') === handler, label + '_HANDLER')
  requireCheck(!headers.has('set-cookie'), label + '_COOKIE')
  return headers.get('content-type')?.split(';')[0] ?? null
}

// Compare only stable public fields. In particular, refreshIn and generated
// absolute links differ between two requests to distinct origins.
function fields(path, value, status, label) {
  if (status >= 400) {
    requireCheck(typeof value?.error === 'string' && value.error.length > 0, label + '_ERROR')
    return value.error
  }
  if (path === '/api/policy') requireCheck(value?.demo === true, 'DEMO')
  if (path === '/api/me') requireCheck(value?.user === null, 'ANONYMOUS')
  if (path === '/api/health') requireCheck(value?.ok === true, 'HEALTH')
  if (path === '/api/upstream/liquid-glass') requireCheck(value?.status === 'disabled', 'MONITOR')
  if (path === '/api/ai/access') return { '21st': value['21st'], motionsites: value.motionsites }
  if (path === '/api/roadmap') return value.map(({ name, status }) => [name, status])
  if (path === '/api/popular') {
    requireCheck(Array.isArray(value) && value.every(id => typeof id === 'string' && id.length > 0) &&
      new Set(value).size === value.length, label + '_RANK')
    return value
  }
  if (Array.isArray(value)) return value.map(item => item?.id ?? item)
  return {
    keys: Object.keys(value).sort(), version: value.version, revision: value.revision,
    total: value.total, counts: value.counts, ids: value.items?.map(item => item.id),
  }
}

async function compare(site, upstream, path, method, status, label) {
  const handler = method === 'GET' && goReads.has(path) ? 'go' : 'node'
  const mime = path.startsWith('/preview-assets/') ? (status === 200 ? 'application/octet-stream' : null)
    : path === '/mcp' ? null : json
  const [actual, expected] = await Promise.all([site, upstream].map(async base => {
    const res = await request(base, path, method)
    const type = verifyResponse(res, status, base === site ? handler : null, label)
    requireCheck(type === mime, label + '_TYPE')
    requireCheck(res.headers.get('allow') === (path === '/mcp' ? 'POST' : null), label + '_ALLOW')
    if (method === 'HEAD' || type === null) {
      requireCheck((await res.arrayBuffer()).byteLength === 0, label + '_BODY')
      return
    }
    if (type !== json) return Buffer.from(await res.arrayBuffer())
    return fields(path, await res.json(), status, label)
  }))
  requireCheck(isDeepStrictEqual(actual, expected), label + '_DATA')
}

async function verifyClients(site, tools) {
  // ApiClient performs the CLI's real read-only requests without loading user
  // configuration or writing search results or downloads to disk.
  const cli = new ApiClient({ api: normalizeApiUrl(site), timeout }, {
    async fetchImpl(url, options) {
      requireCheck(url.startsWith(site + '/api/ai/') && options.method === 'GET', 'CLI_URL')
      const response = await fetch(url, { ...options, credentials: 'omit', redirect: 'error' })
      verifyResponse(response, 200, 'node', 'CLI')
      return response
    },
  })
  const overview = await cli.overview()
  requireCheck(overview.total > 0 && overview.mcp === site + '/mcp' && overview.index === site + '/llms.txt', 'CLI_LINKS')
  const { data } = await cli.search({ q: 'button', source: 'glass', locale: 'en', limit: 1, offset: 0 })
  const entry = data.items[0]
  requireCheck(entry?.id === 'button' && entry.preview === site + entry.path, 'CLI_SEARCH')
  const item = await cli.item(entry.id, 'en')
  requireCheck(item.preview === site + item.path && item.files.includes(item.file), 'CLI_ITEM')
  const text = await cli.file(item.id, 'en', item.file)
  requireCheck(text.length > 0 && text.length === item.total, 'CLI_FILE')

  const version = '2026-07-28'
  const prefix = 'io.modelcontextprotocol/'
  async function rpc(id, method, params = {}) {
    const headers = { 'Content-Type': json, Accept: 'application/json, text/event-stream',
      'Mcp-Protocol-Version': version, 'Mcp-Method': method }
    if (params.name) headers['Mcp-Name'] = params.name
    const _meta = { [prefix + 'protocolVersion']: version, [prefix + 'clientCapabilities']: {} }
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta } })
    const res = await request(site, '/mcp', 'POST', { headers, body })
    requireCheck(verifyResponse(res, 200, 'node', 'MCP') === json, 'MCP_TYPE')
    const reply = await res.json()
    requireCheck(reply.jsonrpc === '2.0' && reply.id === id && reply.result?.resultType === 'complete', 'MCP_REPLY')
    return reply.result
  }
  const listing = await rpc(1, 'tools/list')
  requireCheck(isDeepStrictEqual(listing.tools.map(tool => tool.name), tools), 'MCP_LIST')
  const result = await rpc(2, 'tools/call', { name: 'swan_overview', arguments: {} })
  const answer = result.structuredContent
  requireCheck(result.isError === false && answer?.mcp === overview.mcp && answer.total === overview.total &&
    isDeepStrictEqual(answer.counts, overview.counts), 'MCP_RESULT')
}

export async function verifyRoutes({ site, upstream, verifySession }) {
  requireCheck(local(site) && local(upstream) && site !== upstream, 'ORIGIN')
  const { routes, counts, mcp } = check()
  requireCheck(routes.length === 82 && counts.methods === 119 && counts.pageGroups === 4, 'INVENTORY')
  await compare(site, upstream, '/api/policy', 'GET', 200, 'POLICY')
  const skipped = []
  let checked = 0
  for (const [index, route] of routes.entries()) {
    const path = sample(route.path)
    // A disallowed method also tests forwarding at paths normally owned by Go.
    const missing = path === '/api/roadmap' || path.startsWith('/preview-assets/')
    await compare(site, upstream, path, 'OPTIONS', missing ? 404 : 405, index + '_OPTIONS')
    for (const method of route.methods) {
      const label = index + '_' + method
      const key = method + ' ' + route.path
      if (key === 'POST /api/logout') {
        // Even an anonymous logout performs a database operation. Only the
        // owner of the fresh fixture can supply the isolated session check.
        if (!verifySession) {
          skipped.push(key)
          continue
        }
        await verifySession()
      } else if (key === 'POST /mcp') {
        await verifyClients(site, mcp.tools)
      } else if (method === 'GET' || method === 'HEAD') {
        if (key !== 'GET /api/policy') await compare(site, upstream, path, method, readStatus(route), label)
      } else {
        const status = empty.get(key)
        requireCheck(status, label + '_UNREVIEWED')
        const res = await request(site, path, method, { headers: { DNT: '1', 'Sec-GPC': '1' } })
        requireCheck(verifyResponse(res, status, 'node', label) === json, label + '_TYPE')
        fields(path, await res.json(), status, label)
      }
      checked++
    }
  }
  await compare(site, upstream, '/api/site-missing', 'GET', 404, 'NOT_FOUND')
  for (const path of ['/api/roadmap', '/api/me']) {
    const res = await request(site, path, 'GET', { headers: { Origin: 'null' } })
    requireCheck(verifyResponse(res, 403, null, 'ORIGIN') === 'text/plain', 'ORIGIN_TYPE')
    requireCheck((await res.text()).trim() === 'Forbidden', 'ORIGIN_BODY')
  }
  const report = { paths: routes.length, methods: counts.methods, checked, skipped }
  console.log('Site routing and anonymous rejection checks passed. %d paths, %d/%d methods, CLI and MCP. ' +
    'Business actions and static page groups excluded.%s', report.paths, checked, report.methods,
    skipped.length ? ' Skipped ' + skipped.join(', ') : '')
  return report
}

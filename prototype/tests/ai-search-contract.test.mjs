import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createAI } from '../src/ai-api.mjs'
import {
  AI_SEARCH_LIMIT,
  AI_SEARCH_LOCALES,
  AI_SEARCH_OFFSET,
  AI_SEARCH_SOURCES,
} from '../src/ai-search-contract.mjs'
import { LOCALES as CLI_LOCALES, SOURCES as CLI_SOURCES } from '../../integrations/swan-ai-cli/src/i18n.mjs'

const require = createRequire(import.meta.url)
const vscodeConstants = require('../../integrations/swan-ai-vscode/lib/constants.cjs')
const vscodeApi = require('../../integrations/swan-ai-vscode/lib/api.cjs')
const vscodeLibrary = require('../../integrations/swan-ai-vscode/lib/library.cjs')

const sorted = list => [...list].sort()

async function startAiServer(t) {
  const empty = { index: () => '[]', get: () => null, html: () => null }
  const handleAI = createAI({
    library: empty,
    motion: empty,
    publication: { revision: () => 1, visible: () => true, hidden: () => [], published: () => [], find: () => null },
  })
  const server = createServer((req, res) => {
    const origin = `http://127.0.0.1:${server.address().port}`
    const path = new URL(origin + req.url).pathname
    const check = (ok, message, status = 400) => {
      if (!ok) throw Object.assign(new Error(message), { status })
    }
    const send = (response, payload) => {
      const body = JSON.stringify(payload)
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      response.end(body)
    }
    Promise.resolve(handleAI(req, res, path, origin, check, send)).catch(err => {
      res.writeHead(err.status || 500, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: err.message }))
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections?.()
    await closed
  })
  return `http://127.0.0.1:${server.address().port}`
}

async function mcpCall(base, method, params = {}, id = 1) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  return { status: res.status, body: await res.json() }
}

test('HTTP、MCP、CLI 与 VS Code 共享完全一致的搜索来源与五语集合', async t => {
  const base = await startAiServer(t)

  const listRes = await mcpCall(base, 'tools/list')
  assert.equal(listRes.status, 200)
  const searchTool = listRes.body.result.tools.find(tool => tool.name === 'swan_search')
  assert.ok(searchTool)

  const mcpSources = searchTool.inputSchema.properties.source.enum
  const mcpLocales = searchTool.inputSchema.properties.locale.enum
  const mcpLimit = searchTool.inputSchema.properties.limit
  const mcpOffset = searchTool.inputSchema.properties.offset

  assert.deepEqual(sorted(mcpSources), sorted(AI_SEARCH_SOURCES))
  assert.deepEqual(sorted(CLI_SOURCES), sorted(AI_SEARCH_SOURCES))
  assert.deepEqual(sorted(vscodeConstants.SOURCE_VALUES_WITH_ALL), sorted(AI_SEARCH_SOURCES))
  assert.ok(mcpSources.includes('project'), 'MCP tools/list 必须声明 project 来源')
  assert.equal(vscodeConstants.SOURCE_VALUES_WITH_ALL.includes('showcase'), false, 'VS Code 搜索来源不得包含 showcase')

  assert.deepEqual(sorted(mcpLocales), sorted(AI_SEARCH_LOCALES))
  assert.deepEqual(sorted(CLI_LOCALES), sorted(AI_SEARCH_LOCALES))
  assert.deepEqual(sorted(vscodeConstants.LOCALES), sorted(AI_SEARCH_LOCALES))

  assert.equal(mcpLimit.minimum, AI_SEARCH_LIMIT.min)
  assert.equal(mcpLimit.maximum, AI_SEARCH_LIMIT.max)
  assert.equal(mcpOffset.minimum, AI_SEARCH_OFFSET.min)
  assert.equal(mcpOffset.maximum, AI_SEARCH_OFFSET.max)
})

test('相同条件下 HTTP 与 MCP 查询 project 返回一致的 3 个整页案例，未声明来源被拒绝且旧个人库仍可读', async t => {
  const base = await startAiServer(t)

  // HTTP vs MCP 搜索 project
  const httpRes = await fetch(`${base}/api/ai/search?source=project&locale=zh&limit=10&offset=0`)
  assert.equal(httpRes.status, 200)
  const httpData = await httpRes.json()

  const mcpRes = await mcpCall(base, 'tools/call', {
    name: 'swan_search',
    arguments: { source: 'project', locale: 'zh', limit: 10, offset: 0 },
  })
  assert.equal(mcpRes.status, 200)
  assert.equal(mcpRes.body.result.isError, false)
  const mcpData = mcpRes.body.result.structuredContent

  assert.equal(httpData.total, 3)
  assert.equal(mcpData.total, 3)
  assert.deepEqual(
    httpData.items.map(item => item.id),
    mcpData.items.map(item => item.id),
  )

  // 未声明来源 showcase / unknown 在 HTTP、MCP、VS Code 客户端均被拒绝
  for (const invalidSource of ['showcase', 'unknown', 'other']) {
    const badHttp = await fetch(`${base}/api/ai/search?source=${invalidSource}`)
    assert.equal(badHttp.status, 400)

    const badMcp = await mcpCall(base, 'tools/call', {
      name: 'swan_search',
      arguments: { source: invalidSource },
    })
    assert.equal(badMcp.body.result.isError, true)

    const client = vscodeApi.createClient(base)
    await assert.rejects(
      () => client.search({ source: invalidSource, q: '' }),
      /Unsupported source filter/i,
    )
  }

  // 分页上限与偏移边界校验
  const badLimit = await fetch(`${base}/api/ai/search?limit=31`)
  assert.equal(badLimit.status, 400)
  const badOffset = await fetch(`${base}/api/ai/search?offset=1000001`)
  assert.equal(badOffset.status, 400)
  const badLocale = await fetch(`${base}/api/ai/search?locale=fr`)
  assert.equal(badLocale.status, 400)

  // 旧个人库中的 showcase / unknown 元数据仍可正常导入读取
  assert.ok(vscodeConstants.CANONICAL_SOURCES.includes('showcase'))
  assert.ok(vscodeConstants.CANONICAL_SOURCES.includes('unknown'))
  const { library: withLegacy } = vscodeLibrary.addItem(vscodeLibrary.emptyLibrary(), {
    id: 'legacy-show',
    title: 'Legacy Showcase',
    source: 'showcase',
  })
  const imported = vscodeLibrary.parseLibraryBackup(vscodeLibrary.exportLibrary(withLegacy))
  assert.equal(imported.items.length, 1)
  assert.equal(imported.items[0].source, 'showcase')
})

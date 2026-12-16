import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { serveMcp } from '../src/ai-mcp.mjs'

async function endpoint(t) {
  const calls = []
  const server = createServer((req, res) => serveMcp(req, res, (name, args) => {
    calls.push({ name, args })
    if (args.limit === 0) throw new Error('limit must be positive')
    if (name === 'swan_get' && args.id === 'missing') return undefined
    return { name, args, title: '天鹅 UI' }
  }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/mcp'
  async function post(message, headers = {}) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json, text/event-stream', ...headers },
      body: typeof message === 'string' ? message : JSON.stringify(message),
    })
    assert.equal(res.headers.has('set-cookie'), false)
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  return { url, post, calls }
}

const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 0, method, params })

test('MCP 初始化、通知与三项只读工具', async t => {
  const { post, calls } = await endpoint(t)
  for (const protocolVersion of ['2025-03-26', '2025-06-18', '2025-11-25']) {
    const { body } = await post(rpc('initialize', { protocolVersion }))
    assert.equal(body.id, 0)
    assert.equal(body.result.protocolVersion, protocolVersion)
    assert.equal(body.result.serverInfo.name, 'swan-ui')
    assert.deepEqual(Object.keys(body.result.capabilities), ['tools'])
  }
  assert.deepEqual(await post({ jsonrpc: '2.0', method: 'notifications/initialized' }), { status: 202, body: null })
  assert.deepEqual((await post(rpc('ping'))).body.result, {})
  const { tools } = (await post(rpc('tools/list'), { 'MCP-Protocol-Version': '2025-11-25' })).body.result
  assert.deepEqual(tools.map(t => t.name), ['swan_overview', 'swan_search', 'swan_get'])
  assert.ok(tools.every(t => t.annotations.readOnlyHint && !t.annotations.openWorldHint && !t.annotations.destructiveHint))
  assert.deepEqual(tools[2].inputSchema.required, ['id'])
  assert.equal(tools[1].inputSchema.properties.limit.maximum, 30)
  assert.deepEqual(calls, [])
})

test('MCP 结果提供 JSON 文本和结构化数据，工具错误允许客户端纠正参数', async t => {
  const { post, calls } = await endpoint(t)
  for (const [name, args] of [
    ['swan_overview', {}], ['swan_search', { q: '按钮', source: 'glass' }],
    ['swan_get', { id: 'button', file: 'index.tsx', offset: 12, limit: 50 }],
  ]) {
    const { body } = await post({ ...rpc('tools/call', { name, arguments: args }), id: 'call' })
    assert.equal(body.id, 'call')
    assert.equal(body.result.isError, false)
    assert.deepEqual(body.result.structuredContent, { name, args, title: '天鹅 UI' })
    assert.deepEqual(JSON.parse(body.result.content[0].text), body.result.structuredContent)
    assert.deepEqual(calls.at(-1), { name, args })
  }
  for (const args of [{ limit: 0 }, { id: 'missing' }, []]) {
    const { body } = await post(rpc('tools/call', { name: 'swan_get', arguments: args }))
    assert.equal(body.result.isError, true)
    assert.ok(body.result.content[0].text.length)
  }
  assert.equal((await post(rpc('tools/call', { name: 'unknown' }))).body.error.code, -32602)
  assert.equal((await post(rpc('unknown'))).body.error.code, -32601)
  assert.equal(calls.length, 5)
})

test('MCP 按请求发现服务、检查协议版本与工具名称', async t => {
  const { post, calls } = await endpoint(t)
  const version = '2026-07-28'
  const _meta = { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': {} }
  const headers = { 'MCP-Protocol-Version': version, 'Mcp-Method': 'server/discover' }
  const { body } = await post(rpc('server/discover', { _meta }), headers)
  assert.equal(body.result.resultType, 'complete')
  assert.ok(body.result.supportedVersions.includes(version))
  assert.equal(body.result._meta['io.modelcontextprotocol/serverInfo'].name, 'swan-ui')
  const call = rpc('tools/call', { _meta, name: 'swan_overview' })
  assert.equal((await post(call, headers)).body.error.code, -32020)
  assert.equal((await post(call, { ...headers, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'swan_get' })).status, 400)
  assert.equal((await post(call, { 'MCP-Protocol-Version': '1900-01-01' })).body.error.code, -32022)
  assert.equal(calls.length, 0)
  const answer = await post(call, { ...headers, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'swan_overview' })
  assert.equal(answer.body.result.structuredContent.name, 'swan_overview')
})

test('MCP 拒绝无效请求，忽略无 id 的工具通知', async t => {
  const { url, post, calls } = await endpoint(t)
  for (const method of ['GET', 'DELETE']) {
    const res = await fetch(url, { method })
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'POST')
  }
  assert.equal((await post('{')).body.error.code, -32700)
  assert.equal((await post([rpc('ping')])).body.error.code, -32600)
  assert.equal((await post({ ...rpc('ping'), id: null })).status, 400)
  assert.equal((await post(rpc('ping'), { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await post('x'.repeat(70_000))).status, 413)
  assert.equal((await post({ ...rpc('tools/call', { name: 'swan_overview' }), id: undefined })).status, 202)
  assert.equal(calls.length, 0)
})

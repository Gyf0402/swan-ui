'use strict'

const http = require('node:http')

function startApiFixture() {
  const state = { mode: 'ok', requests: [], longContent: 'A'.repeat(50000) }
  const server = http.createServer((req, res) => {
    state.requests.push({ method: req.method, url: req.url, headers: req.headers })
    const parsed = new URL(req.url, 'http://127.0.0.1')
    const origin = 'http://127.0.0.1:' + server.address().port
    const json = (status, value, extra = {}) => {
      const body = Buffer.from(JSON.stringify(value))
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.byteLength,
        ...extra,
      })
      res.end(body)
    }
    if (state.mode === 'slow') {
      setTimeout(() => json(200, { total: 0, items: [] }), 700)
      return
    }
    if (state.mode === 'redirect') {
      res.writeHead(302, { Location: 'https://example.invalid/redirect' })
      res.end()
      return
    }
    if (state.mode === 'error') {
      json(403, { error: 'Permission denied by test fixture' })
      return
    }
    if (state.mode === 'badjson') {
      const body = Buffer.from('{broken')
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': body.byteLength })
      res.end(body)
      return
    }
    if (state.mode === 'text') {
      const body = Buffer.from('<html>not json</html>')
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': body.byteLength })
      res.end(body)
      return
    }
    if (state.mode === 'huge') {
      const body = Buffer.from(JSON.stringify({ value: 'x'.repeat(2200000) }))
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': body.byteLength })
      res.end(body)
      return
    }
    if (req.method !== 'GET') {
      json(405, { error: 'GET required' })
      return
    }
    if (parsed.pathname === '/swan/api/ai/overview' || parsed.pathname === '/api/ai/overview') {
      json(200, {
        total: 8,
        counts: { glass: 4, community: 2, project: 2 },
        mcp: origin + '/mcp',
        publicMcp: null,
        index: origin + '/llms.txt',
      })
      return
    }
    if (parsed.pathname === '/swan/api/ai/search' || parsed.pathname === '/api/ai/search') {
      json(200, {
        total: 2,
        items: [{
          id: '21st-demo',
          source: '21st',
          title: 'Glass Demo',
          description: 'A demo component.',
          path: '/components/21st?item=21st-demo',
          preview: origin + '/components/21st?item=21st-demo',
        }, {
          id: 'sw-button',
          source: 'glass',
          title: 'Glass Button',
          description: 'Button with refraction.',
          path: '/components/button',
          preview: origin + '/components/button',
        }],
      })
      return
    }
    if (parsed.pathname === '/swan/api/ai/item' || parsed.pathname === '/api/ai/item') {
      const id = parsed.searchParams.get('id')
      const file = parsed.searchParams.get('file') || (id === '21st-demo' ? 'demo.tsx' : id === 'long' ? 'long.tsx' : 'registry/button.tsx')
      const offset = Number(parsed.searchParams.get('offset') || 0)
      const limit = Number(parsed.searchParams.get('limit') || 12000)
      if (id === 'missing') {
        json(404, { error: 'Resource not found' })
        return
      }
      if (id === 'source-less') {
        json(200, {
          id,
          source: 'glass',
          title: 'Source-less',
          description: 'No source.',
          path: '/components/source-less',
          preview: origin + '/components/source-less',
          files: ['README.md'],
          file: 'README.md',
          sourceAvailable: false,
          content: 'missing source',
          offset: 0,
          total: 14,
        })
        return
      }
      if (id === 'long') {
        const content = state.longContent.slice(offset, offset + limit)
        json(200, {
          id,
          source: 'community',
          title: 'Long Source',
          description: 'Long component.',
          path: '/components/long',
          preview: origin + '/components/long',
          author: 'Author',
          license: 'MIT',
          files: ['long.tsx'],
          file,
          content,
          offset,
          total: state.longContent.length,
        })
        return
      }
      const isGlass = id === 'sw-button'
      const files = id === '21st-demo' ? ['demo.tsx', 'demo.css'] : isGlass ? ['registry/button.tsx', 'demo.tsx'] : ['main.tsx']
      const content = id === '21st-demo' && file === 'demo.css'
        ? '.demo { color: blue; }'
        : isGlass ? 'export function GlassButton() { return null }' : 'export default function Demo() { return null }'
      json(200, {
        id,
        source: isGlass ? 'glass' : '21st',
        title: isGlass ? 'Glass Button' : 'Glass Demo',
        description: isGlass ? 'Button with refraction.' : 'A demo component.',
        path: isGlass ? '/components/button' : '/components/21st?item=' + id,
        preview: origin + (isGlass ? '/components/button' : '/components/21st?item=' + id),
        author: isGlass ? 'Bilal Abdullah Gürşen' : 'Demo Author',
        originalAuthor: isGlass ? undefined : 'Original Author',
        project: isGlass ? 'Liquid Glass UI' : undefined,
        license: 'MIT',
        changes: isGlass ? undefined : 'Adjusted motion curve.',
        reference: isGlass ? 'https://example.invalid/source?token=secret#frag' : undefined,
        files,
        file,
        entryFile: files[0],
        content: content.slice(offset, offset + limit),
        offset,
        total: content.length,
      })
      return
    }
    json(404, { error: 'Not found' })
  })
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        state,
        url: 'http://127.0.0.1:' + server.address().port,
        setMode(mode) { state.mode = mode },
        close() {
          return new Promise(done => {
            server.close(done)
            server.closeAllConnections?.()
          })
        },
      })
    })
  })
}

module.exports = { startApiFixture }

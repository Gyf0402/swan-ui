/**
 * Exercise the deployable application on loopback. The Host and public links
 * must match the build, but this check needs neither DNS nor a TLS certificate.
 * Never use the installed account or resource databases, even on a running host.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const origin = process.env.SWAN_PUBLIC_ORIGIN
assert.ok(origin, 'Set SWAN_PUBLIC_ORIGIN to the HTTPS origin used for the build')
const url = new URL(origin)
assert.equal(url.origin, origin, 'Use the production origin without a trailing slash')
process.env.SWAN_ASSET_DIR = join(import.meta.dirname, '../dist/launch-check-assets')
const { createSwanServer } = await import('../server.mjs')
const site = join(import.meta.dirname, '../../liquid-glass/.output/public')
const hasFilm = existsSync(join(site, 'film/swan-ui.mp4'))
const server = createSwanServer({
  site, publicOrigin: origin, database: ':memory:', libraryFile: ':memory:', motionFile: ':memory:',
  opsFile: ':memory:',
  webSources: '', publicSources: '',
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')

let checked = 0
function check(path, { headers = {}, body, status = 200 } = {}, retries = 0) {
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1', port: server.address().port, path,
      method: body ? 'POST' : 'GET', headers: { host: url.host, ...headers },
    }, res => {
      const chunks = []
      res.on('error', reject)
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        // The public catalogue can be larger than a single minute's allowance.
        // Honour the same response headers as clients. Do not retry writes.
        if (status === 200 && !body && res.statusCode === 429 && path.startsWith('/api/ai/') && retries < 2) {
          const seconds = Number(res.headers['retry-after'])
          if (Number.isInteger(seconds) && seconds >= 1 && seconds <= 60) {
            resolve(delay(seconds * 1000 + 50).then(() => check(path, { headers, status }, retries + 1)))
            return
          }
        }
        if (res.statusCode !== status) return reject(new Error(path + ' returned HTTP ' + res.statusCode))
        const bytes = Buffer.concat(chunks)
        checked++
        resolve({ headers: res.headers, bytes, text: bytes.toString('utf8') })
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => req.destroy(new Error('Timed out on ' + path)))
    req.end(body)
  })
}
const json = async (path, options) => JSON.parse((await check(path, options)).text)
async function rpc(method, params = {}) {
  const response = await json('/mcp', {
    headers: { 'Content-Type':'application/json', Accept:'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc:'2.0', id:1, method, params }),
  })
  assert.ok(response.result, 'MCP failed on ' + method)
  return response.result
}

const languages = ['zh', 'en', 'ko', 'ja', 'tr']
try {
  assert.deepEqual(await json('/api/health'), {ok:true})
  assert.deepEqual(await json('/api/21st'), [])
  assert.deepEqual(await json('/api/sites'), [])
  const sitemap = (await check('/sitemap.xml')).text
  const entries = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
  const pages = new Set(entries)
  const homepages = new Set()
  assert.equal(entries.length, pages.size, 'Duplicate page in sitemap')
  for (const lang of languages) {
    const base = lang === 'zh' ? '' : '/' + lang
    homepages.add(base || '/')
    for (const path of ['', '/components', '/inspiration', '/sites', '/community', '/privacy', '/copyright', '/docs/ai', '/ai/guide', '/ai/llms', '/ai/llms-full']) {
      const target = origin + ((base + path) || '/')
      assert.ok(pages.has(target), 'Not listed in sitemap: ' + target)
    }
    if (hasFilm) {
      const sub = await check('/film/swan-ui.' + lang + '.vtt')
      assert.match(sub.headers['content-type'], /^text\/vtt/)
      assert.match(sub.text, /^WEBVTT/)
    }
  }
  for (const link of pages) {
    const target = new URL(link)
    assert.equal(target.origin, origin)
    const {text, headers} = await check(target.pathname)
    assert.match(headers['content-type'], /^text\/html/)
    if (homepages.has(target.pathname)) {
      assert.equal(/<button\b[^>]*\bhome-watch\b/.test(text), hasFilm, 'Film button does not match available media on ' + link)
    }
    const head = text.split('</head>', 1)[0]
    assert.ok(head.includes('rel="canonical" href="' + link + '"'), 'Wrong canonical URL on ' + link)
    assert.ok(head.includes('property="og:url" content="' + link + '"'), 'Wrong sharing URL on ' + link)
    assert.doesNotMatch(head, /name="robots" content="[^"]*noindex/i, link)
    assert.doesNotMatch(text, /https?:\/\/(?:127\.0\.0\.1|localhost):4186/i, link)
    const alternates = new Map([...head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)]
      .map(m => [m[1], m[2]]))
    for (const lang of [...languages, 'x-default']) {
      assert.ok(pages.has(alternates.get(lang)), 'Missing language link ' + lang + ' on ' + link)
    }
  }
  const dashboard = await check('/dashboard')
  assert.match(dashboard.text, /name="robots" content="noindex/)
  assert.doesNotMatch(dashboard.text, /name="swan-creator-preview"|https?:\/\/(?:127\.0\.0\.1|localhost):4186/i)
  assert.ok(!pages.has(origin + '/dashboard'))
  for (const alias of ['/dashboard.html','/dashboard/']) {
    const redirect=await check(alias+'?view=saved',{status:302})
    assert.equal(redirect.headers.location,'/dashboard?view=saved')
  }
  assert.deepEqual(await json('/api/desk?optional=1'),{user:null})
  assert.deepEqual(await json('/api/community'),[])
  for (const days of [7,30,'all']) assert.deepEqual(await json('/api/charts?days='+days),{items:[],threshold:3})
  for (const path of ['/api/desk','/api/studio','/api/admin/review','/api/market','/api/account','/api/network','/api/inbox','/api/insights',
    '/api/rights','/api/feedback','/api/admin/business','/api/admin/delivery','/api/admin/badges','/api/admin/cases','/api/admin/curate',
    '/api/admin/today','/api/admin/readiness','/api/admin/feedback','/api/admin/features','/api/admin/engagement']) await check(path,{status:401})
  const policy=await json('/api/policy')
  assert.equal(policy.demo,false)
  assert.equal(policy.email,false)
  const live=await json('/api/discover')
  assert.ok(live.items.length>=6)
  assert.equal(live.feature,null)
  await check('/api/features/'+'0'.repeat(20)+'/zh.jpg',{status:404})
  // Exercise bundled brand art and the rasterizer without publishing anything.
  const {createCovers}=await import('./feature-cover.mjs')
  const jpeg=await createCovers()({title:'天鹅 UI',summary:'本期专题',tone:'sea',starts:Date.now(),items:live.items.slice(0,3)},'zh')
  assert.equal(jpeg.readUInt16BE(0),0xffd8)
  const action={name:'release-test',password:randomUUID()}
  const registrationHeaders={'content-type':'application/json',origin}
  await check('/api/engagement',{headers:registrationHeaders,body:JSON.stringify({area:'components',event:'found',q:'invalid'}),status:400})
  for(const preview of ['operator','creator']){
    await check('/api/login',{headers:registrationHeaders,body:JSON.stringify({preview}),status:400})
  }
  await check('/api/register',{headers:registrationHeaders,body:JSON.stringify(action),status:400})
  const signed=await check('/api/register',{headers:registrationHeaders,body:JSON.stringify({...action,consent:policy.version})})
  assert.match(signed.headers['set-cookie'][0],/; Secure/i)
  const auth={cookie:signed.headers['set-cookie'][0].split(';')[0]}
  await check('/api/market',{headers:auth,status:403})
  await check('/api/admin/curate',{headers:auth,status:403})
  assert.equal((await json('/api/feedback',{headers:auth})).total,0)
  for(const desk of ['badges','cases','business','delivery','today','readiness','feedback','features','engagement']){
    await check('/api/admin/'+desk,{headers:auth,status:403})
  }
  assert.equal((await json('/api/account',{headers:auth})).consent.version,policy.version)
  const admin = await check('/admin')
  assert.match(admin.text, /name="robots" content="noindex/)
  assert.doesNotMatch(admin.text, /name="swan-walkthrough"/)
  assert.ok(!pages.has(origin + '/admin'))
  await check('/api/admin/overview', {status:401})
  await check('/legacy.html', {status:404})
  if (hasFilm) {
    const poster = await check('/film/swan-ui.webp')
    assert.equal(poster.headers['content-type'], 'image/webp')
    assert.equal(poster.bytes.subarray(8, 12).toString(), 'WEBP')
    const video = await check('/film/swan-ui.mp4', { status:206, headers:{Range:'bytes=0-1023'} })
    assert.equal(video.bytes.length, 1024)
    assert.equal(video.bytes.subarray(4, 8).toString(), 'ftyp')
    assert.match(video.headers['content-range'], /^bytes 0-1023\/\d+$/)
  }

  const info = await json('/api/ai/overview')
  assert.equal(info.publicMcp, origin + '/mcp')
  assert.equal(info.mcp, info.publicMcp)
  assert.equal(info.index, origin + '/llms.txt')
  assert.equal(info.counts['21st'], 0)
  assert.equal(info.counts.motionsites, 0)
  for (const source of ['glass','community','inspiration']) assert.ok(info.counts[source] > 0, source)
  const mcp = await rpc('initialize', {
    protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'swan-check',version:'1'},
  })
  assert.equal(mcp.serverInfo.name, 'swan-ui')
  const call = async (name, args) => (await rpc('tools/call', { name, arguments:args })).structuredContent
  assert.deepEqual(await call('swan_overview', {}), info)
  const found = await call('swan_search', { source:'glass', q:'button' })
  assert.ok(found.items.length)
  const demo = await call('swan_get', { id:found.items[0].id })
  assert.ok(demo.files.includes('LICENSE.txt') && demo.files.some(f => f.endsWith('.tsx')))
  const seen = new Set()
  for (let offset = 0; offset < info.total; offset += 30) {
    const results = await json('/api/ai/search?limit=30&offset=' + offset)
    for (const item of results.items) {
      const detail = await json('/api/ai/item?id=' + encodeURIComponent(item.id))
      assert.equal(detail.preview, origin + item.path)
      assert.ok(detail.content?.length, 'Missing item content for ' + item.id)
      seen.add(item.id)
    }
  }
  assert.equal(seen.size, info.total)
  console.log('Swan UI production check OK', {
    origin, pages:pages.size, languages:languages.length, catalog:info.counts, requests:checked,
  })
} finally {
  server.close()
  server.closeAllConnections()
}

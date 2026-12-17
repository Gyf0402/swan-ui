import { createHash } from 'node:crypto'
import { check } from '../migration-map/check.mjs'

// Exercise all four families outside the API contract. Paths are fixed and
// each response is inspected locally. No output contains a document or URL.
const examples = new Map([
  ['prerender', ['/', '/en/components', '/ja/sites', '/tr/docs/ai', '/ko/privacy']],
  ['machine-readable', ['/llms.txt', '/docs/ai.md', '/en/docs/ai.md']],
  ['dynamic SEO', ['/sitemap.xml', '/community?item=sw-00000000000000000000']],
  ['distribution', ['/admin', '/dashboard', '/swan.svg', '/components.html?group=glass']],
])

function requirePage(ok, code) {
  if (!ok) throw Object.assign(new Error('Page check failed'), { code:'SITE_PAGE_' + code })
}

export async function verifyPages(site, upstream) {
  const { pages } = check()
  requirePage(pages.length === examples.size, 'FAMILIES')
  let count = 0
  for (const { name, methods } of pages) {
    const paths = examples.get(name)
    requirePage(paths?.length && methods.includes('HEAD') && methods.includes('GET'), 'COVERAGE')
    for (const path of paths) {
      const status = path.includes('.html?') ? 302 : path.includes('item=') ? 404 : 200
      const label = String(++count)
      const get = async (base, method) => {
        const r = await fetch(base + path, {
          method, redirect:'manual', headers:{ 'Accept-Encoding':'identity' }, signal:AbortSignal.timeout(8000),
        })
        requirePage(r.status === status, label + '_STATUS')
        if (base === site) requirePage(r.headers.get('x-swan-handler') === 'node', label + '_HANDLER')
        const type = r.headers.get('content-type')
        if (status === 302) requirePage(r.headers.get('location') === '/components?group=glass', label + '_LOCATION')
        const body = Buffer.from(await r.arrayBuffer())
        if (method === 'HEAD' || status === 302) {
          requirePage(!body.length, label + '_EMPTY')
          return { type }
        }
        requirePage(body.length && type, label + '_CONTENT')
        if (type.startsWith('text/html')) requirePage(r.headers.has('content-security-policy'), label + '_CSP')
        const text = body.toString('utf8')
        requirePage(!text.includes(base === site ? upstream : site), label + '_INTERNAL')
        const stable = text.replace('<meta name="swan-site-demo" content="1">','').replaceAll(base,'<origin>')
        return { type, digest:createHash('sha256').update(stable).digest('hex') }
      }
      for (const method of methods) {
        const [a,b] = await Promise.all([get(site,method), get(upstream,method)])
        requirePage(a.type === b.type && a.digest === b.digest, label + '_DATA')
      }
    }
  }
  console.log('Page checks passed. %d families, %d samples, GET and HEAD.', pages.length, count)
}

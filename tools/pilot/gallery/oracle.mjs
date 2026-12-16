// Test-only Node reference. All databases are in memory, all imported entries
// are fabricated, and no result of a Node query is part of the Go input.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createAICatalog } from '../../../prototype/src/ai-catalog.mjs'
import { galleryQuery } from '../../../prototype/src/gallery-query.mjs'
import { publication } from '../../../prototype/src/publication.mjs'
import { buildRelatedIndex } from '../../../prototype/src/recommendations.mjs'
import { locales } from './manifest.mjs'

const out = process.argv[2]
const type = 'application/json; charset=utf-8'
const target = query => '/api/gallery' + (query ? '?' + query : '')
const valid = ['', 'page=2', 'page=9999', 'sort=popular', 'sort=latest&page=2',
  'group=glass&category=buttons', 'group=community&sort=latest', 'group=creator',
  'group=21st&category=ai&preview=1&page=2', 'group=21st&preview=1', 'group=21st&page=2',
  'sort=popular&category=forms', 'page=0x2', 'page=2e0', 'page=2&page=0', 'category=&group=&page=&sort=']
const invalid = ['page=0', 'page=-2', 'page=1.5', 'page=9007199254740992', 'group=invalid',
  'sort=bad', 'category=constructor', 'category=__proto__', 'page=NaN', 'page=1;2']

async function httpCases() {
  // Explicitly isolate defaults before importing server.mjs (including mediaStore).
  for (const key of Object.keys(process.env)) if (key.startsWith('SWAN_')) delete process.env[key]
  process.env.SWAN_ASSET_DIR = join(out, 'empty-assets')
  const { createSwanServer } = await import('../../../prototype/server.mjs')
  const db = ':memory:'
  const server = createSwanServer({ database:db, opsFile:db, libraryFile:db, motionFile:db,
    site:out, dist:out, publicOrigin:'', publicSources:'', webSources:'', autoSources:false })
  const cases = []
  const state = { revision:0, hidden:[] }
  const request = async (path, method='GET', headers={}) => fetch('http://127.0.0.1:4555' + path,
    { method, headers, redirect:'error', signal:AbortSignal.timeout(5000) })
  server.listen(4555, '127.0.0.1')
  await once(server, 'listening')
  try {
    // These are independent inputs to the query, including default editorial
    // placements from an empty deployment. Never infer picks from gallery pages.
    const discovery = await (await request('/api/discover')).json()
    state.picks = [...new Set([...(discovery.feature?.items || []), ...discovery.items.map(row => row.id)])]
    state.refreshIn = discovery.refreshIn
    state.rank = await (await request('/api/popular')).json()
    async function sample(method, query, expected, headers={}) {
      const path = target(query)
      const res = await request(path,method,headers)
      const body = method === 'HEAD' ? null : await res.json()
      assert.equal(res.status, expected, path)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      cases.push({ method, path, headers, status:res.status, type:res.headers.get('content-type'), body })
    }
    for (const locale of locales) {
      for (const q of valid) await sample('GET', q + (q ? '&' : '') + 'locale=' + locale, 200)
    }
    for (const q of invalid) await sample('GET', q, 400)
    for (const method of ['POST','PATCH','HEAD']) await sample(method, '', 405)
    await sample('GET', '', 403, { Origin:'https://example.invalid' })
    await sample('GET', '', 403, { 'Sec-Fetch-Site':'cross-site' })
  } finally {
    server.close()
    server.closeAllConnections()
    await once(server, 'close')
  }
  return { name:'http', state, cases }
}

const id = n => '21st-' + n.toString(16).padStart(20, '0')
const library = Array.from({ length:53 }, (_, i) => ({
  id:id(i), title:'Example ' + i, category:['buttons','forms','cards'][i % 3],
  count:i % 4, image:i % 5 === 0, importedAt:1000 + i % 11,
  tile:i % 7 === 0 ? 'a'.repeat(24) : null, ...(i % 11 === 2 ? { issue:'blank' } : {}),
}))
const works = [{}, { ai:false }, { price:50 }, { origin:'find' }, { license:'reference' },
  { license:'unknown' }, { origin:'remix' }, { kind:'site' }].map((overrides,i) => ({
    id:'sw-' + i, title:'Synthetic ' + i, description:'Example', category:'buttons', kind:'component',
    published:1000+i, ai:true, price:0, license:'MIT', origin:'original', ...overrides,
  }))
const sites = ['ms-00000000000000000001']
const defaults = {
  revision:1, libraryEnabled:true, motionEnabled:true, aiSources:['21st','motionsites'],
  library, sites, works, hidden:[],
  aiGrants:['sw-0','sw-6','sw-7'], rank:[id(28), 'button','sw-1','tabs'],
  picks:['sample-orbit-study', id(1), 'button', 'sw-0'], refreshIn:42,
}
let state = defaults
const studio = {
  index:() => state.works.filter(w => !state.hidden.includes(w.id)),
  has:key => studio.index().some(w => w.id === key),
  catalog:() => studio.index().map(work => ({ ...work, work, source:'creator' })),
}
const publishing = publication(
  { revision:() => state.revision, hidden:() => new Set(state.hidden) },
  { index:() => JSON.stringify(state.libraryEnabled ? state.library : []), scanTiles:() => 0,
    tileTag:key => state.library.find(row => row.id === key)?.tile,
    tileIssue:key => state.library.find(row => row.id === key)?.issue },
  { index:() => JSON.stringify(state.motionEnabled ? state.sites.map(id => ({ id, title:'Example site' })) : []) },
  studio,
)
// The deployment may expose a web archive without granting AI access to it.
const aiStore = (source, store) => ({ index:() => state.aiSources.includes(source) ? store.index() : '[]' })
const ai = createAICatalog({ library:aiStore('21st',publishing.library),
  motion:aiStore('motionsites',publishing.motion), publication:publishing })
const browse = galleryQuery({
  publishing,
  rankings:{ rank:() => state.rank.map(id => ({ id })) },
  discover:() => ({ feature:{items:state.picks.slice(0,3)}, items:state.picks.map(id => ({ id })), refreshIn:state.refreshIn }),
  check(ok,message) { if (!ok) throw Error(message) },
})

function summaries(locale) {
  const items = []
  const total = ai.overview().total
  for (let offset=0; offset<total; offset+=50) items.push(...ai.search({ locale, offset, limit:50 }).items)
  assert.equal(items.length,total)
  return items
}

function stage(name, next, exhaustive=false) {
  state = next
  const related = [...buildRelatedIndex(publishing.liveCatalog()).rows.keys()]
  const visible = summaries('zh').map(row => row.id)
  const localized = {}
  if (exhaustive) {
    for (const locale of locales) {
      localized[locale] = Object.fromEntries(summaries(locale).map(row => [row.id, [row.title,row.path]]))
    }
  }
  const queries = ['', 'group=glass', 'group=21st', 'group=21st&preview=1',
    'group=creator', 'group=community', 'sort=popular', 'sort=latest']
  if (exhaustive) {
    for (const group of ['all','glass','community','21st','creator']) {
      for (const sort of ['featured','popular','latest']) {
        for (const page of [1,2,3,4,999]) queries.push(new URLSearchParams({group,sort,page}).toString())
      }
    }
    for (const query of ['group=21st&category=forms&preview=1', 'group=21st&category=ai&page=9',
      'category=buttons', 'category=cards&sort=popular', 'group=creator&sort=latest', 'preview=1']) queries.push(query)
  }
  const cases = queries.map(query => ({
    method:'GET', path:target(query), status:200, type, body:browse(new URLSearchParams(query)),
  }))
  return { name, state, cases, related, visible, localized }
}

const batches = [
  await httpCases(),
  stage('enabled',defaults,true),
  stage('hidden',{ ...defaults, revision:2,
    hidden:['button','sample-orbit-study','scene-login','site-tide','sw-0',id(1),...sites] }),
  stage('restored',{ ...defaults, revision:3 }),
  // No revision bump on a source switch, an import or a ranking update.
  stage('disabled',{ ...defaults, revision:3, libraryEnabled:false, motionEnabled:false }),
  stage('webOnly',{ ...defaults, revision:3, aiSources:[] }),
  stage('reimported',{ ...defaults, revision:3, library:library.slice(2) }),
  stage('updated',{ ...defaults, revision:3, picks:[], rank:[], refreshIn:null }),
  stage('revoked',{ ...defaults, revision:4, aiGrants:['sw-6','sw-7'], works:[{...works[0], ai:false},...works.slice(1)] }),
]
writeFileSync(join(out,'oracle.json'), JSON.stringify(batches))

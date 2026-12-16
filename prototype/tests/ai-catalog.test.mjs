import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAICatalog } from '../src/ai-catalog.mjs'

const component = '21st-00000000000000000001'
const siteId = 'ms-00000000000000000001'
const origin = 'http://localhost:4186'
const upstream = 'https://liquidglass.onemorethink.dev'

function fixture(t) {
  const site = mkdtempSync(join(tmpdir(), 'swan-ai-'))
  t.after(() => rmSync(site, { recursive:true, force:true }))
  for (const dir of ['docs', 'en/docs', 'r']) mkdirSync(join(site, dir), { recursive:true })
  writeFileSync(join(site, 'docs/button.md'), '玻璃按钮\n' + upstream + '/docs/button')
  writeFileSync(join(site, 'en/docs/button.md'), 'GlassButton\n' + upstream + '/r/button.json')
  writeFileSync(join(site, 'r/button.json'), JSON.stringify({
    docs:upstream + '/docs/button', dependencies:['react'],
    files:[{ path:'src\\glass-button.tsx', content:'// ' + upstream + '/docs/button' }],
  }))
  writeFileSync(join(site, 'LICENSE.txt'), 'MIT')
  const components = [{ id:component, title:'Glass Sign In', category:'auth', author:'Example', tags:['forms'] }]
  const sites = [{ id:siteId, title:'Jack Portfolio', slug:'jack-portfolio', category:'Portfolio', type:'website', html:true }]
  let htmlReads = 0
  const library = {
    index:() => JSON.stringify(components),
    get:id => ({
      ...components.find(c => c.id === id), url:'https://21st.dev/example',
      license:'MIT', files:id === component ? [{path:'login.tsx',content:'const Login = () => null'}] : [],
    }),
  }
  const motion = {
    index:() => JSON.stringify(sites),
    get:id => ({ ...sites.find(s => s.id === id), prompt:'Portfolio prompt', url:'https://motionsites.ai/example' }),
    html:() => { htmlReads++; return '<main>Portfolio</main>' },
  }
  return { ai:createAICatalog({ library, motion, site }), components, sites, reads:() => htmlReads }
}

test('统一目录支持五个来源、多语言搜索、分页和导入后的更新', t => {
  const { ai, components } = fixture(t)
  const { counts, total } = ai.overview()
  assert.ok(counts.glass > 0 && counts.community > 0 && counts.inspiration > 0)
  assert.equal(counts['21st'], 1)
  assert.equal(counts.motionsites, 1)
  assert.equal(total, Object.values(counts).reduce((a, n) => a + n, 0))
  assert.equal(ai.search({q:'玻璃按钮'}).items[0].id, 'button')
  assert.equal(ai.search({ q:'Liquid Glass UI', source:'glass' }).total, counts.glass)
  assert.equal(ai.search({ q:'bilalgursen', source:'glass' }).total, counts.glass)
  assert.equal(ai.search({q:'作品集'}).items[0].id, siteId)
  assert.equal(ai.search({q:'ポートフォリオ', locale:'ja'}).items[0].path, '/ja/sites?item=' + siteId)
  assert.equal(ai.search({q:'登录', source:'21st'}).items[0].path, '/components/21st?item=' + component)
  assert.equal(ai.search({q:'버튼', locale:'ko'}).items[0].title, '버튼')
  assert.equal(ai.search({q:'giriş', source:'inspiration', locale:'tr'}).items[0].id, 'scene-login')
  assert.equal(ai.search({limit:1, offset:1}).items[0].id, ai.search().items[1].id)
  assert.equal(ai.search({source:'accounts'}).total, 0)
  components.length = 0
  assert.equal(ai.overview().total, total - 1)
  assert.equal(ai.get({id:component}), undefined)
})

test('玻璃组件默认使用本地化文档并在内容分页前适配本站域名，源码不变', t => {
  const { ai } = fixture(t)
  const id = 'button'
  const item = ai.get({id})
  assert.equal(item.project, 'Liquid Glass UI')
  assert.equal(item.author, 'Bilal Abdullah Gürşen')
  assert.equal(item.url, 'https://github.com/bilalgursen/liquid-glass')
  assert.equal(item.license, 'MIT')
  const docs = ai.get({ id, locale:'en', origin })
  assert.equal(docs.file, 'docs/button.md')
  assert.equal(docs.path, '/en/components/button')
  assert.equal(docs.content, 'GlassButton\n' + origin + '/r/button.json')
  assert.equal(docs.registryPath, '/r/button.json')
  assert.equal(ai.get({id,origin}).content, '玻璃按钮\n' + origin + '/docs/button')
  const part = ai.get({ id, locale:'en', origin, offset:12, limit:6 })
  assert.equal(part.total, docs.content.length)
  assert.equal(part.content, docs.content.slice(12, 18))
  const registry = ai.get({ id, file:'r/button.json', origin })
  assert.equal(JSON.parse(registry.content).docs, origin + '/docs/button')
  assert.equal(ai.get({ id, file:'src/glass-button.tsx', origin }).content, '// ' + upstream + '/docs/button')
  assert.equal(ai.get({ id, file:'LICENSE.txt' }).content, 'MIT')
  assert.equal(ai.get({ id, file:'../../server.mjs' }), undefined)
  assert.equal(ai.get({ id:'../.data/swan.db' }), undefined)
  assert.equal(ai.get({ id, locale:'../en' }).path, '/components/button')
})

test('社区源码和设计流程保留各自的来源、授权和关联组件', t => {
  const { ai } = fixture(t)
  const community = ai.get({id:'sample-glass-sign-in'})
  assert.equal(community.file, 'LiquidGlassSignIn.tsx')
  assert.equal(community.license, 'MIT')
  assert.ok(community.content.includes(community.author))
  const scene = ai.get({id:'scene-login', locale:'ja'})
  assert.equal(scene.file, 'flow.md')
  assert.match(scene.content, /mobbin\.com/)
  assert.ok(scene.content.includes('/ja/components/button'))
  assert.ok(scene.content.includes(scene.title))
})

test('导入记录按需读取原文件，缺少源码时说明缺失并保留原始链接', t => {
  const { ai, components, sites, reads } = fixture(t)
  const detail = ai.get({id:component})
  assert.equal(detail.author, 'Example')
  assert.equal(detail.file, 'login.tsx')
  assert.equal(detail.content, 'const Login = () => null')
  const empty = '21st-00000000000000000002'
  components.push({...components[0], id:empty})
  const fallback = ai.get({id:empty})
  assert.equal(fallback.sourceAvailable, false)
  assert.ok(fallback.content.includes(fallback.url))
  const prompt = ai.get({id:siteId})
  assert.deepEqual(prompt.files, ['prompt.md', 'index.html'])
  assert.equal(prompt.content, 'Portfolio prompt')
  assert.equal(reads(), 0)
  assert.equal(ai.get({id:siteId,file:'index.html'}).content, '<main>Portfolio</main>')
  assert.equal(reads(), 1)
  sites[0].html = false
  assert.deepEqual(ai.get({id:siteId}).files, ['prompt.md'])
  assert.equal(ai.get({id:siteId,file:'index.html'}), undefined)
})

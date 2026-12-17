import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES } from '../src/site/i18n.ts'
import { publicSearchPhrase } from '../src/site/collection/search-terms.ts'
import { createSearchDocument, createSearchQuery } from '../src/site/collection/search.ts'
import { applyRecommendationControls } from '../src/site/collection/search-preferences.ts'
import { categories } from '../src/site/collection/classify.ts'
import { searchCatalog, snapshotDocument, indexCreators } from '../src/site/collection/search-catalog.ts'
import { declaredDetails } from '../src/site/collection/search-meta.ts'
import { filterLabels } from '../src/site/collection/search-filter-labels.ts'
import { resumeScroll } from '../src/site/collection/return-scroll.ts'
import * as grid from '../src/site/collection/grid.ts'
import * as filters from '../src/site/collection/search-filters.ts'

// Exercise the actual handlers without starting a server, loading WebGL or
// touching browser storage. Keep state and memo dependencies across renders.
async function fixture(file, name, bindings = {}) {
  const source = readFileSync(new URL('../src/site/collection/' + file, import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, file, { jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' } })
  const slots = [], elements = []
  let cursor = 0
  const context = {
    element(type, props, ...children) { const el = { type, ...props, children }; elements.push(el); return el },
    fragment: 'fragment', GlassButton: 'button', GlassButtonGroupItem: 'item', GlassTabs: 'tabs',
    useId: () => 'id', useHydrated: () => true, useEffect() {},
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initial
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next }]
    },
    useRef(initial) { return slots[cursor++] ??= { current: initial } },
    useMemo(compute, deps) {
      const index = cursor++
      if (!slots[index] || deps.some((value, i) => !Object.is(value, slots[index].deps[i]))) slots[index] = { deps, value: compute() }
      return slots[index]?.value
    },
    publicSearchPhrase, resumeScroll, useElementScrollRestoration: () => undefined, ...bindings,
  }
  runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, ''), context)
  return {
    context,
    render(props) { cursor = elements.length = 0; return context[name](props) },
    find: type => elements.find(el => el.type === type),
    all: type => elements.filter(el => el.type === type),
    byClass: name => elements.find(el => el.className?.split(' ').includes(name)),
  }
}

test('清空路由不重放旧词，水合期间的新输入优先于旧链接', async () => {
  let hydrated = false
  const route = { pathname: '/tr/sites', state: {}, search: {} }
  const writes = []
  const search = await fixture('search-local.ts', 'useLocalSearch', {
    crypto, useHydrated: () => hydrated, useLocation: ({ select }) => select(route),
    useRouterState: ({ select }) => select({ status: 'idle' }), useEffect: effect => effect(),
    useNavigate: () => next => { writes.push(next); Object.assign(route, next) },
  })
  const render = () => search.render({ section: 'sites', search: route.search })
  const phrase = 'local-only-123'
  render().setQuery(phrase)
  assert.equal(writes.length, 0)
  hydrated = true
  route.search = { q: 'old', source: 'project', page: 3 }
  render()
  const state = route.state
  assert.match(state.localSearch, /^sites-/)
  assert.equal(route.search.q, undefined)
  assert.equal(route.search.page, undefined)
  assert.equal(route.search.source, 'project')
  assert.equal(render().query, phrase)
  route.search = {}
  assert.equal(render().query, phrase)
  route.state = {}
  render()
  assert.equal(render().query, '')
  assert.equal(writes.length, 1)
  assert.ok(!JSON.stringify(writes).includes(phrase))
  route.state = state
  render()
  assert.equal(render().query, phrase)
  render().setQuery('')
  assert.equal(render().query, '')
})

test('组件和灵感的查看全部使用独立令牌，不能抢占已有筛选或覆盖返回时的搜索词', async () => {
  for (const [from, to] of [['components','inspiration'], ['inspiration','components']]) {
    const route = { pathname:'/' + from, search:{}, state:{} }
    const local = await fixture('search-local.ts', 'useLocalSearch', {
      crypto, useLocation: ({ select }) => select(route), useEffect: effect => effect(),
      useRouterState: ({ select }) => select({ status:'idle' }), useNavigate: () => next => Object.assign(route, next),
    })
    const render = section => local.render({ section, search:route.search })
    render(from).setQuery('private phrase')
    const source = route.state
    const { localSearch } = local.context.adoptLocalSearch(to, source)
    assert.ok(localSearch.startsWith(to + '-'))
    route.pathname = '/ja/' + to
    route.search = to === 'components' ? { stack:'react' } : { platform:'mobile' }
    render(to)
    assert.equal(render(to).query, '')
    route.search = {}
    route.state = { localSearch }
    render(to)
    assert.equal(render(to).query, 'private phrase')
    render(to).setQuery('changed phrase')
    assert.equal(local.context.readLocalSearch(source), 'private phrase')
    assert.equal(local.context.readLocalSearch(route.state), 'changed phrase')
    assert.ok(!JSON.stringify(route).includes('phrase'))
  }
})

test('搜索建议优先响应 Escape，持续按键与输入法不会清词', async () => {
  let value = 'log'
  const field = await fixture('search-field.tsx', 'SearchField', {
    LOCALES, createSearchDocument, createSearchQuery, HugeiconsIcon:'icon', Search01Icon:1, GlassInput:'input',
  })
  function input() {
    field.render({ section:'components', locale:'en', value, onValueChange: next => { value = next } })
    return field.find('input')
  }
  const escape = { key:'Escape', nativeEvent:{}, preventDefault() {} }
  input().onFocus()
  assert.equal(input()['aria-expanded'], true)
  input().onKeyDown(escape)
  assert.equal(input()['aria-expanded'], false)
  input().onKeyDown({ ...escape, repeat:true })
  input().onKeyDown({ ...escape, nativeEvent:{ isComposing:true } })
  assert.equal(value, 'log')
  input().onKeyDown(escape)
  assert.equal(value, '')
})

test('推荐提示逐字保留标题，当前列表无隐藏项时可单独撤销', async () => {
  const prefs = { enabled:true, dismissed:['elsewhere'], focus:'balanced' }
  const row = id => ({ item:{ id, title:'Title $&' }, reason:'pin' })
  const data = { items:[row('a')], recent:[row('b')], window:7 }
  const related = await fixture('related.tsx', 'Related', {
    applyRecommendationControls, useData: () => ({ data }), useTheme: () => [], usePublication: () => ({}),
    usePrivacy: () => ({}), titleFor: item => item.title, ResourceCard:'card', SaveComponent:'save',
    useRecommendationPreferences: () => ({ prefs, dismiss: id => prefs.dismissed.push(id), restore: () => prefs.dismissed.pop() }),
  })
  for (const locale of LOCALES) {
    related.render({ locale })
    assert.equal(related.byClass('sw-rec-status'), undefined)
    const button = related.byClass('sw-rec-dislike')
    assert.equal(button['aria-label'], button['data-swan-hint'])
    assert.ok(button['aria-label'].includes('Title $&'))
  }
  related.byClass('sw-rec-dislike').onClick()
  related.find('tabs').onValueChange('new')
  related.render({ locale:'en' })
  assert.ok(related.byClass('sw-rec-status'))
  assert.equal(related.byClass('sw-rec-status').children[0], false)
  related.byClass('sw-rec-status').children[1].onClick()
  related.render({ locale:'en' })
  assert.equal(related.byClass('sw-rec-status'), undefined)
})

test('空结果仍保留全库有效的高级筛选，逐字输入不重建全量目录，缺少声明时不清筛选', async () => {
  const info = { id:'sample', title:'Word', category:'buttons', author:'Author', tags:[] }
  const entries = [{ kind:'snapshot', id:info.id, info, document:snapshotDocument(info) }]
  const hidden = new Set(), works = [], writes = []
  const search = { effect:'gsap', group:'21st' }
  let facts = new Map([[info.id, declaredDetails('MIT',['gsap'])]])
  let query = 'xyzzy', scans = 0
  const empty = () => ({})
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => false,
    useLocation: ({ select }) => select({ search }), useNavigate: () => next => writes.push(next),
    useLocalSearch: () => ({ query, ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:works }), useSearchMeasure() {},
    useSnapshot: () => ({ entries }), useDeclaredFacts: () => ({ facts }), useDiscovery:empty,
    usePopularity:empty, arranged: () => [], asEntry: entry => entry, column:'',
    searchCatalog(text, ...args) { if (!text) scans++; return searchCatalog(text, ...args) },
    FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls', VisualFinder:'visual', FeedbackLink:'feedback',
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  render()
  assert.ok(gallery.byClass('sw-none'))
  query += 'a'
  render()
  assert.equal(scans, 1)
  facts = new Map()
  render()
  assert.equal(writes.length, 0)
  facts = new Map([[info.id, declaredDetails('MIT',['react'])]])
  render()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].search.effect, undefined)
})

test('高级筛选同步桌面分类、手机分类和预览数量，取消后恢复全量', async () => {
  const empty = () => ({})
  const info = (id, title) => ({ id, title, category:'buttons', author:'Author', tags:[], image:true, count:1, tile:'cover-'+id })
  const a = info('21st-aaaaaaaaaaaaaaaaaaaa', 'GSAP Button')
  const b = info('21st-bbbbbbbbbbbbbbbbbbbb', 'Plain Button')
  const entries = [a, b].map(row => ({ kind:'snapshot', id:row.id, info:row, document:snapshotDocument(row) }))
  const hidden = new Set()
  let search = { group:'21st', effect:'gsap' }
  let facts = new Map([
    [a.id, declaredDetails('MIT',['react','gsap'])],
    [b.id, declaredDetails('MIT',['react'])],
  ])
  const writes = []
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => undefined,
    useLocation: ({ select }) => select({ search }), useNavigate: () => next => writes.push(next),
    useLocalSearch: () => ({ query:'', ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:[] }), useSearchMeasure() {},
    useSnapshot: () => ({ entries, loading:false, failed:false }), useDeclaredFacts: () => ({ facts, loading:false, failed:false, reload(){} }),
    useDiscovery:empty, usePopularity:empty, arranged: () => [], asEntry: entry => entry, column:'',
    searchCatalog, FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls',
    VisualFinder:'visual', FeedbackLink:'feedback', EntryCards:'cards', CatalogPager:'pager',
    SwanSelect:'select', GlassButtonGroup:'group', localizedPath: path => path,
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  const categoryOptions = () => gallery.all('facet').find(el => el.options?.some(option => option.value === 'buttons')).options
  const mobileButtons = () => gallery.all('option').find(el => el.value === 'buttons')
  const previewCount = () => gallery.byClass('sw-preview-count').children[0]
  const cards = () => gallery.find('cards')?.entries.map(entry => entry.id) ?? []

  render()
  assert.deepEqual(cards(), [a.id])
  assert.equal(categoryOptions().find(option => option.value === 'buttons').count, 1)
  assert.equal(categoryOptions().find(option => option.value === 'all').count, 1)
  assert.match(mobileButtons().children.join(''), /\(1\)/)
  assert.equal(previewCount(), 1)
  assert.equal(gallery.find('controls').options.effect.find(row => row.value === 'gsap').count, 1)

  search = { group:'21st' }
  render()
  assert.deepEqual(cards(), [a.id, b.id])
  assert.equal(categoryOptions().find(option => option.value === 'buttons').count, 2)
  assert.equal(categoryOptions().find(option => option.value === 'all').count, 2)
  assert.match(mobileButtons().children.join(''), /\(2\)/)
  assert.equal(previewCount(), 2)

  // Switching or clearing conditions updates only the URL/search state.
  search = { group:'21st', effect:'gsap' }
  render()
  gallery.find('controls').onToggle('effect','gsap')
  assert.equal(writes.at(-1).search.effect, undefined)
  gallery.find('controls').onClear()
  assert.equal(writes.at(-1).search.effect, undefined)
  assert.equal(writes.at(-1).search.stack, undefined)
  assert.equal(writes.at(-1).search.license, undefined)
})

test('高级筛选加载或失败时不把未筛选卡片当命中，保留选择并可重试', async () => {
  const empty = () => ({})
  const info = { id:'21st-cccccccccccccccccccc', title:'Plain Button', category:'buttons', author:'Author', tags:[], image:true, count:1, tile:'cover' }
  const entries = [{ kind:'snapshot', id:info.id, info, document:snapshotDocument(info) }]
  const hidden = new Set()
  let search = { group:'21st', effect:'gsap' }
  let facts = new Map()
  let loading = false
  let failed = false
  let reloads = 0
  const declaredCalls = []
  const snapshotCalls = []
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => false,
    useLocation: ({ select }) => select({ search }), useNavigate: () => () => {},
    useLocalSearch: () => ({ query:'', ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:[] }), useSearchMeasure() {},
    useSnapshot: enabled => { snapshotCalls.push(enabled); return { entries, loading:false, failed:false } },
    useDeclaredFacts: enabled => {
      declaredCalls.push(enabled)
      return { facts, loading, failed, reload: () => { reloads++ } }
    },
    useDiscovery:empty, usePopularity:empty, arranged: () => [], asEntry: entry => entry, column:'',
    searchCatalog, FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls',
    VisualFinder:'visual', FeedbackLink:'feedback', EntryCards:'cards', CatalogPager:'pager',
    SwanSelect:'select', GlassButtonGroup:'group', localizedPath: path => path,
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  const failureStatus = () => gallery.all('p').find(el => el.className?.split(' ').includes('sw-search-status'))

  // Loading: unknown snapshot facts never count as hits; selection and a status stay visible.
  loading = true
  render()
  assert.equal(gallery.find('cards'), undefined)
  assert.ok(gallery.byClass('sw-loading'))
  assert.ok(gallery.all('item').some(el => String(el['aria-label'] || '').includes('GSAP')))
  assert.equal(failureStatus().children[0], filterLabels('en').loading)
  assert.equal(reloads, 0)

  // Failure: keep the selected filter and show explanation plus retry,
  // without treating missing facts as a definite empty result.
  loading = false
  failed = true
  render()
  assert.equal(gallery.find('cards'), undefined)
  assert.equal(gallery.byClass('sw-none'), undefined)
  assert.ok(gallery.all('item').some(el => String(el['aria-label'] || '').includes('GSAP')))
  const status = failureStatus()
  assert.equal(status.children[0], filterLabels('en').failedFiltered)
  assert.equal(status.role, 'alert')
  status.children.find(child => child?.type === 'button').onClick()
  assert.equal(reloads, 1)

  // Ordinary browsing does not request the declared facts index.
  search = { group:'all' }
  render()
  assert.equal(declaredCalls.at(-1), false)
  assert.equal(snapshotCalls.at(-1), false)
})

test('高级筛选失败时暂停空结果与命中统计，原词重试成功后保留条件和其他来源', async () => {
  const empty = () => ({})
  const info = { id:'21st-dddddddddddddddddddd', title:'Pulse Snapshot', category:'buttons', author:'Author', tags:[], image:true, count:1, tile:'cover' }
  const snapshot = { kind:'snapshot', id:info.id, info, document:snapshotDocument(info) }
  const work = { id:'creator-pulse', kind:'component', origin:'original', title:'Pulse Creator', credit:'Maker', author:'Maker', description:'', tags:'', category:'buttons',
    source:'mirror', changes:'', license:'MIT', format:'html', ai:true, published:0, picture:false, creator:'u1' }
  let facts = new Map()
  let failed = true
  let reloads = 0
  const measures = []
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden:new Set() }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => false,
    useLocation: ({ select }) => select({ search:{ group:'all', license:'mit' } }), useNavigate: () => () => {},
    useLocalSearch: () => ({ query:'Pulse', ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:[work] }),
    useSearchMeasure: (term, hits, ready) => measures.push({ term, hits, ready }),
    useSnapshot: () => ({ entries:[snapshot], loading:false, failed:false }),
    useDeclaredFacts: () => ({ facts, loading:false, failed, reload: () => { reloads++ } }),
    useDiscovery:empty, usePopularity:empty, arranged: () => [],
    asEntry: work => ({ id:work.id, kind:'creator', work, slug:work.id, title:{ zh:work.title, en:work.title, ko:work.title, ja:work.title, tr:work.title } }),
    column:'',
    searchCatalog, FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls',
    VisualFinder:'visual', FeedbackLink:'feedback', EntryCards:'cards', CatalogPager:'pager',
    SwanSelect:'select', GlassButtonGroup:'group', localizedPath: path => path,
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  const cards = () => gallery.find('cards')?.entries.map(entry => entry.id) ?? []
  const status = () => gallery.all('p').find(el => el.className?.split(' ').includes('sw-search-status'))

  render()
  assert.deepEqual(cards(), ['creator-pulse'])
  assert.ok(gallery.all('item').some(el => String(el['aria-label'] || '').includes('MIT')))
  assert.equal(gallery.find('controls').factsFiltered, true)
  assert.equal(status().children[0], filterLabels('en').failedFiltered)
  assert.equal(status().role, 'alert')
  assert.equal(measures.at(-1).term, 'Pulse')
  assert.equal(measures.at(-1).ready, false)

  status().children.find(child => child?.type === 'button').onClick()
  assert.equal(reloads, 1)
  facts = new Map([[info.id, declaredDetails('MIT',['react','gsap'])]])
  failed = false
  render()
  assert.deepEqual(cards().sort(), ['creator-pulse', info.id].sort())
  assert.ok(gallery.all('item').some(el => String(el['aria-label'] || '').includes('MIT')))
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(status(), undefined)
  assert.equal(measures.at(-1).term, 'Pulse')
  assert.equal(measures.at(-1).ready, true)
  assert.ok(measures.at(-1).hits >= 1)
})

test('高级面板打开或条件清空时 21st 卡片保持可见，失败时不误称结果隐藏', async () => {
  const empty = () => ({})
  const info = { id:'21st-eeeeeeeeeeeeeeeeeeee', title:'Plain Snapshot', category:'buttons', author:'Author', tags:[], image:true, count:1, tile:'cover' }
  const snapshot = { kind:'snapshot', id:info.id, info, document:snapshotDocument(info) }
  const measures = []
  let search = { group:'21st' }
  let loading = true
  let failed = false
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden:new Set() }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => false,
    useLocation: ({ select }) => select({ search }), useNavigate: () => () => {},
    useLocalSearch: () => ({ query:'Plain', ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:[] }),
    useSearchMeasure: (term, hits, ready) => measures.push({ term, hits, ready }),
    useSnapshot: () => ({ entries:[snapshot], loading:false, failed:false }),
    useDeclaredFacts: () => ({ facts:new Map(), loading, failed, reload(){} }),
    useDiscovery:empty, usePopularity:empty, arranged: () => [], asEntry: entry => entry, column:'',
    searchCatalog, FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls',
    VisualFinder:'visual', FeedbackLink:'feedback', EntryCards:'cards', CatalogPager:'pager',
    SwanSelect:'select', GlassButtonGroup:'group', localizedPath: path => path,
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  const status = () => gallery.all('p').find(el => el.className?.split(' ').includes('sw-search-status'))

  // Facts loading with no active discovery filters keeps the 21st grid and stats complete.
  render()
  assert.deepEqual(gallery.find('cards').entries.map(entry => entry.id), [info.id])
  assert.equal(gallery.byClass('sw-loading'), undefined)
  assert.equal(gallery.find('controls').loading, true)
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(measures.at(-1).ready, true)

  loading = false
  failed = true
  render()
  assert.deepEqual(gallery.find('cards').entries.map(entry => entry.id), [info.id])
  assert.equal(status(), undefined)
  assert.equal(gallery.find('controls').failed, true)
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(measures.at(-1).ready, true)

  // Opening the panel without conditions keeps cards and neutral copy.
  gallery.find('controls').onOpenChange(true)
  render()
  assert.deepEqual(gallery.find('cards').entries.map(entry => entry.id), [info.id])
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(status(), undefined)

  // Adding an active condition makes the missing 21st facts relevant again.
  search = { group:'21st', effect:'gsap' }
  render()
  assert.equal(gallery.find('cards'), undefined)
  assert.equal(gallery.byClass('sw-none'), undefined)
  assert.equal(gallery.find('controls').factsFiltered, true)
  assert.equal(measures.at(-1).ready, false)

  // Clearing conditions restores the 21st cards and neutral failure copy.
  search = { group:'21st' }
  render()
  assert.deepEqual(gallery.find('cards').entries.map(entry => entry.id), [info.id])
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(gallery.byClass('sw-none'), undefined)
  assert.equal(status(), undefined)
  assert.equal(measures.at(-1).ready, true)
})

test('当前范围不包含未知 21st 快照时，事实失败不阻断空结果与统计', async () => {
  const empty = () => ({})
  const info = { id:'21st-ffffffffffffffffffff', title:'Relevant Snapshot', category:'buttons', author:'Author', tags:[], image:true, count:1, tile:'cover' }
  const snapshot = { kind:'snapshot', id:info.id, info, document:snapshotDocument(info) }
  const work = { id:'creator-pulse', kind:'component', origin:'original', title:'Pulse Creator', credit:'Maker', author:'Maker', description:'', tags:'', category:'buttons',
    source:'mirror', changes:'', license:'MIT', format:'html', ai:true, published:0, picture:false, creator:'u1' }
  const measures = []
  const gallery = await fixture('gallery.tsx', 'Gallery', {
    ...grid, ...filters, categories, collection:[], indexCreators,
    labels:empty, searchLabels:empty, filterLabels, communityWords:empty, siteWords:empty,
    usePublication: () => ({ hidden:new Set() }), useDiscoveryDensity: () => ['a'], useCompactFilters: () => false,
    useLocation: ({ select }) => select({ search:{ group:'creator', stack:'vue' } }), useNavigate: () => () => {},
    useLocalSearch: () => ({ query:'', ready:true, state:{} }), useDeferredValue: value => value, useEffect: fn => fn(),
    useVisualFinder:empty, useBrowse:empty, useSearchWorks: () => ({ data:[work] }),
    useSearchMeasure: (term, hits, ready) => measures.push({ term, hits, ready }),
    useSnapshot: () => ({ entries:[snapshot], loading:false, failed:false }),
    useDeclaredFacts: () => ({ facts:new Map(), loading:false, failed:true, reload(){} }),
    useDiscovery:empty, usePopularity:empty, arranged: () => [],
    asEntry: work => ({ id:work.id, kind:'creator', work, slug:work.id, title:{ zh:work.title, en:work.title, ko:work.title, ja:work.title, tr:work.title } }),
    column:'',
    searchCatalog, FacetTabs:'facet', SearchField:'field', DiscoveryFilterControls:'controls',
    VisualFinder:'visual', FeedbackLink:'feedback', EntryCards:'cards', CatalogPager:'pager',
    SwanSelect:'select', GlassButtonGroup:'group', localizedPath: path => path,
  })
  const render = () => gallery.render({ section:'components', locale:'en' })
  render()
  assert.equal(gallery.find('cards'), undefined)
  assert.ok(gallery.byClass('sw-none'))
  assert.equal(gallery.all('p').some(el => el.className?.split(' ').includes('sw-search-status')), false)
  assert.equal(gallery.find('controls').failed, true)
  assert.equal(gallery.find('controls').factsFiltered, false)
  assert.equal(measures.at(-1).ready, true)
})

test('高级筛选失败文案按范围与生效条件区分并覆盖五语', async () => {
  const cases = [
    [0, false, 'failed'],
    [1, false, 'failed'],
    [1, true, 'failedFiltered'],
    [0, true, 'failed'],
  ]
  for (const locale of LOCALES) {
    const labels = filterLabels(locale)
    const controls = await fixture('search-advanced.tsx', 'DiscoveryFilterControls', {
      filterLabels, GlassButtonGroup:'group', GlassButtonGroupSeparator:'sep',
    })
    for (const [activeCount, factsFiltered, key] of cases) {
      controls.render({
        locale, visual:null, open:true, onOpenChange() {},
        filters:{ stack:[], effect:[], license:[] }, options:{ stack:[], effect:[], license:[] },
        activeCount, loading:false, failed:true, factsFiltered, retry() {}, density:'a', onDensity() {}, onToggle() {}, onClear() {},
      })
      const status = controls.byClass('sw-facts-status')
      assert.equal(status.children[0].children[0], labels[key])
      assert.notEqual(labels.failed, labels.failedFiltered)
      assert.ok(!labels.failed.includes('21st'), locale)
      assert.ok(labels.failedFiltered.includes('21st'), locale)
    }
  }
})

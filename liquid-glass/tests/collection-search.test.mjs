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
    publicSearchPhrase, ...bindings,
  }
  runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, ''), context)
  return {
    context,
    render(props) { cursor = elements.length = 0; return context[name](props) },
    find: type => elements.find(el => el.type === type),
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

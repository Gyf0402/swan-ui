import { FeedbackLink } from '../space/feedback-link'
import { useSearchMeasure } from '../activity'
import { arranged, useDiscovery } from '../space/discovery'
import { SwanSelect } from '@/site/controls/choice'
import { useElementScrollRestoration, useHydrated, useLocation, useNavigate } from '@tanstack/react-router'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroupItem, GlassTabs } from '@/components/liquid-glass'
import { buildGrid, groups, pageSize, unavailableSources, type Filter, type Result } from './grid'
import { useBrowse } from './browse'
import { column } from '../chrome'
import { usePublication } from '../publication'
import { localizedPath, localeParam, type Locale } from '../i18n'
import { collection } from './catalog'
import { EntryCards } from './cards'
import { CatalogPager, FacetTabs, useCompactFilters } from './catalog-controls'
import { siteWords } from './site-words'
import { GlassCredit } from './glass-credit'
import { labels, type Section } from './labels'
import { resumeScroll } from './return-scroll'
import { categories, type Category } from './classify'
import { useSnapshot } from './snapshot'
import { words as communityWords } from '../space/words'
import { asEntry } from '../space/model'
import { SearchField } from './search-field'
import { VisualFinder, useVisualFinder } from './search-image'
import { adoptLocalSearch, useLocalSearch } from './search-local'
import { searchLabels } from './search-labels'
import { useSearchWorks, usePopularity } from './search-source'
import { indexCreators, searchCatalog } from './search-catalog'
import { DiscoveryFilterControls } from './search-advanced'
import { filterLabels, formatRelaxSuggestion } from './search-filter-labels'
import { useDeclaredFacts } from './search-facts'
import {
  activeDiscoveryFilters, discoveryMatcher, encodeDiscoveryFilters, factOptions, filterDiscovery,
  parseDiscoveryFilters, sameDiscoveryFilters, availableDiscoveryFilters, suggestFilterRelaxation,
  type DiscoveryFacet, type FactCounts, type RelaxTarget,
} from './search-filters'
import { useDiscoveryDensity } from './search-preferences'
import './collection.css'

const categoryKeys = Object.keys(categories) as Category[]
const emptyRanking: string[] = []
const emptyCounts:FactCounts={stack:{},effect:{},license:{}}
const emptySearch:Record<string,unknown>={}

export function Gallery({ section, locale }: { section: Section; locale: Locale }) {
  const t = labels(locale)
  const copy = searchLabels(locale)
  const filterText = filterLabels(locale)
  const { hidden } = usePublication()
  const [advancedOpen,setAdvancedOpen]=useState(false)
  const [density,setDensity]=useDiscoveryDensity()
  const communityText = communityWords(locale)
  const visible = useMemo(()=>collection.filter(entry => !hidden.has(entry.id)),[hidden])
  const isLibrary = section === 'components'
  const compact = useCompactFilters()
  const sourceLabel = siteWords(locale).sources
  const hydrated = useHydrated()
  // The entry's own offset, kept by the router. Reading it is also how we know
  // this render is a return to a list the reader had already scrolled.
  const savedScroll = useElementScrollRestoration({ getElement: () => window })
  const scrollKey = useLocation({ select: l => l.state?.__TSR_key || l.href })
  const groupName = (key:Filter) => key === '21st' ? '21st' : key==='creator'?communityText.creator:t[key]
  const locatedSearch = useLocation({ select: l => l.search }) as Record<string, unknown>
  // Static pages are rendered without query parameters. Keep the hydration
  // pass on that same shape, then apply the URL-backed controls immediately
  // after hydration so selected menus never disagree with the server HTML.
  const search = hydrated ? locatedSearch : emptySearch
  const navigate = useNavigate()
  const {query:q, setQuery, state, ready:searchReady} = useLocalSearch({section,search})
  const visual = useVisualFinder(isLibrary && hydrated)
  const visualActive = visual.active
  // The filter controls and result counts share the same location snapshot.
  const discovery = useMemo(()=>parseDiscoveryFilters(search),[search.stack,search.effect,search.license])
  const discoveryCount = activeDiscoveryFilters(discovery)
  const advancedActive = isLibrary && discoveryCount>0
  const advancedVisible = isLibrary && (advancedOpen||advancedActive)
  const sort = search.sort === 'latest' || search.sort === 'popular' ? search.sort : 'featured'
  const selected = groups.find(key=>key===search.group)??'all'
  const cat = categoryKeys.find(key=>key===search.category)
  const number = Number(search.page)
  const requested = Number.isSafeInteger(number) && number>0 ? number : 1
  const migratingQuery = typeof search.q === 'string' && !!search.q.trim()
  const searching = !!q.trim() || visualActive || migratingQuery
  const requestedPreview = selected==='21st' && Number(search.preview)===1
  const remote = useBrowse(isLibrary && hydrated && !searching && !advancedVisible,{group:selected,category:cat,sort,page:requested,preview:requestedPreview})
  const direct = remote.data
  const wantsLocal = hydrated && (searching || advancedVisible || !isLibrary || remote.failed)
  const creators = useSearchWorks(wantsLocal && !(isLibrary && visualActive))
  const posts = useMemo(()=>indexCreators((creators.data ?? []).map(asEntry)),[creators.data])
  const snapshot = useSnapshot(hydrated && (searching || remote.failed || advancedVisible))
  const declared = useDeclaredFacts(hydrated && isLibrary && advancedVisible)
  const picks = useDiscovery(wantsLocal && sort==='featured' && !visualActive)
  const popularity = usePopularity(wantsLocal && sort==='popular' && isLibrary)
  const ranking = popularity.data ?? emptyRanking
  const editorial = useMemo(()=>arranged(picks.data).map(row=>row.id),[picks.data])
  const unavailable = useMemo(() => !isLibrary || visualActive ? [] : unavailableSources({
    totals: direct?.sources,
    archiveSize: wantsLocal && !snapshot.loading && !snapshot.failed ? snapshot.entries.length : undefined,
    works: creators.data,
    builtins: wantsLocal ? visible : undefined,
  }), [isLibrary, visualActive, direct?.sources, wantsLocal, snapshot.loading, snapshot.failed, snapshot.entries.length, creators.data, visible])
  const staleSource = unavailable.includes(selected)
  // Do not flash an obsolete preview toggle and filter row while adopting a
  // saved search. On small screens those two controls can shift every card.
  const checkingSource = isLibrary && searching && !visualActive &&
    ((selected === '21st' && snapshot.loading) || (selected === 'creator' && creators.loading))
  const preview = !staleSource && requestedPreview
  const group=staleSource?'all':selected
  const category=staleSource?undefined:cat
  const platform = search.platform === 'web' || search.platform === 'mobile' ? search.platform : 'allScenes'
  function update(next: Record<string, string | number | undefined>, resetScroll = true) {
    const nextSearch: Record<string, unknown> = { ...search, q:undefined, page:undefined, ...next }
    void navigate({ to: '.', search: nextSearch, state, replace: true, resetScroll })
  }
  const ownDiscovery = encodeDiscoveryFilters(discovery)
  useEffect(() => {
    if (!searchReady) return
    const discoveryDirty = isLibrary && (['stack','effect','license'] as const).some(key => {
      const raw = search[key]
      if (raw === undefined) return false
      const text = Array.isArray(raw) ? raw.join(',') : String(raw)
      return text !== (ownDiscovery[key] ?? '')
    })
    const foreignDiscovery = !isLibrary && (search.stack!==undefined||search.effect!==undefined||search.license!==undefined)
    const platformDirty = isLibrary ? search.platform!==undefined :
      search.platform!==undefined&&search.platform!=='web'&&search.platform!=='mobile'
    if (!staleSource && !discoveryDirty && !foreignDiscovery && !platformDirty) return
    const next: Record<string, unknown> = { ...search, q:undefined }
    if (staleSource) Object.assign(next, {group:undefined, category:undefined, page:undefined, preview:undefined})
    if (isLibrary && discoveryDirty) Object.assign(next, ownDiscovery)
    if (foreignDiscovery) { next.stack=undefined; next.effect=undefined; next.license=undefined }
    if (platformDirty) next.platform=undefined
    void navigate({ to: '.', search: next, state, replace: true, resetScroll: false })
  }, [searchReady, staleSource, isLibrary, search, state.localSearch, navigate])
  // Picture search only indexes components with locally rendered covers. When
  // it starts from another source filter, return to the combined catalogue so
  // the matching covers are not hidden behind an incompatible tab.
  const visualWasActive = useRef(false)
  useEffect(() => {
    if (visualActive && !visualWasActive.current &&
      ((group !== 'all' && group !== '21st') || category || preview)) {
      update({ group:undefined, category:undefined, preview:undefined })
    }
    visualWasActive.current = visualActive
  }, [visualActive])
  function clearFilters(resetScroll = true) {
    update({ sort: undefined, platform: undefined, group: undefined, category: undefined, preview: undefined,
      stack: undefined, effect: undefined, license: undefined }, resetScroll)
    setAdvancedOpen(false)
  }
  function reset() {
    const preserve = searching && filteredView && !visualActive
    if (q && !preserve) setQuery('')
    if (visualActive) visual.clear()
    clearFilters()
  }

  // Keep the search work separate from pagination, the source menus and picks.
  const deferred=useDeferredValue(q.trim())
  // Only a complete, unfiltered inventory can invalidate a bookmarked facet.
  // Keep this independent of keystrokes, source/category and picture matches.
  const canValidate = advancedActive && !visualActive && !snapshot.loading && !snapshot.failed &&
    creators.data !== undefined && !declared.loading && !declared.failed
  const inventory=useMemo(()=>canValidate ? searchCatalog('',visible,posts,snapshot.entries) : undefined,
    [canValidate,visible,posts,snapshot.entries])
  const catalog=useMemo(()=>!deferred && inventory ? inventory : searchCatalog(deferred,visible,posts,snapshot.entries),
    [deferred,inventory,visible,posts,snapshot.entries])
  const visualScores=visual.scores
  const {library,scenes,ideas,scores}=useMemo(()=>{
    if (!visualActive) return catalog
    if (!visualScores) return {library:[],scenes:[],ideas:[],scores:new Map<string,number>()}
    const rows=catalog.library.filter(entry=>entry.kind==='snapshot'&&visualScores.has(entry.id))
    return {
      library:rows, scenes:[], ideas:[],
      scores:new Map(rows.map(entry=>[entry.id,visualScores.get(entry.id)!])),
    }
  },[catalog,visualActive,visualScores])
  const discoveryFilter=useMemo(()=>isLibrary&&advancedVisible
    ?discoveryMatcher(discovery,declared.facts):undefined,
    [isLibrary,advancedVisible,discovery,declared.facts])
  const baseGrid=useMemo(()=>buildGrid(library,group,category,sort,ranking,editorial,!!deferred||visualActive,preview,scores,discoveryFilter),
    [library,group,category,sort,ranking,editorial,deferred,visualActive,preview,scores,discoveryFilter])
  const factCounts=useMemo(()=>isLibrary&&advancedVisible
    ?filterDiscovery(baseGrid.scope,discovery,declared.facts).counts:emptyCounts,
    [isLibrary,advancedVisible,baseGrid.scope,discovery,declared.facts])
  const validationReady = searchReady && !staleSource && deferred === q.trim() && !!inventory
  const usableDiscovery = useMemo(
    () => (inventory && snapshot.entries.every(row=>declared.facts.has(row.id))
      ? availableDiscoveryFilters(discovery, inventory.library, declared.facts) : discovery),
    [inventory, discovery, snapshot.entries, declared.facts],
  )
  const discoveryReady = !advancedActive || sameDiscoveryFilters(usableDiscovery, discovery)
  useEffect(() => {
    if (!validationReady || discoveryReady) return
    update(encodeDiscoveryFilters(usableDiscovery), false)
  }, [validationReady, discoveryReady, usableDiscovery])
  const grid=baseGrid
  const options=useMemo(()=>factOptions(factCounts,discovery),[factCounts,discovery])
  const flows=useMemo(()=>{
    if (visualActive) return []
    const rows = platform==='allScenes' ? [...ideas,...scenes] :
      scenes.filter(e=>e.kind==='scene' && e.scene.platform===platform)
    const positions = new Map(editorial.map((id,i)=>[id,i]))
    return rows.sort((a,b)=> (deferred ? (scores.get(b.id)??0)-(scores.get(a.id)??0) : 0) ||
      (positions.get(a.id)??editorial.length)-(positions.get(b.id)??editorial.length))
  },[visualActive,platform,ideas,scenes,editorial,deferred,scores])
  const {counts,sources,quiet,previews}=direct??remote.previous??grid
  // Render the complete facet structure from the first frame. Removing options
  // as remote indexes settle changed the sidebar height and produced a late
  // layout shift for users who had chosen the compact four-column density.
  const available = categoryKeys
  const sourceGroups = groups.filter(key => !unavailable.includes(key))
  const filtered:Result[]=isLibrary?grid.filtered:flows
  const total=direct?.total??remote.previous?.total??filtered.length
  const totalPages=Math.max(1,Math.ceil(total/pageSize))
  const page=direct?.page??Math.min(totalPages,staleSource?1:requested)
  const cards=useMemo(()=>direct?.cards??filtered.slice((page-1)*pageSize,page*pageSize),[direct,filtered,page])
  const needsArchive=!!(isLibrary && (group==='all'||group==='21st'||visualActive))
  const unknownSnapshots=useMemo(()=>needsArchive&&library.some(entry=>entry.kind==='snapshot'&&!declared.facts.has(entry.id)),
    [needsArchive,library,declared.facts])
  const needsPosts=isLibrary ? (!visualActive && (group==='all'||group==='creator')) : platform==='allScenes'
  const factsLoading=advancedActive&&declared.loading&&unknownSnapshots
  const pending=(needsArchive&&snapshot.loading)||(needsPosts&&creators.loading)||factsLoading||deferred!==q.trim()||visual.pending
  const failed=(needsArchive&&snapshot.failed)||(needsPosts&&creators.failed)||visual.failed
  const partialFacts=advancedActive&&declared.failed&&unknownSnapshots
  const pendingFacts=factsLoading&&!advancedOpen
  const loading=!!((isLibrary && (!hydrated||remote.loading||staleSource)) || (pending&&!cards.length))
  // Freeze the requested position. A scroll event from a short placeholder
  // can otherwise replace it in the router's history cache before data arrives.
  const returning = useRef<{ target: { scrollX: number; scrollY: number }; clamped?: number } | null>(null)
  useEffect(() => {
    if (!hydrated || !savedScroll || !(savedScroll.scrollY > 0)) return
    returning.current = { target: { ...savedScroll } }
    return () => { returning.current = null }
  }, [scrollKey, hydrated])
  useEffect(() => {
    const pending = returning.current
    if (!pending) return
    const root = document.documentElement
    const intent = new AbortController()
    const stop = () => {
      returning.current = null
      intent.abort()
    }
    for (const event of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
      window.addEventListener(event, stop, { passive: true, capture: true, signal: intent.signal })
    }
    const restore = () => {
      if (returning.current !== pending) return
      const top = window.scrollY, height = root.scrollHeight, viewport = window.innerHeight
      const bottom = Math.max(0, height - viewport)
      if (loading) {
        if (pending.target.scrollY > bottom && Math.abs(top - bottom) <= 1) pending.clamped = top
        return
      }
      const next = resumeScroll(pending.target, { top, height, viewport, clamped: pending.clamped })
      if (next === 'later') return
      stop()
      if (next) window.scrollTo({ top: next.top, left: next.left, behavior: 'instant' })
    }
    restore()
    if (intent.signal.aborted) return
    const observer = new ResizeObserver(restore)
    observer.observe(document.body)
    const frame = requestAnimationFrame(restore)
    const timeout = loading ? undefined : window.setTimeout(stop, 1500)
    const cleanup = () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(timeout)
    }
    intent.signal.addEventListener('abort', cleanup, { once: true })
    return () => intent.abort()
  }, [scrollKey, hydrated, loading, cards.length])
  const partial=!!((loading&&!remote.previous)||pending||failed||partialFacts)
  const filteredView = isLibrary ? !!category||group!=='all'||preview||advancedActive : platform!=='allScenes'
  const relaxComplete = isLibrary && hydrated && wantsLocal && !!deferred && deferred === q.trim() &&
    !visualActive && !visual.pending && !visual.failed &&
    !loading && !pending && !failed && !partial && !partialFacts &&
    !snapshot.loading && !snapshot.failed &&
    !creators.loading && !creators.failed && creators.data !== undefined &&
    !declared.loading && !declared.failed &&
    discoveryReady
  const relax = useMemo(() => {
    if (!relaxComplete || cards.length > 0) return null
    return suggestFilterRelaxation({
      query: deferred,
      entries: library,
      group,
      category,
      preview,
      discovery,
      facts: declared.facts,
      complete: relaxComplete,
    })
  }, [relaxComplete, cards.length, deferred, library, group, category, preview, discovery, declared.facts])
  useSearchMeasure(q,total,hydrated && !visualActive && !pending && !failed && !loading && !partialFacts)
  const sourceCount=(key:Filter)=>(loading&&!remote.previous ||
    (key==='all'||key==='21st')&&(snapshot.loading||snapshot.failed) ||
    (key==='all'||key==='creator')&&(creators.loading||creators.failed)) ? '–' : sources[key]
  const go = (next:number) => {
    if(next!==page)update({page:next === 1 ? undefined : next})
  }
  const extra = deferred && !visualActive ? (isLibrary ? flows : grid.filtered) : null
  const related = useMemo(() => extra?.slice(0,12), [extra])
  function viewAll() {
    // Copy only on a deliberate click. Editing the destination must leave the
    // source history entry intact, and the phrase must never enter the route.
    const transfer = adoptLocalSearch(isLibrary ? 'inspiration' : 'components', state)
    if (!transfer) return
    void navigate({
      to:isLibrary?'/{-$locale}/inspiration':'/{-$locale}/components', params:{locale:localeParam(locale)},
      search:{}, state:{localSearch:transfer.localSearch},
    })
  }
  const source = (value:string) => update({ group: value === 'all' ? undefined : value, category: undefined, preview: undefined })
  const toggleFact = (facet: DiscoveryFacet, raw: string) => {
    const values = discovery[facet] as string[]
    const next = values.includes(raw) ? values.filter(value => value !== raw) : [...values, raw]
    update({ [facet]: next.length ? next.join(',') : undefined }, false)
  }
  const chipLabel = (value:string) => filterText[value as keyof typeof filterText] || value
  const relaxName = (target: RelaxTarget) => {
    if (target === 'effect') return discovery.effect.length === 1 ? chipLabel(discovery.effect[0]) : filterText.effect
    if (target === 'license') return discovery.license.length === 1 ? chipLabel(discovery.license[0]) : filterText.license
    if (target === 'stack') return discovery.stack.length === 1 ? chipLabel(discovery.stack[0]) : filterText.stack
    if (target === 'preview') return copy.previewName
    if (target === 'category') return category ? categories[category][locale] : t.categories
    return groupName(group)
  }
  const applyRelax = (target: RelaxTarget) => {
    if (target === 'effect') update({ effect: undefined })
    else if (target === 'license') update({ license: undefined })
    else if (target === 'stack') update({ stack: undefined })
    else if (target === 'preview') update({ preview: undefined })
    else if (target === 'category') update({ category: undefined })
    else update({ group: undefined })
  }
  const relaxText = relax ? formatRelaxSuggestion(locale, relaxName(relax.target), relax.count) : null
  const chips: {key:string;label:string;remove:()=>void}[] = []
  if (!isLibrary && platform !== 'allScenes') chips.push({key:'platform',label:t[platform],remove:()=>update({platform:undefined},false)})
  if (isLibrary && group !== 'all') chips.push({key:'group',label:groupName(group),remove:()=>update({group:undefined,category:undefined,preview:undefined},false)})
  if (isLibrary && category) chips.push({key:'category',label:categories[category][locale],remove:()=>update({category:undefined},false)})
  if (isLibrary && preview) chips.push({key:'preview',label:copy.previewName,remove:()=>update({preview:undefined},false)})
  for (const facet of ['stack','effect','license'] as const) for (const value of discovery[facet]) {
    chips.push({key:facet+'-'+value,label:chipLabel(value),remove:()=>toggleFact(facet,value)})
  }
  const failures = [
    {failed:remote.failed && location.protocol!=='file:', message:copy.browseFailed, retry:remote.retry},
    {failed:partialFacts&&!advancedOpen, message:filterText.failedFiltered, retry:declared.reload},
    {failed:snapshot.failed, message:t.indexError, retry:snapshot.reload},
    {failed:creators.failed, message:copy.creatorFailed, retry:creators.retry},
    {failed:popularity.failed, message:copy.rankingFailed, retry:popularity.retry},
    {failed:visual.failed, message:copy.visualFailed, retry:visual.retry},
  ]
  return (
    <main className={column + ' sw-gallery'} data-view={section} data-density={isLibrary?density:undefined}>
      {isLibrary && compact !== true && <aside className="sw-filters" aria-label={t.filter} aria-busy={loading || pending || undefined}>
        <div className="sw-filter-panel">
          <FacetTabs label={sourceLabel} value={group} onValueChange={source}
            options={sourceGroups.map(value => ({ value, label: groupName(value), count: sourceCount(value) }))} />
          {unavailable.map(key => <div key={key} className="sw-facet-label sw-missing-source" aria-disabled="true">
            <span>{groupName(key)}</span><span>0</span>
          </div>)}
          <p>{t.categories}</p>
          <FacetTabs label={t.categories} value={category ?? 'all'}
            onValueChange={value => update({ category: value === 'all' || category === value ? undefined : value })}
            options={[
              { value: 'all', label: t.allCategories, count: partial ? '–' : Object.values(counts).reduce((n,v)=>n+(v??0),0) },
              ...available.map(value => ({ value, label: categories[value][locale], count: partial ? '–' : counts[value] ?? 0 })),
            ]} />
        </div>
      </aside>}
      <div className="sw-body">
        <div className="sw-heading">
          <h1 className="font-display">{t[section]}</h1>
          <SearchField locale={locale} section={section} value={q} onValueChange={setQuery}
            placeholder={t.search} clearLabel={t.clear} />
        </div>
        {isLibrary && group === 'glass' && <GlassCredit locale={locale} />}
        <div className="sw-toolbar">
          {isLibrary ? <GlassTabs aria-label={t.filter} size="sm" value={sort}
            options={(['featured', 'latest', 'popular'] as const).map(value => ({ value, label: value==='featured' ? (visualActive ? copy.visualOrder : searching ? copy.relevance : t[value]) : t[value] }))}
            onValueChange={value => update({ sort: value === 'featured' ? undefined : value })} />
            : <GlassTabs aria-label={t.filter} size="sm" value={platform}
              options={(['allScenes', 'web', 'mobile'] as const).map(value => ({ value, label: t[value] }))}
              onValueChange={value => update({ platform: value === 'allScenes' ? undefined : value })} />}
          {isLibrary && <DiscoveryFilterControls locale={locale} open={advancedOpen} onOpenChange={setAdvancedOpen}
            visual={<VisualFinder locale={locale} finder={visual}/>}
            filters={discovery} options={options} activeCount={discoveryCount}
            loading={declared.loading || (advancedVisible && ((needsArchive && snapshot.loading) || (needsPosts && creators.loading)))}
            failed={declared.failed} factsFiltered={partialFacts} retry={declared.reload}
            density={density} onDensity={setDensity} onToggle={toggleFact}
            onClear={()=>update({stack:undefined,effect:undefined,license:undefined},false)}/>}
          {isLibrary&&!checkingSource&&group==='21st'&&<GlassButton size="sm" tempo="quick" material="tinted"
            className={'sw-ready-only ' + (preview ? 'bg-foreground text-background' : 'bg-surface text-foreground')} aria-pressed={preview}
            onClick={()=>update({preview:preview?undefined:1})}>
            <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {preview?<path d="M4 12 9.5 17.5 20 6.5"/>:<><rect x="2.5" y="4" width="19" height="16" rx="4"/><path d="m10 9 5 3-5 3Z" fill="currentColor"/></>}
            </svg>
            {copy.previewName}<span className="sw-preview-count">{partial?'…':previews}</span>
          </GlassButton>}
          {isLibrary && compact !== false && <div className="sw-mobile-filters">
            <SwanSelect className="sw-picker" aria-label={sourceLabel} value={group} onValueChange={value=> source(value)}>
              {sourceGroups.map(k => <option key={k} value={k}>{groupName(k)}</option>)}
            </SwanSelect>
            <SwanSelect className="sw-picker" aria-label={t.categories} value={category ?? ''} onValueChange={value=> update({category:value || undefined})}>
              <option value="">{t.allCategories}</option>
              {available.map(k => <option key={k} value={k}>{categories[k][locale]} ({partial ? "…" : counts[k] ?? 0})</option>)}
            </SwanSelect>
          </div>}
          {isLibrary&&sort==='popular'&&<a className="sw-link" href={localizedPath('/community?tab=hot',locale)}>{communityText.hot} ↗</a>}
          <span className={'sw-current' + (searching || partial ? ' sw-search-count' : '')} role="status" aria-atomic="true">
            {isLibrary ? (visualActive ? copy.visualResults : category ? categories[category][locale] : groupName(group)) : t[platform]} · {partial
              ? (cards.length ? copy.incomplete + ' ' + total : failed||partialFacts ? copy.incomplete : '…') : total}
          </span>
        </div>
        {!checkingSource && chips.length > 0 && <div className="sw-active-filters" aria-label={filterText.active}>
          <span>{filterText.active}</span>
          <div className="sw-active-chips">
            {chips.map(chip => <GlassButtonGroupItem key={chip.key} onClick={chip.remove}
              aria-label={filterText.remove.replace('{name}',chip.label)}>
              <span>{chip.label}</span><svg aria-hidden viewBox="0 0 12 12" width="10" height="10"><path d="m2.5 2.5 7 7m0-7-7 7" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"/></svg>
            </GlassButtonGroupItem>)}
          </div>
          <GlassButton size="sm" material="tinted" className="sw-clear-filters bg-surface text-foreground" onClick={()=>clearFilters()}>{filterText.clear}</GlassButton>
        </div>}
        {visualActive && <p className="sw-note sw-visual-note">{copy.visualNote}</p>}
        {visual.error && <p className="sw-note sw-visual-note" role="alert">{copy[visual.error]}</p>}
        {(snapshot.loading||creators.loading) && <p className="sr-only" role="status" aria-live="polite">
          {snapshot.loading && <span>{copy.loadingIndex}</span>}
          {creators.loading && <span>{copy.loadingWorks}</span>}
        </p>}
        {failures.filter(row=>row.failed).map(row=><p key={row.message} className="sw-note sw-search-status" role="alert">
          {row.message}<GlassButton size="sm" onClick={row.retry} aria-label={t.retry+' · '+row.message}>{t.retry}</GlassButton>
        </p>)}
        {pendingFacts&&<p className="sw-note sw-search-status" role="status">{filterText.loading}</p>}
        {isLibrary && !loading && quiet && !popularity.loading && !popularity.failed && <p className="sw-note">{t.quiet}</p>}
        {loading ? <div className="sw-grid sw-loading" role="status" aria-label={visualActive?copy.visualPreparing:searching?copy.waiting:t.indexLoading} aria-busy>
          {Array.from({length:24},(_,i)=><div key={i} aria-hidden>
            <div className="sw-cover"/>
            <div className="sw-caption sw-loading-copy"><div><i/><i/></div><span/><span/></div>
          </div>)}
        </div> : cards.length ? <EntryCards entries={cards} locale={locale} from={section} /> :
          failed || partialFacts ? null :
          <div className="sw-none" role="status">
            <p>{visualActive ? copy.visualEmpty : t.empty}</p>
            <div className="sw-none-actions">
              {relax && relaxText && <GlassButton size="sm" className="sw-relax-action" onClick={() => applyRelax(relax.target)}>
                {relaxText}
              </GlassButton>}
              <GlassButton size="sm" onClick={reset}>
                {visualActive ? copy.visualClear : searching && filteredView ? copy.resetFilters : t.reset}
              </GlassButton>
            </div>
            <FeedbackLink locale={locale}/>
          </div>}
        {(!loading || remote.previous) && totalPages > 1 && <CatalogPager locale={locale} label={t[section]} page={page} pages={totalPages} go={go} />}
        {extra && related && related.length > 0 && <section className="sw-related">
          <h2>{isLibrary ? t.ideas : t.related}</h2>
          <EntryCards entries={related} locale={locale} />
          {extra.length > 12 && <GlassButton size="sm" disabled={!searchReady||deferred!==q.trim()}
            onClick={viewAll}>{isLibrary ? copy.allIdeas : t.all} ({extra.length})</GlassButton>}
        </section>}
      </div>
    </main>
  )
}

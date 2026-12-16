import { FeedbackLink } from '../space/feedback-link'
import { useSearchMeasure } from '../activity'
import { arranged, useDiscovery } from '../space/discovery'
import { SwanSelect } from '@/site/controls/choice'
import { useHydrated, useLocation, useNavigate } from '@tanstack/react-router'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { buildGrid, groups, pageSize, type Filter, type Result } from './grid'
import { useBrowse } from './browse'
import { column } from '../chrome'
import { usePublication } from '../publication'
import { localizedPath, localeParam, type Locale } from '../i18n'
import { collection } from './catalog'
import { EntryCards } from './cards'
import { GlassCredit } from './glass-credit'
import { labels, type Section } from './labels'
import { categories, type Category } from './classify'
import { useSnapshot } from './snapshot'
import { words as communityWords } from '../space/words'
import { asEntry } from '../space/model'
import { SearchField } from './search-field'
import { VisualFinder, useVisualFinder } from './search-image'
import { useLocalSearch } from './search-local'
import { searchLabels } from './search-labels'
import { useSearchWorks, usePopularity } from './search-source'
import { indexCreators, searchCatalog } from './search-catalog'
import { DiscoveryFilterControls } from './search-advanced'
import { filterLabels, formatRelaxSuggestion } from './search-filter-labels'
import { useDeclaredFacts } from './search-facts'
import {
  activeDiscoveryFilters, encodeDiscoveryFilters, factOptions, filterDiscovery,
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
  const hydrated = useHydrated()
  const groupName = (key:Filter) => key === '21st' ? '21st' : key==='creator'?communityText.creator:t[key]
  const locatedSearch = useLocation({ select: l => l.search }) as Record<string, unknown>
  // Static pages are rendered without query parameters. Keep the hydration
  // pass on that same shape, then apply the URL-backed controls immediately
  // after hydration so selected menus never disagree with the server HTML.
  const search = hydrated ? locatedSearch : emptySearch
  const navigate = useNavigate()
  const {query:q, setQuery, state} = useLocalSearch({section,search})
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
  const searching = !!q.trim() || visualActive
  const preview = selected==='21st' && Number(search.preview)===1
  const remote = useBrowse(isLibrary && hydrated && !searching && !advancedVisible,{group:selected,category:cat,sort,page:requested,preview})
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
  const hasCreators = posts.some(p=>p.entry.work.kind==='component')
  // A query with no matches and a failed or pending index are never evidence
  // that a catalogue source has disappeared.
  const staleSource = hydrated && isLibrary && selected!=='all' && !searching && (direct ? direct.sources[selected]===0 :
    !wantsLocal ? false : selected==='21st' ? !snapshot.loading && !snapshot.failed && !snapshot.entries.length :
    selected==='creator' ? !!creators.data&&!hasCreators : !visible.some(e=>e.kind===selected))
  const group=staleSource?'all':selected
  const category=staleSource?undefined:cat
  const platform = search.platform === 'web' || search.platform === 'mobile' ? search.platform : 'allScenes'
  useEffect(() => {
    if (!staleSource) return
    const nextSearch: Record<string, unknown> = { ...search, group: undefined, category: undefined, page: undefined, preview:undefined }
    void navigate({ to: '.', search: nextSearch, replace: true, resetScroll: false })
  }, [staleSource, search, navigate])
  function update(next: Record<string, string | number | undefined>, resetScroll = true) {
    const nextSearch: Record<string, unknown> = { ...search, q:undefined, page:undefined, ...next }
    void navigate({ to: '.', search: nextSearch, state, replace: true, resetScroll })
  }
  const ownDiscovery = encodeDiscoveryFilters(discovery)
  useEffect(() => {
    if (!hydrated) return
    const discoveryDirty = isLibrary && (['stack','effect','license'] as const).some(key => {
      const raw = search[key]
      if (raw === undefined) return false
      const text = Array.isArray(raw) ? raw.join(',') : String(raw)
      return text !== (ownDiscovery[key] ?? '')
    })
    const foreignDiscovery = !isLibrary && (search.stack!==undefined||search.effect!==undefined||search.license!==undefined)
    const platformDirty = isLibrary ? search.platform!==undefined :
      search.platform!==undefined&&search.platform!=='web'&&search.platform!=='mobile'
    if (!discoveryDirty && !foreignDiscovery && !platformDirty) return
    const next: Record<string, unknown> = { ...search }
    if (isLibrary && discoveryDirty) Object.assign(next, ownDiscovery)
    if (foreignDiscovery) { next.stack=undefined; next.effect=undefined; next.license=undefined }
    if (platformDirty) next.platform=undefined
    void navigate({ to: '.', search: next, replace: true, resetScroll: false })
  }, [hydrated, isLibrary, search.stack, search.effect, search.license, search.platform])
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
  const catalog=useMemo(()=>searchCatalog(deferred,visible,posts,snapshot.entries),
    [deferred,visible,posts,snapshot.entries])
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
  const baseGrid=useMemo(()=>buildGrid(library,group,category,sort,ranking,editorial,!!deferred||visualActive,preview,scores),
    [library,group,category,sort,ranking,editorial,deferred,visualActive,preview,scores])
  const factView=useMemo(()=>isLibrary&&advancedVisible&&!declared.loading&&!declared.failed
    ?filterDiscovery(baseGrid.filtered,discovery,declared.facts)
    :{rows:baseGrid.filtered,counts:emptyCounts},
    [isLibrary,advancedVisible,baseGrid.filtered,discovery,declared.loading,declared.failed,declared.facts])
  const validationReady = advancedVisible && deferred === q.trim() && !snapshot.loading && !snapshot.failed &&
    !creators.loading && !creators.failed && !declared.loading && !declared.failed
  const usableDiscovery = useMemo(
    () => (validationReady && advancedActive
      ? availableDiscoveryFilters(
          discovery,
          deferred || visualActive ? searchCatalog('', visible, posts, snapshot.entries).library : library,
          declared.facts,
        )
      : discovery),
    [validationReady, advancedActive, discovery, deferred, visualActive, visible, posts, snapshot.entries, library, declared.facts],
  )
  const discoveryReady = !advancedActive || sameDiscoveryFilters(usableDiscovery, discovery)
  useEffect(() => {
    if (!validationReady || discoveryReady) return
    update(encodeDiscoveryFilters(usableDiscovery), false)
  }, [validationReady, discoveryReady, usableDiscovery])
  const grid=useMemo(()=>({...baseGrid,filtered:factView.rows,quiet:baseGrid.quiet&&factView.rows.length>0}),[baseGrid,factView])
  const options=useMemo(()=>factOptions(factView.counts,discovery),[factView.counts,discovery])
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
  const sourceGroups = groups
  const filtered:Result[]=isLibrary?grid.filtered:flows
  const total=direct?.total??filtered.length
  const totalPages=Math.max(1,Math.ceil(total/pageSize))
  const page=direct?.page??Math.min(totalPages,staleSource?1:requested)
  const cards=direct?.cards??filtered.slice((page-1)*pageSize,page*pageSize)
  const needsArchive=isLibrary && (group==='all'||group==='21st'||visualActive)
  const needsPosts=isLibrary ? (!visualActive && (group==='all'||group==='creator')) : platform==='allScenes'
  const pending=(needsArchive&&snapshot.loading)||(needsPosts&&creators.loading)||(advancedVisible&&declared.loading)||deferred!==q.trim()||visual.pending
  const failed=(needsArchive&&snapshot.failed)||(needsPosts&&creators.failed)||visual.failed
  const partialFacts=advancedVisible&&declared.failed
  const loading=!!((isLibrary && (!hydrated||remote.loading||staleSource)) || (pending&&!cards.length))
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
  useSearchMeasure(q,total,hydrated && !visualActive && !pending && !failed && !loading)
  const sourceCount=(key:Filter)=>(loading&&!remote.previous ||
    (key==='all'||key==='21st')&&(snapshot.loading||snapshot.failed) ||
    (key==='all'||key==='creator')&&(creators.loading||creators.failed)) ? '–' : sources[key]
  const go = (next:number) => {
    if(next!==page)update({page:next === 1 ? undefined : next})
  }
  const extra = deferred && !visualActive ? (isLibrary ? flows : grid.filtered) : []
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
    {failed:partialFacts&&!advancedOpen, message:filterText.failed, retry:declared.reload},
    {failed:snapshot.failed, message:t.indexError, retry:snapshot.reload},
    {failed:creators.failed, message:copy.creatorFailed, retry:creators.retry},
    {failed:popularity.failed, message:copy.rankingFailed, retry:popularity.retry},
    {failed:visual.failed, message:copy.visualFailed, retry:visual.retry},
  ]
  const nav = <nav className="sw-pages" aria-label={t[section]}>
    <GlassButton size="sm" disabled={page <= 1} onClick={() => go(page-1)}>{t.previous}</GlassButton>
    {totalPages>20 ? <form className="sw-jump" key={page} onSubmit={event=>{
      event.preventDefault()
      const field=event.currentTarget.elements.namedItem('page') as HTMLInputElement
      const value=Number(field.value)
      if(Number.isSafeInteger(value)&&value>0)go(Math.min(value,totalPages))
      field.value=String(page)
    }}>
      <input defaultValue={page} name="page" aria-label={t[section]} inputMode="numeric" autoComplete="off"
        maxLength={String(totalPages).length} enterKeyHint="go" onFocus={e=>e.target.select()}
        onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.value=String(page);e.currentTarget.blur()}}}
        onBlur={e=>{if(!e.relatedTarget&&e.target.value!==String(page))e.target.form?.requestSubmit()
          else e.target.value=String(page)}}/>
      <span>/ {totalPages}</span>
    </form> : <SwanSelect value={page} aria-label={t[section]} onValueChange={value=> go(Number(value))}>
      {Array.from({length:totalPages},(_,i) => <option key={i} value={i+1}>{i+1} / {totalPages}</option>)}
    </SwanSelect>}
    <GlassButton size="sm" disabled={page >= totalPages} onClick={() => go(page+1)}>{t.next}</GlassButton>
  </nav>
  return (
    <main className={column + ' sw-gallery'} data-view={section} data-density={isLibrary?density:undefined}>
      {isLibrary && <aside className="sw-filters" aria-label={t.filter} aria-busy={partial || undefined}>
        <div className="sw-filter-panel">
          {sourceGroups.map(key => (
            <button key={key} type="button" onClick={() => source(key)} aria-pressed={key === group}>
              <span>{groupName(key)}</span><span>{sourceCount(key)}</span>
            </button>
          ))}
          <p>{t.categories}</p>
          <button type="button" onClick={() => update({ category: undefined })} aria-pressed={!category}>
            <span>{t.allCategories}</span><span>{partial?"–":preview?Object.values(counts).reduce((n,v)=>n+(v??0),0):sources[group]}</span>
          </button>
          {available.map(key => <button key={key} type="button" onClick={() => update({ category: category === key ? undefined : key })} aria-pressed={category === key}>
            <span>{categories[key][locale]}</span><span>{partial?"–":counts[key] ?? 0}</span>
          </button>)}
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
          {isLibrary && <VisualFinder locale={locale} finder={visual}/>}
          {isLibrary && <DiscoveryFilterControls locale={locale} open={advancedOpen} onOpenChange={setAdvancedOpen}
            filters={discovery} options={options} activeCount={discoveryCount}
            loading={declared.loading || (advancedVisible && ((needsArchive && snapshot.loading) || (needsPosts && creators.loading)))}
            failed={declared.failed} retry={declared.reload}
            density={density} onDensity={setDensity} onToggle={toggleFact}
            onClear={()=>update({stack:undefined,effect:undefined,license:undefined},false)}/>}
          {isLibrary&&group==='21st'&&<button type="button" className="sw-ready-only" aria-pressed={preview}
            onClick={()=>update({preview:preview?undefined:1})}>
            <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {preview?<path d="M4 12 9.5 17.5 20 6.5"/>:<><rect x="2.5" y="4" width="19" height="16" rx="4"/><path d="m10 9 5 3-5 3Z" fill="currentColor"/></>}
            </svg>
            {copy.previewName}<span>{partial?'…':previews}</span>
          </button>}
          {isLibrary && <div className="sw-mobile-filters">
            <SwanSelect className="sw-picker" aria-label={t.filter} value={group} onValueChange={value=> source(value)}>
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
              ? (cards.length ? copy.incomplete + ' ' + total : failed ? copy.incomplete : '…') : total}
          </span>
        </div>
        {chips.length > 0 && <div className="sw-active-filters" aria-label={filterText.active}>
          <span>{filterText.active}</span>
          <div className="sw-active-chips">
            {chips.map(chip => <button key={chip.key} type="button" onClick={chip.remove}
              aria-label={filterText.remove.replace('{name}',chip.label)}>
              <span>{chip.label}</span><svg aria-hidden viewBox="0 0 12 12" width="10" height="10"><path d="m2.5 2.5 7 7m0-7-7 7" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"/></svg>
            </button>)}
          </div>
          <button type="button" className="sw-clear-filters" onClick={()=>clearFilters()}>{filterText.clear}</button>
        </div>}
        {visualActive && <p className="sw-note sw-visual-note">{copy.visualNote}</p>}
        {visual.error && <p className="sw-note sw-visual-note" role="alert">{copy[visual.error]}</p>}
        {(snapshot.loading||creators.loading) && <p className="sr-only" role="status" aria-live="polite">
          {snapshot.loading && <span>{copy.loadingIndex}</span>}
          {creators.loading && <span>{copy.loadingWorks}</span>}
        </p>}
        {failures.filter(row=>row.failed).map(row=><p key={row.message} className="sw-note sw-search-status" role="alert">
          {row.message}<button type="button" className="press" onClick={row.retry} aria-label={t.retry+' · '+row.message}>{t.retry}</button>
        </p>)}
        {isLibrary && !loading && quiet && !popularity.loading && !popularity.failed && <p className="sw-note">{t.quiet}</p>}
        {loading ? <div className="sw-grid sw-loading" role="status" aria-label={visualActive?copy.visualPreparing:searching?copy.waiting:t.indexLoading} aria-busy>
          {Array.from({length:24},(_,i)=><div key={i} aria-hidden>
            <div className="sw-cover"/>
            <div className="sw-caption sw-loading-copy"><div><i/><i/></div><span/><span/></div>
          </div>)}
        </div> : cards.length ? <EntryCards entries={cards} locale={locale} from={section} /> :
          failed ? null :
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
        {!loading && totalPages > 1 && nav}
        {extra.length > 0 && <section className="sw-related">
          <h2>{isLibrary ? t.ideas : t.related}</h2>
          <EntryCards entries={extra.slice(0,12)} locale={locale} />
          {extra.length > 12 && <GlassButton size="sm" onClick={() => navigate({
            to:isLibrary?'/{-$locale}/inspiration':'/{-$locale}/components', params:{locale:localeParam(locale)}, state,
          })}>{isLibrary ? copy.allIdeas : t.all} ({extra.length})</GlassButton>}
        </section>}
      </div>
    </main>
  )
}

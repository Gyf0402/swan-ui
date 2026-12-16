import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { SwanSelect } from '@/site/controls/choice'
import { localizedPath, type Locale } from '../i18n'
import { api } from './model'
import { Dialog } from './preview'
import { Icon } from './controls'
import { boardWords } from './project-board-words'
import {
  beginCatalogLoad,
  canLoadMoreCatalog,
  failCatalogLoad,
  finishCatalogLoad,
  initialCatalogState,
  type CatalogFilters,
} from './project-board-catalog-state'
import { BoardPreview, boardSearchOptics, BoardTabs, kindLabel, noticeMessage, StatusPill, type Board, type CatalogItem, type CatalogPage } from './project-board-types'

// Editing a query shouldn't invalidate the current list of previews before submit.
function CatalogSearch({locale,loading,onSearch}:{locale:Locale;loading:boolean;onSearch:(query:string)=>void}) {
  const words = boardWords(locale)
  const [query,setQuery] = useState('')
  function search(event:FormEvent) {
    event.preventDefault()
    if (!loading) onSearch(query.trim())
  }
  return <form className="pb-catalog-search" role="search" onSubmit={search}>
    <GlassInput value={query} onValueChange={setQuery} start={<Icon name="search" size={17}/>} size="sm"
      placeholder={words.searchPlaceholder} aria-label={words.searchPlaceholder} clearLabel={words.clearFilters}
      className="pb-search-input" optics={boardSearchOptics}/>
    <GlassButton size="sm" type="submit" material="tinted" className="uc-primary" disabled={loading}>{words.search}</GlassButton>
  </form>
}

export function CatalogDialog({
  detail, locale, account, busy, maxItems, onAdd, onClose,
}:{detail:Board;locale:Locale;account:string;busy:string;maxItems:number;onAdd:(resource:string)=>Promise<boolean>;onClose:()=>void}) {
  const words = boardWords(locale)
  const [submitted,setSubmitted] = useState('')
  const [kind,setKind] = useState('')
  const [source,setSource] = useState('')
  const [catalog,setCatalog] = useState(()=>initialCatalogState<CatalogItem>())
  const [adding,setAdding] = useState('')
  const [addError,setAddError] = useState('')
  const request = useRef(0)
  const present = useMemo(()=>new Set(detail.items.map(item=>item.id)),[detail.items])

  async function load(offset:number, replace:boolean, filters:CatalogFilters={q:submitted,kind,source}) {
    const sequence = ++request.current
    const targetOffset = replace ? 0 : offset
    setAddError('')
    setCatalog(prev=>beginCatalogLoad(prev,replace,filters))
    const params = new URLSearchParams({catalog:'1',offset:String(targetOffset),limit:'24'})
    if (filters.q.trim()) params.set('q',filters.q.trim())
    if (filters.kind) params.set('kind',filters.kind)
    if (filters.source) params.set('source',filters.source)
    try {
      const page = await api<CatalogPage>('/api/boards?'+params.toString(),undefined,account)
      if (sequence!==request.current) return
      setCatalog(prev=>finishCatalogLoad(prev,page,replace,filters))
    } catch (caught) {
      if (sequence!==request.current) return
      setCatalog(prev=>failCatalogLoad(prev,noticeMessage(locale,caught,words.loadError),targetOffset,replace,filters))
    }
  }
  useEffect(()=>{
    void load(0,true,{q:'',kind:'',source:''})
    return ()=>{request.current++}
  },[])

  function search(next:string) {
    setSubmitted(next)
    void load(0,true,{q:next,kind,source})
  }
  function chooseKind(next:string) {
    setKind(next)
    void load(0,true,{q:submitted,kind:next,source})
  }
  function chooseSource(next:string) {
    const clean = next==='all' ? '' : next
    setSource(clean)
    void load(0,true,{q:submitted,kind,source:clean})
  }
  async function add(item:CatalogItem) {
    if (adding||busy) return
    setAdding(item.id);setAddError('')
    const ok = await onAdd(item.id)
    if (!ok) setAddError(words.saveError)
    setAdding('')
  }
  const result = catalog.page
  const loading = catalog.loading
  const error = catalog.error
  const canRetry = catalog.retryOffset !== null
  const retry = () => {
    if (catalog.retryOffset === null) return
    void load(catalog.retryOffset, catalog.retryReplace, catalog.filters)
  }
  const kindOptions = catalog.kinds.length ? ['all',...catalog.kinds] : ['all','component','site','inspiration','project']
  const sourceOptions = ['all',...(catalog.sources.length ? catalog.sources : ['glass','project','community','inspiration','21st','motionsites'])]

  return <Dialog title={words.searchResources} wide onClose={onClose}>
    <div className="pb-catalog">
      <CatalogSearch locale={locale} loading={loading} onSearch={search}/>
      <div className="pb-catalog-filters">
        <BoardTabs className="pb-filter-strip" label={words.kindAll} value={kind}
          options={kindOptions.map(key=>({id:key==='all'?'':key,name:key==='all'?words.kindAll:kindLabel(words,key)}))}
          onChange={chooseKind}/>
        <SwanSelect className="pb-select" aria-label={words.sourceAll} value={source||'all'} onValueChange={chooseSource}>
          {sourceOptions.map(key=><option key={key} value={key}>{key==='all'?words.sourceAll:key}</option>)}
        </SwanSelect>
      </div>
      {error && <div className="pb-inline-error" role="alert"><span>{error}</span>{canRetry&&<GlassButton size="sm" onClick={retry}>{words.retry}</GlassButton>}</div>}
      {addError && <p className="pb-inline-error" role="alert">{addError}</p>}
      <div className="pb-catalog-summary" aria-live="polite">
        <span>{result ? result.total : '—'} {words.results}</span>
        <span>{detail.counts.items}/{maxItems} {words.itemsCount}</span>
      </div>
      <div className="pb-catalog-results" aria-busy={loading}>
        {!result&&loading&&<div className="pb-state" role="status"><span className="pb-spinner" aria-hidden/><p>{words.loading}</p></div>}
        {result?.items.map(item=>{
          const added = present.has(item.id)
          const disabled = added || item.status==='unavailable' || !!adding || !!busy || detail.counts.items>=maxItems
          return <article className="pb-catalog-row" key={item.id}>
            <BoardPreview item={item} locale={locale}/>
            <div className="pb-catalog-item" data-added={added||undefined}>
              <div className="pb-catalog-copy">
                <a href={localizedPath(item.path||'/',locale)} target="_blank" rel="noopener">{item.title}<Icon name="out" size={13}/></a>
                <p>{[item.author,kindLabel(words,item.kind),item.category||item.source].filter(Boolean).join(' · ')}</p>
              </div>
              <StatusPill status={item.status} locale={locale}/>
              <GlassButtonGroupItem className="pb-catalog-add" disabled={disabled} onClick={()=>void add(item)}>
                <Icon name={added?'check':'new'} size={15}/>
                {added?words.added:adding===item.id?words.adding:words.add}
              </GlassButtonGroupItem>
            </div>
          </article>
        })}
        {result&&!result.items.length&&!loading&&<div className="pb-empty-inline"><p>{words.noResults}</p></div>}
      </div>
      <footer className="pb-dialog-footer">
        {canLoadMoreCatalog(catalog)?<GlassButtonGroup size="sm" aria-label={words.searchResources} className="bg-surface text-foreground">
          <GlassButtonGroupItem disabled={loading} onClick={()=>void load(result!.items.length,false,catalog.filters)}>{loading?words.loading:words.loadMore}</GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <GlassButtonGroupItem onClick={onClose}>{words.close}</GlassButtonGroupItem>
        </GlassButtonGroup>:<GlassButton size="sm" onClick={onClose}>{words.close}</GlassButton>}
      </footer>
    </div>
  </Dialog>
}

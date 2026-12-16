import { useCallback, useEffect, useMemo, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { SwanSelect } from '@/site/controls/choice'
import { brand, dashboardPath, localizedPath, type Locale } from '../i18n'
import { Icon } from './controls'
import { boardCount, boardWords } from './project-board-words'
import { BoardCoverArt, BoardPreview, boardSearchOptics, BoardTabs, dateText, ExportPanel, noticeMessage, kindLabel, type BoardExport, type PublicBoard } from './project-board-types'

async function readJSON<T>(url:string) {
  const response = await fetch(url,{cache:'no-store',credentials:'same-origin'})
  const data = await response.json().catch(()=>null)
  if (!response.ok||!data) {
    const error = new Error(data?.error||String(response.status)) as Error & {status?:number}
    error.status = response.status
    throw error
  }
  return data as T
}

export function PublicProjectBoard({token,locale,account}:{token:string;locale:Locale;account?:string}) {
  const words = boardWords(locale)
  const [data,setData] = useState<PublicBoard|null>(null)
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  const [invalid,setInvalid] = useState(false)
  const [query,setQuery] = useState('')
  const [kind,setKind] = useState('all')
  const [source,setSource] = useState('all')
  const [section,setSection] = useState('all')

  async function load() {
    setLoading(true);setError('');setInvalid(false)
    try {
      const result = await readJSON<PublicBoard>('/api/board?'+new URLSearchParams({share:token}))
      setData(result)
    } catch (caught) {
      const status = (caught as {status?:number})?.status
      setInvalid(status===404)
      setError(noticeMessage(locale,caught,words.loadError))
    } finally { setLoading(false) }
  }
  useEffect(()=>{void load()},[token,locale])
  useEffect(()=>{
    if (!data) return
    const previous = document.title
    document.title = data.title + ' · ' + brand(locale)
    return ()=>{ document.title = previous }
  },[data,locale])

  const kinds = useMemo(()=>[...new Set((data?.items||[]).map(item=>item.resource?.kind).filter(Boolean) as string[])], [data])
  const sources = useMemo(()=>[...new Set((data?.items||[]).map(item=>item.resource?.source).filter(Boolean) as string[])], [data])
  const sectionMap = useMemo(()=>new Map(data?.sections.map(value=>[value.id,value])),[data])
  const entries = useMemo(()=>data?.items.map((item,index)=>({item,index}))||[],[data])
  const filtered = useMemo(()=>{
    const term = query.trim().toLowerCase()
    return entries.filter(({item})=>{
      const resource = item.resource
      if (!resource) return false
      if (kind!=='all'&&resource.kind!==kind) return false
      if (source!=='all'&&resource.source!==source) return false
      if (section!=='all'&&item.sectionId!==section) return false
      if (term&&![resource.title,resource.author,resource.category,item.note,resource.license].join(' ').toLowerCase().includes(term)) return false
      return true
    })
  }, [entries,query,kind,source,section])
  const hasFilters = !!query.trim()||kind!=='all'||source!=='all'||section!=='all'
  function clearFilters() { setQuery('');setKind('all');setSource('all');setSection('all') }
  const home = localizedPath('/',locale)
  const loadExport = useCallback(()=>readJSON<BoardExport>('/api/board?'+new URLSearchParams({
    share:token,export:'1',locale,origin:location.origin,
  })),[token,locale])

  if (loading&&!data) return <div className="pb-root pb-public"><div className="pb-public-skeleton" role="status" aria-busy="true">
    <span className="pb-spinner" aria-hidden/><p>{words.loading}</p></div></div>
  if (invalid) return <div className="pb-root pb-public"><section className="pb-public-invalid">
    <span aria-hidden><img src="/swan.svg" width="42" height="42" alt=""/></span>
    <h1 className="font-display">{words.invalidTitle}</h1><p>{words.invalidText}</p>
    <GlassButton asChild material="tinted" className="uc-primary"><a href={home}>{words.invalidAction}</a></GlassButton>
  </section></div>
  if (error||!data) return <div className="pb-root pb-public"><div className="pb-state" role="alert">
    <p>{error||words.loadError}</p><GlassButton size="sm" onClick={()=>void load()}>{words.retry}</GlassButton></div></div>

  return <div className="pb-root pb-public">
    <header className="pb-public-hero">
      <div className="pb-public-copy">
        <div className="pb-public-topline"><Icon name="pin" size={15}/>{words.publicBadge}</div>
        <h1 className="font-display">{data.title}</h1>
        {data.description&&<p>{data.description}</p>}
        <div className="pb-public-author">
          <span>{words.publicBy}</span>
          {data.author.handle ? <a href={localizedPath('/community?author='+encodeURIComponent(data.author.handle),locale)}>{data.author.label}<Icon name="out" size={13}/></a>
            : <strong>{data.author.label}</strong>}
          <time dateTime={new Date(data.updated).toISOString()}>{words.publicUpdated} · {dateText(data.updated,locale)}</time>
        </div>
        {account&&<a className="pb-text-btn pb-manage-link" href={dashboardPath(locale,'boards')}>{words.backToBoards}<Icon name="forward" size={14}/></a>}
      </div>
      <div className="pb-public-art"><BoardCoverArt theme={data.theme} cover={data.cover} locale={locale}/></div>
    </header>

    <section className="pb-public-export sn-rail">
      <ExportPanel locale={locale} title={data.title} disabled={data.counts.items===0} load={loadExport}/>
      {data.counts.items===0&&<p className="pb-muted-copy">{words.exportEmpty}</p>}
    </section>

    <section className="pb-public-browse sn-rail">
      <div className="pb-public-browse-head">
        <div><h2>{words.items}</h2><p>{hasFilters&&filtered.length+' / '}{boardCount(locale,'itemsCount',data.items.length)} · {boardCount(locale,'sectionsCount',data.sections.length)}</p></div>
        {hasFilters&&<GlassButton size="sm" onClick={clearFilters}>{words.clearFilters}</GlassButton>}
      </div>
      <div className="pb-public-filters">
        <GlassInput size="sm" value={query} onValueChange={setQuery} start={<Icon name="search" size={16}/>}
          optics={boardSearchOptics}
          placeholder={words.filterPlaceholder} aria-label={words.filterPlaceholder} clearLabel={words.clearFilters} className="pb-search-input"/>
        {kinds.length>1&&<BoardTabs className="pb-filter-strip" label={words.kindAll} value={kind}
          options={[{id:'all',name:words.kindAll},...kinds.map(id=>({id,name:kindLabel(words,id)}))]} onChange={setKind}/>}
        {(data.sections.length>0||sources.length>1)&&<div className="pb-public-selects">
          {data.sections.length>0&&<SwanSelect className="pb-select" value={section} aria-label={words.sectionLabel} onValueChange={setSection}>
            <option value="all">{words.allSections}</option>
            {data.sections.map(value=><option key={value.id} value={value.id}>{value.title}</option>)}
          </SwanSelect>}
          {sources.length>1&&<SwanSelect className="pb-select" value={source} aria-label={words.sourceAll} onValueChange={setSource}>
            <option value="all">{words.sourceAll}</option>
            {sources.map(value=><option key={value} value={value}>{value}</option>)}
          </SwanSelect>}
        </div>}
      </div>

      {filtered.length>0 ? <div className="pb-public-items">
        {filtered.map(({item,index})=>{
          const resource = item.resource!
          const sectionValue = sectionMap.get(item.sectionId)
          const info = [resource.author,kindLabel(words,resource.kind),resource.category,resource.license].filter(Boolean)
          return <article className="pb-public-entry" key={item.id}>
            <BoardPreview item={resource} locale={locale}/>
            <a className="pb-public-card" href={localizedPath(resource.path||'/',locale)}>
              <div className="pb-public-card-head">
                <span className="pb-item-index">{String(index+1).padStart(2,'0')}</span>
                <h3>{resource.title}</h3>
                <Icon name="out" size={16}/>
              </div>
              <div className="pb-public-meta">
                {sectionValue&&<span>{sectionValue.title}</span>}
                {info.join(' · ')}
              </div>
              {item.note&&<p className="pb-public-note">{item.note}</p>}
              {(resource.install.length>0||resource.dependencies.length>0)&&<div className="pb-public-install">
                {resource.install[0]&&<code>{resource.install[0]}</code>}
                {resource.dependencies.length>0&&<span>{resource.dependencies.join(' · ')}</span>}
              </div>}
            </a>
          </article>
        })}
      </div> : <div className="pb-public-empty">
        <span aria-hidden><Icon name="search" size={26}/></span><h3>{words.publicEmpty}</h3><p>{words.publicEmptyHint}</p>
        {hasFilters&&<GlassButton size="sm" onClick={clearFilters}>{words.clearFilters}</GlassButton>}
      </div>}
    </section>
    <footer className="pb-public-foot"><img src="/swan.svg" width="22" height="22" alt=""/><span>{words.publicNote}</span></footer>
  </div>
}

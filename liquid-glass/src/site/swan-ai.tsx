import { type ComponentType, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { measure } from './activity'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowLeft02Icon, ArrowRight02Icon, ArrowUpRight01Icon, CopyIcon, Search01Icon } from '@hugeicons/core-free-icons'
import {
  GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassButtonGroupText, GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { aiLabels } from './ai-labels'
import { Glyph, Mark } from './ai-handoff/icons'
import { column } from './chrome'
import { CopyButton, highlight } from './code'
import { createPageCopy, type PageCopyStatus } from './copy-page'
import { labels } from './collection/labels'
import { localizedPath, type Locale } from './i18n'
import { readerPages } from './ai-pages'
import { usePublication } from './publication'
import { UI } from './ui'
import './swan-ai.css'

const sources = ['glass','project','21st','motionsites','community','inspiration'] as const
type Source = typeof sources[number]
type Stats = { counts:Record<Source,number>; total:number; mcp:string; publicMcp:string | null }
type Result = {id:string; source:Source; path:string; title:string; description:string}
type Results = {items:Result[]; total:number}
const clients = {codex:'Codex', cursor:'Cursor', claude:'Claude Code', url:'URL'}
const emptyStats: Stats = {
  counts:{glass:0,project:0,'21st':0,motionsites:0,community:0,inspiration:0},
  total:0,mcp:'',publicMcp:null,
}
type StudioComponent = ComponentType<{locale:Locale}>
let studioImport: Promise<StudioComponent> | null = null
function loadStudio() {
  if (!studioImport) studioImport = import('./ai-handoff/studio').then(module => module.AiStudio).catch(error => {
    studioImport = null
    throw error
  })
  return studioImport
}
const pageSize = 5
const optics = { shadow:.62, shadowOffset:.7, shadowSoftness:2.6 }
type WorkflowComponent = ComponentType<import('./ai-workflow').WorkflowProps>
type AgentCopyProps = {id:string;locale:Locale;title:string;plain?:boolean;grouped?:boolean}
type AgentCopyComponent = ComponentType<AgentCopyProps>
let workflowImport: Promise<WorkflowComponent> | null = null
function loadWorkflow() {
  if (!workflowImport) workflowImport = import('./ai-workflow').then(module => module.Workflow).catch(error => {
    workflowImport = null
    throw error
  })
  return workflowImport
}
let agentCopyImport: Promise<AgentCopyComponent> | null = null
function loadAgentCopy() {
  if (!agentCopyImport) agentCopyImport = import('./ai-prompt').then(module => module.AgentCopy).catch(error => {
    agentCopyImport = null
    throw error
  })
  return agentCopyImport
}

function Setup({locale, stats, pending}: {locale:Locale; stats:Stats; pending:boolean}) {
  const t = useMemo(()=>aiLabels(locale),[locale])
  const [debug,setDebug] = useState(false)
  const preview = !stats.publicMcp && !debug
  const address = stats.publicMcp || (debug ? stats.mcp : 'https://{' + t.domain + '}/mcp')
  const [client,select] = useState<keyof typeof clients>('codex')
  // Scope the message, not the controls. A configuration change clears
  // both visual and spoken feedback on its first render without losing focus.
  const config = useMemo(() => ({ locale, client, preview, address }), [locale, client, preview, address])
  const [result, report] = useState<{ config: typeof config; status: PageCopyStatus }>()
  const status = result?.config === config ? result.status : null
  const [inCommand,command] = useState(false)
  const copier = useMemo(() => createPageCopy(next => {
    report(next ? { config, status: next } : undefined)
    if (next === 'copied') measure('setup')
  }, 1700), [config])
  const feedback = status === 'copied' ? UI[locale].code.copied : status ? labels(locale).copyFailed : ''
  const copyLabel=client==='url'?UI[locale].code.copy:t.copy
  const copyIcon=<Glyph name={!inCommand&&feedback===UI[locale].code.copied?'check':'copy'} size={14}/>
  const copyText=<span>{!inCommand&&feedback || copyLabel}</span>
  const value = {
    codex: '[mcp_servers.swan-ui]\nurl = "' + address + '"',
    cursor: JSON.stringify({mcpServers:{'swan-ui':{url:address}}},null,2),
    claude: 'claude mcp add --transport http swan-ui ' + address,
    url: address,
  }[client]
  useLayoutEffect(() => copier.dispose, [copier])

  function copy(terminal=false) {
    if (preview) return
    command(terminal)
    void copier.copy(terminal ? 'codex mcp add swan-ui --url ' + address : value, navigator.clipboard)
  }
  return <section className="sai-setup">
    <div className="sai-section-heading">
      <h2>{t.setup}<span className="sai-tag">MCP</span></h2>
      {!stats.publicMcp && <GlassButton size="sm" material="tinted" className="sai-debug bg-surface text-foreground dark:bg-neutral-800" disabled={pending}
        onClick={()=>setDebug(!debug)}>
        <Glyph name={debug?'back':'cli'} size={15}/>{debug ? t.online : t.local}
      </GlassButton>}
    </div>
    <div className="sai-config sn-panel">
      <div className="sai-tabs">
        <GlassTabs size="sm" aria-label={t.client} value={client}
          options={(Object.keys(clients) as (keyof typeof clients)[]).map(key=>({
            value:key,label:clients[key],
            icon:key==='url'?<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="m10 14 4-4m-6 1L6 13a4 4 0 0 0 5.7 5.7L14 16m2-3 2.3-2.3a4 4 0 0 0-5.7-5.7L10 7.6"/>
            </svg>:<Mark tool={key}/>,
          }))}
          onValueChange={select} />
      </div>
      <pre><code>{highlight(value,client==='claude'?'bash':client==='url'?'text':'tsx')}</code></pre>
      <div className="sai-config-footer">
        {preview ? <span>{t.placeholder}</span> : client==='codex' ?
          <GlassButtonGroup size="sm" className="sai-config-actions bg-surface text-foreground dark:bg-neutral-800" aria-label={t.setup+' · Codex'}>
            <GlassButtonGroupItem className="sai-cli" aria-label={t.cli} onClick={()=>copy(true)}>
              <Glyph name={inCommand&&feedback===UI[locale].code.copied?'check':'cli'} size={15}/>
              <span>{inCommand&&feedback || t.cli}</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
            <GlassButtonGroupItem className="sai-config-copy" aria-label={copyLabel} onClick={()=>copy()}>{copyIcon}{copyText}</GlassButtonGroupItem>
          </GlassButtonGroup> : <>
          <span>Streamable HTTP</span>
          <div className="sai-config-actions">
            <GlassButton size="sm" material="tinted" className="sai-config-copy bg-surface text-foreground dark:bg-neutral-800" aria-label={copyLabel} onClick={()=>copy()}>
              {copyIcon}{copyText}
            </GlassButton>
          </div>
        </>}
        <span className="sr-only" role="status">{feedback}</span>
      </div>
    </div>
    <p className="sai-hint">{t[client]}{debug&&!stats.publicMcp&&<span>{t.tip}</span>}</p>
    <h3>{t.sample}</h3>
    <div className="sai-example"><p>{t.example}</p><CopyButton locale={locale} text={t.example} /></div>
  </section>
}

function Resources({locale,stats,pending}: {locale:Locale;stats:Stats;pending:boolean}) {
  const { generation } = usePublication()
  const t = useMemo(()=>aiLabels(locale),[locale])
  const l = useMemo(()=>labels(locale),[locale])
  const [query,setQuery] = useState('')
  const [inputKey,resetInput] = useState(0)
  const [source,filter] = useState<Source|'all'>('all')
  const [{offset,total},setPage] = useState({offset:0,total:0})
  function page(offset:number,total=0) { setPage(current=>current.offset===offset&&current.total===total?current:{offset,total}) }
  const [data,results] = useState<Results | 'error' | null>(null)
  const [attempt,retry] = useState(0)
  const searching = source !== 'all' || !!query.trim()
  const name = {glass:'Liquid Glass UI',project:{zh:'天鹅 UI 原创',en:'Swan UI originals',ko:'Swan UI 오리지널',ja:'Swan UI オリジナル',tr:'Swan UI özgünleri'}[locale],'21st':'21st',motionsites:'MotionSites',inspiration:l.inspiration,community:l.community}
  useEffect(()=>{
    results(null)
    if (!searching) return
    const ctrl = new AbortController()
    const timer = window.setTimeout(()=>{
      const params = new URLSearchParams({q:query.trim(),source,locale,limit:String(pageSize),offset:String(offset)})
      fetch('/api/ai/search?' + params,{signal:ctrl.signal})
        .then(r=>r.ok ? r.json() : Promise.reject())
        .then(body=>{if (!ctrl.signal.aborted) results(body)})
        .catch(()=>{if (!ctrl.signal.aborted) results('error')})
    },query ? 180 : 0)
    return ()=>{window.clearTimeout(timer);ctrl.abort()}
  },[query,source,locale,offset,searching,attempt,generation])
  function reset() {
    setQuery('')
    filter('all')
    page(0)
  }
  const fmt = useMemo(()=>new Intl.NumberFormat(locale).format,[locale])
  // Preserve the pager (and keyboard focus) while the next result set loads.
  const resultCount=data==='error'?0:data?.total??total
  return <section className="sai-directory">
    <div className="sai-section-heading">
      <h2>{t.catalog}<span className="sai-total" aria-busy={pending}>{pending ? '…' : fmt(stats.total)}</span></h2>
    </div>
    <GlassInput key={inputKey} start={<HugeiconsIcon icon={Search01Icon} size={17} />} optics={optics} className="w-full" clearLabel={l.clear}
      value={query} placeholder={t.search} maxLength={160} aria-label={t.search} onValueChange={v=>{setQuery(v);page(0)}}
      onInputCapture={event=>{setQuery(event.currentTarget.value);page(0)}}
      onKeyDown={e=>{if(e.key==='Escape')reset()}} />
    {!searching ? <div className="sai-sources" aria-busy={pending}>
      {pending ? <ResourceSkeleton count={sources.length}/> : sources.filter(key => stats.counts[key] > 0).map(key=><button type="button" key={key} onClick={()=>{filter(key);page(0)}}>
        <span className="sai-mark" data-source={key} aria-hidden>
          <svg viewBox="0 0 24 24"><path d={{
            glass:'M12 3C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-12Z M9 15q0 2 2 3',
            project:'M4 5h16v14H4z M4 9h16M7 13h5m-5 4h9',
            '21st':'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
            motionsites:'M3 5h18v14H3z M3 9h18 M6 7h.1 M8 7h.1',
            community:'M3 16l4-5 5 3 5-3 4 5-9 5z M12 3l8 5-8 5-8-5z',
            inspiration:'M4 4h6v6H4z M14 14h6v6h-6z M14 7h2q2 0 2 2v1 M10 17H8q-2 0-2-2v-1',
          }[key]} /></svg>
        </span>
        <span><strong>{name[key]}</strong><small>{t[key]}</small></span>
        <span className="sai-count">{fmt(stats.counts[key])}</span>
        <HugeiconsIcon icon={ArrowRight02Icon} size={15} />
      </button>)}
    </div> : <>
      <div className="sai-back">
        <GlassButton size="sm" material="tinted" className="bg-surface text-foreground dark:bg-neutral-800" onClick={()=>{reset();resetInput(n=>n+1)}}><HugeiconsIcon icon={ArrowLeft02Icon} size={15} />{t.back}</GlassButton>
        {source !== 'all' && <strong>{name[source]}</strong>}
        {data && data !== 'error' && <span>{fmt(data.total)}</span>}
      </div>
      <div className="sai-results" aria-busy={!data} aria-live="polite">
        {!data ? <ResourceSkeleton count={pageSize}/> : data==='error' ? <GlassButton size="sm" material="tinted" className="bg-surface text-foreground dark:bg-neutral-800" onClick={()=>retry(n=>n+1)}><Glyph name="retry" size={15}/>{l.retry}</GlassButton> :
          data.total===0 ? <p>{l.empty}</p> : data.items.map(item=><div key={item.id}>
            <a href={item.path}><strong>{item.title}</strong><small>{name[item.source]} · {item.description || item.id}</small></a>
            <SaveToLibrary key={item.id+generation} item={item} t={t} />
            <DeferredAgentCopy plain id={item.id} locale={locale} title={item.title} />
          </div>)}
      </div>
      {resultCount>pageSize && <GlassButtonGroup size="sm" className="sai-pages bg-surface text-foreground dark:bg-neutral-800" aria-label={t.catalog}>
        <GlassButtonGroupItem disabled={!data||!offset} onClick={()=>page(offset-pageSize,resultCount)}>
          <HugeiconsIcon icon={ArrowLeft02Icon} size={14} />{t.prev}
        </GlassButtonGroupItem>
        <GlassButtonGroupText aria-live="polite">{1+offset/pageSize} / {Math.ceil(resultCount/pageSize)}</GlassButtonGroupText>
        <GlassButtonGroupItem disabled={!data||offset+pageSize>=resultCount} onClick={()=>page(offset+pageSize,resultCount)}>
          {t.more}<HugeiconsIcon icon={ArrowRight02Icon} size={14} />
        </GlassButtonGroupItem>
      </GlassButtonGroup>}
    </>}
  </section>
}

function ResourceSkeleton({count}:{count:number}) {
  return Array.from({length:count},(_,index)=><span className="sai-source-skeleton" key={index} aria-hidden="true">
    <span className="sai-source-skeleton-icon"/><span className="sai-source-skeleton-copy"><i/><i/></span><span className="sai-source-skeleton-count"/>
  </span>)
}

function DeferredAgentCopy(props: AgentCopyProps) {
  const [Component,setComponent] = useState<AgentCopyComponent | null>(null)
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    let active = true
    setFailed(false)
    void loadAgentCopy().then(loaded => { if (active) setComponent(() => loaded) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])
  if (Component) return <Component {...props}/>
  return <GlassButtonGroupItem className="ai-result-copy px-0!"
    aria-label={failed ? labels(props.locale).retry : aiLabels(props.locale).promptCopy + ' · ' + props.title}
    aria-busy={!failed || undefined} disabled={!failed}
    onClick={() => { if (failed) window.location.reload() }}>
    <HugeiconsIcon icon={CopyIcon} size={15} aria-hidden/>
  </GlassButtonGroupItem>
}

function SaveToLibrary({item,t}:{item:Result;t:ReturnType<typeof aiLabels>}) {
  const request=useRef<string>(undefined)
  const timer=useRef<number>(undefined)
  const [state,set]=useState<'idle'|'busy'|'saved'|'failed'>('idle')
  useEffect(()=>{
    function result(event:Event) {
      const detail=(event as CustomEvent<{requestId?:string;ok?:boolean}>).detail
      if(detail?.requestId&&detail.requestId===request.current){
        window.clearTimeout(timer.current)
        set(detail.ok?'saved':'failed')
      }
    }
    window.addEventListener('swan-ai:library-add-result',result)
    return ()=>{window.clearTimeout(timer.current);window.removeEventListener('swan-ai:library-add-result',result)}
  },[])
  function save() {
    if(state==='busy')return
    const requestId=item.id+':'+Date.now()+':'+Math.random().toString(36).slice(2)
    request.current=requestId
    window.clearTimeout(timer.current)
    set('busy')
    timer.current=window.setTimeout(()=>{
      if(request.current===requestId)set(value=>value==='busy'?'failed':value)
    },3500)
    window.dispatchEvent(new CustomEvent('swan-ai:ensure-studio',{detail:{requestId,id:item.id,title:item.title,source:item.source,path:item.path,description:item.description}}))
  }
  const copy=state==='saved'?t.savedLibrary:state==='failed'?t.saveFailed:t.saveLibrary
  return <GlassButtonGroupItem className="ai-result-save px-0!" onClick={save} disabled={state==='busy'}
    aria-label={copy+' · '+item.title} data-swan-hint={copy} data-state={state} aria-live="polite" aria-busy={state==='busy'}>
    <Glyph name={state==='saved'?'check':state==='failed'?'retry':'save'}/>
  </GlassButtonGroupItem>
}

function WorkflowSkeleton({locale, t, failed, onRetry}: {locale:Locale; t:ReturnType<typeof aiLabels>; failed:boolean; onRetry:()=>void}) {
  return <section className="sai-flow sai-flow-skeleton" aria-busy={!failed}>
    <div>
      <h2>{failed ? t.workflowFailed : t.handoff}</h2>
      <p>{t.handoffSteps}</p>
      <p>{t.handoffFiles}</p>
      {failed ? <GlassButton size="sm" onClick={onRetry}>{labels(locale).retry}</GlassButton>
        : <div className="sai-skeleton-actions" aria-hidden="true"><i>GlassButton</i><i>{t.promptCopy}</i></div>}
    </div>
    <div className="sai-links" aria-hidden="true" data-hidden={failed || undefined}>
      <div className="sai-skeleton-targets"><h3>{t.direct}</h3><i/><i/><i/></div>
      <div className="sai-skeleton-targets"><h3>{t.builder}</h3><i/><i/><i/><i/></div>
      <p className="sai-flow-note">{t.privacyNote}</p>
    </div>
  </section>
}

function DeferredWorkflow({locale,t,hiddenButton}: {locale:Locale; t:ReturnType<typeof aiLabels>; hiddenButton:boolean}) {
  const [Loaded,setLoaded] = useState<WorkflowComponent | null>(null)
  const [failed,setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const requested = useRef(false)

  useEffect(() => {
    let disposed = false
    let observer: IntersectionObserver | undefined
    let timer = 0
    function request() {
      requested.current = true
      setFailed(false)
      void loadWorkflow().then(Component => {
        if (!disposed) setLoaded(() => Component)
      }).catch(() => {
        if (disposed) return
        requested.current = false
        setFailed(true)
      })
    }
    function start() {
      if (!requested.current) request()
    }
    const node = host.current
    if (node && 'IntersectionObserver' in window) {
      // The workflow itself can already be visible on tall displays. Never
      // leave visible links as skeletons until the next scroll.
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer?.disconnect()
          start()
        }
      },{rootMargin:'0px 0px 80px'})
      observer.observe(node)
    } else timer = window.setTimeout(start,700)
    return () => { disposed = true; observer?.disconnect(); window.clearTimeout(timer) }
  }, [])

  function retry() {
    window.location.reload()
  }

  return <div ref={host} className="sai-workflow-shell" data-sai-workflow={Loaded ? 'ready' : failed ? 'failed' : 'deferred'}>
    {Loaded ? <Loaded locale={locale} t={t} hiddenButton={hiddenButton}/> :
      <WorkflowSkeleton locale={locale} t={t} failed={failed} onRetry={retry}/>} 
  </div>
}

function StudioSkeleton({locale, failed, onRetry}: {locale:Locale; failed:boolean; onRetry:()=>void}) {
  const t = aiLabels(locale)
  const l = labels(locale)
  return <section className="ai-studio-skeleton" aria-busy={!failed} aria-label={t.handoff}>
    <div className="ai-studio-skeleton-head">
      <span>{t.handoff}</span>
      <h2>{failed ? t.studioFailed : t.studioPending}</h2>
      <p>{t.handoffFiles}</p>
      {failed && <GlassButton size="sm" onClick={onRetry}>{l.retry}</GlassButton>}
    </div>
    <div className="ai-studio-skeleton-grid" aria-hidden="true" data-hidden={failed || undefined}>
      <i className="ai-studio-skeleton-card"/>
      <i className="ai-studio-skeleton-card"/>
    </div>
  </section>
}

function DeferredStudio({locale}: {locale:Locale}) {
  const [Studio,setStudio] = useState<StudioComponent | null>(null)
  const [failed,setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const pending = useRef<unknown[]>([])
  const requested = useRef(false)

  function flushPending() {
    for (const detail of pending.current.splice(0))
      window.dispatchEvent(new CustomEvent('swan-ai:library-add',{detail}))
  }

  useEffect(() => {
    let disposed = false
    let observer: IntersectionObserver | undefined
    let timer = 0
    function start() {
      if (requested.current) return
      requested.current = true
      setFailed(false)
      void loadStudio().then(Component => {
        if (!disposed) setStudio(() => Component)
      }).catch(() => {
        if (disposed) return
        requested.current = false
        setFailed(true)
      })
    }
    function ensure(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail
      if (!detail) return
      if (host.current?.querySelector('[data-testid="ai-delivery-studio"]')) {
        window.dispatchEvent(new CustomEvent('swan-ai:library-add',{detail}))
        return
      }
      pending.current.push(detail)
      start()
    }
    function onReady() { flushPending() }
    window.addEventListener('swan-ai:ensure-studio',ensure)
    window.addEventListener('swan-ai:studio-ready',onReady)
    const node = host.current
    if (node && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer?.disconnect()
          start()
        }
      },{rootMargin:window.innerWidth >= 1024 ? '0px' : '180px 0px'})
      observer.observe(node)
    } else timer = window.setTimeout(start,900)
    return () => {
      disposed = true
      window.removeEventListener('swan-ai:ensure-studio',ensure)
      window.removeEventListener('swan-ai:studio-ready',onReady)
      observer?.disconnect()
      window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (!Studio) return
    let disposed = false
    let frame = 0
    let attempts = 0
    function flush() {
      if (disposed) return
      if (host.current?.querySelector('[data-testid="ai-delivery-studio"]')) {
        flushPending()
        return
      }
      if (attempts++ < 180) frame = requestAnimationFrame(flush)
    }
    frame = requestAnimationFrame(flush)
    return () => { disposed = true; cancelAnimationFrame(frame) }
  }, [Studio])

  function retry() {
    window.location.reload()
  }

  return <div ref={host} className="ai-studio-shell" data-ai-studio={Studio ? 'ready' : failed ? 'failed' : 'deferred'}>
    {Studio ? <Studio locale={locale}/> : <StudioSkeleton locale={locale} failed={failed} onRetry={retry}/>} 
  </div>
}

export function SwanAI({locale}: {locale:Locale}) {
  const { generation, hidden } = usePublication()
  const t = aiLabels(locale)
  const [stats,set] = useState<Stats | 'error' | null>(null)
  const [attempt,retry] = useState(0)
  useEffect(()=>{
    const controller = new AbortController()
    fetch('/api/ai/overview',{signal:controller.signal}).then(r=>r.ok ? r.json() : Promise.reject())
      .then(data=>{
        if (data?.mcp !== location.origin+'/mcp' || !data.counts ||
          (data.publicMcp && (data.publicMcp !== data.mcp || location.protocol !== 'https:'))) throw Error()
        if (!controller.signal.aborted) set(data)
      })
      .catch(()=>{if (!controller.signal.aborted) set('error')})
    return ()=>controller.abort()
  },[attempt,generation])
  const failed = stats === 'error'
  const ready = stats !== null && !failed
  const current = ready ? stats : emptyStats
  return <main className={column+' sai-page'}>
    <div className="sai-inner">
      <header className="sai-header">
        <div>
          <div className="sai-title">
            <h1 className="font-display">{t.heading}</h1>
            <span className="sai-state" role="status">
              <svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>
              </svg>
              {failed ? t.offline : ready && current.publicMcp ? t.online : t.pending}
            </span>
          </div>
          <p>{t.intro}</p>
        </div>
        <nav aria-label={t.guide}>
          {readerPages.map(key=>
            <a href={localizedPath('/ai/'+key,locale)} key={key}>{t[key]}<HugeiconsIcon icon={ArrowUpRight01Icon} aria-hidden size={14}/></a>)}
        </nav>
      </header>
      <div className="sai-catalog">
        <div className={failed ? 'sai-columns sai-columns-failed' : 'sai-columns'}
          aria-hidden={failed || undefined}>
          <Setup stats={current} pending={!ready} locale={locale}/>
          <Resources stats={current} pending={!ready} locale={locale}/>
        </div>
        {failed && <div className="sai-error" role="alert"><p>{t.unavailable}</p>
          <GlassButton size="sm" onClick={()=>{set(null);retry(n=>n+1)}}>{labels(locale).retry}</GlassButton></div>}
      </div>
      <DeferredWorkflow locale={locale} t={t} hiddenButton={hidden.has('button')}/>
      <DeferredStudio locale={locale}/>
    </div>
  </main>
}

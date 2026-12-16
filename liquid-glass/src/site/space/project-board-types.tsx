import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { collection, entryPath } from '../collection/catalog'
import { byExample, examplePath } from '../collection/showcase/manifest'
import { isSite, validId as siteIdPattern } from '../collection/site-catalog'
import { SitePreview } from '../collection/site-preview'
import { Icon } from './controls'
import { useData } from './model'
import { TileArt } from './tile'
import type { Locale } from '../i18n'
import { Dialog, Near } from './preview'
import { boardCount, boardWords } from './project-board-words'

export type BoardTheme = 'lagoon' | 'iris' | 'peach' | 'mint' | 'night' | 'sand'
export const boardThemes: BoardTheme[] = ['lagoon', 'iris', 'peach', 'mint', 'night', 'sand']
export const boardSearchOptics = {shadow:.5,shadowOffset:.68,shadowSoftness:2.5}

export type ResourceStatus = 'ready' | 'locked' | 'reference' | 'permission' | 'unavailable'
export type BoardResource = {
  id:string; title:string; author:string; kind:string; source:string; category:string; path:string
  license:string; reference:boolean; locked:boolean; owned:boolean; ai:boolean; cover:string
  install:string[]; dependencies:string[]; changes:string; originalAuthor:string
}
export type BoardItem = {
  id:string; position:number; sectionId:string; note:string; added:number; updated:number
  status:ResourceStatus; exportable:boolean; resource:BoardResource|null
}
export type BoardSection = {id:string; title:string; note:string; position:number; updated:number}
export type BoardCover = {itemId:string; title:string; author:string; kind:string; cover:string; theme:BoardTheme}
export type BoardCounts = {items:number; ready:number; locked:number; reference:number; permission:number; unavailable:number}
export type Board = {
  id:string; title:string; description:string; visibility:'private'|'public'; theme:BoardTheme; coverRef:string
  revision:number; created:number; updated:number; sharePath:string
  owner:{id:string; handle:string; mine:boolean}; sections:BoardSection[]; items:BoardItem[]; cover:BoardCover; counts:BoardCounts
}
export type BoardSummary = {
  id:string; title:string; description:string; theme:BoardTheme; visibility:'private'|'public'; coverRef:string
  revision:number; created:number; updated:number; sharePath:string; cover:BoardCover; counts:BoardCounts; sections:number
}
export type BoardStats = {
  measured:string; total:number; publicBoards:number
  works:{id:string; title:string; boards:number; publicBoards:number; users:number}[]
}
export type BoardList = {
  boards:BoardSummary[]; limits:{boards:number; sections:number; items:number; title:number; description:number; sectionTitle:number; sectionNote:number; itemNote:number; catalog:number}
  stats:BoardStats
}
export type CatalogItem = {
  id:string; title:string; author:string; kind:string; source:string; category:string; path:string
  license:string; cover:string; status:ResourceStatus; exportable:boolean; locked:boolean; reference:boolean
}
export type CatalogPage = {items:CatalogItem[]; total:number; offset:number; limit:number; kinds:string[]; sources:string[]; hasMore:boolean}
export type BoardExport = {
  format:string; manifest:Record<string, unknown>; markdown:string; prompt:string
  counts:{sections:number; resources:number}; boardId?:string
}
export type PublicBoard = {
  token:string; title:string; description:string; theme:BoardTheme; updated:number
  author:{handle:string; label:string}; sections:{id:string; title:string; note:string; position:number}[]
  items:BoardItem[]; counts:{items:number; sections:number}; cover:BoardCover
}

export const themeLabel = (words:ReturnType<typeof boardWords>, theme:BoardTheme) => {
  const labels:Record<BoardTheme,string> = {
    lagoon:words.themeLagoon, iris:words.themeIris, peach:words.themePeach,
    mint:words.themeMint, night:words.themeNight, sand:words.themeSand,
  }
  return labels[theme] || labels.lagoon
}

export const kindLabel = (words:ReturnType<typeof boardWords>, kind:string) => {
  const labels:Record<string,string> = {
    component:words.kindComponent, site:words.kindSite, inspiration:words.kindInspiration,
    project:words.kindProject, work:words.kindWork,
  }
  return labels[kind] || kind || words.kindWork
}

export const statusLabel = (words:ReturnType<typeof boardWords>, status:ResourceStatus) => {
  const labels:Record<ResourceStatus,string> = {
    ready:words.statusReady, locked:words.statusLocked, reference:words.statusReference,
    permission:words.statusPermission, unavailable:words.statusUnavailable,
  }
  return labels[status] || labels.unavailable
}

export function dateText(time:number, locale:Locale) {
  try {
    return new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'}).format(time)
  } catch {
    return new Date(time).toLocaleDateString()
  }
}

export function ThemePicker({value,onChange,locale,disabled}:{value:BoardTheme;onChange:(theme:BoardTheme)=>void;locale:Locale;disabled?:boolean}) {
  const words = boardWords(locale)
  return <fieldset className="pb-fieldset">
    <legend>{words.themeLabel}</legend>
    <div className="pb-theme-picker">
      {boardThemes.map(theme=><button type="button" key={theme} className="pb-theme-option" data-tone={theme}
        aria-pressed={value===theme} aria-label={themeLabel(words,theme)} title={themeLabel(words,theme)}
        disabled={disabled} onClick={()=>onChange(theme)}>
        <span aria-hidden>{value===theme&&<Icon name="check" size={14}/>}</span>
      </button>)}
    </div>
  </fieldset>
}

// The board API carries references, not a second copy of the gallery records.
// TileArt keeps demos inert and mounts them only when they approach the viewport.
const entries = new Map(collection.map(entry=>[entry.id,entry]))
type PreviewItem = Pick<BoardResource,'id'|'title'|'kind'|'author'|'cover'>

function BoardSitePreview({id,locale}:{id:string;locale:Locale}) {
  const {data} = useData<unknown>('/api/sites/'+id)
  if (!isSite(data)||data.id!==id) return <div className="pb-preview-fallback"><Icon name="albums" size={28}/></div>
  return <SitePreview item={data} locale={locale} tile/>
}

export const BoardPreview = memo(function BoardPreview({item,locale,theme}:{item?:PreviewItem|null;locale:Locale;theme?:BoardTheme}) {
  const id = item?.id||''
  const entry = entries.get(id)
  const example = byExample(id)
  const image = item?.cover || (/^21st-[a-f0-9]{20}$/.test(id)?'/api/21st/'+id+'/image':
    /^sw-[a-f0-9]{20}$/.test(id)?'/api/showcase/'+id+'/cover':'')
  const [failed,setFailed] = useState('')
  return <div className={theme?'pb-cover':'pb-resource-mark'} data-tone={theme} aria-hidden inert>
    {image&&failed!==image ? <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(image)}/> :
      siteIdPattern.test(id) ? <div className="ms-view"><div className="sw-cover sw-archive">
        <Near><BoardSitePreview id={id} locale={locale}/></Near>
      </div></div> :
      item&&(entry||example) ? <div className="sw-card" data-id={id}>
        <TileArt locale={locale} item={{
          id, title:item.title, author:item.author, source:entry?.kind||'project',
          kind:item.kind==='site'||item.kind==='inspiration'?item.kind:'component',
          category:example?.category[locale]||'', path:entry?entryPath(entry):examplePath(id),
        }}/>
      </div> :
      <div className="pb-preview-fallback">
        <Icon name={!id?'folder':item?.kind==='component'?'works':'albums'} size={28}/>
      </div>}
  </div>
})

export const BoardCoverArt = memo(function BoardCoverArt({theme,cover,locale}:{theme:BoardTheme;cover:BoardCover;locale:Locale}) {
  return <BoardPreview locale={locale} theme={theme} item={{...cover,id:cover.itemId}}/>
})

export function BoardVisibility({shared,locale}:{shared:boolean;locale:Locale}) {
  const words = boardWords(locale)
  return <span className="pb-visibility"><Icon name={shared?'pin':'lock'} size={14}/>{shared?words.sharedTag:words.privateTag}</span>
}

export function BoardTabs<T extends string>({className,label,value,options,onChange}:{
  className:string;label:string;value:T;options:{id:T;name:string}[];onChange:(id:T)=>void
}) {
  return <div className={className}>
    <GlassTabs<T> size="sm" aria-label={label} value={value} onValueChange={onChange}
      options={options.map(({id,name})=>({value:id,label:name}))}/>
  </div>
}

export function StatusPill({status, locale}:{status:ResourceStatus;locale:Locale}) {
  const words = boardWords(locale)
  return <span className="pb-status" data-status={status}>
    {status==='ready'?<Icon name="check" size={14}/>:status==='locked'?<Icon name="lock" size={13}/>:null}
    {statusLabel(words,status)}
  </span>
}

export function ConfirmDialog({
  title, text, confirm, cancel, onConfirm, onClose, busy=false, danger=true,
}:{title:string;text:string;confirm:string;cancel:string;onConfirm:()=>void;onClose:()=>void;busy?:boolean;danger?:boolean}) {
  return <Dialog title={title} onClose={onClose}>
    <div className="pb-confirm">
      <p>{text}</p>
      <footer>
        <GlassButton size="sm" disabled={busy} onClick={onClose}>{cancel}</GlassButton>
        <GlassButton size="sm" material="tinted" className={danger?'pb-danger-btn':'uc-primary'} disabled={busy} onClick={onConfirm}>{confirm}</GlassButton>
      </footer>
    </div>
  </Dialog>
}

export async function copyText(value:string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {}
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.setAttribute('readonly','')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function downloadText(filename:string, content:string, type:string) {
  const url = URL.createObjectURL(new Blob([content],{type}))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),1500)
}

export function exportName(title:string, extension:string) {
  const safe = title.normalize('NFKC').replace(/[^A-Za-z0-9\u3400-\u9fff_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,42) || 'swan-project-board'
  return safe + '.' + extension
}

type ExportTab = 'json' | 'markdown' | 'prompt'
type ExportAction = 'json' | 'markdown' | 'prompt' | 'preview'
type ExportFailure = { kind: 'copy' } | { kind: 'export'; caught: unknown }
type ExportOuterState = {
  epoch: number
  busy: '' | ExportAction
  failure: ExportFailure | null
  data: BoardExport | null
  dialog: boolean
  copied: boolean
  retry: '' | ExportAction
}
type ExportDialogState = {
  epoch: number
  tab: ExportTab
  busy: boolean
  copied: '' | ExportTab
  failed: boolean
}

const emptyExportOuter = (epoch: number): ExportOuterState => ({
  epoch, busy: '', failure: null, data: null, dialog: false, copied: false, retry: '',
})
const emptyExportDialog = (epoch: number, tab: ExportTab = 'json'): ExportDialogState => ({
  epoch, tab, busy: false, copied: '', failed: false,
})

export const ExportPanel = memo(function ExportPanel({
  locale, title, load, disabled=false, copy=copyText,
}:{
  locale:Locale; title:string; load:()=>Promise<BoardExport>; disabled?:boolean
  copy?:(value:string)=>Promise<boolean>|boolean
}) {
  const words = boardWords(locale)
  const scopeRef = useRef({ title, load })
  const epochRef = useRef(0)
  const outerSeq = useRef(0)
  const innerSeq = useRef(0)
  const copySeq = useRef(0)
  const busyRef = useRef<{ epoch: number; key: '' | ExportAction }>({ epoch: 0, key: '' })
  if (scopeRef.current.title !== title || scopeRef.current.load !== load) {
    scopeRef.current = { title, load }
    epochRef.current++
    outerSeq.current++
    innerSeq.current++
    copySeq.current++
    busyRef.current = { epoch: epochRef.current, key: '' }
  }
  const epoch = epochRef.current
  const [outer, setOuter] = useState<ExportOuterState>(() => emptyExportOuter(epoch))
  const [inner, setInner] = useState<ExportDialogState>(() => emptyExportDialog(epoch))

  useEffect(() => () => {
    epochRef.current++
    outerSeq.current++
    innerSeq.current++
    copySeq.current++
    busyRef.current = { epoch: epochRef.current, key: '' }
  }, [])

  const currentOuter = outer.epoch === epoch ? outer : emptyExportOuter(epoch)
  const currentInner = inner.epoch === epoch ? inner : emptyExportDialog(epoch)
  const { busy, failure, data, dialog, copied: outerCopied, retry } = currentOuter
  const { tab, busy: innerBusy, copied: innerCopied, failed: innerFailed } = currentInner
  const error = !failure ? '' : failure.kind === 'copy' ? words.copyFailed : noticeMessage(locale, failure.caught, words.exportError)

  async function writeClipboard(value: string) {
    try { return Boolean(await copy(value)) }
    catch { return false }
  }

  async function run(
    key: ExportAction,
    task: (value: BoardExport, stillCurrent: () => boolean) => Promise<void> | void,
  ) {
    if (busy || (busyRef.current.epoch === epoch && busyRef.current.key) || disabled) return
    const currentEpoch = epoch
    const req = ++outerSeq.current
    busyRef.current = { epoch: currentEpoch, key }
    const stillCurrent = () => epochRef.current === currentEpoch && outerSeq.current === req
    setOuter(prev => {
      const base = prev.epoch === currentEpoch ? prev : emptyExportOuter(currentEpoch)
      return { ...base, busy: key, failure: null, retry: '', copied: key === 'prompt' ? false : base.copied }
    })
    try {
      const value = await load()
      if (!stillCurrent()) return
      await task(value, stillCurrent)
    } catch (caught) {
      if (!stillCurrent()) return
      const nextFailure: ExportFailure = caught === 'copy' ? { kind: 'copy' } : { kind: 'export', caught }
      setOuter(prev => {
        const base = prev.epoch === currentEpoch ? prev : emptyExportOuter(currentEpoch)
        return { ...base, failure: nextFailure, retry: key }
      })
    } finally {
      if (stillCurrent()) {
        busyRef.current = { epoch: currentEpoch, key: '' }
        setOuter(prev => prev.epoch === currentEpoch ? { ...prev, busy: '' } : prev)
      }
    }
  }

  function download(kind:'json'|'markdown') {
    void run(kind,value=>{
      if (kind==='json') downloadText(exportName(title,'json'),JSON.stringify(value.manifest,null,2),'application/json;charset=utf-8')
      else downloadText(exportName(title,'md'),value.markdown,'text/markdown;charset=utf-8')
    })
  }

  async function copyPrompt() {
    if (busy || (busyRef.current.epoch === epoch && busyRef.current.key) || disabled) return
    const currentEpoch = epoch
    const writeId = ++copySeq.current
    setInner(prev => prev.epoch === currentEpoch && prev.copied ? { ...prev, copied: '' } : prev)
    await run('prompt', async (value, stillCurrent) => {
      if (!stillCurrent() || copySeq.current !== writeId) return
      const ok = await writeClipboard(value.prompt)
      if (!stillCurrent() || copySeq.current !== writeId) return
      if (!ok) throw 'copy'
      setOuter(prev => {
        const base = prev.epoch === epochRef.current ? prev : emptyExportOuter(epochRef.current)
        return { ...base, copied: true }
      })
    })
  }

  function preview() {
    void run('preview',value=>{
      innerSeq.current++
      setInner(emptyExportDialog(epochRef.current, 'json'))
      setOuter(prev => {
        const base = prev.epoch === epochRef.current ? prev : emptyExportOuter(epochRef.current)
        return { ...base, data: value, dialog: true }
      })
    })
  }

  function retryOuter() {
    if (retry === 'prompt') void copyPrompt()
    else if (retry === 'preview') preview()
    else if (retry === 'json' || retry === 'markdown') download(retry)
  }

  function changeTab(nextTab: ExportTab) {
    if (nextTab === tab) return
    innerSeq.current++
    setInner(emptyExportDialog(epoch, nextTab))
  }

  function closeDialog() {
    innerSeq.current++
    setInner(emptyExportDialog(epoch, 'json'))
    setOuter(prev => prev.epoch === epoch ? { ...prev, dialog: false } : emptyExportOuter(epoch))
  }

  const previewText = useMemo(()=>!dialog||!data ? '' : tab==='json' ? JSON.stringify(data.manifest,null,2) : tab==='markdown' ? data.markdown : data.prompt, [dialog,data,tab])

  async function copyPreview() {
    if (disabled || !dialog || !data) return
    const currentEpoch = epoch
    const currentTab = tab
    const text = previewText
    const req = ++innerSeq.current
    const writeId = ++copySeq.current
    setInner({ epoch: currentEpoch, tab: currentTab, busy: true, copied: '', failed: false })
    setOuter(prev => prev.epoch === currentEpoch && prev.copied ? { ...prev, copied: false } : prev)
    const ok = await writeClipboard(text)
    if (epochRef.current !== currentEpoch || innerSeq.current !== req || copySeq.current !== writeId) return
    if (!ok) {
      setInner({ epoch: currentEpoch, tab: currentTab, busy: false, copied: '', failed: true })
      return
    }
    setInner({ epoch: currentEpoch, tab: currentTab, busy: false, copied: currentTab, failed: false })
  }

  const dialogCopied = innerCopied === tab
  return <>
    <div className="pb-export">
      <div className="pb-export-copy">
        <h3>{words.exportTitle}</h3>
        <p>{words.exportHint}</p>
      </div>
      <GlassButtonGroup className="pb-export-actions" aria-label={words.exportTitle} disabled={disabled||!!busy}>
        <GlassButtonGroup size="sm" className="bg-surface text-foreground">
          <GlassButtonGroupItem onClick={()=>download('json')}>{busy==='json'?words.saving:words.exportJson}</GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <GlassButtonGroupItem onClick={()=>download('markdown')}>{busy==='markdown'?words.saving:words.exportMarkdown}</GlassButtonGroupItem>
        </GlassButtonGroup>
        <GlassButtonGroup size="sm" className="bg-foreground text-background">
          <GlassButtonGroupItem onClick={()=>void copyPrompt()}><Icon name={outerCopied?'check':'works'} size={15}/>{outerCopied?words.copied:busy==='prompt'?words.saving:words.exportPrompt}</GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <GlassButtonGroupItem onClick={preview}>{busy==='preview'?words.saving:words.exportPreview}</GlassButtonGroupItem>
        </GlassButtonGroup>
      </GlassButtonGroup>
      {error && <div className="pb-inline-error" role="alert"><span>{error}</span>{retry&&<GlassButton size="sm" disabled={disabled||!!busy} onClick={retryOuter}>{words.retry}</GlassButton>}</div>}
    </div>
    {dialog&&data&&<Dialog title={words.exportDialog} wide onClose={closeDialog}>
      <div className="pb-export-dialog">
        <BoardTabs<ExportTab> className="pb-segment" label={words.exportDialog} value={tab}
          options={[{id:'json',name:words.exportJsonShort},{id:'markdown',name:words.exportMarkdownShort},{id:'prompt',name:words.exportPromptShort}]}
          onChange={changeTab}/>
        <div className="pb-export-meta"><span>{boardCount(locale,'itemsCount',data.counts.resources)}</span><span>{boardCount(locale,'sectionsCount',data.counts.sections)}</span></div>
        <pre className="pb-export-pre" tabIndex={0}>{previewText}</pre>
        {innerFailed && <div className="pb-inline-error" role="alert"><span>{words.copyFailed}</span><GlassButton size="sm" disabled={disabled||innerBusy} onClick={()=>void copyPreview()}>{words.retry}</GlassButton></div>}
        <footer>
          <GlassButton size="sm" material="tinted" className="uc-primary" disabled={disabled||innerBusy} onClick={()=>void copyPreview()}>{dialogCopied?words.copied:tab==='prompt'?words.exportPrompt:words.copy}</GlassButton>
          <GlassButton size="sm" onClick={closeDialog}>{words.close}</GlassButton>
        </footer>
      </div>
    </Dialog>}
  </>
})

export function LoadState({locale, onRetry, children}:{locale:Locale;onRetry:()=>void;children?:ReactNode}) {
  const words = boardWords(locale)
  return <div className="pb-state" role="status">
    <span className="pb-spinner" aria-hidden/>
    <p>{children || words.loading}</p>
    <GlassButton size="sm" onClick={onRetry}>{words.retry}</GlassButton>
  </div>
}

export function noticeMessage(locale:Locale, caught:unknown, fallback:string) {
  return caught instanceof Error && caught.message && locale==='zh' ? caught.message : fallback
}

export function useCloseOnEscape(active:boolean, close:()=>void) {
  useEffect(()=>{
    if (!active) return
    const handle=(event:KeyboardEvent)=>{if (event.key==='Escape') close()}
    window.addEventListener('keydown',handle)
    return ()=>window.removeEventListener('keydown',handle)
  },[active,close])
}

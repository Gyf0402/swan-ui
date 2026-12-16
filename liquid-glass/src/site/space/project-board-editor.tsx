import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { SwanSelect } from '@/site/controls/choice'
import { localizedPath, type Locale } from '../i18n'
import { api, ApiIssue } from './model'
import { Icon } from './controls'
import { boardCount, boardWords } from './project-board-words'
import {
  BoardCoverArt, BoardPreview, BoardVisibility, ConfirmDialog, copyText, ExportPanel, noticeMessage, StatusPill, ThemePicker,
  type Board, type BoardExport, type BoardItem, type BoardList, type BoardSection, type BoardTheme, type ResourceStatus,
} from './project-board-types'
import { CatalogDialog } from './project-board-catalog'

type Notice = {tone:'ok'|'error';text:string;retry?:()=>void}
type Meta = {title:string;description:string;theme:BoardTheme;coverRef:string}
type Confirm = {kind:'board'}|{kind:'items'}|{kind:'section';section:BoardSection}

const metaOf = (board:Board):Meta=>({title:board.title,description:board.description,theme:board.theme,coverRef:board.coverRef})

type Direction = 'up'|'down'|'top'|'bottom'

function OrderActions({index,total,locale,busy,onMove,onRemove,label}:{
  index:number;total:number;locale:Locale;busy:boolean;label:string
  onMove:(direction:Direction)=>void;onRemove:()=>void
}) {
  const words = boardWords(locale)
  const first = index===0
  const last = index===total-1
  return <div className="pb-order-buttons" role="group" aria-label={label}>
    <button type="button" className="sn-button sn-icon sn-quiet pb-up" disabled={busy||first}
      aria-label={words.moveUp} title={words.moveUp} onClick={()=>onMove('up')}><Icon name="down" size={17}/></button>
    <button type="button" className="sn-button sn-icon sn-quiet" disabled={busy||last}
      aria-label={words.moveDown} title={words.moveDown} onClick={()=>onMove('down')}><Icon name="down" size={17}/></button>
    <GlassDropdownMenu tempo="quick">
      <GlassDropdownMenuTrigger disabled={busy} aria-label={words.actions} title={words.actions} className="pb-menu-trigger">
        <Icon name="more" size={17}/>
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent align="end">
        <GlassDropdownMenuItem disabled={first} onSelect={()=>onMove('top')}>{words.moveTop}</GlassDropdownMenuItem>
        <GlassDropdownMenuItem disabled={last} onSelect={()=>onMove('bottom')}>{words.moveBottom}</GlassDropdownMenuItem>
        <GlassDropdownMenuSeparator/>
        <GlassDropdownMenuItem destructive onSelect={onRemove}><Icon name="remove" size={16}/>{words.remove}</GlassDropdownMenuItem>
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  </div>
}

// The grip is an optional mouse shortcut. The same four moves are available
// without dragging, including on touch screens and from the keyboard.
function ItemList({children,onSort}:{children:ReactNode;onSort:(from:number,to:number)=>void}) {
  const moving = useRef<HTMLElement|null>(null)
  const target = useRef<HTMLElement|null>(null)
  function clear() {
    if (moving.current) delete moving.current.dataset.dragging
    if (target.current) delete target.current.dataset.drop
    moving.current = target.current = null
  }
  function row(element:EventTarget) {
    return element instanceof Element ? element.closest<HTMLElement>('.pb-item') : null
  }
  return <div className="pb-items-list"
    onDragStart={event=>{
      if (!(event.target instanceof Element)||!event.target.closest('.pb-grip')) return
      const item = row(event.target)
      if (!item) return
      event.dataTransfer.effectAllowed='move'
      event.dataTransfer.setData('application/x-swan-board-index',item.dataset.index!)
      event.dataTransfer.setDragImage(item,24,32)
      moving.current=item
      item.dataset.dragging='true'
    }}
    onDragOver={event=>{
      const from=moving.current
      if (!from) return
      event.preventDefault()
      event.dataTransfer.dropEffect='move'
      const item=row(event.target)
      if (target.current===item) return
      if (target.current) delete target.current.dataset.drop
      target.current=item
      if (item&&item!==from) item.dataset.drop=Number(item.dataset.index)>Number(from.dataset.index)?'below':'above'
    }}
    onDrop={event=>{
      const from=moving.current, to=row(event.target)
      if (!from) return
      event.preventDefault()
      clear()
      if (to&&from!==to) onSort(Number(from.dataset.index),Number(to.dataset.index))
    }}
    onDragEnd={clear}>{children}</div>
}

function warningFor(words:ReturnType<typeof boardWords>, status:ResourceStatus) {
  if (status==='locked') return words.lockedNote
  if (status==='reference') return words.referenceNote
  if (status==='permission') return words.permissionNote
  return ''
}

function SectionEditor({
  section, index, total, locale, busy, onSave, onMove, onRemove,
}:{
  section:BoardSection;index:number;total:number;locale:Locale;busy:boolean
  onSave:(title:string,note:string)=>Promise<boolean>
  onMove:(direction:Direction)=>void
  onRemove:()=>void
}) {
  const words = boardWords(locale)
  const [title,setTitle] = useState(section.title)
  const [note,setNote] = useState(section.note)
  const [lastServer,setLastServer] = useState({title:section.title,note:section.note})
  const [state,setState] = useState<'idle'|'saving'|'saved'|'error'>('idle')
  useEffect(()=>{
    if (section.title!==lastServer.title || section.note!==lastServer.note) {
      setTitle(section.title);setNote(section.note);setLastServer({title:section.title,note:section.note});setState('idle')
    }
  },[section.title,section.note,lastServer])
  const dirty = title.trim()!==lastServer.title || note.trim()!==lastServer.note
  async function save() {
    if (busy||!title.trim()||!dirty) return
    setState('saving')
    const ok = await onSave(title.trim(),note.trim())
    if (ok) setLastServer({title:title.trim(),note:note.trim()})
    setState(ok?'saved':'error')
  }
  return <div className="pb-section-row">
    <div className="pb-section-fields">
      <input className="sn-field pb-input pb-input-quiet" value={title} maxLength={40} disabled={busy} required aria-label={words.sectionTitle}
        placeholder={words.sectionTitle} onChange={e=>{setTitle(e.target.value);setState('idle')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void save()}}}/>
      <input className="sn-field pb-input pb-input-quiet" value={note} maxLength={240} disabled={busy} aria-label={words.sectionNote}
        placeholder={words.sectionNote} onChange={e=>{setNote(e.target.value);setState('idle')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void save()}}}/>
    </div>
    <div className="pb-row-actions sn-actions">
      {dirty||state==='error'?<button type="button" className="sn-button" disabled={busy||!title.trim()} onClick={()=>void save()}>{state==='saving'?words.noteSaving:words.sectionsApply}</button>:state==='saved'?<span className="pb-saved-mark">{words.saved}</span>:null}
      <OrderActions index={index} total={total} locale={locale} busy={busy} onMove={onMove} onRemove={onRemove} label={section.title}/>
    </div>
  </div>
}

function ItemEditor({
  item, index, total, locale, limits, busy, selected, sections, coverRef,
  onSelect, onMove, onSaveNote, onSection, onCover, onRemove,
}:{
  item:BoardItem;index:number;total:number;locale:Locale;limits:BoardList['limits'];busy:boolean;selected:boolean;sections:BoardSection[];coverRef:string
  onSelect:(checked:boolean)=>void;onMove:(direction:Direction)=>void
  onSaveNote:(note:string)=>Promise<boolean>;onSection:(sectionId:string)=>void;onCover:()=>void;onRemove:()=>void
}) {
  const words = boardWords(locale)
  const [note,setNote] = useState(item.note)
  const [lastServer,setLastServer] = useState(item.note)
  const [state,setState] = useState<'idle'|'saving'|'saved'|'error'>('idle')
  useEffect(()=>{
    if (item.note!==lastServer) { setNote(item.note);setLastServer(item.note);setState('idle') }
  },[item.note,lastServer])
  const dirty = note.trim()!==lastServer
  const warning = warningFor(words,item.status)
  async function save() {
    if (busy||!dirty) return
    setState('saving')
    const ok = await onSaveNote(note.trim())
    if (ok) { setLastServer(note.trim());setState('saved') } else setState('error')
  }
  const title = item.resource?.title||words.resourceUnavailable
  return <article className="pb-item" data-index={index} data-status={item.status} data-selected={selected||undefined}>
    <div className="pb-item-lead">
      <span className="pb-grip" draggable={!busy&&total>1} aria-hidden title={total>1?words.drag:undefined}>
        <span className="pb-item-index">{String(index+1).padStart(2,'0')}</span>
        <svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor">
          <circle cx="5" cy="4" r="1.4"/><circle cx="11" cy="4" r="1.4"/>
          <circle cx="5" cy="10" r="1.4"/><circle cx="11" cy="10" r="1.4"/>
          <circle cx="5" cy="16" r="1.4"/><circle cx="11" cy="16" r="1.4"/>
        </svg>
      </span>
      <label className="pb-check" title={words.selectItem}>
        <input type="checkbox" checked={selected} disabled={busy} aria-label={words.selectItem+' '+title} onChange={e=>onSelect(e.target.checked)}/>
        <span aria-hidden><Icon name="check" size={13}/></span>
      </label>
    </div>
    <BoardPreview item={item.resource} locale={locale}/>
    <div className="pb-item-title">
      <div>
        {item.resource ? <a href={localizedPath(item.resource.path||'/',locale)}>{title}<Icon name="out" size={13}/></a>
          : <b>{words.resourceUnavailable}</b>}
        <StatusPill status={item.status} locale={locale}/>
      </div>
      {item.resource&&<p>{[item.resource.author,item.resource.category,item.resource.license].filter(Boolean).join(' · ')}</p>}
    </div>
    <div className="pb-item-controls">
      {sections.length>0&&<div className="pb-inline-field">
        <SwanSelect className="pb-select" value={item.sectionId||'__none'} aria-label={words.sectionLabel} disabled={busy}
          onValueChange={value=>onSection(value==='__none'?'':value)}>
          <option value="__none">{words.noSection}</option>
          {sections.map(section=><option key={section.id} value={section.id}>{section.title}</option>)}
        </SwanSelect>
      </div>}
      <div className="pb-item-cover-actions">
        {coverRef===item.id?<span className="pb-cover-mark" title={words.coverSet}>
          <Icon name="albums" size={17}/><span className="sr-only">{words.coverSet}</span>
        </span>:<button className="sn-button sn-quiet sn-icon" type="button" aria-label={words.chooseCover}
          title={words.chooseCover} disabled={busy||!item.resource} onClick={onCover}><Icon name="albums" size={17}/></button>}
        <OrderActions index={index} total={total} locale={locale} busy={busy} onMove={onMove} onRemove={onRemove} label={title}/>
      </div>
    </div>
    {warning&&<p className="pb-item-warning">{warning}</p>}
    <div className="pb-note-field" data-dirty={dirty||undefined}>
      <label htmlFor={'pb-note-'+item.id}><Icon name="edit" size={14}/><span className="sr-only">{words.itemNote}</span></label>
      <textarea id={'pb-note-'+item.id} className="pb-textarea" rows={1} value={note} maxLength={limits.itemNote}
        placeholder={words.itemNotePlaceholder} disabled={busy}
        onChange={e=>{setNote(e.target.value);setState('idle')}}
        onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void save()}}}/>
      <div className="pb-note-foot">
        <span>{note.length}/{limits.itemNote}</span>
        <span aria-live="polite" data-error={state==='error'||undefined}>{state==='saved'?words.noteSaved:state==='error'?words.saveError:''}</span>
        <button className="sn-button" type="button" disabled={busy||!dirty} onClick={()=>void save()}>{state==='saving'?words.noteSaving:words.saveNote}</button>
      </div>
    </div>
  </article>
}

export function BoardEditor({
  id, locale, account, limits, onBack, onOpenCopy,
}:{id:string;locale:Locale;account:string;limits:BoardList['limits'];onBack:()=>void;onOpenCopy:(id:string)=>void}) {
  const words = boardWords(locale)
  const [detail,setDetail] = useState<Board|null>(null)
  const [meta,setMeta] = useState<Meta>({title:'',description:'',theme:'lagoon',coverRef:''})
  const [loading,setLoading] = useState(true)
  const [loadError,setLoadError] = useState('')
  const [busy,setBusy] = useState('')
  const busyRef = useRef(false)
  const [notice,setNotice] = useState<Notice|null>(null)
  const [selection,setSelection] = useState<Set<string>>(new Set())
  const [catalogOpen,setCatalogOpen] = useState(false)
  const [confirm,setConfirm] = useState<Confirm|null>(null)
  const shareArea = useRef<HTMLElement>(null)
  const settingsArea = useRef<HTMLElement>(null)
  const [newSection,setNewSection] = useState({title:'',note:''})
  const [shareCopied,setShareCopied] = useState(false)

  async function loadBoard() {
    setLoading(true);setLoadError('');setNotice(null)
    try {
      const next = await api<Board>('/api/boards?board='+encodeURIComponent(id),undefined,account)
      setDetail(next);setMeta(metaOf(next));setSelection(new Set())
    } catch (caught) {
      setLoadError(noticeMessage(locale,caught,words.loadError))
    } finally { setLoading(false) }
  }
  useEffect(()=>{void loadBoard()},[id,account])

  function applyResult(result:Board, after?:()=>void) {
    setDetail(result)
    setMeta(current=>current.coverRef && current.coverRef!==result.coverRef &&
      !result.items.some(item=>item.id===current.coverRef) ? {...current,coverRef:result.coverRef} : current)
    setSelection(previous=>{
      const present = new Set(result.items.map(item=>item.id))
      return new Set([...previous].filter(value=>present.has(value)))
    })
    after?.()
  }

  async function runAction(label:string, body:Record<string,unknown>, success=words.saved, after?:(result:Board)=>void) {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(label);setNotice(null)
    try {
      const result = await api<Board>('/api/boards',body,account)
      applyResult(result,()=>after?.(result))
      setNotice({tone:'ok',text:success})
      return true
    } catch (caught) {
      const conflict = caught instanceof ApiIssue && caught.status===409
      setNotice({tone:'error',text:noticeMessage(locale,caught,words.saveError),
        retry:conflict ? ()=>void loadBoard() : ()=>{void runAction(label,body,success,after)}})
      return false
    } finally {
      busyRef.current=false;setBusy('')
    }
  }

  async function deleteBoard() {
    if (!detail||busyRef.current) return
    setConfirm(null);busyRef.current=true;setBusy('delete');setNotice(null)
    try {
      await api('/api/boards',{action:'delete',id:detail.id,revision:detail.revision},account)
      onBack()
    } catch (caught) {
      setNotice({tone:'error',text:noticeMessage(locale,caught,words.saveError),retry:()=>setConfirm({kind:'board'})})
    } finally { busyRef.current=false;setBusy('') }
  }

  async function duplicateBoard() {
    if (!detail||busyRef.current) return
    busyRef.current=true;setBusy('duplicate');setNotice(null)
    try {
      const copy = await api<Board>('/api/boards',{action:'duplicate',id:detail.id},account)
      onOpenCopy(copy.id)
    } catch (caught) {
      setNotice({tone:'error',text:noticeMessage(locale,caught,words.saveError),retry:()=>void duplicateBoard()})
    } finally { busyRef.current=false;setBusy('') }
  }

  if (loading) return <div className="pb-root"><div className="pb-state" role="status"><span className="pb-spinner" aria-hidden/><p>{words.loading}</p></div></div>
  if (loadError||!detail) return <div className="pb-root"><div className="pb-state" role="alert"><p>{loadError||words.loadError}</p><button type="button" className="pb-text-btn" onClick={()=>void loadBoard()}>{words.retry}</button></div></div>

  const current = detail
  const dirty = meta.title!==detail.title||meta.description!==detail.description||meta.theme!==detail.theme||meta.coverRef!==detail.coverRef
  const shareUrl = (()=>{
    if (detail.visibility!=='public'||!detail.sharePath) return ''
    try { const url = new URL(detail.sharePath,location.origin);url.pathname=localizedPath('/dashboard',locale);return url.href } catch { return '' }
  })()

  async function saveMeta(event:FormEvent) {
    event.preventDefault()
    if (!detail||!meta.title.trim()) { setNotice({tone:'error',text:words.saveError});return }
    await runAction('meta',{action:'save',id:detail.id,revision:detail.revision,title:meta.title.trim(),
      description:meta.description.trim(),theme:meta.theme,cover:meta.coverRef||'auto'},words.saved,result=>setMeta(metaOf(result)))
  }
  async function addSection(event:FormEvent) {
    event.preventDefault()
    if (!detail||!newSection.title.trim()) return
    const ok = await runAction('section-add',{action:'sectionAdd',board:detail.id,revision:detail.revision,
      title:newSection.title.trim(),note:newSection.note.trim()},words.saved)
    if (ok) setNewSection({title:'',note:''})
  }
  async function copyShare() {
    if (!shareUrl) return
    const ok = await copyText(shareUrl)
    if (ok) { setShareCopied(true);setNotice({tone:'ok',text:words.copied}) }
    else setNotice({tone:'error',text:words.copyFailed,retry:()=>void copyShare()})
  }
  async function toggleShare() {
    if (!detail) return
    const revoke = detail.visibility==='public'
    setShareCopied(false)
    await runAction(revoke?'unshare':'share',{action:revoke?'unshare':'share',id:detail.id,revision:detail.revision},
      revoke?words.privateTag:words.shareReady)
  }
  async function sectionOrder(order:string[]) {
    await runAction('section-order',{action:'sectionOrder',board:current.id,revision:current.revision,order},words.saved)
  }
  function moveSection(index:number,direction:Direction) {
    const ids = current.sections.map(section=>section.id)
    const target = direction==='top'?0:direction==='bottom'?ids.length-1:direction==='up'?Math.max(0,index-1):Math.min(ids.length-1,index+1)
    if (target===index) return
    const [moved] = ids.splice(index,1)
    ids.splice(target,0,moved)
    void sectionOrder(ids)
  }
  async function addFromCatalog(resource:string) {
    return runAction('add-'+resource,{action:'itemAdd',board:current.id,resource,revision:current.revision},words.added)
  }
  async function removeItems() {
    const values = [...selection]
    setConfirm(null)
    if (!values.length) return
    await runAction('batch-remove',{action:'itemsRemove',board:current.id,items:values,revision:current.revision},words.saved,()=>setSelection(new Set()))
  }
  async function removeSection(section:BoardSection) {
    setConfirm(null)
    await runAction('section-remove',{action:'sectionRemove',board:current.id,section:section.id,revision:current.revision},words.saved)
  }

  const shared = detail.visibility==='public'
  const noMoreSections = !!busy||detail.sections.length>=limits.sections
  const counts = detail.counts
  return <div className="pb-root pb-editor">
    <div className="pb-editor-top">
      <button type="button" className="pb-back pb-text-btn" onClick={onBack}><Icon name="back" size={16}/>{words.back}</button>
      <div className="pb-editor-status" aria-live="polite">
        {busy?<span className="pb-saving"><span className="pb-spinner" aria-hidden/>{words.saving}</span>:notice?.tone==='ok'?<span className="pb-saved-mark"><Icon name="check" size={14}/>{notice.text}</span>:null}
      </div>
    </div>
    <header className="pb-editor-hero">
      <div className="pb-editor-cover"><BoardCoverArt theme={meta.theme} cover={detail.cover} locale={locale}/></div>
      <div className="pb-editor-title">
        <h2>{detail.title}</h2>
        <div className="pb-board-meta">
          <BoardVisibility locale={locale} shared={shared}/>
          <span>{boardCount(locale,'itemsCount',counts.items)}</span>
          <span>{boardCount(locale,'sectionsCount',detail.sections.length)}</span>
        </div>
      </div>
      <div className="sn-actions">
        <button type="button" className="sn-button pb-jump" onClick={()=>shareArea.current?.focus()}>
          <Icon name="pin" size={16}/>{words.shareTitle}
        </button>
        <button type="button" className="sn-button sn-icon sn-quiet pb-jump"
          title={words.metadata} aria-label={words.metadata} onClick={()=>settingsArea.current?.focus()}>
          <Icon name="edit" size={16}/>
        </button>
        <button type="button" className="sn-button pb-duplicate" aria-label={words.duplicate} title={words.duplicate} disabled={!!busy} onClick={()=>void duplicateBoard()}>
          <Icon name="works" size={15}/><span>{busy==='duplicate'?words.saving:words.duplicate}</span>
        </button>
        <button type="button" className="sn-button sn-icon sn-quiet pb-remove-link" disabled={!!busy}
          aria-label={words.deleteBoard} title={words.deleteBoard} onClick={()=>setConfirm({kind:'board'})}><Icon name="remove" size={17}/></button>
      </div>
    </header>
    {notice?.tone==='error'&&<div className="pb-inline-error" role="alert">
      <span>{notice.text}</span>
      {notice.retry&&<button type="button" onClick={notice.retry}>{words.retry}</button>}
    </div>}
    <div className="pb-editor-grid">
      <div className="pb-editor-main">
        <section className="pb-items-panel sn-panel">
          <div className="pb-panel-head">
            <div><h3>{words.items}</h3><p>{words.itemsHint}</p></div>
            <div className="sn-actions">
              {detail.items.length>0&&<button type="button" className="pb-text-btn" disabled={!!busy}
                onClick={()=>setSelection(selection.size?new Set():new Set(detail.items.map(item=>item.id)))}>
                {selection.size?words.clearSelection:words.selectAll}
              </button>}
              <button className="sn-button sn-primary" type="button" disabled={!!busy||detail.items.length>=limits.items}
                onClick={()=>setCatalogOpen(true)}><Icon name="new" size={16}/>{words.addResource}</button>
            </div>
          </div>
          {detail.items.length>0?<>
            {selection.size>0&&<div className="pb-batch-bar sn-actions">
              <span>{selection.size} {words.selectedCount}</span>
              {selection.size<detail.items.length&&<button type="button" className="pb-text-btn" disabled={!!busy}
                onClick={()=>setSelection(new Set(detail.items.map(item=>item.id)))}>{words.selectAll}</button>}
              <button type="button" className="pb-text-btn pb-remove-link" disabled={!!busy} onClick={()=>setConfirm({kind:'items'})}>
                <Icon name="remove" size={14}/>{words.removeSelected}
              </button>
            </div>}
            <ItemList onSort={(from,to)=>{
              const items=detail.items.map(item=>item.id)
              const [moved]=items.splice(from,1)
              items.splice(to,0,moved)
              void runAction('arrange',{action:'arrange',board:detail.id,items,revision:detail.revision})
            }}>
              {detail.items.map((item,index)=>
              <ItemEditor key={item.id} item={item} index={index} total={detail.items.length} locale={locale} limits={limits}
                busy={!!busy} selected={selection.has(item.id)} sections={detail.sections}
                coverRef={detail.coverRef}
                onSelect={checked=>setSelection(previous=>{
                  const next = new Set(previous)
                  if (checked) next.add(item.id); else next.delete(item.id)
                  return next
                })}
                onMove={direction=>{void runAction('move-'+item.id,{action:'itemMove',board:detail.id,item:item.id,
                  direction,revision:detail.revision},words.saved)}}
                onSaveNote={note=>runAction('note-'+item.id,{action:'itemSave',board:detail.id,item:item.id,
                  revision:detail.revision,note},words.noteSaved)}
                onSection={sectionId=>{void runAction('section-'+item.id,{action:'itemSave',board:detail.id,item:item.id,
                  revision:detail.revision,sectionId},words.saved)}}
                onCover={()=>{void runAction('cover-'+item.id,{action:'save',id:detail.id,revision:detail.revision,
                  cover:item.id},words.saved,result=>setMeta(current=>({...current,coverRef:result.coverRef}))) }}
                onRemove={()=>{void runAction('remove-'+item.id,{action:'itemRemove',board:detail.id,item:item.id,
                  revision:detail.revision},words.saved)}}/>)}
            </ItemList>
            <p className="pb-limit-copy">
              <span>{counts.items}/{limits.items} {words.itemsCount}</span>
              <span>{words.statusReady} {counts.ready}</span>
              {counts.locked>0&&<span>{words.statusLocked} {counts.locked}</span>}
              {counts.reference>0&&<span>{words.statusReference} {counts.reference}</span>}
              {counts.permission>0&&<span>{words.statusPermission} {counts.permission}</span>}
              {counts.unavailable>0&&<span>{words.statusUnavailable} {counts.unavailable}</span>}
            </p>
          </>:<div className="pb-items-empty"><Icon name="works" size={27}/><p>{words.noItems}</p></div>}
        </section>

        <section className="pb-sections-panel">
          <div className="pb-panel-head"><h3>{words.sections}</h3><span>{detail.sections.length}/{limits.sections}</span></div>
          {detail.sections.length>0&&<div className="pb-sections-list">{detail.sections.map((section,index)=>
            <SectionEditor key={section.id} section={section} index={index} total={detail.sections.length} locale={locale} busy={!!busy}
              onSave={(title,note)=>runAction('section-'+section.id,{action:'sectionSave',board:detail.id,section:section.id,
                revision:detail.revision,title,note},words.saved)}
              onMove={direction=>moveSection(index,direction)} onRemove={()=>setConfirm({kind:'section',section})}/>)}
          </div>}
          <form className="pb-new-section" onSubmit={e=>void addSection(e)}>
            <input className="sn-field pb-input" value={newSection.title} maxLength={limits.sectionTitle} disabled={noMoreSections}
              aria-label={words.sectionTitle} placeholder={words.sectionTitle} onChange={e=>setNewSection(value=>({...value,title:e.target.value}))}/>
            <input className="sn-field pb-input" value={newSection.note} maxLength={limits.sectionNote} disabled={noMoreSections}
              aria-label={words.sectionNote} placeholder={words.sectionNote} onChange={e=>setNewSection(value=>({...value,note:e.target.value}))}/>
            <button className="sn-button" type="submit" disabled={noMoreSections||!newSection.title.trim()}><Icon name="new" size={15}/>{words.addSection}</button>
          </form>
        </section>

        <section className="pb-editor-export sn-rail">
          <ExportPanel locale={locale} title={detail.title} disabled={!!busy||counts.ready===0}
            load={()=>api<BoardExport>('/api/boards',{action:'export',id:detail.id,locale,origin:location.origin},account)}/>
          {counts.ready===0&&<p className="pb-muted-copy">{words.exportEmpty}</p>}
        </section>
      </div>

      <aside className="pb-editor-aside">
        <section className="pb-share-card" ref={shareArea} tabIndex={-1}>
          <h3>{words.shareTitle}</h3>
          <p>{words.shareHint}</p>
          {shareUrl&&<div className="pb-share-link">
            <input className="sn-field pb-input pb-link-input" readOnly value={shareUrl} aria-label={words.shareTitle}
              onFocus={e=>e.currentTarget.select()}/>
            <button type="button" className="sn-button sn-quiet sn-icon" title={shareCopied?words.copied:words.copyLink}
              aria-label={shareCopied?words.copied:words.copyLink} onClick={()=>void copyShare()}>
              <Icon name={shareCopied?'check':'pin'} size={16}/>
            </button>
          </div>}
          <div className="sn-actions">
            {shareUrl&&<a className="pb-text-btn" href={shareUrl} target="_blank" rel="noopener">{words.publicBadge}<Icon name="out" size={13}/></a>}
            <button type="button" className={shared?'pb-text-btn':'sn-button'} disabled={!!busy}
              onClick={()=>void toggleShare()}>{!shared&&<Icon name="pin" size={16}/>}{shared?words.revoke:words.publish}</button>
          </div>
        </section>
        <section className="pb-settings sn-rail" ref={settingsArea} tabIndex={-1}>
          <h3>{words.metadata}</h3>
          <form className="pb-meta-form" onSubmit={e=>void saveMeta(e)}>
            <label><span>{words.titleLabel}</span><input className="sn-field pb-input" value={meta.title} required maxLength={limits.title}
              disabled={!!busy} placeholder={words.titlePlaceholder} onChange={e=>setMeta(value=>({...value,title:e.target.value}))}/></label>
            <label><span>{words.descriptionLabel}</span><textarea className="sn-field pb-textarea" value={meta.description} rows={2} maxLength={limits.description}
              disabled={!!busy} placeholder={words.descriptionPlaceholder} onChange={e=>setMeta(value=>({...value,description:e.target.value}))}/></label>
            <div className="pb-cover-field">
              <span>{words.coverLabel}</span>
              <SwanSelect className="pb-select" aria-label={words.coverLabel} value={meta.coverRef||'auto'} disabled={!!busy}
                onValueChange={value=>setMeta(current=>({...current,coverRef:value==='auto'?'':value}))}>
                <option value="auto">{words.coverAuto}</option>
                {detail.items.filter(item=>item.resource).map(item=><option key={item.id} value={item.id}>{item.resource!.title}</option>)}
              </SwanSelect>
            </div>
            <ThemePicker value={meta.theme} locale={locale} disabled={!!busy} onChange={theme=>setMeta(value=>({...value,theme}))}/>
            <footer className="pb-form-foot sn-actions">
              <button type="submit" className="sn-button" disabled={!!busy||!dirty}>{busy==='meta'?words.saving:words.saveMeta}</button>
              {dirty&&<span>{words.unsaved}</span>}
            </footer>
          </form>
        </section>
      </aside>
    </div>
    {catalogOpen&&<CatalogDialog detail={detail} locale={locale} account={account} busy={busy} maxItems={limits.items}
      onAdd={addFromCatalog} onClose={()=>setCatalogOpen(false)}/>}
    {confirm&&<ConfirmDialog
      title={confirm.kind==='board'?words.deleteTitle:confirm.kind==='items'?words.removeItemsTitle:words.removeSectionTitle}
      text={confirm.kind==='board'?words.deleteText:confirm.kind==='items'?words.removeItemsText:words.removeSectionText}
      confirm={confirm.kind==='board'?words.confirmDelete:confirm.kind==='items'?words.confirmRemove:words.confirmRemoveSection}
      cancel={words.cancel} busy={!!busy}
      onClose={()=>setConfirm(null)}
      onConfirm={()=>{if(confirm.kind==='board')void deleteBoard();else if(confirm.kind==='items')void removeItems();else void removeSection(confirm.section)}}/>}
  </div>
}

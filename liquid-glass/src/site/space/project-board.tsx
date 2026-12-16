import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { GlassButton, GlassButtonGroupItem } from '@/components/liquid-glass'
import { PortalInput } from './portal'
import type { Locale } from '../i18n'
import { api } from './model'
import { Icon } from './controls'
import { Dialog } from './preview'
import { boardCount, boardWords } from './project-board-words'
import { BoardCoverArt, BoardVisibility, dateText, noticeMessage, ThemePicker, type Board, type BoardList, type BoardStats, type BoardTheme } from './project-board-types'
import { BoardEditor } from './project-board-editor'
import './project-board.css'

function CreateBoardDialog({
  locale, limits, onClose, onCreate,
}:{locale:Locale;limits:BoardList['limits'];onClose:()=>void;onCreate:(input:{title:string;description:string;theme:BoardTheme})=>Promise<void>}) {
  const words = boardWords(locale)
  const [title,setTitle] = useState('')
  const [description,setDescription] = useState('')
  const [theme,setTheme] = useState<BoardTheme>('lagoon')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function send(event?:FormEvent) {
    event?.preventDefault()
    if (busy) return
    if (!title.trim()) { setError(words.createHint); return }
    setBusy(true);setError('')
    try {
      await onCreate({title:title.trim(),description:description.trim(),theme})
    } catch (caught) {
      setError(noticeMessage(locale,caught,words.saveError))
    } finally { setBusy(false) }
  }
  return <Dialog title={words.createTitle} onClose={onClose}>
    <form className="pb-create-form" onSubmit={e=>void send(e)}>
      <label><span>{words.titleLabel}</span><PortalInput className="pb-input" value={title} onValueChange={setTitle}
        maxLength={limits.title} required placeholder={words.titlePlaceholder} disabled={busy}/></label>
      <label><span>{words.descriptionLabel}</span><textarea className="sn-field pb-textarea" value={description}
        onChange={e=>setDescription(e.target.value)} maxLength={limits.description} placeholder={words.descriptionPlaceholder} disabled={busy}/></label>
      <ThemePicker value={theme} onChange={setTheme} locale={locale} disabled={busy}/>
      {error&&<div className="pb-inline-error" role="alert"><span>{error}</span><GlassButton size="sm" disabled={busy} onClick={()=>void send()}>{words.retry}</GlassButton></div>}
      <footer>
        <GlassButton size="sm" disabled={busy} onClick={onClose}>{words.cancel}</GlassButton>
        <GlassButton size="sm" type="submit" material="tinted" className="uc-primary" disabled={busy}>{busy?words.creating:words.create}</GlassButton>
      </footer>
    </form>
  </Dialog>
}

function AuthorStats({locale,stats}:{locale:Locale;stats:BoardStats}) {
  const words = boardWords(locale)
  return <section className="pb-author-stats sn-rail" aria-labelledby="pb-stats-title">
    <div className="pb-author-stats-head">
      <h2 id="pb-stats-title">{words.statsTitle}</h2>
      <p>{words.statsHint}</p>
    </div>
    <div className="pb-stats-number-row">
      <div><span>{words.statsTotal}</span><strong>{stats.total.toLocaleString(locale)}</strong></div>
      <div><span>{words.statsPublic}</span><strong>{stats.publicBoards.toLocaleString(locale)}</strong></div>
      <div><span>{words.statsWorks}</span><strong>{stats.works.length.toLocaleString(locale)}</strong></div>
    </div>
    {stats.works.length>0 ? <div className="pb-stats-works" aria-label={words.statsWorks}>
      {stats.works.slice(0,6).map(work=><span key={work.id}><b>{work.title}</b><i>{work.boards}</i></span>)}
    </div> : null}
  </section>
}

function BoardHome({
  locale, data, loading, error, busyId, onRetry, onOpen, onCreate, onDuplicate,
}:{
  locale:Locale;data:BoardList|null;loading:boolean;error:string;busyId:string
  onRetry:()=>void;onOpen:(id:string)=>void
  onCreate:(input:{title:string;description:string;theme:BoardTheme})=>Promise<void>
  onDuplicate:(id:string)=>Promise<void>
}) {
  const words = boardWords(locale)
  const [createOpen,setCreateOpen] = useState(false)
  const [actionError,setActionError] = useState('')
  const [retryAction,setRetryAction] = useState<(()=>void)|null>(null)
  async function duplicate(id:string) {
    setActionError('');setRetryAction(null)
    try { await onDuplicate(id) }
    catch (caught) {
      setActionError(noticeMessage(locale,caught,words.saveError))
      setRetryAction(()=>()=>void duplicate(id))
    }
  }
  if (!data&&loading) return <div className="pb-root"><div className="pb-state" role="status"><span className="pb-spinner" aria-hidden/><p>{words.loading}</p></div></div>
  if (!data&&error) return <div className="pb-root"><div className="pb-state" role="alert"><p>{error||words.loadError}</p><GlassButton size="sm" onClick={onRetry}>{words.retry}</GlassButton></div></div>
  if (!data) return null
  const empty = data.boards.length===0
  return <div className="pb-root pb-home">
    <header className={'pb-hero'+(empty?' sn-panel pb-empty-board':'')}>
      {empty&&<div className="pb-empty-art" aria-hidden><Icon name="folder" size={32}/></div>}
      <div>
        <h2>{empty?words.emptyTitle:words.boardsStat}</h2>
        <p>{empty?words.emptyText:boardCount(locale,'boardsCount',data.boards.length)}</p>
      </div>
      <GlassButton material="tinted" className="uc-primary" icon={<Icon name="new"/>} iconPosition="start"
        onClick={()=>setCreateOpen(true)}>{words.newBoard}</GlassButton>
    </header>
    {error&&<div className="pb-inline-error" role="alert"><span>{error}</span><GlassButton size="sm" onClick={onRetry}>{words.retry}</GlassButton></div>}
    {actionError&&<div className="pb-inline-error" role="alert"><span>{actionError}</span>{retryAction&&<GlassButton size="sm" onClick={retryAction}>{words.retry}</GlassButton>}</div>}
    {!empty&&<section className="pb-board-grid" aria-label={words.nav}>
      {data.boards.map(board=><article className="pb-board-card" key={board.id}>
        <BoardCoverArt theme={board.theme} cover={board.cover} locale={locale}/>
        <div className="pb-board-body">
          <div className="pb-board-title-row">
            <h3><button type="button" className="pb-board-open" onClick={()=>onOpen(board.id)} aria-label={words.edit+' '+board.title}>
              {board.title}
            </button></h3>
            <GlassButtonGroupItem className="pb-board-duplicate"
              title={words.duplicate} aria-label={words.duplicate+' '+board.title}
              disabled={!!busyId} onClick={()=>void duplicate(board.id)}>
              {busyId===board.id?<span className="pb-spinner" aria-hidden/>:<Icon name="works" size={17}/>}
            </GlassButtonGroupItem>
          </div>
          {board.description&&<p>{board.description}</p>}
          <div className="pb-board-meta">
            <BoardVisibility shared={board.visibility==='public'} locale={locale}/>
            <span>{boardCount(locale,'itemsCount',board.counts.items)}</span>
            <time dateTime={new Date(board.updated).toISOString()}>{words.updated} {dateText(board.updated,locale)}</time>
          </div>
        </div>
      </article>)}
    </section>}
    <AuthorStats locale={locale} stats={data.stats}/>
    {createOpen&&<CreateBoardDialog locale={locale} limits={data.limits} onClose={()=>setCreateOpen(false)} onCreate={onCreate}/>}
  </div>
}

export function ProjectBoards({locale,account}:{locale:Locale;account:string}) {
  const words = boardWords(locale)
  const [data,setData] = useState<BoardList|null>(null)
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  const [selected,setSelected] = useState<string|null>(null)
  const view = useRef(0)
  const go = useCallback((next:string|null)=>{
    view.current += 1
    setSelected(next)
  },[])
  const [busyId,setBusyId] = useState('')
  const load = useCallback(async()=>{
    setLoading(true);setError('')
    try { setData(await api<BoardList>('/api/boards',undefined,account)) }
    catch (caught) { setError(noticeMessage(locale,caught,words.loadError)) }
    finally { setLoading(false) }
  },[account,locale])
  useEffect(()=>{void load()},[load])
  async function create(input:{title:string;description:string;theme:BoardTheme}) {
    const board = await api<Board>('/api/boards',{action:'create',...input},account)
    go(board.id)
  }
  async function duplicate(id:string) {
    const started = view.current
    setBusyId(id)
    try {
      const copy = await api<Board>('/api/boards',{action:'duplicate',id},account)
      if (view.current === started) go(copy.id)
    } finally { setBusyId('') }
  }
  if (selected) {
    const token = view.current
    return <BoardEditor key={selected} id={selected} locale={locale} account={account}
      limits={data!.limits} onBack={()=>{go(null);void load()}}
      onOpenCopy={id=>{if (view.current === token) go(id)}}/>
  }
  return <BoardHome locale={locale} data={data} loading={loading} error={error} busyId={busyId}
    onRetry={()=>void load()} onOpen={id=>go(id)} onCreate={create} onDuplicate={duplicate}/>
}

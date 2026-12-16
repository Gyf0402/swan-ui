import { memo, useDeferredValue, useMemo, useState } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuTrigger, GlassDropdownMenuContent, GlassDropdownMenuItem } from '@/components/liquid-glass/glass-dropdown-menu'
import { localizedPath, type Locale } from '../i18n'
import { words } from './words'
import { writing } from './writing'
import { creatorWords } from './creator-words'
import { Near, WorkPreview, Dialog } from './preview'
import { Empty, Icon, Search } from './controls'
import { api, ApiIssue, notifyPublication, matches, type Edition, type Desk } from './model'
import './studio.css'

type Command='withdraw'|'unpublish'|'remove'
const states=['all','published','pending','draft','rejected'] as const
type Status=typeof states[number]
type Task={work:Edition;action:Command}

const StatusFilter=memo(function StatusFilter({locale,status,change}:{
  locale:Locale;status:Status;change:(value:Status)=>void
}){
  const t=words(locale)
  return <div className="sn-toolbar-rail">
    <GlassTabs<Status> size="sm" className="ws-status-tabs" aria-label={t.works} value={status} onValueChange={change}
      options={states.map(value=>({value,label:t[value]}))}/>
  </div>
})

const WorkTile=memo(function WorkTile({locale,work,ask}:{locale:Locale;work:Edition;ask:(task:Task)=>void}){
  const t=words(locale),w=writing(locale)
  const {id,status,published,reason}=work
  const edit='#edit='+id
  const active=!!published&&!work.hidden
  const href=localizedPath('/community?item='+id,locale)
  return <article className="ws-work">
    <a href={status==='published'&&active?href:edit} aria-label={work.title||w.draft}>
      <div className="sw-cover"><Near><WorkPreview tile privateView work={work} locale={locale}/></Near></div>
    </a>
    <div className="ws-work-title">
      <div><h3><a href={edit}>{work.title||w.draft}</a></h3>
        <p><span className="ws-work-state" data-state={status}>
          <Icon name={status==='published'?'check':status==='pending'?'recent':status==='rejected'?'feedback':'edit'} size={13}/>{t[status]}
        </span>
          <span>{t[work.origin]}</span>
          <time dateTime={new Date(work.updated).toISOString()}>{new Date(work.updated).toLocaleDateString(locale)}</time>
          {active&&status!=='published'?<span>{t.online}</span>:work.hidden?<span>{t.hidden}</span>:null}
        </p>
      </div>
      <GlassDropdownMenu tempo="quick">
        <GlassDropdownMenuTrigger className="ws-mini" aria-label={t.edit+' '+(work.title||w.draft)}><Icon name="more" size={19}/></GlassDropdownMenuTrigger>
        <GlassDropdownMenuContent align="end">
          <GlassDropdownMenuItem onSelect={()=>location.hash=edit}>{status==='pending'?t.preview:t.edit}</GlassDropdownMenuItem>
          {active&&<GlassDropdownMenuItem onSelect={()=>location.assign(href)}>{w.public}</GlassDropdownMenuItem>}
          {active&&<GlassDropdownMenuItem onSelect={()=>location.hash='stats='+id}>{creatorWords(locale).open}</GlassDropdownMenuItem>}
          {status==='pending'?<GlassDropdownMenuItem onSelect={()=>ask({work,action:'withdraw'})}>{t.withdraw}</GlassDropdownMenuItem>:
            published?<GlassDropdownMenuItem onSelect={()=>ask({work,action:'unpublish'})}>{t.unpublish}</GlassDropdownMenuItem>:
              <GlassDropdownMenuItem onSelect={()=>ask({work,action:'remove'})}>{t.remove}</GlassDropdownMenuItem>}
        </GlassDropdownMenuContent>
      </GlassDropdownMenu>
    </div>
    {reason&&<p className="ws-reason">{t.feedback} · {reason}</p>}
  </article>
})

export function Studio({desk,locale,refresh}:{desk:Desk;locale:Locale;refresh:()=>Promise<void>}) {
  const t=words(locale), w=writing(locale)
  const [q,setQ]=useState('')
  const [status,change]=useState<Status>('all')
  const [task,ask]=useState<Task>()
  const [busy,wait]=useState(false)
  const [error,say]=useState('')
  const search=useDeferredValue(q)
  const works=useMemo(()=>{
    const terms=search.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return desk.works.filter(item=>(status==='all'||item.status===status)&&(!terms.length||matches(item,terms)))
  },[desk.works,status,search])
  async function decide(){
    if (!task||busy)return
    wait(true)
    say('')
    try{
      const {action,work:{id,version}}=task
      await api('/api/studio',{action:action==='remove'?'delete':action,id,version},desk.user.id)
      if(action==='unpublish')notifyPublication()
      ask(undefined)
      await refresh()
    } catch (err){say(err instanceof ApiIssue&&locale==='zh'?err.message:t.failed)}
    finally{wait(false)}
  }
  function create(){location.hash='new'}
  return <section className="ws-studio">
    <div className="ws-tools">
      <StatusFilter locale={locale} status={status} change={change}/>
      <Search locale={locale} q={q} change={setQ}/>
    </div>
    {!works.length?<Empty title={desk.works.length?t.empty:t.emptyWorks} text={desk.works.length?t.reset:t.newWork}
      icon="works" action={desk.works.length?()=>{change('all');setQ('')}:create}/>:
      <div className="sw-grid ws-tiles">
        {works.map(work=><WorkTile key={work.id} work={work} locale={locale} ask={ask}/>)}
        <button type="button" className="ws-add-work" onClick={create}><Icon name="new" size={21}/>{t.newWork}</button>
      </div>}
    {task&&<Dialog title={t[task.action]} onClose={()=>{if(!busy){ask(undefined);say('')}}}>
      <p>{task.work.title||w.draft}</p>
      {task.action==='remove'&&<p>{t.deleteAsk}</p>}
      {error&&<p role="alert" className="uc-error">{error}</p>}
      <footer><GlassButton size="sm" disabled={busy} onClick={()=>{ask(undefined);say('')}}>{t.cancel}</GlassButton>
        <GlassButton size="sm" material="tinted" className="uc-primary" disabled={busy} onClick={decide}>{t.confirm}</GlassButton></footer>
    </Dialog>}
  </section>
}

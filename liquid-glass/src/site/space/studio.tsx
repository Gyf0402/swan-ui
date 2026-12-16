import { useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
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
export function Studio({desk,locale,refresh}:{desk:Desk;locale:Locale;refresh:()=>Promise<void>}) {
  const t=words(locale), w=writing(locale)
  const [q,setQ]=useState('')
  const [status,change]=useState<typeof states[number]>('all')
  const [task,ask]=useState<{work:Edition;action:Command}>()
  const [busy,wait]=useState(false)
  const [error,say]=useState('')
  const terms=q.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const works=desk.works.filter(item=>(status==='all'||item.status===status)&&matches(item,terms))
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
      <div className="uc-kinds" role="group" aria-label={t.works}>{states.map(key=><button type="button" key={key} aria-pressed={status===key} onClick={()=>change(key)}>{t[key]}</button>)}</div>
      <Search locale={locale} q={q} change={setQ}/>
    </div>
    {!works.length?<Empty title={desk.works.length?t.empty:t.emptyWorks} text={desk.works.length?t.reset:t.newWork}
      icon="works" action={desk.works.length?()=>{change('all');setQ('')}:create}/>:
      <div className="sw-grid ws-tiles">
        {works.map(work=>{
          const {id,status,published,reason}=work
          const edit='#edit='+id
          const active=!!published&&!work.hidden
          const href=localizedPath('/community?item='+id,locale)
          return <article className="ws-work" key={id}>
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
        })}
        <button type="button" className="ws-add-work" onClick={create}><Icon name="new" size={21}/>{t.newWork}</button>
      </div>}
    {task&&<Dialog title={t[task.action]} onClose={()=>{ask(undefined);say('')}}>
      <p>{task.work.title||w.draft}</p>
      {task.action==='remove'&&<p>{t.deleteAsk}</p>}
      {error&&<p role="alert" className="uc-error">{error}</p>}
      <footer><GlassButton size="sm" onClick={()=>{ask(undefined);say('')}}>{t.cancel}</GlassButton>
        <button type="button" className="sn-button sn-primary" disabled={busy} onClick={()=>void decide()}>{t.confirm}</button></footer>
    </Dialog>}
  </section>
}

import { useState, type CSSProperties } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { localizedPath, type Locale } from '../i18n'
import { type Desk, type Resource, ApiIssue } from './model'
import { ResourceCard, titleFor } from './tile'
import { Empty, Filters, Icon, More, Search, type Filter } from './controls'
import { Dialog } from './preview'
import { words } from './words'

type Modal = {action:'clear'|'rename'|'deleteFolder'|'newFolder'|'file';id?:string}
type Props = {desk:Desk;recent:boolean;locale:Locale;pending:boolean;patch:(payload:Record<string,unknown>)=>Promise<boolean>}
function dayOf(timestamp:number) {
  const d=new Date(timestamp)
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
}
function Folder({index}:{index:number}) {
  const hue=[218,266,168,28,334,194][index%6]
  return <span aria-hidden className="ws-folder-art" style={{'--tone':hue} as CSSProperties}><i/><b/></span>
}

export function Library({desk,recent,locale,patch,pending}:Props) {
  const t=words(locale)
  const [kind,filter]=useState<Filter>('all')
  const [q,query]=useState('')
  const [active,select]=useState('')
  const [modal,open]=useState<Modal>()
  const [error,say]=useState('')
  const [name,type]=useState('')
  const [limit,take]=useState(18)
  const [moving,mark]=useState<{folder:string;include:boolean}>()
  const records=new Map(desk.records.map(row=>[row.id,row]))
  const folder=desk.folders.find(f=>f.id===active)
  const filed=new Set(desk.folders.flatMap(f=>f.items))
  const unfiled=desk.saved.filter(key=>!filed.has(key))
  const selected=recent?desk.recent:active==='free'?unfiled:folder?.items||desk.saved
  const terms=q.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const items:Resource[]=[],missing:string[]=[]
  for (const id of selected) {
    const item=records.get(id)
    if (!item){ missing.push(id);continue }
    if (kind!=='all'&&item.kind!==kind)continue
    const text=[titleFor(item,locale),item.title,item.author,item.category,item.source,item.work?.tags,item.snapshot?.tags?.join(' '),t[item.kind]].join(' ').toLowerCase()
    if(terms.every(x=>text.includes(x)))items.push(item)
  }
  const byDay=new Map<string,Resource[]>()
  const today=dayOf(Date.now())
  const clock=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const date=new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',weekday:'short'})
  for(const item of items.slice(0,limit)){
    const ts=desk.recentAt[item.id]
    const diff=today-dayOf(ts)
    const label=!recent?'':!ts?t.undated:diff===0?t.today:diff===1?t.yesterday:date.format(ts)
    const group=byDay.get(label)||[]
    group.push(item)
    byDay.set(label,group)
  }
  function dialog(value?:Modal){
    say('');type(value?.action==='rename'?folder?.name||'':'');open(value)
  }
  function choose(id:string){select(id);take(18)}
  async function mutate(payload:Record<string,unknown>,close=false){
    if (pending) return
    say('')
    if (payload.action==='file')mark({folder:String(payload.folder),include:!!payload.include})
    try{
      if (await patch(payload)) {
        if(close)dialog()
        if(payload.action==='deleteFolder')choose('')
      }
    } catch(e){say(e instanceof ApiIssue&&locale==='zh'?e.message:t.failed)}
    finally{mark(undefined)}
  }
  function toggle(id:string,save:boolean) {
    return <GlassButton size="sm" className="size-8 p-0!" disabled={pending} data-swan-hint={save?t.unsave:t.save}
      aria-label={save?t.unsave:t.save} aria-pressed={save}
      onClick={()=>void mutate({action:save?'unsave':'save',id})}>
      <Icon name="saved" fill={save}/>
    </GlassButton>
  }
  const changed=!!q||kind!=='all'||!!active
  return <section className="ws-collection" aria-label={recent?t.recent:t.saved}>
    {!recent&&<div className="ws-folders">
      <button className="ws-folder" aria-pressed={!active||(!folder&&active!=='free')} onClick={()=>choose('')}><Folder index={0}/><span>{t.all}</span><small>{desk.saved.length}</small></button>
      {desk.folders.map((f,i)=><button key={f.id} type="button" className="ws-folder" data-swan-hint={f.name}
        aria-pressed={active===f.id} onClick={()=>choose(f.id)}><Folder index={i+1}/><span>{f.name}</span><small>{f.items.length}</small></button>)}
      {!!desk.folders.length&&<button className="ws-folder" aria-pressed={active==='free'} onClick={()=>choose('free')}><Folder index={5}/><span>{t.unfiled}</span><small>{unfiled.length}</small></button>}
      <button className="ws-create" onClick={()=>dialog({action:'newFolder'})}><Icon name="new"/>{t.newFolder}</button>
    </div>}
    {folder&&<div className="ws-privacy"><strong>{folder.name}</strong><button onClick={()=>dialog({action:'rename'})}>{t.rename}</button>
      <button onClick={()=>dialog({action:'deleteFolder'})}>{t.deleteFolder}</button></div>}
    {recent&&<div className="ws-privacy">
      <span><Icon name="lock" size={15}/>{desk.paused?t.paused:t.privateHistory}</span>
      <button disabled={pending} onClick={()=>void mutate({action:'pause',paused:!desk.paused})}>
        <Icon name={desk.paused?'play':'pause'} size={15}/>{desk.paused?t.resume:t.pause}</button>
      <button disabled={pending||!desk.recent.length} onClick={()=>dialog({action:'clear'})}><Icon name="remove" size={15}/>{t.clear}</button>
    </div>}
    <div className="ws-tools">
      <Filters locale={locale} kind={kind} change={next=>{filter(next);take(18)}}/>
      <Search locale={locale} q={q} change={text=>{query(text);take(18)}}/>
    </div>
    {!modal&&error&&<p className="uc-error" role="alert">{error}</p>}
    {[...byDay].map(([label,rows])=><div key={label} className="ws-day">
      {label&&<h2>{label}<span>{rows.length}</span></h2>}
      <div className="sw-grid ws-tiles">
        {rows.map(item=>{
          const id=item.id, saved=desk.saved.includes(id), time=recent?desk.recentAt[id]:desk.savedAt[id]
          return <ResourceCard key={id} item={item} locale={locale} meta={<>
            {recent&&!!time&&<time dateTime={new Date(time).toISOString()} data-swan-hint={new Date(time).toLocaleString(locale)}>{clock.format(time)} · </time>}
            {item.source==='glass'?'Liquid Glass UI':item.author||t[item.kind]} · {t[item.kind]}
          </>} controls={<div className="ws-card-actions">
            {saved&&!recent&&<button className="ws-mini" data-swan-hint={t.add} aria-label={t.add} onClick={()=>dialog({action:'file',id})}><Icon name="folder"/></button>}
            {recent&&<button disabled={pending} className="ws-mini" data-swan-hint={t.forget} aria-label={t.forget} onClick={()=>void mutate({action:'forget',id})}><Icon name="close"/></button>}
            {toggle(id,saved)}
          </div>}/>
        })}
      </div>
    </div>)}
    {items.length>limit&&<More locale={locale} load={()=>take(limit+18)}/>}
    {missing.length>0&&!terms.length&&kind==='all'&&<details className="ws-missing"><summary>{t.missing} · {missing.length}</summary>
      {missing.map((id,i)=><div key={id}><span>{t.missing} #{i+1}</span>
        <button disabled={pending} onClick={()=>void mutate({action:recent?'forget':'unsave',id})}>{recent?t.forget:t.unsave}</button></div>)}</details>}
    {!items.length&&<Empty title={changed?t.empty:recent?t.emptyHistory:t.emptySaved} icon={recent?'recent':'saved'}
      text={changed?t.reset:t.browse} action={()=>{if(!changed)return location.assign(localizedPath('/components',locale));choose('');filter('all');query('')}}/>}
    {modal&&<Dialog title={modal.action==='file'?t.add:t[modal.action]} onClose={()=>dialog()}>
      {modal.action==='file'?<>
        <div className="ws-file-list">{desk.folders.map(f=><label key={f.id}>
          <input type="checkbox" checked={moving?.folder===f.id?moving.include:f.items.includes(modal.id!)} disabled={pending}
            onChange={e=>void mutate({action:'file',id:modal.id,folder:f.id,include:e.target.checked})}/>
          <span>{f.name}</span><small>{f.items.length}</small>
        </label>)}</div>
        <footer><GlassButton size="sm" onClick={()=>dialog({action:'newFolder',id:modal.id})}>{t.newFolder}</GlassButton>
          <GlassButton size="sm" material="tinted" className="uc-primary" onClick={()=>dialog()}>{t.done}</GlassButton></footer>
      </>:<form onSubmit={e=>{
        e.preventDefault()
        void mutate({action:modal.action,folder:folder?.id,name,id:modal.id},true)
      }}>
        {modal.action==='clear'?<p>{t.clearAsk}</p>:modal.action==='deleteFolder'?<p>{t.keepItems}</p>:
          <label>{t.folderName}<input required maxLength={32} value={name} onChange={e=>type(e.target.value)}/></label>}
        <footer><GlassButton size="sm" type="button" onClick={()=>dialog()}>{t.cancel}</GlassButton>
          <GlassButton size="sm" material="tinted" className="uc-primary" type="submit" disabled={pending}>{t.confirm}</GlassButton></footer>
      </form>}
      {error&&<p className="uc-error" role="alert">{error}</p>}
    </Dialog>}
  </section>
}

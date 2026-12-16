import { SwanSelect } from '@/site/controls/choice'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { useTheme } from '../theme'
import { categories, type Category } from '../collection/classify'
import { localizedPath, type Locale } from '../i18n'
import { api, ApiIssue, formats, kinds, licenses, origins, useData, type Fields, type Edition } from './model'
import { Dialog, PassivePreview, WorkPreview } from './preview'
import { Empty, Icon } from './controls'
import { words } from './words'
import { writing } from './writing'
import { copyFor } from './lex'
import { imageData } from './image'
import { LabEditor } from './lab-editor'
import { FullscreenBar, useLabFullscreen } from './lab-fullscreen'
import { LiveFrame, type SourceIssue } from './lab-frame'
import { labWords } from './lab-words'
import { useLabDraft } from './lab-draft'
import { isProjectCode } from './lab-project'
import { LabHistory, type Revision } from './lab-history'
import { PassiveCover } from './lab-cover'
import type { Desk } from './model'
import './studio.css'

const example='<style>\n'+
  'body { background: radial-gradient(ellipse at 30% 15%, #91c9ff, transparent 48%), linear-gradient(126deg, #2846ca, #82aaff 56%, #e4daff); }\n'+
  'button { padding: 18px 36px; background: #ffffff30; border: 1px solid #fff9; border-radius: 48px; color: white; box-shadow: 0 18px 40px #173c9544, inset 0 1px 3px #fff7; font: 600 20px system-ui; cursor:pointer; transition: transform .32s, background .32s }\n'+
  'button:hover { background:#fff6; transform: translateY(-4px) }\n'+
  'button:active { transform: scale(.92) }\n'+
  '</style>\n<button>Explore →</button>'
const blank:Fields={title:'',credit:'',origin:'original',kind:'component',author:'',category:'other',tags:'',description:'',changes:'',source:'',format:'html',license:'reference',ai:false}
type Form=Fields & {code:string}
type Saved={id:string;version:number;updated:number;picture:boolean;price?:number}
type Initial=Edition & {coverStatus?:'preview'|'stale'}
type Props={access:Desk['access'];id?:string;remix?:string;finish:()=>void;account:string;locale:Locale}
const sections={
  zh:['作品信息','发布设置'], en:['Work details','Publishing settings'], ko:['작품 정보','게시 설정'],
  ja:['作品情報','公開設定'], tr:['Eser bilgileri','Yayın ayarları'],
} as const
export function Editor(props:Props) {
  const {id,remix,locale}=props
  const t=words(locale)
  const [data,loaded]=useState<Initial>()
  const [failed,fail]=useState(false)
  useEffect(()=>{
    if(!id&&!remix)return
    const ctrl=new AbortController()
    void api<Initial>(id?'/api/studio?item='+id:'/api/community?item='+remix,undefined,undefined,ctrl.signal)
      .then(work=>{if(!ctrl.signal.aborted)loaded(work)})
      .catch(()=>{if(!ctrl.signal.aborted)fail(true)})
    return ()=>ctrl.abort()
  },[id,remix])
  const deny=remix&&data&&(!data.code||data.license==='reference'||data.origin==='find')
  if(failed||deny)return <Empty title={t.missing} action={props.finish} text={t.back} icon="works"/>
  if ((id||remix)&&!data) return <div className="ws-wait">{t.loading}</div>
  return <FormEditor {...props} seed={data}/>
}
function FormEditor({id:initialId,remix,finish,locale,account,access,seed:base}:Props&{seed?:Initial}) {
  const t=words(locale),w=writing(locale)
  // Only a successful write may advance the version used by this form.
  const [saved,commit]=useState<Saved|undefined>(initialId?base:undefined)
  const [savedCode,rememberCode]=useState(initialId?base?.code:undefined)
  const id=saved?.id
  const [theme]=useTheme()
  const [form,edit]=useState<Form>(()=>{
    if(!base)return {...blank,code:''}
    if(remix)return {...blank,code:base.code||'',source:'/community?item='+remix,author:base.credit,kind:base.kind,
      origin:'remix',category:base.category,format:base.format,license:base.license}
    return {...base,code:base.code||''}
  })
  const [amount,amountSet]=useState(()=>saved?.price?String(saved.price/100):'')
  const labels=copyFor(locale)
  const canSell=access.demo&&access.certified&&form.kind==='component'&&form.origin==='original'&&form.format==='code'
  const {data:rates}=useData<{settings:{min:number;max:number;share:number}}>(canSell?'/api/market':'')
  const price=canSell?Math.round(Number(amount)*100):0
  const [cover,setCover]=useState<string|null>()
  const [captureCode,setCaptureCode]=useState<string|null|undefined>(()=>
    !initialId||!base?.coverStatus?undefined:base.coverStatus==='stale'?null:base.code)
  const [suggested,suggest]=useState(false)
  const coverStatus=captureCode===undefined?undefined:captureCode===form.code?'preview':'stale'
  const [busy,setBusy]=useState(false)
  const [saving,savingSet]=useState(false)
  const [autoSave,autoSet]=useState(false)
  const [history,historySet]=useState(false)
  const inFlight=useRef(false)
  const mounted=useRef(true)
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  const [rights,accept]=useState(false)
  const [confirmFree,share]=useState(false)
  const [error,say]=useState('')
  const [preview,draw]=useState<{code:string;html?:string;error?:string}>()
  const [dirty,setDirty]=useState(false)
  const revision=useRef(0)
  function mark(next:boolean){
    if(next)revision.current++
    setDirty(next)
  }
  const [leaving,showLeave]=useState(false)
  const upload=useRef<HTMLInputElement>(null)
  const formRef=useRef<HTMLFormElement>(null)
  const [drag,over]=useState(false)
  const [issue,locate]=useState<SourceIssue>()
  const [execution,reset]=useState({key:0,auto:true})
  const l=labWords(locale)
  const locked=!!initialId&&base?.status==='pending'
  const rescue=useLabDraft(account,id?'work:'+id:remix?'remix:'+remix:'new',
    {form,amount,cover,coverStatus},dirty,locked)
  const origin=form.origin
  const found=origin==='find',isLink=found||form.format==='link'
  const screen=useLabFullscreen(!isLink&&!locked)
  const html=!found&&form.format==='html'
  const live=!isLink&&!html&&!!form.code.trim()
  const fixed=origin==='remix'&&/^\/community\?item=sw-[0-9a-f]{20}$/.test(form.source)
  const art=cover===undefined?saved?.picture?'/api/showcase/'+id+'/draft?v='+saved.version:'':cover
  const propose=dirty&&!art&&cover!==null&&!locked&&!busy
  const manualOnly=!!saved?.price&&!price||isLink&&!!form.code.trim()
  function useCover(png:string,automatic:boolean){
    if(locked||busy||automatic&&!propose)return
    setCover(png);setCaptureCode(form.code);suggest(automatic);mark(true);say('')
  }
  function set<K extends keyof Form>(key:K,value:Form[K]){
    mark(true)
    edit(prev=>({...prev,[key]:value}))
  }
  function update(code:string,launch?:'run'|'project'){
    mark(true);say('');locate(undefined)
    if(launch==='run')reset(last=>({key:last.key+1,auto:true}))
    edit(prev=>({...prev,code,format:launch?'code':prev.format}))
  }
  function restoreCode(item:Revision){
    edit(prev=>({...prev,code:item.code,format:item.format}))
    mark(true);accept(false);share(false);autoSet(false);historySet(false);say('');locate(undefined)
    reset(last=>({...last,key:last.key+1}))
  }
  function recover(){
    const cached=rescue.recovery
    if(cached){
      edit(cached.form);setCover(cached.cover);amountSet(cached.amount)
      setCaptureCode(cached.coverStatus==='stale'?null:cached.coverStatus==='preview'?cached.form.code:undefined)
      reset(last=>({key:last.key+1,auto:true}));mark(true)
    }
    rescue.close()
  }
  useEffect(()=>{
    if (!dirty)return
    const before=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',before)
    return ()=>window.removeEventListener('beforeunload',before)
  },[dirty])
  useEffect(()=>{
    if(!html||!form.code.trim())return
    const controller=new AbortController()
    const timer=window.setTimeout(()=>{
      void api<{preview:string}>('/api/studio/preview',{code:form.code},account,controller.signal).then(data=>{
        if(!controller.signal.aborted)draw({code:form.code,html:data.preview})
      }).catch(err=>{
        if(!controller.signal.aborted)draw({code:form.code,error:err instanceof ApiIssue&&locale==='zh'?err.message:w.failed})
      })
    },400)
    return ()=>{window.clearTimeout(timer);controller.abort()}
  },[form.code,html,account,locale,w.failed])
  async function uploadImage(file?:File){
    if(!file||busy||inFlight.current)return
    setBusy(true);say('')
    try{setCover(await imageData(file));setCaptureCode(undefined);suggest(false);mark(true)}
    catch{say(w.badImage)}
    finally{setBusy(false)}
  }
  function back(){
    if(inFlight.current||busy)return
    if(dirty)showLeave(true)
    else finish()
  }
  useEffect(()=>{
    if(locked)return
    function key(e:KeyboardEvent){
      if(e.isComposing||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='s'||e.altKey||e.shiftKey)return
      e.preventDefault()
      if(!e.repeat&&!busy&&!inFlight.current&&!document.querySelector('dialog[open]'))formRef.current?.requestSubmit()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[locked,busy])
  useEffect(()=>{
    if(!autoSave||locked||manualOnly||!dirty||busy||saving||error||history||leaving||rescue.recovery)return
    const timer=window.setTimeout(()=>{
      if(!document.querySelector('dialog[open]'))formRef.current?.requestSubmit()
    },3000)
    return ()=>window.clearTimeout(timer)
  },[autoSave,locked,manualOnly,dirty,busy,saving,error,history,leaving,rescue.recovery,form,amount,cover])
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if (busy||locked||inFlight.current)return
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    const submit=action==='submit',exit=submit||action==='exit'
    if(action==='exit'&&!dirty&&saved){finish();return}
    if (submit&&!formRef.current?.reportValidity())return
    if (submit&&live&&!art){say(l.coverMissing);return}
    if (submit&&(!rights||(!html&&!art)||(!isLink&&!form.code.trim()))){say(w.required);return}
    const sequence=revision.current
    const route=location.hash
    inFlight.current=true
    setBusy(exit);savingSet(true);say('')
    try{
      const body={...form,price,included:!!price&&!!form.included,source:price?'':form.source,format:found?'link':form.format,license:found||price?'reference':form.license,ai:!price&&form.license!=='reference'&&!found&&form.ai,rights:submit&&rights}
      const work=Object.fromEntries([...Object.keys(blank),'code','rights','price','included'].map(key=>[key,body[key as keyof typeof body]]))
      const result=await api<Saved>('/api/studio',{action:submit?'submit':'save',id,version:saved?.version,work,cover,coverStatus,confirmFree},account)
      if(!mounted.current||location.hash!==route)return
      const clean=sequence===revision.current
      if(clean||!id)rescue.clear()
      commit(result)
      rememberCode(form.code)
      if(clean){
        mark(false);setCover(undefined);suggest(false);share(false)
      }
      if(exit&&clean){finish();return}
      if(!id)window.history.replaceState(window.history.state,'','#edit='+result.id)
    }catch(err){
      if(err instanceof ApiIssue&&err.status===409)autoSet(false)
      say(err instanceof ApiIssue?(err.status===409?w.conflict:locale==='zh'?err.message:w.required):t.failed)
    }finally{inFlight.current=false;setBusy(false);savingSet(false)}
  }
  const stage=!html?(art?<img className="uc-art" alt={form.title} src={art}/>:null):
    form.code.trim()&&preview?.code===form.code&&preview.html?<PassivePreview title={t.preview} html={preview.html}/>:null
  const sourceField=!price&&<label>{w.external}{!isLink&&origin==='original'?' · '+w.optional:''}
    {fixed?<a href={localizedPath(form.source,locale)} target="_blank" rel="noreferrer">{form.source}<Icon name="out" size={15}/></a>:
      <input className="sn-field" type="url" maxLength={650} value={form.source} placeholder="https://" required={origin!=='original'||isLink} onChange={e=>set('source',e.target.value)}/>}</label>
  const saveStatus=<small role="status" aria-live="polite" data-version={saved?.version}>
    {saving?l.saving:dirty?(autoSave&&manualOnly?l.saveManual:l.changed):''}
    {saved&&(saved!==base||base?.status==='draft')&&<>
      {dirty||saving?' · ':l.draftSaved+' '}<time title={l.draftSaved} dateTime={new Date(saved.updated).toISOString()}>
        {new Date(saved.updated).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
      </time> · v{saved.version}
    </>}
  </small>
  return <div className="we-page">
    <div className="we-heading">
      <div className="we-return">
        <button type="button" className="we-back press" disabled={busy||saving} onClick={back}><Icon name="back"/>{t.works}</button>
        {id&&form.title&&<><Icon name="forward" size={13}/><bdi>{form.title}</bdi></>}
      </div>
      <h1 className="font-display">{locked?t.pending:id?t.edit:remix?w.remixAction:t.newWork}</h1>
      {!locked&&<div className="wl-saves">
        <div className="we-switch"><Switch theme={theme} disabled={busy} checked={autoSave} label={l.autoSave}
          onChange={v=>{autoSet(v);if(v)say('')}}/></div>
        {saved&&!isLink&&<button type="button" className="sn-button sn-quiet" disabled={busy||saving} onClick={()=>historySet(true)}>
          <Icon name="recent" size={16}/>{l.history}
        </button>}
        {saveStatus}
      </div>}
    </div>
    {history&&saved&&<LabHistory account={account} id={saved.id} code={form.code} format={form.format} locale={locale}
      restore={restoreCode} close={()=>historySet(false)}/>}
    {leaving&&<Dialog title={w.discard} onClose={()=>showLeave(false)}>
      <footer>
        <GlassButton type="button" size="sm" onClick={()=>showLeave(false)}>{w.keepEditing}</GlassButton>
        <GlassButton type="button" size="sm" onClick={()=>{rescue.clear();mark(false);finish()}}>{w.leave}</GlassButton>
      </footer>
    </Dialog>}
    {rescue.recovery&&<Dialog title={l.restore} onClose={()=>finish()}>
      <p>{l.restoreText}</p>
      {rescue.recovery.form.title&&<p className="wl-paths">{rescue.recovery.form.title}</p>}
      <footer>
        <GlassButton type="button" size="sm" onClick={()=>rescue.clear(false)}>{l.dropDraft}</GlassButton>
        <GlassButton type="button" size="sm" onClick={recover}>{l.restore}</GlassButton>
      </footer>
    </Dialog>}
    {base?.reason&&<p className="ws-reason">{t.feedback} · {base.reason}</p>}
    {locked&&<p className="ws-reason"><Icon name="lock" size={16}/>{w.blocked}</p>}
    <form ref={formRef} onSubmit={save} noValidate>
      <fieldset className="we-settings" disabled={busy||locked}>
        <div>
          <span>{w.origin}</span>
          <div className="we-choices sn-segments" role="group" aria-label={w.origin}>
            {origins.map(value=><button type="button" key={value} aria-pressed={origin===value} disabled={fixed}
              data-swan-hint={w[value]} onClick={()=>{if(value!==origin)set('origin',value)}}>
              <Icon name={value==='original'?'edit':value==='remix'?'works':'out'} size={15}/>{t[value]}</button>)}
          </div>
        </div>
        {!found&&<div>
          <span>{w.format}</span>
          <div className="we-formats sn-segments" role="group" aria-label={w.format}>
            {formats.map(x=><button aria-pressed={form.format===x} type="button" key={x}
              disabled={x==='html'&&isProjectCode(form.code)}
              onClick={()=>{if(form.format!==x){set('format',x);reset(last=>({key:last.key+1,auto:true}))}}}>{w[x]}</button>)}
          </div>
        </div>}
      </fieldset>
      <div ref={screen.ref} className="we-workspace sn-panel" data-link={isLink||undefined} data-fullscreen={screen.view}
        role={screen.view?'dialog':undefined} aria-modal={screen.view?true:undefined} aria-label={screen.view?l.editor:undefined}>
        {screen.view&&<FullscreenBar locale={locale} view={screen.view} change={screen.change} title={form.title}
          status={saveStatus} error={error} disabled={busy||saving} save={()=>formRef.current?.requestSubmit()}/>}
        <fieldset disabled={busy||locked}>
          {isLink?<div className="we-link">{sourceField}<small>{w.linkHelp}</small></div>:
            <LabEditor locale={locale} html={html} sample={example} code={form.code} savedCode={savedCode} work={{...form,price}} disabled={busy||locked}
              expand={locked?undefined:screen.toggle}
              error={html&&preview?.code===form.code?preview.error:undefined} update={update} issue={issue}/>}
        </fieldset>
        <aside aria-label={t.preview}>
          {live?<LiveFrame key={execution.key} locale={locale} title={form.title||t.preview} code={form.code} start={execution.auto}
            account={account} cover={art} disabled={busy} propose={propose}
            locate={locked?undefined:failure=>{if(screen.view==='preview')screen.change('code');locate(failure)}}
            onRun={auto=>reset(prev=>({...prev,auto}))} capture={locked?undefined:useCover}/>:
          <>
            <div className="wl-toolbar">
              <h2><Icon name="albums" size={16}/>{t.preview}</h2>
              {!locked&&html&&preview?.code===form.code&&preview.html&&<PassiveCover locale={locale} html={preview.html}
                propose={propose} disabled={busy} capture={useCover}/>}
            </div>
            <div className="we-stage">{locked&&base?<WorkPreview tile privateView work={base} locale={locale}/>:stage||<div className="we-placeholder">
              {isLink?<button className="sn-button" type="button" disabled={busy||saving} onClick={()=>upload.current?.click()}>
                <Icon name="upload" size={16}/>{w.upload}
              </button>:<><Icon name="works" size={26}/>
                <span>{form.code.trim()?preview?.error||t.loading:w.samplePreview}</span>
              </>}
            </div>}</div>
          </>}
        </aside>
      </div>
      {!isLink&&<div className="we-guide">
        <small><Icon name="security" size={15}/>{l.trust}</small>
        <details className="wl-shortcuts swan-disclosure">
          <summary>{l.shortcuts}</summary>
          <div><kbd className="sn-kbd">Ctrl / ⌘ + S</kbd>{w.save}</div>
          <div><kbd className="sn-kbd">Ctrl / ⌘ + G</kbd>{l.jumpLine}</div>
          {!locked&&<><div><kbd className="sn-kbd">Ctrl / ⌘ + Shift + Enter</kbd>{l.fullscreen}</div>
            <div><kbd className="sn-kbd">Esc</kbd>{l.exitFullscreen}</div></>}
          {!html&&<div><kbd className="sn-kbd">Ctrl / ⌘ + Enter</kbd>{l.restart}</div>}
        </details>
      </div>}
      <fieldset className="wl-meta" disabled={busy||locked}>
        <section>
          <h2>{sections[locale][0]}</h2>
          <label>{w.title}<input className="sn-field" required maxLength={72} value={form.title} placeholder={w.name} onChange={e=>set('title',e.target.value)}/></label>
          <div className="we-pair">
            <label>{w.kind}<SwanSelect disabled={busy||locked} value={form.kind} onValueChange={value=>set('kind',value as Fields['kind'])}>{kinds.map(k=><option key={k} value={k}>{t[k]}</option>)}</SwanSelect></label>
            {form.kind==='component'&&<label>{w.category}<SwanSelect disabled={busy||locked} value={form.category} onValueChange={value=>set('category',value as Category)}>
              {Object.entries(categories).map(([key,title])=><option key={key} value={key}>{title[locale]}</option>)}
            </SwanSelect></label>}
          </div>
          <label>{w.about}<textarea className="sn-field" rows={3} placeholder={w.intro} required maxLength={720} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
          <label>{w.tags}<input className="sn-field" placeholder={w.tagHint} maxLength={135} value={form.tags} onChange={e=>set('tags',e.target.value)}/></label>
          {!isLink&&sourceField}
          {origin!=='original'&&<label>{t.author}<input className="sn-field" required readOnly={fixed} maxLength={60} value={form.author} onChange={e=>set('author',e.target.value)}/></label>}
          {origin==='remix'&&<label>{t.changes}<textarea className="sn-field" rows={3} maxLength={440} required value={form.changes} onChange={e=>set('changes',e.target.value)}/></label>}
        </section>
        <section>
          <h2>{sections[locale][1]}</h2>
          {!locked&&<div>
            <input hidden ref={upload} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void uploadImage(e.target.files?.[0]);e.target.value=''}}/>
            <div className="we-drop" data-over={drag||undefined} onDragOver={e=>{e.preventDefault();over(true)}}
              onDragLeave={()=>over(false)} onDrop={e=>{e.preventDefault();over(false);void uploadImage(e.dataTransfer.files[0])}}>
              <button type="button" disabled={busy||saving} onClick={()=>upload.current?.click()}>
                {art?<img src={art} alt=""/>:<Icon name="upload" size={19}/>}
                <span>{art?w.changeCover:w.upload}{html?' · '+w.optional:''}<small>{w.imageHelp}</small></span>
              </button>
              {art&&<button className="sn-button sn-icon sn-quiet" type="button" aria-label={t.remove} data-swan-hint={t.remove} onClick={()=>{mark(true);setCover(null);suggest(false);setCaptureCode(undefined)}}><Icon name="close"/></button>}
            </div>
            {art&&coverStatus==='stale'&&<small className="wl-cover-note" role="status" data-stale="">{l.stale}</small>}
            {suggested&&coverStatus==='preview'&&<small className="wl-cover-note" role="status">{l.candidate}</small>}
          </div>}
          <label>{t.credit}<input className="sn-field" required autoComplete="off" maxLength={36} placeholder={w.profile} value={form.credit} onChange={e=>set('credit',e.target.value)}/><small>{w.byline}</small></label>
          {canSell&&<div className="sp-pricing">
            <label>{labels.price}<input className="sn-field" type="number" step="0.01" inputMode="decimal" min={rates?rates.settings.min/100:0.01} max={rates?rates.settings.max/100:99999} value={amount} onChange={e=>{mark(true);share(false);amountSet(e.target.value)}} placeholder={labels.freePrice}/></label>
            {rates&&<small>¥{rates.settings.min/100} – ¥{rates.settings.max/100} · {labels.split} {rates.settings.share}%</small>}
            {price>0&&<div className="we-switch"><Switch checked={!!form.included} theme={theme} disabled={busy||locked} label={labels.included} onChange={v=>set('included',v)}/></div>}
          </div>}
          {!found&&<>
            <label>{t.license}<SwanSelect disabled={busy||locked||fixed||!!price} value={price?'reference':form.license} onValueChange={value=>set('license',value as Fields['license'])}>
              {licenses.map(x=><option value={x} key={x}>{x==='reference'?t.reference:x}</option>)}</SwanSelect></label>
            {!price&&form.license!=='reference'&&<div className="we-switch"><Switch checked={form.ai} theme={theme} disabled={busy||locked} label={w.ai} onChange={v=>set('ai',v)}/></div>}
          </>}
          {!!saved?.price&&!price&&!locked&&<label className="we-accept"><input type="checkbox" required checked={confirmFree} onChange={e=>share(e.target.checked)}/>{labels.freeNotice}</label>}
          <small>{price?labels.previewOnly:w.notice}</small>
          {!locked&&<label className="we-accept"><input type="checkbox" required checked={rights} onChange={e=>accept(e.target.checked)}/>{w.rights}</label>}
        </section>
      </fieldset>
      {!locked&&<footer className="we-footer">
        {error?<p role="alert" className="uc-error">{error}</p>:dirty&&rescue.status&&<small role="status" className="wl-cache" data-status={rescue.status}>{l[rescue.status]}</small>}
        <div className="we-buttons sn-actions">
          <button className="sn-button" type="submit" value="save" aria-keyshortcuts="Control+s Meta+s" disabled={busy||saving}>{w.save}</button>
          <button className="sn-button sn-quiet" type="submit" value="exit" disabled={busy||saving}>{l.saveExit}</button>
          <button className="sn-button sn-primary" type="submit" value="submit" disabled={busy||saving}>{w.submit}<Icon name="forward" size={15}/></button>
        </div>
      </footer>}
    </form>
  </div>
}

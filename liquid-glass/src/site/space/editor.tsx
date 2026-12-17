import { SwanSelect } from '@/site/controls/choice'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { GlassButton, GlassLens } from '@/components/liquid-glass'
import { GlassInput, type GlassInputProps } from '@/components/liquid-glass/glass-input'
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
import { LabGeneration } from './lab-generation'
import { previewFailure, previewRequestLimit } from './lab-compile'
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

type SetField=<K extends keyof Form>(key:K,value:Form[K])=>void

type TextField='source'|'title'|'author'|'tags'|'credit'
const fieldOptics={shadow:.45,shadowOffset:.58,shadowSoftness:1.9}
const EditorInput=memo(function EditorInput({field,set,...props}:GlassInputProps&{field:TextField;set:SetField}){
  return <GlassInput className="we-field w-full bg-surface text-foreground" material="tinted" clearable={false}
    optics={fieldOptics} onValueChange={value=>set(field,value)} {...props}/>
})

// Use the kit's lens with its underlying segmented control here. Project files
// need a disabled HTML option and fixed remixes need all origins locked.
const EditorSettings=memo(function EditorSettings({locale,origin,format,project,disabled,fixed,set,changeFormat}:{
  locale:Locale;origin:Fields['origin'];format:Fields['format'];project:boolean;disabled:boolean;fixed:boolean
  set:SetField;changeFormat:(value:Fields['format'])=>void
}){
  const w=writing(locale),t=words(locale)
  return <fieldset className="we-settings" disabled={disabled}>
    <div>
      <span>{w.origin}</span>
      <SegmentedControl<Fields['origin']> className="we-choices" data-glass-host="" aria-label={w.origin}
        value={origin} disabled={disabled||fixed} onValueChange={value=>{if(value&&value!==origin)set('origin',value)}}>
        <GlassLens value={origin} disabled={disabled||fixed}/>
        {origins.map(value=><SegmentedControlItem key={value} value={value} data-swan-hint={w[value]}>
          {origin===value&&<span data-glass-highlight="" aria-hidden/>}
          <Icon name={value==='original'?'edit':value==='remix'?'works':'out'} size={15}/><span>{t[value]}</span>
        </SegmentedControlItem>)}
      </SegmentedControl>
    </div>
    {origin!=='find'&&<div>
      <span>{w.format}</span>
      <SegmentedControl<Fields['format']> className="we-formats" data-glass-host="" aria-label={w.format}
        value={format} disabled={disabled} onValueChange={value=>{if(value&&value!==format)changeFormat(value)}}>
        <GlassLens value={format} disabled={disabled}/>
        {formats.map(value=><SegmentedControlItem key={value} value={value} disabled={value==='html'&&project}>
          {format===value&&<span data-glass-highlight="" aria-hidden/>}
          <span>{w[value]}</span>
        </SegmentedControlItem>)}
      </SegmentedControl>
    </div>}
  </fieldset>
})

const KindFields=memo(function KindFields({locale,kind,category,disabled,set}:Pick<Fields,'kind'|'category'>&{
  locale:Locale;disabled:boolean;set:SetField
}){
  const w=writing(locale),t=words(locale)
  return <div className="we-pair">
    <label>{w.kind}<SwanSelect disabled={disabled} value={kind} onValueChange={value=>set('kind',value as Fields['kind'])}>{kinds.map(k=><option key={k} value={k}>{t[k]}</option>)}</SwanSelect></label>
    {kind==='component'&&<label>{w.category}<SwanSelect disabled={disabled} value={category} onValueChange={value=>set('category',value as Category)}>
      {Object.entries(categories).map(([key,title])=><option key={key} value={key}>{title[locale]}</option>)}
    </SwanSelect></label>}
  </div>
})

const LicenseField=memo(function LicenseField({locale,license,disabled,set}:Pick<Fields,'license'>&{
  locale:Locale;disabled:boolean;set:SetField
}){
  const t=words(locale)
  return <label>{t.license}<SwanSelect disabled={disabled} value={license} onValueChange={value=>set('license',value as Fields['license'])}>
    {licenses.map(x=><option value={x} key={x}>{x==='reference'?t.reference:x}</option>)}
  </SwanSelect></label>
})

// Keep real submit buttons so each action remains the form's submitter.
const EditorButtons=memo(function EditorButtons({locale,disabled}:{locale:Locale;disabled:boolean}){
  const w=writing(locale),l=labWords(locale)
  return <div className="we-buttons sn-actions">
    <GlassButton material="tinted" size="sm" className="bg-surface text-foreground" type="submit" value="save"
      aria-keyshortcuts="Control+s Meta+s" disabled={disabled}>{w.save}</GlassButton>
    <GlassButton material="tinted" size="sm" className="bg-surface text-foreground" type="submit" value="exit" disabled={disabled}>
      {l.saveExit}
    </GlassButton>
    <GlassButton material="tinted" size="sm" className="uc-primary" type="submit" value="submit" disabled={disabled}>
      {w.submit}<Icon name="forward" size={15}/>
    </GlassButton>
  </div>
})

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
function FormEditor({id:initialId,remix,finish,locale,account,access,seed}:Props&{seed?:Initial}) {
  const t=useMemo(()=>words(locale),[locale]),w=writing(locale)
  const [base,replaceBase]=useState(seed)
  const [saved,setSaved]=useState<Saved|undefined>(initialId?base:undefined)
  const [draftVersion,setDraftVersion]=useState<number|undefined>(()=>base?.version)
  // A recovered draft may have an older base until a save or explicit reload succeeds.
  function commit(result:Saved){
    setSaved(result)
    setDraftVersion(result.version)
  }
  const [savedCode,rememberCode]=useState(initialId?base?.code:undefined)
  // Local source revisions do not advance on metadata edits or cover captures.
  // A save binds the server version to the source revision sent in that request.
  const [sourceRevision,advance]=useState(base?1:0)
  const [savedRevision,savedAt]=useState(initialId?sourceRevision:undefined)
  const [restored,restoredFrom]=useState<number>()
  const [conflict,resolve]=useState<'show'|'dismissed'|'confirm'>()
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
  const {data:rates}=useData<{settings:{min:number;max:number;share:number}}>(canSell?'/api/market':'',account)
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
  const [preview,draw]=useState<{revision:number;html?:string;error?:string}>()
  const [outage,reportOutage]=useState<ReturnType<typeof previewFailure>>()
  const [attempt,retryPreview]=useState(0)
  const [dirty,setDirty]=useState(false)
  const revision=useRef(0)
  const mark=useCallback((next:boolean)=>{
    if(next)revision.current++
    setDirty(next)
  },[])
  const [leaving,showLeave]=useState(false)
  const upload=useRef<HTMLInputElement>(null)
  const formRef=useRef<HTMLFormElement>(null)
  const [drag,over]=useState(false)
  const [issue,locate]=useState<SourceIssue>()
  const [execution,reset]=useState({key:0,auto:true})
  const l=labWords(locale)
  const locked=!!id&&base?.id===id&&base.status==='pending'
  const rescue=useLabDraft(account,id?'work:'+id:remix?'remix:'+remix:'new',
    {form,amount,cover,coverStatus,version:draftVersion},dirty,locked)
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
  const set=useCallback<SetField>((key,value)=>{
    mark(true)
    edit(prev=>({...prev,[key]:value}))
  },[mark])
  const changeFormat=useCallback((value:Fields['format'])=>{
    set('format',value)
    advance(n=>n+1);restoredFrom(undefined)
    reset(last=>({key:last.key+1,auto:true}))
  },[set])
  const update=useCallback((code:string,launch?:'run'|'project')=>{
    mark(true);say('');locate(undefined)
    advance(n=>n+1);restoredFrom(undefined)
    if(launch==='run')reset(last=>({key:last.key+1,auto:true}))
    edit(prev=>({...prev,code,format:launch?'code':prev.format}))
  },[mark])
  const runChanged=useCallback((auto:boolean)=>reset(prev=>({...prev,auto})),[])
  const requestSave=useCallback(()=>formRef.current?.requestSubmit(),[])
  function restoreCode(item:Revision){
    edit(prev=>({...prev,code:item.code,format:item.format}))
    advance(n=>n+1);restoredFrom(item.version)
    mark(true);accept(false);share(false);autoSet(false);historySet(false);say('');locate(undefined)
    reset(last=>({...last,key:last.key+1}))
  }
  function recover(){
    const cached=rescue.recovery
    if(cached){
      edit(cached.form);setCover(cached.cover);amountSet(cached.amount)
      advance(n=>n+1)
      setCaptureCode(cached.coverStatus==='stale'?null:cached.coverStatus==='preview'?cached.form.code:undefined)
      reset(last=>({key:last.key+1,auto:true}));mark(true)
      const mismatched=!!id&&!!saved&&(!Number.isSafeInteger(cached.version)||cached.version!==saved.version)
      if(mismatched){
        setDraftVersion(Number.isSafeInteger(cached.version)?cached.version:undefined)
        autoSet(false);resolve('show')
      }else if(Number.isSafeInteger(cached.version)){
        setDraftVersion(cached.version)
      }
    }
    rescue.close()
  }
  useEffect(()=>{
    if (!dirty)return
    const before=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',before)
    return ()=>window.removeEventListener('beforeunload',before)
  },[dirty])
  useLayoutEffect(()=>{
    reportOutage(undefined)
    if(!html||!form.code.trim())return
    const controller=new AbortController()
    let deadline:number|undefined
    const timer=window.setTimeout(()=>{
      deadline=window.setTimeout(()=>{controller.abort();reportOutage('offline')},previewRequestLimit)
      void api<{preview:string}>('/api/studio/preview',{code:form.code},account,controller.signal).then(data=>{
        if(!controller.signal.aborted)draw({revision:sourceRevision,html:data.preview})
      }).catch(err=>{
        if(controller.signal.aborted)return
        const problem=previewFailure(err instanceof ApiIssue?err.status:undefined)
        if(problem)reportOutage(problem)
        else draw({revision:sourceRevision,error:err instanceof ApiIssue&&locale==='zh'?err.message:w.failed})
      }).finally(()=>window.clearTimeout(deadline))
    },400)
    return ()=>{window.clearTimeout(timer);window.clearTimeout(deadline);controller.abort()}
  },[form.code,html,account,locale,w.failed,sourceRevision,attempt])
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
    if(!autoSave||conflict||locked||manualOnly||!dirty||busy||saving||error||history||leaving||rescue.recovery)return
    const timer=window.setTimeout(()=>{
      if(!document.querySelector('dialog[open]'))formRef.current?.requestSubmit()
    },3000)
    return ()=>window.clearTimeout(timer)
  },[autoSave,conflict,locked,manualOnly,dirty,busy,saving,error,history,leaving,rescue.recovery,form,amount,cover])
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    return persist((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value'))
  }
  async function persist(action?:string|null){
    if (busy||locked||inFlight.current)return
    const copy=action==='copy'
    if(conflict&&!copy){resolve('show');return}
    const submit=action==='submit',exit=submit||action==='exit'
    if(action==='exit'&&!dirty&&saved){finish();return}
    if (submit&&!formRef.current?.reportValidity())return
    if (submit&&live&&!art){say(l.coverMissing);return}
    if (submit&&(!rights||(!html&&!art)||(!isLink&&!form.code.trim()))){say(w.required);return}
    const sequence=revision.current
    const route=location.hash
    inFlight.current=true
    setBusy(exit||copy);savingSet(true);say('')
    try{
      const body={...form,price,included:!!price&&!!form.included,source:price?'':form.source,format:found?'link':form.format,license:found||price?'reference':form.license,ai:!price&&form.license!=='reference'&&!found&&form.ai,rights:submit&&rights}
      const work=Object.fromEntries([...Object.keys(blank),'code','rights','price','included'].map(key=>[key,body[key as keyof typeof body]]))
      const target=copy?{}:{id,version:saved?.version}
      const result=await api<Saved>('/api/studio',{action:submit?'submit':'save',...target,work,cover,coverStatus,confirmFree},account)
      if(!mounted.current||location.hash!==route)return
      const clean=sequence===revision.current
      rescue.saved(result.id,clean,result.version)
      commit(result)
      rememberCode(form.code);savedAt(sourceRevision)
      if(copy){
        replaceBase(undefined);resolve(undefined);accept(false);share(false)
        if(cover===undefined)setCaptureCode(undefined)
      }
      if(clean){
        mark(false);setCover(undefined);suggest(false);share(false);restoredFrom(undefined)
      }
      if(exit&&clean){finish();return}
      if(!id||copy)window.history.replaceState(window.history.state,'','#edit='+result.id)
    }catch(err){
      if(!mounted.current||location.hash!==route)return
      if(!copy&&id&&err instanceof ApiIssue&&err.status===409){
        autoSet(false);resolve('show')
      }else say(copy?w.failedCopy:err instanceof ApiIssue?(locale==='zh'?err.message:w.required):t.failed)
    }finally{inFlight.current=false;setBusy(false);savingSet(false)}
  }
  // Only discard the local rescue copy after an explicit confirmation AND a
  // successful fetch. A failed reload must leave both editors recoverable.
  async function reloadLatest(){
    if(!id||busy||inFlight.current||conflict!=='confirm')return
    const route=location.hash
    inFlight.current=true;setBusy(true);say('')
    try{
      const next=await api<Initial>('/api/studio?item='+encodeURIComponent(id))
      if(!mounted.current||location.hash!==route)return
      if(next.id!==id||!Number.isSafeInteger(next.version)||typeof next.code!=='string')throw Error()
      rescue.clear();resolve(undefined);replaceBase(next);commit(next)
      rememberCode(next.code);edit({...next,code:next.code})
      advance(n=>n+1);savedAt(sourceRevision+1);restoredFrom(undefined)
      amountSet(next.price?String(next.price/100):'');setCover(undefined);suggest(false)
      setCaptureCode(next.coverStatus==='preview'?next.code:next.coverStatus==='stale'?null:undefined)
      mark(false);accept(false);share(false);locate(undefined);draw(undefined)
      reset(last=>({key:last.key+1,auto:true}))
    }catch{say(t.failed)}
    finally{inFlight.current=false;setBusy(false)}
  }
  const generationDisabled=!!(dirty||busy||saving||locked||conflict||!id||!form.code.trim()||form.format!=='code'||rescue.recovery)
  function beginApply(){
    if(generationDisabled||inFlight.current||!mounted.current)return false
    inFlight.current=true;setBusy(true)
    return true
  }
  function applyGenerated(result:Saved,code:string){
    if(!mounted.current||result.id!==id||!saved||result.version<=saved.version)return
    commit(result);rememberCode(code);edit(prev=>({...prev,code}))
    advance(n=>n+1);savedAt(sourceRevision+1);restoredFrom(undefined)
    reset(last=>({key:last.key+1,auto:false}))
    accept(false);share(false);locate(undefined);say('');autoSet(false)
  }
  // Keep the last server-generated frame visible during the debounce. Only
  // the exact current revision is eligible for capture or an error message.
  const stalePreview=html&&!!form.code.trim()&&preview?.revision!==sourceRevision
  const previewPending=stalePreview&&!outage
  const stage=!html?(art?<img className="uc-art" alt={form.title} src={art}/>:null):
    form.code.trim()&&preview?.html?<PassivePreview title={t.preview} html={preview.html}/>:null
  const sourceField=!price&&<label>{w.external}{!isLink&&origin==='original'?' · '+w.optional:''}
    {fixed?<a href={localizedPath(form.source,locale)} target="_blank" rel="noreferrer">{form.source}<Icon name="out" size={15}/></a>:
      <EditorInput field="source" set={set} disabled={busy||locked} type="url" maxLength={650}
        value={form.source} placeholder="https://" required={origin!=='original'||isLink}/>}</label>
  const saveStatus=useMemo(()=><small role="status" aria-live="polite" data-version={saved?.version}>
    {saving?l.saving:dirty?(autoSave&&manualOnly?l.saveManual:l.changed):''}
    {saved&&(saved!==base||base?.status==='draft')&&<>
      {dirty||saving?' · ':l.draftSaved+' '}<time title={l.draftSaved} dateTime={new Date(saved.updated).toISOString()}>
        {new Date(saved.updated).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
      </time> · v{saved.version}
    </>}
  </small>,[saving,dirty,autoSave,manualOnly,saved,base,l,locale])
  return <div className="we-page">
    <div className="we-heading">
      <div className="we-return">
        <GlassButton size="sm" material="tinted" className="we-back bg-surface" disabled={busy||saving} onClick={back}>
          <Icon name="back"/>{t.works}
        </GlassButton>
        {id&&form.title&&<><Icon name="forward" size={13}/><bdi>{form.title}</bdi></>}
      </div>
      <h1 className="font-display">{locked?t.pending:id?t.edit:remix?w.remixAction:t.newWork}</h1>
      {!locked&&<div className="wl-saves">
        <div className="we-switch"><Switch theme={theme} disabled={busy||!!conflict} checked={autoSave} label={l.autoSave}
          onChange={v=>{autoSet(v);if(v)say('')}}/></div>
        {saved&&!isLink&&<GlassButton size="sm" material="tinted" className="bg-surface text-foreground" disabled={busy||saving} onClick={()=>historySet(true)}>
          <Icon name="recent" size={16}/>{l.history}
        </GlassButton>}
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
        <GlassButton type="button" size="sm" onClick={()=>rescue.clear()}>{l.dropDraft}</GlassButton>
        <GlassButton type="button" size="sm" onClick={recover}>{l.restore}</GlassButton>
      </footer>
    </Dialog>}
    {base?.reason&&<p className="ws-reason">{t.feedback} · {base.reason}</p>}
    {locked&&<p className="ws-reason"><Icon name="lock" size={16}/>{w.blocked}</p>}
    <form ref={formRef} onSubmit={save} noValidate onKeyDownCapture={e=>{
      // Enter on the editor's view selectors must not implicitly submit a draft.
      if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target instanceof HTMLElement&&
        e.target.matches(':is(.we-settings,.wl-layout) [role=radio]')){
        e.preventDefault()
        e.stopPropagation()
      }
    }}>
      <EditorSettings locale={locale} origin={origin} format={form.format} project={isProjectCode(form.code)}
        disabled={busy||locked} fixed={fixed} set={set} changeFormat={changeFormat}/>
      <div ref={screen.ref} className="we-workspace sn-panel" data-link={isLink||undefined} data-fullscreen={screen.view}
        role={screen.view?'dialog':undefined} aria-modal={screen.view?true:undefined} aria-label={screen.view?l.editor:undefined}>
        {screen.view&&<FullscreenBar locale={locale} view={screen.view} change={screen.change} title={form.title}
          status={saveStatus} error={conflict?w.saveConflict:error} disabled={busy||saving} save={requestSave}/>}
        {(conflict==='show'||conflict==='confirm')&&<Dialog title={w.saveConflict} onClose={()=>{if(!busy)resolve('dismissed')}}>
          <p>{conflict==='confirm'?w.discard:w.conflictHelp}</p>
          {conflict==='show'&&saved?.picture&&cover===undefined&&<p>{w.copyCover}</p>}
          {error&&<p role="alert" className="uc-error">{error}</p>}
          <footer className="we-conflict">
            {conflict==='confirm'?<>
              <GlassButton type="button" size="sm" material="tinted" className="bg-surface text-foreground" disabled={busy} onClick={()=>resolve('show')}>{t.cancel}</GlassButton>
              <GlassButton type="button" size="sm" material="tinted" className="bg-surface text-foreground" disabled={busy} onClick={reloadLatest}>{w.replaceLocal}</GlassButton>
            </>:<>
              <GlassButton type="button" size="sm" material="tinted" className="bg-surface text-foreground" disabled={busy} onClick={()=>resolve('dismissed')}>{w.keepEditing}</GlassButton>
              <GlassButton type="button" size="sm" material="tinted" className="bg-surface text-foreground" disabled={busy} onClick={()=>{say('');resolve('confirm')}}>{w.reload}</GlassButton>
              <GlassButton type="button" size="sm" className="uc-primary" material="tinted" disabled={busy} onClick={()=>void persist('copy')}>{w.copyDraft}</GlassButton>
            </>}
          </footer>
        </Dialog>}
        <fieldset disabled={busy||locked}>
          {isLink?<div className="we-link">{sourceField}<small>{w.linkHelp}</small></div>:
            <LabEditor locale={locale} html={html} sample={example} code={form.code} savedCode={savedCode} work={{...form,price}} disabled={busy||locked}
              revision={sourceRevision} savedRevision={savedRevision} version={saved?.version} restored={restored}
              expand={locked?undefined:screen.toggle}
              error={html&&preview?.revision===sourceRevision?preview.error:undefined} update={update} issue={issue}/>}
        </fieldset>
        <aside aria-label={t.preview}>
          {live?<LiveFrame key={execution.key} locale={locale} title={form.title||t.preview} code={form.code} start={execution.auto}
            account={account} cover={art} disabled={busy} propose={propose} revision={sourceRevision}
            locate={locked?undefined:failure=>{if(screen.view==='preview')screen.change('code');locate(failure)}}
            onRun={runChanged} capture={locked?undefined:useCover}/>:
          <>
            <div className="wl-toolbar">
              <h2><Icon name="albums" size={16}/>{t.preview}{html&&!!form.code.trim()&&' r'+sourceRevision}</h2>
              {previewPending&&preview?.html&&<small className="wl-older" role="status">{l.olderPreview} r{preview.revision} · {t.loading}</small>}
              {!locked&&html&&!outage&&preview?.revision===sourceRevision&&preview.html&&<PassiveCover locale={locale} html={preview.html}
                propose={propose} disabled={busy} capture={useCover}/>}
            </div>
            <div className="we-stage" aria-busy={previewPending}>{locked&&base?<WorkPreview tile privateView work={base} locale={locale}/>:
              html&&outage?<div className="wl-diagnostic" role="alert">
                <b>{l[outage]}</b><p>{l.canEdit}</p>
                <GlassButton type="button" size="sm" material="tinted" className="bg-muted" disabled={busy} onClick={()=>retryPreview(n=>n+1)}>{l.retryPreview}</GlassButton>
              </div>:stage||<div className="we-placeholder">
              {isLink?<GlassButton material="tinted" className="bg-surface text-foreground" disabled={busy||saving} onClick={()=>upload.current?.click()}>
                <Icon name="upload" size={16}/>{w.upload}
              </GlassButton>:<><Icon name="works" size={26}/>
                <span>{form.code.trim()?previewPending?t.loading:preview?.error||t.loading:w.samplePreview}</span>
              </>}
            </div>}</div>
          </>}
        </aside>
      </div>
      {!isLink&&!locked&&<LabGeneration locale={locale} account={account} disabled={generationDisabled} id={id} version={saved?.version}
        beginApply={beginApply} endApply={()=>{inFlight.current=false;setBusy(false)}} onSaved={applyGenerated}/>}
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
          <label>{w.title}<EditorInput field="title" set={set} disabled={busy||locked} required maxLength={72} value={form.title} placeholder={w.name}/></label>
          <KindFields locale={locale} kind={form.kind} category={form.category} disabled={busy||locked} set={set}/>
          <label>{w.about}<textarea className="sn-field" rows={3} placeholder={w.intro} required maxLength={720} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
          <label>{w.tags}<EditorInput field="tags" set={set} disabled={busy||locked} placeholder={w.tagHint} maxLength={135} value={form.tags}/></label>
          {!isLink&&sourceField}
          {origin!=='original'&&<label>{t.author}<EditorInput field="author" set={set} disabled={busy||locked} required readOnly={fixed} maxLength={60} value={form.author}/></label>}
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
              {art&&<GlassButton size="sm" material="tinted" className="we-remove-cover bg-surface text-foreground"
                aria-label={t.remove} data-swan-hint={t.remove} disabled={busy||saving}
                onClick={()=>{mark(true);setCover(null);suggest(false);setCaptureCode(undefined)}}><Icon name="close"/></GlassButton>}
            </div>
            {art&&coverStatus==='stale'&&<small className="wl-cover-note" role="status" data-stale="">{l.stale}</small>}
            {suggested&&coverStatus==='preview'&&<small className="wl-cover-note" role="status">{l.candidate}</small>}
          </div>}
          <label>{t.credit}<EditorInput field="credit" set={set} disabled={busy||locked} required autoComplete="off" maxLength={36} placeholder={w.profile} value={form.credit}/><small>{w.byline}</small></label>
          {canSell&&<div className="sp-pricing">
            <label>{labels.price}<input className="sn-field" type="number" step="0.01" inputMode="decimal" min={rates?rates.settings.min/100:0.01} max={rates?rates.settings.max/100:99999} value={amount} onChange={e=>{mark(true);share(false);amountSet(e.target.value)}} placeholder={labels.freePrice}/></label>
            {rates&&<small>¥{rates.settings.min/100} – ¥{rates.settings.max/100} · {labels.split} {rates.settings.share}%</small>}
            {price>0&&<div className="we-switch"><Switch checked={!!form.included} theme={theme} disabled={busy||locked} label={labels.included} onChange={v=>set('included',v)}/></div>}
          </div>}
          {!found&&<>
            <LicenseField locale={locale} license={price?'reference':form.license} disabled={busy||locked||fixed||!!price} set={set}/>
            {!price&&form.license!=='reference'&&<div className="we-switch"><Switch checked={form.ai} theme={theme} disabled={busy||locked} label={w.ai} onChange={v=>set('ai',v)}/></div>}
          </>}
          {!!saved?.price&&!price&&!locked&&<label className="we-accept"><input type="checkbox" required checked={confirmFree} onChange={e=>share(e.target.checked)}/>{labels.freeNotice}</label>}
          <small>{price?labels.previewOnly:w.notice}</small>
          {!locked&&<label className="we-accept"><input type="checkbox" required checked={rights} onChange={e=>accept(e.target.checked)}/>{w.rights}</label>}
        </section>
      </fieldset>
      {!locked&&<footer className="we-footer">
        {conflict?<GlassButton type="button" size="sm" disabled={busy} className="we-resolve bg-surface" onClick={()=>resolve('show')}>{w.saveConflict}</GlassButton>:
          error?<p role="alert" className="uc-error">{error}</p>:dirty&&rescue.status&&<small role="status" className="wl-cache" data-status={rescue.status}>{l[rescue.status]}</small>}
        <EditorButtons locale={locale} disabled={busy||saving}/>
      </footer>}
    </form>
  </div>
}

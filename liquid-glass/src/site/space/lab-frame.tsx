import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { api, ApiIssue } from './model'
import { Icon } from './controls'
import { labWords } from './lab-words'
import { previewFailure, previewRequestLimit } from './lab-compile'
import './lab-frame.css'

type Failure='syntax'|'runtime'|'budget'|'empty'|'module'|'unsafe'|'dynamic'|'large'|'failed'|'remote'|'compilerBusy'|'offline'
export type SourceIssue={kind:Failure;file?:string;line?:number;column?:number;message?:string}
type Bundle={issue:SourceIssue}|{prefix:string;suffix:string;token:string;runtimeId:string;runtime?:string}
type Frame={token:string;html:string;generation:number;revision?:number}
type Props={
  title:string; locale:Locale; account?:string; item?:string; code:string
  start?:boolean; cover?:string|null; capture?:(png:string,automatic:boolean)=>void
  propose?:boolean; onRun?:(running:boolean)=>void
  locate?:(issue:SourceIssue)=>void; disabled?:boolean
  revision?:number
}
const kinds=new Set(['syntax','runtime','budget','empty','module','unsafe','dynamic','large','failed','remote'])

const PreviewActions=memo(function PreviewActions({locale,run,editing,disabled,capture,ready,restart,switchRun}:{
  locale:Locale;run:boolean;editing:boolean;disabled?:boolean;capture?:()=>void;ready:boolean
  restart:()=>void;switchRun:(next:boolean)=>void
}){
  const text=labWords(locale)
  const label=run?(editing?text.pause:text.stop):text.run
  return <GlassButtonGroup size="sm" tempo="quick" className="wl-preview-actions bg-surface text-foreground" aria-label={text.live} disabled={disabled}>
    {capture&&run&&<>
      <GlassButtonGroupItem className="wl-capture" aria-label={text.capture} data-swan-hint={text.capture}
        disabled={!ready} onClick={capture}>
        <Icon name="works" size={15}/><span>{text.capture}</span>
      </GlassButtonGroupItem>
      <GlassButtonGroupSeparator/>
    </>}
    {run&&<GlassButtonGroupItem className="wl-icon" aria-label={text.restart} data-swan-hint={text.restart}
      aria-keyshortcuts={editing?'Control+Enter Meta+Enter':undefined} onClick={restart}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 11a9 9 0 1 1 2 7 M3 5v6h6"/></svg>
    </GlassButtonGroupItem>}
    <GlassButtonGroupItem className="wl-toggle" onClick={()=>switchRun(!run)} aria-label={label} data-swan-hint={label}>
      <Icon name={run?'pause':'play'} size={16}/><span className="wl-toggle-label">{label}</span>
    </GlassButtonGroupItem>
  </GlassButtonGroup>
})

export function LiveFrame({locale,title,cover,code,account,item,start=true,capture,propose,onRun,locate,disabled,revision}:Props){
  const text=labWords(locale)
  const [run,toggle]=useState(start)
  const [epoch,retry]=useState(0)
  const [frame,display]=useState<Frame>()
  const [stage,phase]=useState<'idle'|'loading'|'ready'|'error'>('idle')
  const [failure,fail]=useState<SourceIssue>()
  const [hint,tell]=useState('')
  const [snapping,hold]=useState(false)
  const changed=useRef(0)
  const ref=useRef<HTMLIFrameElement>(null)
  const kit=useRef<{id:string;content:string}|undefined>(undefined)
  const snap=useRef<number|undefined>(undefined)
  const automatic=useRef(false)
  const captureCode=useRef('')
  const currentCode=useRef(code)
  useLayoutEffect(()=>{currentCode.current=code},[code])
  const onCover=useRef(capture)
  useLayoutEffect(()=>{onCover.current=capture},[capture])
  const editing=!!locate
  const busy=stage==='loading'
  const stale=!!frame&&frame.revision!==revision
  const ready=stage==='ready'&&!!frame&&!stale
  const unavailable=failure?.kind==='compilerBusy'||failure?.kind==='offline'
  const mount=useRef(0)
  const switchRun=useCallback((next:boolean)=>{toggle(next);onRun?.(next)},[onRun])
  const restart=useCallback(()=>{switchRun(true);retry(v=>v+1)},[switchRun])

  useEffect(()=>{
    if(!editing)return
    const key=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key==='Enter'&&!disabled&&!e.repeat&&!e.isComposing&&!e.defaultPrevented&&!document.querySelector('dialog[open]')){
        e.preventDefault();restart()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[editing,disabled,restart])

  // Invalidate the old frame before the browser can dispatch queued messages.
  // Requests, runtime messages and cover capture share this generation.
  useLayoutEffect(()=>{
    const ctrl=new AbortController()
    const generation=++changed.current
    let deadline:number|undefined
    captureCode.current=''
    fail(undefined);tell('');hold(false)
    if(!run||!code.trim()){
      display(undefined);phase('idle')
      return
    }
    phase('loading')
    function interrupted(kind:'compilerBusy'|'offline'){
      if(!editing)display(undefined)
      phase('error');fail({kind})
    }
    const later=window.setTimeout(()=>{
      deadline=window.setTimeout(()=>{
        if(ctrl.signal.aborted||generation!==changed.current)return
        ctrl.abort();interrupted('offline')
      },previewRequestLimit)
      void api<Bundle>(item?'/api/community?item='+encodeURIComponent(item)+'&preview=1':'/api/studio/preview',
        item?undefined:{code,format:'code',known:kit.current?.id},account,ctrl.signal).then(result=>{
        if(ctrl.signal.aborted||generation!==changed.current)return
        if('issue' in result){
          display(undefined);phase('error');fail(result.issue);return
        }
        if(result.runtime)kit.current={id:result.runtimeId,content:result.runtime}
        if(!kit.current||kit.current.id!==result.runtimeId||!result.prefix||!result.suffix)throw Error()
        mount.current=0
        display({token:result.token,html:result.prefix+kit.current.content+result.suffix,generation,revision})
      }).catch(error=>{
        if(ctrl.signal.aborted||generation!==changed.current)return
        const problem=previewFailure(error instanceof ApiIssue?error.status:undefined)
        if(problem){interrupted(problem);return}
        display(undefined);phase('error')
        fail({kind:'failed',message:error instanceof ApiIssue&&locale==='zh'?error.message:''})
      }).finally(()=>window.clearTimeout(deadline))
    },editing?420:0)
    return ()=>{window.clearTimeout(later);window.clearTimeout(deadline);window.clearTimeout(snap.current);snap.current=undefined;ctrl.abort()}
  },[code,item,account,epoch,run,editing,locale,revision])

  useLayoutEffect(()=>{
    if(!frame||!run)return
    const timeout=window.setTimeout(()=>{
      if(frame.generation!==changed.current)return
      fail({kind:'budget'});phase('error');display(undefined)
    },12000)
    function receive(event:MessageEvent){
      const info=event.data
      if(frame?.generation!==changed.current||event.origin!=='null'||event.source!==ref.current?.contentWindow||!info||
        info.channel!=='swan-studio'||info.token!==frame?.token)return
      if(info.type==='ready'){
        window.clearTimeout(timeout);phase('ready')
      }
      if(info.type==='issue'){
        const issue:SourceIssue={
          kind:kinds.has(info.kind)?info.kind:'runtime',
          message:typeof info.message==='string'?info.message.slice(0,240):'',
          file:typeof info.file==='string'?info.file.slice(0,150):'',
          line:Number.isSafeInteger(info.line)&&info.line>0?Math.min(info.line,96000):1,
        }
        fail(issue);phase('error');display(undefined)
      }
      if(info.type==='cover'&&onCover.current&&snap.current!==undefined){
        window.clearTimeout(snap.current);snap.current=undefined;hold(false)
        if(captureCode.current===currentCode.current&&typeof info.png==='string'&&info.png.length<3500000&&
          /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(info.png)){
          onCover.current(info.png,automatic.current);tell(automatic.current?'':text.captured)
        }else tell(text.captureFailed)
      }
    }
    window.addEventListener('message',receive)
    return ()=>{window.clearTimeout(timeout);window.removeEventListener('message',receive)}
  },[frame,run,text.captured,text.captureFailed])

  const take=useCallback((auto=false)=>{
    if(disabled||!ready||frame.generation!==changed.current||!ref.current||snap.current!==undefined)return
    automatic.current=auto;captureCode.current=currentCode.current;hold(true);tell('')
    snap.current=window.setTimeout(()=>{snap.current=undefined;hold(false);tell(text.captureFailed)},4900)
    ref.current.contentWindow?.postMessage({channel:'swan-capture',token:frame.token},'*')
  },[disabled,ready,frame,text.captureFailed])
  const captureNow=useCallback(()=>take(),[take])
  useEffect(()=>{
    if(!propose||!ready||disabled||!run)return
    const timer=window.setTimeout(()=>take(true),550)
    return ()=>window.clearTimeout(timer)
  },[propose,ready,run,disabled,take])
  return <section className="wl-live" aria-label={text.live} data-edit={editing||undefined}>
    <div className="wl-toolbar">
      <span role="status" className="wl-state" data-stage={run?stage:'idle'} data-preview-revision={run?frame?.revision:undefined}>
        <Icon name={failure?'feedback':'albums'} size={16}/>
        <span>{!run?text.paused:failure?text[failure.kind]:busy?text.compile:text.live}
          {run&&revision!==undefined&&' r'+revision}
          {run&&stale&&<small className="wl-older">{text.olderPreview} r{frame.revision}</small>}
        </span>
      </span>
      <PreviewActions locale={locale} run={run} editing={editing} disabled={disabled} ready={ready&&!snapping}
        capture={capture?captureNow:undefined} restart={restart} switchRun={switchRun}/>
    </div>
    <div className="wl-viewport" aria-busy={busy}>
      {!frame&&cover&&<img src={cover} alt={title} className="uc-art" loading="lazy"/>}
      {frame&&run&&<iframe ref={ref} key={frame.token} title={title||text.live} referrerPolicy="no-referrer" inert={stale||unavailable}
        sandbox="allow-scripts" srcDoc={frame.html} onLoad={()=>{
          // Navigating the preview loses our restricted document.
          if(++mount.current>1){
            display(undefined)
            if(frame.generation===changed.current){fail({kind:'unsafe'});phase('error')}
          }
        }}/>}
      {run&&failure?<div role="alert" className="wl-diagnostic">
        <b>{text[failure.kind]}</b>
        {unavailable&&<>
          {editing&&<p>{text.canEdit}</p>}
          <GlassButton type="button" size="sm" material="tinted" className="bg-muted" disabled={disabled} onClick={restart}>
            {text.retryPreview}
          </GlassButton>
        </>}
        {failure.message&&<p dir="auto">{failure.message}</p>}
        {failure.file&&<code>{failure.file} · {text.location} {failure.line||1}</code>}
        {locate&&failure.file&&<GlassButton size="sm" material="tinted" className="bg-muted" disabled={disabled} onClick={()=>locate(failure)}>
          {text.jump} <Icon name="forward" size={15}/>
        </GlassButton>}
      </div>:!run&&!cover?<div className="wl-restart">{text.paused}</div>
      :busy&&!frame?<div className="wl-restart">{text.compile}</div>:null}
    </div>
    {hint&&<div className="wl-message" role="status">{hint}</div>}
  </section>
}

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { segmentKeys } from '../controls/segment-keys'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { labWords } from './lab-words'
import { words } from './words'
import { writing } from './writing'
import './lab-fullscreen.css'

const views=['code','split','preview'] as const
type View=typeof views[number]
type Position={field:HTMLTextAreaElement;value:string;top:number;left:number}
const shortcut='Control+Shift+Enter Meta+Shift+Enter'

// Keep the original textarea, file strip and sandbox in the same DOM tree.
// A larger pane can clamp either scroll offset, even all the way to zero.
function readPosition(field:HTMLTextAreaElement,old?:Position):Position{
  const {scrollTop:top,scrollLeft:left,value}=field
  if(old?.field!==field||old.value!==value)return {field,value,top,left}
  const kept=(actual:number,desired:number,max:number)=>Math.abs(actual-Math.min(desired,max))<1?desired:actual
  return {field,value,top:kept(top,old.top,field.scrollHeight-field.clientHeight),
    left:kept(left,old.left,field.scrollWidth-field.clientWidth)}
}

export function useLabFullscreen(enabled:boolean){
  const ref=useRef<HTMLDivElement>(null)
  const [view,show]=useState<View>()
  const active=!!view
  const position=useRef<Position>(undefined)
  const origin=useRef<{top:number;left:number;focus:HTMLElement|null}>(undefined)
  const requested=useRef(false)
  const change=useCallback((next?:View)=>{
    const node=ref.current
    if(!node||next===view)return
    const field=node.querySelector<HTMLTextAreaElement>('textarea.we-code')
    if(field)position.current=readPosition(field,position.current)
    if(!view){
      origin.current={top:window.scrollY,left:window.scrollX,
        focus:document.activeElement===field?field:node.querySelector('.wl-expand')}
      // Unsupported and embedded browsers still get the full visual viewport.
      requested.current=true
      if(document.fullscreenEnabled&&!document.fullscreenElement&&node.requestFullscreen){
        void node.requestFullscreen().then(()=>{
          if(!requested.current&&document.fullscreenElement===node)return document.exitFullscreen()
        }).catch(()=>{})
      }
    }else if(!next){
      requested.current=false
      if(document.fullscreenElement===node){
        // Wait for fullscreenchange. While :fullscreen still applies, the
        // wider viewport would clamp a restored horizontal offset to zero.
        void document.exitFullscreen().catch(()=>show(undefined))
        return
      }
    }
    show(next)
  },[view])
  const toggle=useCallback(()=>change(view?undefined:window.matchMedia('(max-width: 700px)').matches?'code':'split'),[view,change])

  useEffect(()=>{
    if(!enabled)return
    function key(e:KeyboardEvent){
      if(e.isComposing||e.defaultPrevented||e.repeat||document.querySelector('dialog[open]'))return
      const enter=(e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.key==='Enter'
      if(!enter&&!(active&&e.key==='Escape'))return
      e.preventDefault()
      toggle()
    }
    function nativeExit(e:Event){
      if(e.target===ref.current&&document.fullscreenElement!==ref.current)change()
    }
    window.addEventListener('keydown',key)
    document.addEventListener('fullscreenchange',nativeExit)
    return ()=>{
      window.removeEventListener('keydown',key)
      document.removeEventListener('fullscreenchange',nativeExit)
    }
  },[enabled,active,toggle,change])

  useLayoutEffect(()=>{
    const node=ref.current
    if(!active||!node)return
    // Keep Tab inside the workspace in both native and viewport modes. A
    // nested modal dialog still owns its own focus and Escape handling.
    const siblings:HTMLElement[]=[]
    for(let part:HTMLElement=node;part.parentElement&&part!==document.body;part=part.parentElement){
      for(const other of part.parentElement.children){
        if(other!==part&&other instanceof HTMLElement&&!other.inert&&!other.matches('script,style,link')){
          other.inert=true
          siblings.push(other)
        }
      }
    }
    const viewport=window.visualViewport
    function resize(){
      if(!viewport||!node||viewport.scale!==1)return
      node.style.setProperty('--wl-height',viewport.height+'px')
      node.style.setProperty('--wl-top',viewport.offsetTop+'px')
    }
    resize()
    viewport?.addEventListener('resize',resize)
    viewport?.addEventListener('scroll',resize)
    if(!node.contains(document.activeElement)||document.activeElement?.matches('.wl-expand')){
      node.querySelector<HTMLButtonElement>('.wl-layout [role=radio][aria-checked=true]')?.focus({preventScroll:true})
    }
    return ()=>{
      for(const other of siblings)other.inert=false
      viewport?.removeEventListener('resize',resize)
      viewport?.removeEventListener('scroll',resize)
      node.style.removeProperty('--wl-height')
      node.style.removeProperty('--wl-top')
    }
  },[active])

  useLayoutEffect(()=>{
    const start=origin.current
    if(!view&&start){
      if(document.activeElement!==position.current?.field)start.focus?.focus({preventScroll:true})
      window.scrollTo({top:start.top,left:start.left,behavior:'instant'})
      origin.current=undefined
    }
    const old=position.current
    if(old?.field.isConnected&&old.field.value===old.value){
      old.field.scrollTo({top:old.top,left:old.left,behavior:'instant'})
    }
    if(!view)position.current=undefined
  },[view])
  return {ref,view,toggle,change}
}

function Corners({exit=false}:{exit?:boolean}){
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={exit?'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6':'M3 9V4a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v5M3 15v5a1 1 0 0 0 1 1h5m6 0h5a1 1 0 0 0 1-1v-5'}/>
  </svg>
}

export const ExpandButton=memo(function ExpandButton({label,onClick}:{label:string;onClick:()=>void}){
  return <GlassButton size="sm" material="tinted" pull={false} className="wl-expand bg-surface text-foreground" aria-label={label} aria-keyshortcuts={shortcut}
    data-swan-hint={label+' · Ctrl / ⌘ + Shift + Enter'} onClick={onClick}>
    <Corners/><span>{label}</span>
  </GlassButton>
})

const paths={
  code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',
  split:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm7 0v16',
  preview:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
type Props={
  locale:Locale;view:View;change:(view?:View)=>void;title:string
  status:ReactNode;error:string;disabled:boolean;save:()=>void
}
export const FullscreenBar=memo(function FullscreenBar({locale,view,change,title,status,error,disabled,save}:Props){
  const l=labWords(locale),saveLabel=writing(locale).save
  const labels={code:l.codeView,split:l.splitView,preview:words(locale).preview}
  return <div className="wl-fullbar" onKeyDown={segmentKeys}>
    <div className="wl-document">
      <bdi>{title||l.untitled}</bdi>
      {status}
    </div>
    <GlassTabs<View> className="wl-layout" aria-label={l.layout} value={view} onValueChange={change}
      options={views.map(option=>({
        value:option,'aria-label':labels[option],
        label:<span data-view={option} data-swan-hint={labels[option]}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={paths[option]}/>
          </svg>
          <span>{labels[option]}</span>
        </span>,
      }))}/>
    <GlassButtonGroup size="sm" tempo="quick" className="wl-full-actions bg-surface text-foreground" aria-label={l.editor}>
      <GlassButtonGroupItem className="wl-save" aria-label={saveLabel} aria-keyshortcuts="Control+s Meta+s" data-swan-hint={saveLabel+' · Ctrl / ⌘ + S'}
        disabled={disabled} onClick={save}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v6h9V3M7 21v-7h10v7"/>
        </svg>
        <span className="wl-action-label">{saveLabel}</span>
      </GlassButtonGroupItem>
      <GlassButtonGroupSeparator/>
      <GlassButtonGroupItem className="wl-collapse" aria-label={l.exitFullscreen} aria-keyshortcuts={'Escape '+shortcut}
        data-swan-hint={l.exitFullscreen+' · Esc'} onClick={()=>change()}>
        <Corners exit/><span className="wl-action-label">{l.exitFullscreen}</span><kbd className="sn-kbd" aria-hidden>Esc</kbd>
      </GlassButtonGroupItem>
    </GlassButtonGroup>
    {error&&<small role="alert" className="uc-error">{error}</small>}
  </div>
})

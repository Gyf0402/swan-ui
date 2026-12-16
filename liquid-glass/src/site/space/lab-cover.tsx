import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { Icon } from './controls'
import { labWords } from './lab-words'

// Only use the server-generated, script-free preview document. Its markup
// stays detached. Never place user HTML or styles in the workspace document.
async function snapshot(html:string){
  const doc=new DOMParser().parseFromString(html,'text/html')
  for(const style of [...doc.head.querySelectorAll('style')].reverse())doc.body.prepend(style)
  const xml=new XMLSerializer().serializeToString(doc.body)
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600"><foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>'
  const image=new Image()
  image.src='data:image/svg+xml,'+encodeURIComponent(svg)
  await image.decode()
  const canvas=document.createElement('canvas')
  canvas.width=960;canvas.height=600
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#f3f4f6';ctx.fillRect(0,0,960,600)
  ctx.drawImage(image,0,0)
  return canvas.toDataURL('image/png')
}

type Props={html:string;locale:Locale;propose:boolean;disabled:boolean;capture:(png:string,automatic:boolean)=>void}
export function PassiveCover({html,locale,propose,disabled,capture}:Props){
  const t=labWords(locale)
  const [failed,fail]=useState(false)
  const [snapping,hold]=useState(false)
  const callback=useRef(capture)
  const generation=useRef(0)
  useLayoutEffect(()=>{callback.current=capture},[capture])
  useLayoutEffect(()=>{
    fail(false);hold(false)
    return ()=>{generation.current++}
  },[html])
  async function take(auto=false){
    const version=++generation.current
    hold(true);fail(false)
    try{
      const png=await snapshot(html)
      if(version===generation.current)callback.current(png,auto)
    }catch{if(version===generation.current)fail(true)}
    finally{if(version===generation.current)hold(false)}
  }
  useEffect(()=>{
    if(!propose||disabled)return
    const timer=window.setTimeout(()=>void take(true),550)
    return ()=>window.clearTimeout(timer)
  },[html,propose,disabled])
  return <div className="wl-passive">
    <GlassButton size="sm" material="tinted" pull={false} className="wl-capture bg-surface text-foreground" aria-label={t.capture} data-swan-hint={t.capture}
      disabled={disabled||snapping} onClick={()=>take()}>
      <Icon name="works" size={15}/><span>{t.capture}</span>
    </GlassButton>
    {failed&&<small role="status">{t.captureFailed}</small>}
  </div>
}

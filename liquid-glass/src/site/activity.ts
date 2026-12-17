import { useEffect, useRef, useState } from 'react'
import { siteWrite } from './write-policy.ts'
import { actions, type Area, type EventName } from './event-types'

const optOutKey='swan:no-usage'
const privacyEvent='swan-privacy'
export function privateMode(){
  return navigator.doNotTrack==='1'||(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl===true
}
function blocked(){
  if(privateMode())return true
  try{return localStorage.getItem(optOutKey)==='1'}catch{return true}
}
export function usePrivacy(){
  const [off,set]=useState(true)
  useEffect(()=>{
    const refresh=()=>set(blocked())
    refresh()
    window.addEventListener('storage',refresh)
    window.addEventListener(privacyEvent,refresh)
    return ()=>{
      window.removeEventListener('storage',refresh)
      window.removeEventListener(privacyEvent,refresh)
    }
  },[])
  const toggle=()=>{
    try{
      if(off)localStorage.removeItem(optOutKey)
      else localStorage.setItem(optOutKey,'1')
      window.dispatchEvent(new Event(privacyEvent))
    }catch{set(true)}
  }
  return {off,toggle}
}

// Emit two fixed labels, without credentials, page address or IDs.
export function measure(event:EventName){
  if(document.documentElement.dataset.swanMetrics!=='on'||blocked()||window.self!==window.top)return
  const section=location.pathname.replace(/^\/(?:en|ko|ja|tr)(?=\/|$)/,'').split('/')[1]||'home'
  if(!Object.hasOwn(actions,section)||!(actions[section as Area] as readonly string[]).includes(event))return
  void fetch('/api/engagement',{...siteWrite,method:'POST',credentials:'omit',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({area:section,event})}).catch(()=>{})
  return true
}
export function useMeasurements(enabled:boolean){
  useEffect(()=>{
    if(!enabled||location.protocol==='file:')return
    document.documentElement.dataset.swanMetrics='on'
    const click=(event:MouseEvent)=>{
      if(!event.isTrusted||event.button!==0||!(event.target instanceof Element))return
      const a=event.target.closest('a[href]')
      if(!a)return
      if(a.matches('.ed-all,.ed-actions>a[href*="feature="]'))measure('feature')
      else if(a.matches('a[href$="#suggest"]'))measure('recommend')
      else if(a.matches('.sw-card .sw-caption h3 a,.ms-view .sw-caption h3 a'))measure('open')
    }
    document.addEventListener('click',click,true)
    return ()=>{
      document.removeEventListener('click',click,true)
      delete document.documentElement.dataset.swanMetrics
    }
  },[enabled])
}
export function useSearchMeasure(term:string,hits:number,ready:boolean){
  const seen=useRef('')
  useEffect(()=>{
    const query=term.trim().toLowerCase()
    if(!query){seen.current='';return}
    if(!ready||seen.current===query)return
    const timer=setTimeout(()=>{
      if(document.visibilityState!=='visible')return
      seen.current=query
      measure(hits?'found':'empty')
    },900)
    return ()=>clearTimeout(timer)
  },[term,hits,ready])
}

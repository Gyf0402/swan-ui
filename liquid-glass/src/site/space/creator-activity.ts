import { useEffect, useRef } from 'react'
import { siteWrite } from '../write-policy.ts'
import { privateMode, usePrivacy } from '../activity'
import { usePublication } from '../publication'
import type { Work } from './model'

// A public work ID and one of two fixed actions. No credentials, referrer,
// visitor identifier or private workspace events. Keep view deduplication in
// memory so refreshing the current edition never adds an impression.
function send(item:string,event:'copy'|'view'){
  if(privateMode()||document.visibilityState!=='visible'||window.self!==window.top||location.protocol==='file:')return false
  try{if(localStorage.getItem('swan:no-usage')==='1')return false}catch{return false}
  void fetch('/api/work-event',{...siteWrite,method:'POST',credentials:'omit',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({item,event})}).catch(()=>{})
  return true
}

export function useWorkView(work?:Work){
  const {analytics}=usePublication()
  const {off}=usePrivacy()
  const last=useRef('')
  const id=work?.id
  useEffect(()=>{
    if(!id||off||!analytics)return
    function visit(){
      if(id&&last.current!==id&&send(id,'view'))last.current=id
    }
    visit()
    document.addEventListener('visibilitychange',visit)
    return ()=>document.removeEventListener('visibilitychange',visit)
  },[id,off,analytics])
}

export function countCopy(work:Work){
  if(document.documentElement.dataset.swanMetrics==='on'&&!work.price&&work.license!=='reference'&&work.origin!=='find')send(work.id,'copy')
}

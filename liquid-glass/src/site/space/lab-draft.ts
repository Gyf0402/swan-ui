import { useEffect, useRef, useState } from 'react'
import { formats, licenses, kinds, origins, type Fields } from './model'
import { projectLimit } from './lab-project'

const prefix='swan:studio:'
type Draft={form:Fields&{code:string};cover?:string|null;amount:string;coverStatus?:'preview'|'stale'}
let signedIn:string|null|undefined
export function clearOtherDrafts(id:string|null){
  signedIn=id
  try{
    for(let i=sessionStorage.length-1;i>=0;i--){
      const key=sessionStorage.key(i)
      if(key?.startsWith(prefix)&&(!id||!key.startsWith(prefix+id+':')))sessionStorage.removeItem(key)
    }
  }catch{}
}
function restore(key:string,base:Draft){
  try{
    const data=JSON.parse(sessionStorage.getItem(key)||'null') as Draft|null
    if(!data?.form||typeof data.amount!=='string'||data.amount.length>24)return
    const f=data.form
    if(!formats.includes(f.format)||!kinds.includes(f.kind)||!licenses.includes(f.license)||!origins.includes(f.origin)||
      typeof f.ai!=='boolean'||['title','credit','author','tags','source','changes','description','category','code'].some(k=>typeof f[k as keyof Fields]!=='string')||
      f.code.length>projectLimit||data.cover!=null&&(typeof data.cover!=='string'||!/^data:image\/(?:png|jpeg|webp);base64,/.test(data.cover)))return
    if(base.form.origin==='remix'&&base.form.source.startsWith('/community?')&&
      (f.origin!=='remix'||f.source!==base.form.source||f.license!==base.form.license||f.author!==base.form.author))return
    return data
  }catch{return}
}
// A tab-local rescue copy, scoped to owner and the version opened. Never persist
// rights consent, routes or server metadata. Saving a draft always uses the API.
export function useLabDraft(account:string,keyPart:string,current:Draft,dirty:boolean,locked:boolean){
  const key=prefix+account+':'+keyPart
  const [recovery,offer]=useState(()=>locked?undefined:restore(key,current))
  const [status,set]=useState<'cached'|'cacheFailed'>()
  const discard=useRef('')
  const data=useRef(current)
  const {form,cover,amount,coverStatus}=current
  useEffect(()=>{
    data.current={form,cover,amount,coverStatus}
  },[form,cover,amount,coverStatus])
  function persist(){
    if(discard.current===key||signedIn!==undefined&&signedIn!==account)return
    const {form,cover,amount,coverStatus}=data.current
    const {kind,origin,title,credit,author,description,tags,category,source,changes,license,format,ai,included,code}=form
    const fields={kind,origin,title,credit,author,description,tags,category,source,changes,license,format,ai,included,code}
    try{
      sessionStorage.setItem(key,JSON.stringify({form:fields,cover,amount,coverStatus}))
      return 'cached' as const
    }catch{
      try{sessionStorage.setItem(key,JSON.stringify({form:fields,amount}))}catch{}
      return 'cacheFailed' as const
    }
  }
  useEffect(()=>{
    if(!dirty||locked)return
    const timer=window.setTimeout(()=>set(persist()),350)
    return ()=>window.clearTimeout(timer)
  },[dirty,form,cover,amount,coverStatus,locked,key])
  useEffect(()=>{
    if(!dirty||locked){discard.current='';return}
    const save=()=>{persist()}
    window.addEventListener('pagehide',save)
    return ()=>{window.removeEventListener('pagehide',save);save()}
  },[dirty,locked,key])
  return {recovery,status,close:()=>offer(undefined),clear:(done=true)=>{
    discard.current=done&&dirty?key:''
    try{sessionStorage.removeItem(key)}catch{}
    offer(undefined);set(undefined)
  }}
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { formats, licenses, kinds, origins, type Fields } from './model'
import { projectLimit } from './lab-project'

const prefix='swan:studio:'
type Draft={form:Fields&{code:string};cover?:string|null;amount:string;coverStatus?:'preview'|'stale';version?:number}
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
    if(data.version!==undefined&&!Number.isSafeInteger(data.version))return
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
  const {form,cover,amount,coverStatus,version}=current
  useLayoutEffect(()=>{
    data.current={form,cover,amount,coverStatus,version}
  },[form,cover,amount,coverStatus,version])
  function persist(destination=key,baseVersion?:number){
    if(discard.current===key||signedIn!==undefined&&signedIn!==account)return
    const {form,cover,amount,coverStatus,version}=data.current
    const savedVersion=baseVersion!==undefined?baseVersion:version
    const versionField=Number.isSafeInteger(savedVersion)?{version:savedVersion}:{}
    const {kind,origin,title,credit,author,description,tags,category,source,changes,license,format,ai,included,code}=form
    const fields={kind,origin,title,credit,author,description,tags,category,source,changes,license,format,ai,included,code}
    try{
      sessionStorage.setItem(destination,JSON.stringify({form:fields,cover,amount,coverStatus,...versionField}))
      return 'cached' as const
    }catch{
      try{sessionStorage.setItem(destination,JSON.stringify({form:fields,amount,...versionField}))}catch{}
      return 'cacheFailed' as const
    }
  }
  useEffect(()=>{
    if(!dirty||locked)return
    const timer=window.setTimeout(()=>set(persist()),350)
    return ()=>window.clearTimeout(timer)
  },[dirty,form,cover,amount,coverStatus,version,locked,key])
  useEffect(()=>{
    if(!dirty||locked)return
    // Only suppress cleanup of the discarded edit, never a later edit of the same work.
    discard.current=''
    const save=()=>{persist()}
    window.addEventListener('pagehide',save)
    return ()=>{window.removeEventListener('pagehide',save);save()}
  },[dirty,locked,key])
  function clear(){
    discard.current=key
    try{sessionStorage.removeItem(key)}catch{}
    offer(undefined);set(undefined)
  }
  function saved(id:string,clean:boolean,nextVersion?:number){
    if(clean){clear();return}
    // The request saved an older revision. Keep the latest edit recoverable
    // under the URL about to be installed, even before the debounce runs.
    const next=prefix+account+':work:'+id
    const result=persist(next,nextVersion)
    if(next!==key&&result==='cached')clear()
    set(result)
  }
  return {recovery,status,close:()=>offer(undefined),clear,saved}
}

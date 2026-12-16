import { useState } from 'react'
import { ApiIssue, api, useData } from '../space/model'
import { State } from '../space/portal'
import { Icon } from '../space/controls'

export type Management={
  account:string;owner:boolean;permissions?:string[]
  refresh:number;changed:()=>void;notify:(message:string)=>void
}
export const dateTime=(ts:number)=>new Date(ts).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'})
export function useDesk<T>(props:Management,part:string,params=''){
  const url='/api/admin/'+part
  const {data,failed,retry}=useData<T>(url+params,props.refresh)
  const [busy,set]=useState(false)
  const [error,show]=useState('')
  const submit=async(body:object|(()=>Promise<object>),label:string,done?:()=>void)=>{
    if(busy)return
    set(true);show('')
    try{
      const v=typeof body==='function'?await body():body
      const result=await api<{added?:number;duplicates?:number}>(url,v,props.account)
      props.notify(result.added!==undefined?'新增 '+result.added+' 项，跳过 '+result.duplicates+' 项重复内容':label)
      props.changed()
      done?.()
    } catch(e){
      show(e instanceof ApiIssue?e.message:'操作未完成，请检查文件格式或稍后重试。')
      if(e instanceof ApiIssue&&[401,403].includes(e.status))window.dispatchEvent(new Event('swan-role-check'))
    }finally{set(false)}
  }
  return {data,busy,error,clear:()=>show(''),submit,retry,
    wait:<State locale="zh" failed={failed} retry={retry}/>,
    issue:error?<p className="pm-issue" role="alert">{error}</p>:null}
}
export function Pill({children,tone='quiet'}:{children:React.ReactNode;tone?:'ok'|'open'|'quiet'|'warn'}){
  return <span className="pm-pill" data-tone={tone}>{children}</span>
}
export function None({children}:{children:React.ReactNode}){
  return <div className="pm-none" role="status"><Icon name="check" size={18}/>{children}</div>
}
export function Toggle({name,label,checked=false,disabled=false}:{name:string;label:string;checked?:boolean;disabled?:boolean}){
  return <label className="pm-toggle"><input name={name} type="checkbox" role="switch" defaultChecked={checked} disabled={disabled}/><i aria-hidden/>{label}</label>
}
export function ViewLink({href,children}:{href:string;children:React.ReactNode}) {
  return <a className="pm-link" href={href} target="_blank" rel="noopener noreferrer nofollow">{children} <Icon name="out" size={13}/></a>
}

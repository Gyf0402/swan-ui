import { useEffect } from 'react'
import { useData, type Resource } from './model'
export type Tone='sea'|'iris'|'citrus'|'ink'
export type Picked=Resource&{editorNote:string}
export type Feature={id:string;title:string;summary:string;tone:Tone;items:string[];starts:number;ends:number}
export type Discovery={items:Picked[];feature:Feature|null;refreshIn:number|null}
export function arranged(data?:Discovery){
  const order=new Map(data?.feature?.items.map((id,i)=>[id,i]))
  return (data?.items||[]).slice().sort((a,b)=>(order.get(a.id)??100)-(order.get(b.id)??100))
}

export function useDiscovery(enabled=true){
  const result=useData<Discovery>(enabled?'/api/discover':'')
  const response=result.data
  useEffect(()=>{
    if(!enabled||!response)return
    const refresh=()=>{if(document.visibilityState==='visible')result.retry()}
    const timer=setTimeout(refresh,Math.min(300,response.refreshIn??300)*1000+250)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[response,enabled])
  return result
}

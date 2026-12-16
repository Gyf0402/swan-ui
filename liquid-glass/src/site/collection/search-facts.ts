import { useEffect, useState } from 'react'
import { usePublication } from '../publication'
import { detailsVersion } from './search-meta'
import type { FactMap } from './search-filters'

type Cached={generation:number;facts:FactMap}
let cached:Cached|undefined
const empty:FactMap=new Map()
const validId=/^21st-[a-f0-9]{20}$/

// Opt-in: only an opened advanced panel or an active declared filter requests
// these small finite facts. No source, dependency list or arbitrary field leaves
// the local index.
export function useDeclaredFacts(enabled:boolean){
  const {generation}=usePublication()
  const [last,setLast]=useState(()=>cached)
  const data=last?.generation===generation?last:undefined
  const [error,setError]=useState<number>()
  const [attempt,retry]=useState(0)
  const failed=enabled&&error===generation
  useEffect(()=>{
    setError(undefined)
    if(!enabled)return
    if(location.protocol==='file:'){
      setLast({generation,facts:empty})
      return
    }
    const previous=cached?.generation===generation?cached:undefined
    if(previous){
      setLast(previous)
      return
    }
    const controller=new AbortController()
    const timer=window.setTimeout(()=>{controller.abort();setError(generation)},18000)
    void fetch('/api/21st/visual?details=1',{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'})
      .then(async response=>{
        if(!response.ok)throw new Error('facts')
        const body=await response.json() as {version?:unknown;items?:unknown}
        if(body.version!==detailsVersion||!Array.isArray(body.items))throw new Error('facts')
        const facts=new Map<string,number>()
        for(const row of body.items){
          if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!validId.test(row[0])||
            !Number.isSafeInteger(row[1])||row[1]<=0)throw new Error('facts')
          facts.set(row[0],row[1])
        }
        return {generation,facts}
      })
      .then(result=>{
        if(controller.signal.aborted)return
        cached=result
        setLast(result)
      })
      .catch(()=>{if(!controller.signal.aborted)setError(generation)})
      .finally(()=>window.clearTimeout(timer))
    return ()=>{controller.abort();window.clearTimeout(timer)}
  },[attempt,enabled,generation])
  return {facts:enabled&&data?data.facts:empty,loading:enabled&&!data&&!failed,failed,reload:()=>{setError(undefined);retry(n=>n+1)}}
}

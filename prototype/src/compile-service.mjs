import { createHash } from 'node:crypto'
import { compileLocal } from './compile-local.mjs'
import { CompileUnavailable, workerPool } from './compile-pool.mjs'

const digest=value=>createHash('sha256').update(value).digest('hex')
const mib=1024*1024
const elapsed=since=>Math.ceil(performance.now()-since)
function number(value,fallback,min,max){
  return /^\d+$/.test(value)&&Number(value)>=min&&Number(value)<=max?Number(value):fallback
}

function lane(kind,{limit,queueSize,timeoutMs,run}){
  const queue=[]
  const stats={requests:0,cacheHits:0,joined:0,rejected:0,started:0,completed:0,failed:0,
    timedOut:0,unavailable:0,waitMs:0,compileMs:0,maxWaitMs:0,maxCompileMs:0,peakActive:0,peakQueued:0}
  let active=0,inputBytes=0
  function addTime(key,ms){
    stats[key==='wait'?'waitMs':'compileMs']+=ms
    const field=key==='wait'?'maxWaitMs':'maxCompileMs'
    stats[field]=Math.max(stats[field],ms)
  }
  function submit(input,lookup,size,isolated){
    // Bound the retained inputs even when a locally imported snapshot is
    // unusually large. The admission budget is shared across registries.
    if(inputBytes+size>64*mib||(active>=limit&&queue.length>=queueSize)){
      stats.rejected++
      return Promise.reject(new CompileUnavailable('busy'))
    }
    inputBytes+=size
    const controller=new AbortController()
    const pending=Promise.withResolvers()
    const created=performance.now()
    const timer=setTimeout(expire,timeoutMs)
    function expire(){
      if(controller.signal.aborted)return
      const queued=queue.indexOf(start)
      if(queued!==-1){
        queue.splice(queued,1)
        inputBytes-=size
        addTime('wait',elapsed(created))
      }
      stats.timedOut++
      // The deadline includes FIFO wait and worker startup. In local mode
      // hold the slot until any non-cancellable native work really settles.
      controller.abort()
      pending.reject(new CompileUnavailable('timeout'))
    }
    async function start(){
      const started=performance.now()
      addTime('wait',elapsed(created))
      if(started-created>=timeoutMs){
        inputBytes-=size
        clearTimeout(timer)
        expire()
        return
      }
      active++
      stats.started++
      stats.peakActive=Math.max(stats.peakActive,active)
      try {
        const value=await run(kind,input,lookup,controller.signal,isolated)
        if(performance.now()-created>=timeoutMs)expire()
        if(controller.signal.aborted)return
        if(value.issue)stats.failed++
        else stats.completed++
        pending.resolve(value)
      } catch(error){
        if(performance.now()-created>=timeoutMs)expire()
        if(controller.signal.aborted)return
        if(error instanceof CompileUnavailable)stats.unavailable++
        else stats.failed++
        pending.reject(error)
      } finally {
        clearTimeout(timer)
        addTime('compile',elapsed(started))
        active--
        inputBytes-=size
        while(active<limit&&queue.length)void queue.shift()()
      }
    }
    if(active<limit)void start()
    else {
      queue.push(start)
      stats.peakQueued=Math.max(stats.peakQueued,queue.length)
    }
    return pending.promise
  }
  return {stats,submit,report:()=>({...stats,active,queued:queue.length,inputBytes,limit,queueSize})}
}

// In-flight requests are not evicted by the LRU. Only successful compiler
// artifacts enter it. A frame's nonce, token and caller's known runtime stay
// outside the cache. The snapshot resolver also records missing aliases.
function cached(lane,capacity,snapshot=false){
  const maxBytes=(snapshot?64:32)*mib
  const ready=new Map(),pending=new Map()
  let bytes=0
  function remove(key){
    const entry=ready.get(key)
    if(!entry)return
    clearTimeout(entry.timer)
    bytes-=entry.bytes
    ready.delete(key)
  }
  return (scope,input,lookup,isolated=false)=>{
    lane.stats.requests++
    const encoded=JSON.stringify([scope,isolated,input])
    const key=digest(encoded)
    const prior=ready.get(key)
    if(prior){
      if(prior.current(lookup)){
        ready.delete(key)
        ready.set(key,prior)
        lane.stats.cacheHits++
        return prior.task
      }
      remove(key)
    }
    if(pending.has(key)){
      lane.stats.joined++
      return pending.get(key)
    }
    const dependencies=new Map()
    function read(group,name){
      const value=lookup(group,name)
      dependencies.set(group+':'+name,{group,name,hash:value===undefined?null:digest(value)})
      return value
    }
    function current(resolve){
      try{
        for(const {group,name,hash} of dependencies.values()){
          const value=resolve(group,name)
          if((value===undefined?null:digest(value))!==hash)return false
        }
        return true
      }catch{return false}
    }
    const task=lane.submit(input,read,2*encoded.length,isolated).then(value=>{
      if(!current(lookup))return null
      if(value.issue||capacity===0)return value
      const size=2*(snapshot?value.code.length+value.styles.length:
        JSON.stringify(value.bundle).length+value.tailwind.length+value.kit.code.length)
      if(size<=maxBytes){
        const entry={task,bytes:size,current}
        if(!snapshot){
          entry.timer=setTimeout(()=>remove(key),300000)
          entry.timer.unref()
        }
        bytes+=size
        ready.set(key,entry)
        while(ready.size>capacity||bytes>maxBytes)remove(ready.keys().next().value)
      }
      return value
    }).catch(error=>{
      if(snapshot)return null
      throw error
    }).finally(()=>pending.delete(key))
    pending.set(key,task)
    return task
  }
}

function waitFor(task,signal){
  if(!signal)return task
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason)
    signal.addEventListener('abort',abort,{once:true})
    task.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort))
  })
}

const copyFiles=files=>files.map(({path,content})=>({path,content}))
export function createCompileService(env=process.env,local=compileLocal,studioProcess){
  const mode=studioProcess?'process':env.SWAN_COMPILE_MODE==='worker'?'worker':'local'
  const timeoutMs=number(env.SWAN_COMPILE_TIMEOUT_MS,30000,1,120000)
  const memoryMb=number(env.SWAN_COMPILE_MEMORY_MB,192,64,512)
  let losses=0,workerTasks=0,pool
  function run(kind,input,lookup,signal,isolated){
    if(mode==='process'){
      if(kind!=='studio')throw new CompileUnavailable('unavailable')
      return studioProcess(input,signal)
    }
    if(mode==='local'&&!isolated)return local(kind,input,lookup,signal)
    pool??=workerPool(memoryMb,()=>losses++)
    workerTasks++
    return pool.run(kind,input,lookup,signal)
  }
  const config={timeoutMs,run}
  const studio=lane('studio',{...config,
    limit:number(env.SWAN_COMPILE_STUDIO_LIMIT,5,1,5),
    queueSize:number(env.SWAN_COMPILE_STUDIO_QUEUE,0,0,15)})
  const snapshot=lane('snapshot',{...config,
    limit:number(env.SWAN_COMPILE_SNAPSHOT_LIMIT,3,1,3),
    queueSize:number(env.SWAN_COMPILE_SNAPSHOT_QUEUE,15,0,15)})
  const projectCache=cached(studio,20)
  return {
    project({entry,files},{scope='',signal,validateOnly=false}={}){
      signal?.throwIfAborted()
      // A caller may cancel its wait without cancelling another caller's
      // identical compile. Shared work remains subject to the same deadline.
      // Generation checks always use a worker or separate process, even on a local preview
      // deployment. Never let a local result satisfy that stronger request.
      const isolated=validateOnly&&mode==='local'
      return waitFor(projectCache(scope,{entry,files:copyFiles(files)},undefined,isolated),signal)
    },
    snapshots(capacity=48){
      const build=cached(snapshot,number(capacity,48,0,48),true)
      return ({author,sourceId,title,category,dependencies,files},lookup)=>{
        const declared=Array.isArray(dependencies)?dependencies.filter(dep=>typeof dep==='string'):[]
        return build('',{author,sourceId,title,category,dependencies:declared,files:copyFiles(files)},lookup)
      }
    },
    stats:()=>({mode,timeoutMs,memoryMb:pool||mode==='worker'?memoryMb:null,workerLosses:losses,workerTasks,
      studio:studio.report(),snapshot:snapshot.report()}),
    restart:()=>pool?.restart()??Promise.resolve(),
  }
}

export const previewCompiler=createCompileService()
export const compileStats=()=>previewCompiler.stats()

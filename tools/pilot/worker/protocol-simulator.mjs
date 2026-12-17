import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { check, validateFrame } from './protocol.mjs'

const failure=status=>({type:'result',status})
const sameTask=(a,b)=>a.kind===b.kind&&a.requestId===b.requestId&&a.revision===b.revision

function lane({limit,queueSize}){
  check(Number.isSafeInteger(limit)&&limit>0&&Number.isSafeInteger(queueSize)&&queueSize>=0)
  return {limit,queueSize,active:new Map(),queue:[]}
}

// The table stays on the core side. A reference has meaning only within its
// stream and must still name the exact bytes approved for this submission.
function read(table,{ref,group,name,sha256}){
  const record=table.get(ref)
  if(record?.group!==group||record.name!==name||typeof record.source!=='string')return null
  return createHash('sha256').update(record.source).digest('hex')===sha256?record.source:null
}

export function createSimulator({
  nowMs=0,studio={limit:2,queueSize:0},snapshot={limit:1,queueSize:1},
}={}){
  check(Number.isSafeInteger(nowMs)&&nowMs>=0)
  const lanes={studio:lane(studio),snapshot:lane(snapshot)}
  const seen=new Set(),pending=new Map(),logs=[]

  function record(waiter,status){
    const {kind,message}=waiter.request
    logs.push({kind,status,elapsedMs:nowMs-waiter.created,
      inputBytes:message.files.reduce((sum,file)=>sum+Buffer.byteLength(file.content),0)})
  }

  function finish(job,result){
    const {request,waiters}=job
    const {active,queue,limit}=lanes[request.kind]
    active.delete(request.requestId)
    const index=queue.indexOf(job)
    if(index>=0)queue.splice(index,1)
    for(const waiter of waiters){
      waiter.result=result
      waiter.job=null
    }
    while(active.size<limit&&queue.length){
      const next=queue.shift()
      active.set(next.request.requestId,next)
    }
  }

  function advance(ms){
    check(Number.isSafeInteger(ms)&&ms>=0&&Number.isSafeInteger(nowMs+ms))
    nowMs+=ms
    for(const {active,queue} of Object.values(lanes)){
      for(const job of [...active.values(),...queue]){
        if(nowMs>=job.request.message.deadlineMs)finish(job,failure('timeout'))
      }
    }
  }

  function activeJob(frame){
    const job=lanes[frame.kind].active.get(frame.requestId)
    return job&&sameTask(job.request,frame)?job:null
  }

  function lookup(frame){
    const {message}=validateFrame(frame)
    check(message.type==='dependency')
    const job=activeJob(frame)
    if(!job||job.queries.has(message.queryId))return null
    job.queries.add(message.queryId)
    const dep=job.request.message.dependencies.find(item=>item.ref===message.ref)
    const source=dep&&job.stream.allowed(job.request)?read(job.stream.table,dep):null
    return {...frame,message:{...message,type:'dependencyResult',source}}
  }

  // A test supplies the transformed text or diagnostic. Never evaluate input.
  function complete(frame){
    const {message}=validateFrame(frame)
    check(message.type==='result'&&['ok','issue'].includes(message.status))
    const job=activeJob(frame)
    if(!job)return false
    if(message.issue)check(job.request.message.files.some(file=>file.path===message.issue.file))
    finish(job,structuredClone(message))
    return true
  }

  function exit(requestId){
    for(const {active} of Object.values(lanes)){
      const job=active.get(requestId)
      if(job){
        finish(job,failure('unavailable'))
        return true
      }
    }
    return false
  }

  // One core-owned editor, edition or catalog item per stream. The caller
  // keeps authorization, the dependency table and the revision cursor local.
  function open(kind,{authorize,table=new Map()}){
    check(['studio','snapshot'].includes(kind)&&typeof authorize==='function'&&table instanceof Map)
    const {active,limit,queue,queueSize}=lanes[kind]
    const stream={table,allowed(request){
      try{
        return authorize(request.revision)===true&&
          request.message.dependencies.every(dep=>read(table,dep)!==null)
      }catch{return false}
    }}
    let latest=0,input,cache

    function submit(frame){
      const request=structuredClone(validateFrame(frame))
      const {message,requestId,revision}=request
      check(request.kind===kind&&message.type==='compile')
      const prior=pending.get(requestId)
      if(prior){
        check(prior.stream===stream&&isDeepStrictEqual(request,prior.request))
        return
      }
      check(!seen.has(requestId))
      const {deadlineMs,...body}=message
      if(latest===revision)check(isDeepStrictEqual(input,body))
      seen.add(requestId)
      const waiter={stream,request,created:nowMs}
      pending.set(requestId,waiter)
      if(revision>latest){
        latest=revision
        input=body
        cache=undefined
      }
      if(revision<latest||!stream.allowed(request)){
        waiter.dropped=true
        return
      }
      if(nowMs>=deadlineMs)waiter.result=failure('timeout')
      else if(cache)waiter.result=cache
      else {
        let job=[...active.values(),...queue].find(item=>item.stream===stream&&
          item.request.revision===revision&&item.request.message.deadlineMs===deadlineMs)
        if(!job){
          if(active.size===limit&&queue.length===queueSize){
            waiter.result=failure('busy')
            return
          }
          job={request,stream,waiters:new Set(),queries:new Set()}
          if(active.size<limit)active.set(requestId,job)
          else queue.push(job)
        }
        job.waiters.add(waiter)
        waiter.job=job
      }
    }

    function cancel(frame){
      const {requestId,message}=validateFrame(frame)
      check(message.type==='cancel')
      const waiter=pending.get(requestId)
      if(waiter?.stream!==stream||!sameTask(waiter.request,frame))return false
      pending.delete(requestId)
      const {job}=waiter
      if(job){
        job.waiters.delete(waiter)
        if(!job.waiters.size)finish(job)
      }
      record(waiter,'cancelled')
      return true
    }

    // Deliberately separate compiler completion and core delivery. A newer
    // edit or revocation between them also suppresses a cached response.
    function take(requestId){
      const waiter=pending.get(requestId)
      if(waiter?.stream!==stream||waiter.job)return undefined
      pending.delete(requestId)
      const {request,result}=waiter
      if(waiter.dropped||request.revision!==latest||!stream.allowed(request)){
        record(waiter,'dropped')
        return null
      }
      const message=nowMs>=request.message.deadlineMs?failure('timeout'):result
      if(message.status==='ok')cache=message
      record(waiter,message.status)
      return {...request,message:structuredClone(message)}
    }
    return {submit,cancel,take}
  }
  return {
    open,advance,complete,exit,lookup,
    running:kind=>Array.from(lanes[kind].active.values(),job=>structuredClone(job.request)),
    logs:()=>structuredClone(logs),
  }
}

if(import.meta.main&&process.argv[2]==='--demo'){
  const {default:examples}=await import('../../../packages/contracts/compiler/v1.examples.json',{with:{type:'json'}})
  const {studio,snapshot,query,reply,success,diagnostic}=examples
  const sim=createSimulator()
  const editor=sim.open('studio',{authorize:()=>true})
  const {ref,group,name}=snapshot.message.dependencies[0]
  const table=new Map([[ref,{group,name,source:reply.message.source}]])
  const card=sim.open('snapshot',{authorize:()=>true,table})
  editor.submit(studio)
  card.submit(snapshot)
  sim.advance(5)
  check(isDeepStrictEqual(sim.lookup(query),reply))
  check(sim.complete(success)&&isDeepStrictEqual(card.take(snapshot.requestId),success))
  sim.advance(3)
  check(sim.complete(diagnostic)&&isDeepStrictEqual(editor.take(studio.requestId),diagnostic))
  console.log(JSON.stringify(sim.logs()))
}

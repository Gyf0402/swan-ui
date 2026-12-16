import { MessageChannel, Worker } from 'node:worker_threads'

// Resource exhaustion, worker loss and saturation are retryable API errors.
// Do not attach the input, account, compiler exception or dependency names.
export class CompileUnavailable extends Error {
  constructor(reason){
    super(reason==='busy'?'工作台正在编译其他项目，请稍后重试。':
      reason==='timeout'?'预览编译超时，请稍后重试。':'预览编译暂不可用，请稍后重试。')
    this.reason=reason
    this.status=reason==='busy'?429:503
    this.expose=true
    this.retryAfter=1
  }
}

// The scheduler admits at most one task per thread. Idle workers retain
// installed packages and fixed runtime builds only, and retire automatically.
export function workerPool(memoryMb,onLoss){
  const slots=new Set()
  function spawn(){
    const worker=new Worker(new URL('./compile-worker.mjs',import.meta.url),{
      execArgv:[],
      env:{
        ...(process.platform==='win32'&&{SystemRoot:process.env.SystemRoot}),
        GOMAXPROCS:'2',GOMEMLIMIT:memoryMb+'MiB',
      },
      resourceLimits:{maxOldGenerationSizeMb:memoryMb,maxYoungGenerationSizeMb:16,stackSizeMb:4},
    })
    const slot={worker}
    slots.add(slot)
    // An error (including the V8 heap limit) is followed by exit. Release
    // the concurrency slot only once the old isolate has actually stopped.
    worker.on('error',()=>{})
    worker.once('exit',()=>{
      slots.delete(slot)
      clearTimeout(slot.timer)
      if(!slot.retiring)onLoss()
      slot.lost?.()
    })
    return slot
  }
  function retire(slot){
    slot.retiring=true
    clearTimeout(slot.timer)
    return slot.worker.terminate()
  }
  function run(kind,input,lookup,signal){
    let slot
    try{slot=[...slots].find(s=>!s.lost&&!s.retiring)||spawn()}
    catch{throw new CompileUnavailable('unavailable')}
    clearTimeout(slot.timer)
    const {worker}=slot
    worker.ref()
    return new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel()
      const stop=()=>void retire(slot)
      const finish=(error,result)=>{
        signal.removeEventListener('abort',stop)
        port1.close()
        slot.lost=null
        if(slots.has(slot)&&!slot.retiring){
          worker.unref()
          slot.timer=setTimeout(()=>retire(slot),30000)
          slot.timer.unref()
        }
        if(error)reject(error)
        else resolve(result)
      }
      slot.lost=()=>finish(new CompileUnavailable('unavailable'))
      signal.addEventListener('abort',stop,{once:true})
      port1.on('message',({id,group,name,result,failed})=>{
        if(id!==undefined){
          try{
            if(kind!=='snapshot'||!['alias','creator'].includes(group)||typeof name!=='string')
              throw Error('Invalid lookup')
            port1.postMessage({id,source:lookup(group,name)})
          }catch{port1.postMessage({id,failed:true})}
        }else finish(failed?Error('Compile failed'):null,result)
      })
      try{worker.postMessage({kind,input,port:port2},[port2])}
      catch{port2.close();stop()}
    })
  }
  // For local operations and reproducible recovery tests only. No HTTP API.
  const restart=()=>Promise.all([...slots].map(slot=>slot.worker.terminate()))
  return {run,restart}
}

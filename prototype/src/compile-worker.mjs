import { parentPort } from 'node:worker_threads'
import { compileLocal } from './compile-local.mjs'

// Each transfer owns a fresh port. A late dependency reply from a failed
// build can never be delivered to the next build on this thread.
parentPort.on('message',async ({kind,input,port})=>{
  const requests=new Map()
  let sequence=0
  function lookup(group,name){
    const id=++sequence
    return new Promise((resolve,reject)=>{
      requests.set(id,{resolve,reject})
      port.postMessage({id,group,name})
    })
  }
  port.on('message',({id,source,failed})=>{
    const pending=requests.get(id)
    requests.delete(id)
    if(failed)pending?.reject(Error('Module unavailable'))
    else pending?.resolve(source)
  })
  try {
    const result=await compileLocal(kind,input,lookup)
    port.postMessage({result})
  } catch {
    // No source, filesystem path or stack from the compiler goes to the API.
    port.postMessage({failed:true})
  } finally {
    port.close()
  }
})

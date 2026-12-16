import { stat, statfs } from 'node:fs/promises'

const MiB=1024*1024
async function storage(file){
  if(file===':memory:')return null
  try{
    const volume=await statfs(file)
    const files=await Promise.all(['','-wal','-shm','-journal'].map(async suffix=>{
      try{return (await stat(file+suffix)).size}catch(err){
        if(suffix&&err.code==='ENOENT')return 0
        throw err
      }
    }))
    const bytes=files.reduce((a,b)=>a+b,0)
    const total=volume.bsize*volume.blocks
    const free=volume.bsize*volume.bavail
    return total>0&&Number.isFinite(free)?{bytes,free,total}:null
  }catch{return null}
}

// One counter per minute, never a URL, IP, account, request or error payload.
// In-memory only. The external health endpoint returns just {ok}.
export function serviceStatus({database,opsFile,ready,now=Date.now}){
  const started=now()
  const recent=Array.from({length:60},()=>({minute:-1,n:0}))
  function finish(status){
    if(!(status>=500&&status<=599))return
    const minute=Math.floor(now()/60000)
    const slot=recent[minute%60]
    if(slot.minute!==minute){slot.minute=minute;slot.n=0}
    slot.n++
  }
  async function sample(){
    const [healthy,left,right]=await Promise.all([ready(),storage(database),storage(opsFile)])
    const time=now()
    const minute=Math.floor(time/60000)
    const errors=recent.reduce((sum,b)=>sum+(b.minute<=minute&&minute-b.minute<60?b.n:0),0)
    const size=left&&right?left.bytes+right.bytes:null
    const free=left&&right?Math.min(left.free,right.free):null
    return {
      healthy,errors,uptime:Math.max(0,time-started),size,free,
      // Advisory headroom for a second copy on a small volume. Never auto-delete.
      low:free!==null&&free<Math.max(1024*MiB,2*size),
    }
  }
  return {sample,finish}
}

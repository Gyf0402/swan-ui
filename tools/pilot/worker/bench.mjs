// Run from the public repository with Node 24. Use the real HTTP entry in
// a separate process, an in-memory business store and synthetic snapshots.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { termsVersion } from '../../../prototype/src/community-store.mjs'

const port=4554, origin='http://127.0.0.1:'+port
const rounds=3
const project=n=>'export default function App(){return <div className="grid gap-4">'+
  Array.from({length:150},(_,i)=>'<span className="p-'+(i%12)+'">Synthetic-'+n+'-'+i+'</span>').join('')+
  '</div>}'
const cards=Array.from({length:rounds*5},(_,n)=>({
  author:'synthetic',slug:'demo-'+n,title:'Sample '+n,
  code:'export default function Demo(){return <button className="p-4">SampleCard'+n+'</button>}',
}))

async function serve(){
  const dir=process.env.SWAN_ASSET_DIR
  const {openLibrary}=await import('../../../prototype/src/snapshot-store.mjs')
  const {createSwanServer}=await import('../../../prototype/server.mjs')
  const {previewCompiler,compileStats}=await import('../../../prototype/src/compile-service.mjs')
  const file=join(dir,'samples.json'),libraryFile=join(dir,'synthetic.db')
  await writeFile(file,JSON.stringify(cards))
  const library=openLibrary(libraryFile)
  let ids
  try{
    await library.import(file,'pilot')
    ids=JSON.parse(library.index()).map(card=>card.id)
    assert.equal(ids.length,cards.length)
  }finally{library.close()}
  const server=createSwanServer({
    database:':memory:',opsFile:':memory:',motionFile:':memory:',libraryFile,
    site:join(dir,'blank'),dist:join(dir,'blank'),autoSources:false,publicOrigin:'',
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  process.send({ids})
  process.on('message',async command=>{
    if(command==='stats')process.send(compileStats())
    if(command==='crash'){
      const until=performance.now()+10000
      while(!compileStats().studio.active&&performance.now()<until)await sleep(1)
      assert.ok(compileStats().studio.active,'No in-flight compile')
      await previewCompiler.restart()
      process.send(compileStats())
    }
    if(command==='close'){
      server.close()
      server.closeAllConnections()
      await once(server,'close')
      await previewCompiler.restart()
      process.disconnect()
    }
  })
  process.on('disconnect',()=>server.close())
}

function client(){
  let cookie='',id=''
  return async (path,body,frame=false)=>{
    const response=await fetch(origin+path,{
      method:body?'POST':'GET',signal:AbortSignal.timeout(35000),redirect:'error',
      headers:{origin,cookie,'content-type':'application/json','x-swan-account':id,
        ...(frame&&{'sec-fetch-dest':'iframe'})},
      body:JSON.stringify(body),
    })
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
    const value=frame?await response.text():await response.json()
    if(value.user?.id)id=value.user.id
    return {status:response.status,value,after:response.headers.get('retry-after')}
  }
}
const summary=list=>{
  const ms=list.map(item=>item.ms).sort((a,b)=>a-b)
  const errors=list.filter(item=>!item.ok).length
  return {n:list.length,p95Ms:+ms[Math.ceil(ms.length*.95)-1].toFixed(2),errors,errorRate:errors/list.length}
}
async function measure(mode){
  const root=await realpath(tmpdir())
  const dir=await mkdtemp(join(root,'swan-worker-pilot-'))
  // Withhold inherited deployment settings, access tokens, mail and DB paths.
  const env=Object.fromEntries(['SystemRoot','PATH','TMP','TEMP','TMPDIR','WINDIR']
    .filter(name=>process.env[name]).map(name=>[name,process.env[name]]))
  const child=fork(new URL(import.meta.url),['serve'],{
    windowsHide:true,execArgv:[],env:{...env,NODE_ENV:'test',SWAN_ASSET_MODE:'local',
      SWAN_ASSET_DIR:dir,SWAN_TILE_DIR:join(dir,'tiles'),SWAN_PREVIEW_DIR:dir,
      SWAN_HEALTH_STATE:join(dir,'health.json'),SWAN_BACKUP_DIR:dir,
      SWAN_COMPILE_STUDIO_LIMIT:'2',SWAN_COMPILE_STUDIO_QUEUE:'2',
      SWAN_COMPILE_SNAPSHOT_LIMIT:'1',SWAN_COMPILE_SNAPSHOT_QUEUE:'2',
      ...(mode!=='rollback'&&{SWAN_COMPILE_MODE:mode})},
  })
  const ended=once(child,'exit')
  async function message(command){
    const reply=once(child,'message',{signal:AbortSignal.timeout(40000)})
    if(command)child.send(command)
    const result=await Promise.race([reply,ended.then(()=>null)])
    assert.ok(result,'Pilot server stopped')
    return result[0]
  }
  try{
    const {ids}=await message()
    const author=client(),other=client(),guest=client()
    for(const [account,name] of [[author,'编译样本甲'],[other,'编译样本乙']]){
      const signup=await account('/api/register',{name,password:randomUUID(),consent:termsVersion})
      assert.equal(signup.status,200,signup.value.error)
    }
    const compile=n=>author('/api/studio/preview',{format:'code',code:project(n)})
    assert.equal((await guest('/api/studio/preview',{format:'code',code:project(0)})).status,401)
    const passive=await author('/api/studio/preview',{format:'html',code:'<button>Sample</button>'})
    assert.match(passive.value.preview,/default-src 'none'/)
    let draft={},version=0
    const browse=()=>guest('/api/community')
    const save=async()=>{
      const saved=await author('/api/studio',{...draft,action:'save',
        work:{format:'code',title:'Synthetic',code:'const draft='+ ++version}})
      if(saved.value.ok)draft={id:saved.value.id,version:saved.value.version}
      return saved
    }
    async function sample(run,list,count){
      for(let i=0;i<count;i++){
        const start=performance.now()
        const r=await run()
        list.push({ms:performance.now()-start,ok:r.status===200&&
          (run===browse?Array.isArray(r.value)&&r.value.length===0:r.value.ok)})
        await sleep(3)
      }
    }
    const reads=[],writes=[]
    let busy=0,fallback=0
    for(let round=0;round<rounds;round++){
      const tasks=Array.from({length:10},(_,i)=>compile(round*10+i))
      const snapshots=ids.slice(round*5,round*5+5).map(id=>guest('/api/21st/'+id+'/preview',undefined,true))
      const [results,documents]=await Promise.all([
        Promise.all(tasks),Promise.all(snapshots),sample(browse,reads,20),sample(save,writes,12),
      ])
      for(const {status,value,after} of results){
        if(status===429){busy++;assert.equal(after,'1');assert.ok(value.error)}
        else{assert.equal(status,200);assert.ok(value.runtimeId)}
      }
      for(const {status,value} of documents){
        assert.equal(status,200)
        if(value.includes('window.swanState(false,"compile")'))fallback++
        else assert.match(value,/SampleCard/)
      }
    }
    assert.ok(busy>0&&fallback>0)
    assert.equal((await other('/api/studio?item='+draft.id)).status,404)
    assert.equal((await guest('/api/community?item='+draft.id+'&preview=1')).status,404)
    const stats=await message('stats')
    assert.equal(stats.mode,mode==='worker'?'worker':'local')
    assert.equal(stats.studio.rejected,busy)
    assert.equal(stats.snapshot.rejected,fallback)
    let crash
    if(mode==='worker'){
      const recoveryReads=[],recoveryWrites=[]
      const [lost]=await Promise.all([compile('interrupt'),message('crash'),
        sample(browse,recoveryReads,12),sample(save,recoveryWrites,8)])
      assert.equal(lost.status,503)
      assert.equal(lost.after,'1')
      const retry=await compile('interrupt')
      assert.equal(retry.status,200)
      assert.ok(retry.value.runtimeId)
      crash={status:lost.status,retry:retry.status,browse:summary(recoveryReads),save:summary(recoveryWrites)}
    }
    const row={mode,browse:summary(reads),save:summary(writes),busy,fallback,crash,stats}
    console.log(JSON.stringify(row))
    for(const item of [row.browse,row.save,crash?.browse,crash?.save].filter(Boolean))assert.equal(item.errors,0)
  }finally{
    if(child.connected)child.send('close')
    const timer=setTimeout(()=>child.kill(),5000)
    try{await ended}finally{clearTimeout(timer)}
    if(dirname(dir)===root&&basename(dir).startsWith('swan-worker-pilot-')&&await realpath(dir)===dir)
      await rm(dir,{recursive:true,force:true,maxRetries:3})
  }
}

if(process.send&&process.argv[2]==='serve')await serve()
else for(const mode of ['local','worker','rollback'])await measure(mode)

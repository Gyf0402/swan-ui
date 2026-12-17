import assert from 'node:assert/strict'
import test from 'node:test'
import examples from '../../../packages/contracts/compiler/v1.examples.json' with {type:'json'}
import { CompileUnavailable } from '../../../prototype/src/compile-pool.mjs'
import { previewFailure, validateFrame } from './protocol.mjs'
import { createSimulator } from './protocol-simulator.mjs'

const {studio,snapshot,query,reply,success,diagnostic,cancel}=examples
const submitAs=(requestId,original=studio)=>({...original,requestId})
const done=(request,code='// transformed')=>({...request,message:{type:'result',status:'ok',artifact:{code,styles:''}}})
const allow={authorize:()=>true}
const single={limit:1,queueSize:1}
const table=()=>new Map([['d1',{group:'alias',name:'@/components/ui/label',source:reply.message.source}]])
const ids=(sim,kind='studio')=>sim.running(kind).map(request=>request.requestId)

test('v1 examples round-trip as JSON, including virtual files with Unicode paths',()=>{
  for(const frame of Object.values(examples)){
    assert.deepEqual(validateFrame(JSON.parse(JSON.stringify(frame))),frame)
  }
  const local=structuredClone(studio)
  local.message.entry=local.message.files[0].path='src/示例.tsx'
  validateFrame(local)
})

test('reject extra fields, non-virtual paths, foreign addresses and malformed correlations',()=>{
  const invalid=frame=>assert.throws(()=>validateFrame(frame),{message:'Invalid compiler frame'})
  for(const prop of ['session','cookie','databasePath','siteKey','url','__proto__']){
    for(const target of [f=>f,f=>f.message,f=>f.message.files[0],f=>f.message.dependencies[0]]){
      const frame=structuredClone(snapshot)
      Object.defineProperty(target(frame),prop,{value:'omitted',enumerable:true})
      invalid(frame)
    }
  }
  for(const path of ['/Main.tsx','../a.js','a/../b.js','D:\\db.ts','file:///a.js','//host/a.js',
    'https://example.invalid/a.js','file.db','a%2Fb.ts','a.ts\n']){
    invalid({...studio,message:{...studio.message,entry:path,files:[{path,content:''}]}})
  }
  for(const patch of [{version:2},{kind:'other'},{revision:1.5},{revision:2**53},{requestId:'a/b'}])
    invalid({...studio,...patch})
  for(const patch of [{entry:'missing.ts'},{deadlineMs:-1},{files:[]},{files:[...studio.message.files,...studio.message.files]},
    {dependencies:snapshot.message.dependencies}])invalid({...studio,message:{...studio.message,...patch}})
  for(const name of ['//host/path','https://example.invalid','@/../a','@/file?query','plain']){
    const frame=structuredClone(snapshot)
    frame.message.dependencies[0].name=name
    invalid(frame)
  }
  invalid({...query,kind:'studio'})
  invalid({...query,message:{...query.message,ref:'https://example.invalid'}})
  invalid({...reply,message:{...reply.message,stack:'omitted'}})
  invalid({...success,message:{...success.message,artifact:{...success.message.artifact,nonce:'omitted'}}})
  invalid({...diagnostic,message:{...diagnostic.message,issue:{...diagnostic.message.issue,line:0}}})
})

test('dependency reads bind to a live snapshot, query, group, name and digest',()=>{
  for(const group of ['alias','creator']){
    const sim=createSimulator(),approved=table()
    const client=sim.open('snapshot',{...allow,table:approved})
    const request=structuredClone(snapshot)
    if(group==='creator'){
      Object.assign(request.message.dependencies[0],{group,name:'label'})
      Object.assign(approved.get('d1'),{group,name:'label'})
    }
    assert.equal(sim.lookup(query),null)
    client.submit(request)
    assert.equal(sim.lookup({...query,revision:4}),null)
    assert.deepEqual(sim.lookup(query),reply)
    assert.equal(sim.lookup(query),null)
    const another=(queryId,ref='d1')=>({...query,message:{...query.message,queryId,ref}})
    assert.equal(sim.lookup(another('q2','other')).message.source,null)
    approved.get('d1').source='changed'
    assert.equal(sim.lookup(another('q3')).message.source,null)
    assert.ok(sim.complete(success))
    assert.equal(sim.lookup(another('q4')),null)
    assert.equal(client.take('card-1'),null)
    approved.get('d1').source=reply.message.source
    client.submit(submitAs('retry',request))
    assert.deepEqual(ids(sim,'snapshot'),['retry'])
    const denied=sim.open('snapshot',allow)
    denied.submit(submitAs('unknown',request))
    assert.equal(denied.take('unknown'),null)
  }
})

test('duplicates share work, cancellation detaches one waiter and retired IDs cannot be reused',()=>{
  const sim=createSimulator({studio:{limit:1,queueSize:0}}),client=sim.open('studio',allow)
  client.submit(studio)
  client.submit(structuredClone(studio))
  client.submit(submitAs('joined'))
  assert.throws(()=>client.submit({...studio,revision:2}),TypeError)
  assert.deepEqual(ids(sim),['edit-1'])
  assert.equal(client.cancel({...cancel,revision:2}),false)
  assert.ok(client.cancel(cancel))
  assert.equal(client.cancel(cancel),false)
  assert.equal(client.take('edit-1'),undefined)
  assert.ok(sim.complete(done(studio)))
  assert.equal(client.take('joined').requestId,'joined')
  assert.throws(()=>client.submit(studio),TypeError)
  assert.equal(sim.complete(done(studio)),false)
})

test('cancelling queued and running jobs frees capacity, late results stay discarded',()=>{
  const sim=createSimulator({studio:single}),client=sim.open('studio',allow)
  const second=sim.open('studio',allow)
  client.submit(studio)
  second.submit(submitAs('queued'))
  assert.ok(second.cancel(submitAs('queued',cancel)))
  second.submit(submitAs('next'))
  assert.ok(client.cancel(cancel))
  assert.deepEqual(ids(sim),['next'])
  assert.equal(sim.complete(done(studio)),false)
  client.submit(submitAs('retry'))
  sim.complete(done(submitAs('next')))
  assert.deepEqual(ids(sim),['retry'])
})

test('newest revision wins on reverse completion and cache hits remain private to the stream',()=>{
  const sim=createSimulator(),client=sim.open('studio',allow)
  const next={...submitAs('edit-2'),revision:2,message:{...studio.message,files:[{path:'Main.tsx',content:'new'}]}}
  client.submit(studio)
  client.submit(next)
  assert.equal(sim.complete(done({...next,revision:1})),false)
  assert.ok(sim.complete(done(next,'latest')))
  const delivered=client.take('edit-2')
  assert.equal(delivered.message.artifact.code,'latest')
  delivered.message.artifact.code='modified'
  assert.ok(sim.complete(done(studio,'obsolete')))
  assert.equal(client.take('edit-1'),null)
  client.submit(submitAs('hit',next))
  assert.equal(client.take('hit').message.artifact.code,'latest')
  client.submit(submitAs('stale'))
  assert.equal(client.take('stale'),null)
  assert.throws(()=>client.submit({...submitAs('conflict'),revision:2}),TypeError)
  sim.open('studio',allow).submit(submitAs('other',next))
  assert.deepEqual(ids(sim),['other'])
})

test('a newer edit invalidates undelivered output even if the new edit cannot run',()=>{
  const sim=createSimulator(),client=sim.open('studio',{authorize:revision=>revision===1})
  client.submit(studio)
  sim.complete(done(studio))
  client.submit({...submitAs('denied'),revision:2})
  assert.equal(client.take('denied'),null)
  assert.equal(client.take('edit-1'),null)
  assert.deepEqual(ids(sim),[])
})

test('each lane has a bounded FIFO, independent capacity and an absolute deadline',()=>{
  const sim=createSimulator({studio:single,snapshot:single})
  const active=sim.open('studio',allow),queued=sim.open('studio',allow),extra=sim.open('studio',allow)
  active.submit(studio)
  queued.submit({...submitAs('short'),message:{...studio.message,deadlineMs:10}})
  extra.submit(submitAs('full'))
  assert.equal(extra.take('full').message.status,'busy')
  const card=sim.open('snapshot',{...allow,table:table()})
  card.submit(snapshot)
  assert.deepEqual(ids(sim,'snapshot'),['card-1'])
  sim.advance(10)
  assert.equal(queued.take('short').message.status,'timeout')
  extra.submit(submitAs('retry'))
  assert.equal(extra.take('retry'),undefined)
  assert.ok(sim.exit('edit-1'))
  assert.equal(active.take('edit-1').message.status,'unavailable')
  assert.deepEqual(ids(sim),['retry'])
  sim.advance(90)
  assert.equal(extra.take('retry').message.status,'timeout')
  assert.deepEqual(ids(sim),[])
  assert.ok(sim.complete(success))
  assert.deepEqual(card.take('card-1'),success)
})

test('snapshots share FIFO capacity across streams and suppress late queries after cancellation',()=>{
  const sim=createSimulator({snapshot:{limit:1,queueSize:2}})
  const clients=['first','second','third','overflow'].map(id=>{
    const client=sim.open('snapshot',{...allow,table:table()})
    client.submit(submitAs(id,snapshot))
    return client
  })
  assert.equal(clients[3].take('overflow').message.status,'busy')
  assert.equal(sim.lookup(submitAs('second',query)),null)
  assert.ok(clients[0].cancel({...submitAs('first',snapshot),message:cancel.message}))
  assert.equal(sim.lookup(submitAs('first',query)),null)
  assert.deepEqual(ids(sim,'snapshot'),['second'])
  assert.ok(sim.exit('second'))
  assert.deepEqual(ids(sim,'snapshot'),['third'])
  assert.equal(clients[1].take('second').message.status,'unavailable')
  sim.advance(200)
  assert.equal(clients[2].take('third').message.status,'timeout')
})

test('syntax errors, timeouts and exits never seed the success cache',()=>{
  const sim=createSimulator(),client=sim.open('studio',allow)
  client.submit(studio)
  assert.throws(()=>sim.complete({...diagnostic,message:{...diagnostic.message,
    issue:{...diagnostic.message.issue,file:'unknown.ts'}}}),TypeError)
  sim.complete(diagnostic)
  assert.deepEqual(client.take('edit-1'),diagnostic)
  client.submit(submitAs('lost'))
  assert.ok(sim.exit('lost'))
  assert.equal(client.take('lost').message.status,'unavailable')
  client.submit(submitAs('slow'))
  sim.advance(100)
  assert.equal(sim.complete(done(submitAs('slow'))),false)
  assert.equal(client.take('slow').message.status,'timeout')
  client.submit(submitAs('expired'))
  assert.equal(client.take('expired').message.status,'timeout')
  const retry={...submitAs('retry'),message:{...studio.message,deadlineMs:200}}
  client.submit(retry)
  assert.ok(sim.complete(done(retry)))
  assert.equal(client.take('retry').message.status,'ok')
})

test('revocation before delivery suppresses fresh, cached and diagnostic responses',()=>{
  for(const request of [studio,snapshot]){
    let authorized=true
    const sim=createSimulator(),client=sim.open(request.kind,{authorize:()=>authorized,table:table()})
    client.submit(request)
    sim.complete(done(request))
    authorized=false
    assert.equal(client.take(request.requestId),null)
    authorized=true
    const retry=submitAs('retry',request)
    client.submit(retry)
    assert.ok(sim.complete(done(retry)))
    assert.equal(client.take('retry').message.status,'ok')
    client.submit(submitAs('hit',request))
    assert.deepEqual(ids(sim,request.kind),[])
    authorized=false
    assert.equal(client.take('hit'),null)
  }
  let valid=true
  const sim=createSimulator(),client=sim.open('studio',{authorize:()=>valid})
  client.submit(studio)
  sim.complete(diagnostic)
  valid=false
  assert.equal(client.take('edit-1'),null)
})

test('studio preserves public errors, locations and retry headers, snapshot keeps its frame event',()=>{
  const fallback={status:200,frameEvent:{type:'swan:unavailable',reason:'compile'}}
  for(const status of ['busy','timeout','unavailable']){
    const expected=new CompileUnavailable(status)
    const frame={...studio,message:{type:'result',status}}
    assert.deepEqual(previewFailure(frame),{status:status==='busy'?429:503,
      headers:{'Retry-After':'1'},body:{error:expected.message}})
    assert.deepEqual(previewFailure({...frame,kind:'snapshot'}),fallback)
  }
  assert.deepEqual(previewFailure(diagnostic),{status:200,body:{issue:diagnostic.message.issue}})
  assert.deepEqual(previewFailure({...diagnostic,kind:'snapshot'}),fallback)
})

test('logs contain only categories, elapsed time and UTF-8 input sizes',()=>{
  const sim=createSimulator(),client=sim.open('studio',allow)
  client.submit(studio)
  sim.advance(7)
  sim.complete(diagnostic)
  client.take('edit-1')
  assert.deepEqual(sim.logs(),[{kind:'studio',status:'issue',elapsedMs:7,
    inputBytes:Buffer.byteLength(studio.message.files[0].content)}])
  assert.doesNotMatch(JSON.stringify(sim.logs()),/edit-1|示例|Main|Synthetic|diagnostic/)
})

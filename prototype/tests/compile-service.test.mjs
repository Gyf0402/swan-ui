import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { createCompileService } from '../src/compile-service.mjs'
import { registry } from '../src/preview-registry.mjs'
import { previewCache } from '../src/compile-snapshot.mjs'

const project=content=>({entry:'Main.tsx',files:[{path:'Main.tsx',content}]})
const sample=project("export default function Main(){return <button className='p-4'>Synthetic</button>}")
const fake={bundle:{deps:[]},kit:{code:'test'},tailwind:''}
const worker={SWAN_COMPILE_MODE:'worker'}

test('both adapters compile the same virtual files, preserve diagnostics and never run user code',async()=>{
  const outputs=[]
  for(const mode of ['local','worker']){
    const service=createCompileService({SWAN_COMPILE_MODE:mode})
    const source=project("throw Error('Only inside the iframe')")
    const result=await service.project(source)
    assert.match(result.bundle.modules[0].code,/Only inside the iframe/)
    const first=service.project(sample)
    assert.equal(first,service.project(sample))
    const value=await first
    assert.equal(await service.project(sample),value)
    outputs.push(JSON.parse(JSON.stringify(value)))
    const invalid=project('export default function App(){\n return <b>Oops</span>\n}')
    for(let i=0;i<2;i++){
      const {issue}=await service.project(invalid)
      assert.equal(issue.kind,'syntax')
      assert.equal(issue.file,'Main.tsx')
      assert.equal(issue.line,2)
    }
    for(const code of ["import 'node:fs'","import 'https://example.invalid/test'","fetch('/api/studio')"]){
      assert.ok((await service.project(project(code))).issue)
    }
    const {studio}=service.stats()
    assert.equal(studio.failed,5)
    assert.equal(studio.joined,1)
    assert.equal(studio.cacheHits,1)
    assert.ok(studio.compileMs>0)
    await service.restart()
  }
  assert.deepEqual(outputs[0],outputs[1])
})

test('only virtual files cross the adapter, while draft scopes and public editions have separate caches',async()=>{
  const seen=[]
  const service=createCompileService({},async (kind,input)=>{
    seen.push([kind,input])
    return kind==='snapshot'?{code:'test',styles:''}:fake
  })
  const source={...sample,account:'omitted',files:[{...sample.files[0],cookie:'omitted'}]}
  for(const scope of ['draft/a','draft/b','edition/a','draft/a']){
    await service.project(source,{scope,known:'omitted',session:'omitted'})
  }
  assert.deepEqual(seen,Array(3).fill(['studio',sample]))
  assert.doesNotMatch(JSON.stringify(service.stats()),/draft|omitted|Synthetic/)
  const snapshot=service.snapshots()
  const built=await snapshot({...source,sourceId:'sample',author:'demo',title:'Sample',category:'test'})
  assert.equal(built.code,'test')
  assert.deepEqual(Object.keys(seen.at(-1)[1]).sort(),['author','category','dependencies','files','sourceId','title'])
  assert.doesNotMatch(JSON.stringify(seen),/omitted/)
})

test('admission limits apply across callers, duplicate requests join even at capacity, and cancellation is per waiter',async()=>{
  const gate=Promise.withResolvers()
  const seen=[]
  const service=createCompileService({SWAN_COMPILE_STUDIO_LIMIT:'1',SWAN_COMPILE_STUDIO_QUEUE:'1'},async(_,source)=>{
    seen.push(source.files[0].content)
    await gate.promise
    return fake
  })
  const signal=new AbortController()
  const first=service.project(project('one'))
  const second=service.project(project('two'))
  const cancelled=service.project(project('one'),{signal:signal.signal})
  signal.abort()
  await assert.rejects(cancelled,{name:'AbortError'})
  await assert.rejects(service.project(project('third')),{status:429,retryAfter:1,reason:'busy'})
  assert.equal(service.stats().studio.queued,1)
  await sleep(5)
  gate.resolve()
  assert.deepEqual(await Promise.all([first,second]),[fake,fake])
  assert.deepEqual(seen,['one','two'])
  await service.project(project('third'))
  assert.equal(service.stats().studio.rejected,1)
  assert.equal(service.stats().studio.inputBytes,0)
  assert.ok(service.stats().studio.waitMs>0)
})

test('expired queued work never starts and local work keeps its slot until it really finishes',async()=>{
  const gate=Promise.withResolvers()
  const service=createCompileService({SWAN_COMPILE_TIMEOUT_MS:'25',SWAN_COMPILE_STUDIO_LIMIT:'1',
    SWAN_COMPILE_STUDIO_QUEUE:'1'},async()=>gate.promise)
  await Promise.all([sample,project('queued')].map(input=>
    assert.rejects(service.project(input),{status:503,reason:'timeout'})))
  assert.equal(service.stats().studio.active,1)
  assert.equal(service.stats().studio.queued,0)
  assert.equal(service.stats().studio.started,1)
  assert.equal(service.stats().studio.timedOut,2)
  gate.resolve(fake)
  await sleep(5)
  assert.equal(service.stats().studio.active,0)
  assert.equal(await service.project(sample),fake)
  assert.equal(service.stats().studio.inputBytes,0)
  assert.equal(service.stats().studio.cacheHits,0)
})

test('hard deadline and abrupt thread exit release slots, then the same request succeeds on a new worker',async()=>{
  const slow=createCompileService({...worker,SWAN_COMPILE_TIMEOUT_MS:'5'})
  await assert.rejects(slow.project(sample),{status:503,reason:'timeout'})
  await slow.restart()
  assert.equal(slow.stats().studio.active,0)
  const service=createCompileService({...worker,SWAN_COMPILE_STUDIO_LIMIT:'1'})
  const lost=assert.rejects(service.project(sample),{status:503,retryAfter:1,reason:'unavailable'})
  await service.restart()
  await lost
  assert.equal(service.stats().workerLosses,1)
  assert.equal(service.stats().studio.unavailable,1)
  assert.ok((await service.project(sample)).kit.code)
  assert.equal(service.stats().studio.started,2)
  await service.restart()
})

test('worker requests only needed aliases and creator modules, invalidates stale dependencies and retries failures',async()=>{
  const service=createCompileService(worker)
  const key='21st-'+createHash('sha256').update(JSON.stringify(['efferd','modal'])).digest('hex').slice(0,20)
  const dep={author:'efferd',sourceId:'modal',files:[{
    path:'modal.tsx',content:'export function Modal(){return <div>CreatorSample</div>}',
  }]}
  const aliases=registry(id=>id===key?dep:undefined)
  aliases.set('@/components/ui/unused',()=>{throw Error('not transferable')})
  const item={author:'efferd',sourceId:'example',title:'Example',category:'buttons',files:[{
    path:'example.tsx',content:'import { Modal } from "@/components/ui/modal";import { Label } from "@/components/ui/label";export default function Demo(){return <><Label/><Modal/></>}',
  }]}
  const run=previewCache(aliases,1,service)
  assert.equal(await run(item),null)
  aliases.set('@/components/ui/label','export function Label(){return <p>FirstLabel</p>}')
  const first=run(item)
  assert.equal(first,run(item))
  assert.match((await first).code,/CreatorSample/)
  assert.match((await run(item)).code,/FirstLabel/)
  aliases.set('@/components/ui/label','export function Label(){return <p>SecondLabel</p>}')
  assert.match((await run(item)).code,/SecondLabel/)
  dep.author='someone-else'
  assert.equal(await run(item),null)
  assert.equal(service.stats().snapshot.started,4)
  assert.equal(service.stats().snapshot.cacheHits,1)
  await service.restart()
})

test('snapshot queue is bounded across registries and failures keep the existing null fallback',async()=>{
  const gate=Promise.withResolvers()
  const service=createCompileService({SWAN_COMPILE_SNAPSHOT_LIMIT:'1',SWAN_COMPILE_SNAPSHOT_QUEUE:'1'},async()=>gate.promise)
  const a=previewCache(new Map(),1,service),b=previewCache(new Map(),1,service)
  const first=a(sample),second=b(sample)
  assert.equal(await b(project('busy')),null)
  assert.equal(a(sample),first)
  gate.resolve({code:'ok',styles:''})
  assert.equal((await first).code,'ok')
  assert.equal((await second).code,'ok')
  assert.equal(service.stats().snapshot.rejected,1)
  assert.equal((await b(project('busy'))).code,'ok')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { openGeneration } from '../src/generation.mjs'
import { copyStore, openOperations } from '../src/operations.mjs'
import { readProject, writeProject } from '../../liquid-glass/src/site/space/lab-project.ts'

const check = (ok,message,status=400) => {
  if (!ok) throw Object.assign(Error(message),{status})
}
const creator = {id:'sw-'+'a'.repeat(20), title:'Authorized', credit:'Creator', published:17,
  kind:'component', format:'code', ai:true, price:0, origin:'original', license:'MIT',
  code:'/* sample-token-never-logged */ button { border-radius: 21px; color: #345678 }'}
const draft = {id:'sw-'+'b'.repeat(20), version:2, format:'code',
  code:writeProject({entry:'App.tsx',files:[
    {path:'App.tsx',content:'export default function App(){return <button>Private</button>}'},
    {path:'swan-suggestion.css',content:'button{padding:2px}'},
  ]})}
const user = {id:'tester'}
const input = () => ({action:'start', key:randomUUID(), id:draft.id, version:2,
  source:creator.id, edition:creator.published, goal:'controls',locale:'zh'})

function setup(t, options={}) {
  const db = new DatabaseSync(':memory:')
  db.exec("ATTACH DATABASE ':memory:' AS ops; CREATE TABLE ops.people(id TEXT PRIMARY KEY); INSERT INTO ops.people VALUES('tester')")
  const work = {...draft}, item = {...creator}, hidden = new Set()
  const calls = {reads:[],compile:0,save:0}
  const other = {...creator,id:'sw-'+'c'.repeat(20),title:'Unselected'}
  const publishing = {
    visible:id => !hidden.has(id),
    creations:() => [item,other],
    creation(id) {calls.reads.push(id);return id===item.id ? item : undefined},
  }
  const studio = {
    privateWork(actor,id) {check(actor.id===user.id && id===work.id,'missing',404);return work},
    async compile(actor,data,{validateOnly,signal}) {
      calls.compile++
      assert.equal(actor,user)
      assert.equal(validateOnly,true)
      assert.doesNotMatch(data.code,/sample-token|Unselected/)
      calls.signal = signal
      if (options.compile) return options.compile(signal)
      return {deps:['react']}
    },
    save() {calls.save++;throw Error('Unexpected write')},
  }
  const config = {db,studio,publishing,check,enabled:true,stepMs:0,...options}
  let service = openGeneration(config)
  t.after(()=>{service.close();db.close()})
  const call = (body,params={},actor=user) => service.handle(()=>actor,body,new URLSearchParams(params))
  const status = task => call(null,{task})
  async function finished(task) {
    for (let n=0; n<80; n++) {
      const result = status(task)
      if (!['queued','generating','compiling'].includes(result.phase)) return result
      await wait(5)
    }
    assert.fail('Task did not finish')
  }
  return {db,item,work,hidden,calls,call,status,finished,restart(){service.close();service=openGeneration(config)}}
}

test('source listing and starts deny unavailable, unlicensed, paid, hidden and unknown references', t => {
  const {item,hidden,call,calls} = setup(t)
  const listed = () => call(null,{sources:'1'}).sources.some(row=>row.id===creator.id)
  assert.ok(listed())
  assert.deepEqual(calls.reads,[])
  for (const changes of [{ai:false},{hidden:true},{price:100},{origin:'find'},{license:'reference'},
    {license:'unknown'},{kind:'site'},{format:'link'}]) {
    Object.assign(item,creator,changes)
    assert.ok(!listed())
    assert.throws(()=>call(input()), {status:403})
  }
  Object.assign(item,creator,{hidden:false})
  hidden.add(item.id)
  assert.ok(!listed())
  assert.throws(()=>call(input()), {status:403})
  hidden.add('button')
  for (const source of ['button','../App.tsx','21st-'+'f'.repeat(20),'missing']) {
    assert.throws(()=>call({...input(),source,edition:0}), {status:403})
  }
  assert.equal(call(null).usage.used,0)
  assert.equal(calls.compile,0)
  assert.equal(calls.save,0)
})

test('a revoked grant is checked after queueing and before compile or disclosure', async t => {
  const {item,call,calls,finished} = setup(t)
  const first = call(input())
  item.ai = false
  assert.equal((await finished(first.task)).reason, 'denied')
  assert.equal(calls.compile,0)
  assert.throws(()=>call(input()), {status:403})
  assert.ok(calls.reads.every(id=>id===creator.id))
})

test('new source edition or draft version invalidates an already compiled change', async t => {
  for (const change of ['revoked','edition','code','draft']) {
    const {item,work,call,calls,finished,status} = setup(t)
    const {task} = call(input())
    const ready = await finished(task)
    assert.equal(ready.phase,'ready')
    assert.equal(ready.patch.path,'swan-suggestion-2.css')
    assert.match(ready.patch.added,/21px/)
    assert.match(ready.patch.added,/#345678/)
    assert.equal(readProject(work.code).files.length,2)
    if (change==='revoked') item.ai=false
    if (change==='edition') item.published++
    if (change==='code') item.code+=' changed'
    if (change==='draft') work.version++
    assert.throws(()=>call({action:'confirm',task,proof:ready.proof}),{status:change==='revoked'?403:409})
    assert.equal(status(task).phase,'failed')
    assert.ok(!status(task).patch)
    assert.equal(calls.save,0)
  }
})

test('quota and idempotency persist across service restart without recording code or credentials', async t => {
  const {db,call,finished,restart} = setup(t,{quota:1})
  const request = input()
  const first = call(request)
  assert.deepEqual(call(request),first)
  assert.throws(()=>call({...request,goal:'focus'}), {status:409})
  assert.throws(()=>call(input()), {status:429})
  assert.throws(()=>call({...request,apiKey:'never-logged'}), {status:400})
  assert.throws(()=>call(null,{task:first.task},{id:'stranger'}), {status:404})
  assert.throws(()=>call({action:'cancel',task:first.task},{},{id:'stranger'}), {status:404})
  assert.equal((await finished(first.task)).phase,'ready')
  const rows = db.prepare('SELECT * FROM ops.generation_usage').all()
  assert.equal(rows.length,1)
  assert.ok(!JSON.stringify(rows).includes(request.key))
  assert.doesNotMatch(JSON.stringify(rows),/Private|App.tsx|never-logged|apiKey|sample-token/)
  restart()
  assert.throws(()=>call(request), {status:410})
  assert.equal(call(null).usage.used,1)
  db.exec('DELETE FROM ops.people')
  assert.equal(call(null).usage.used,0)
})

test('cancel and timeout abort in-flight compilation and ignore late completion', async t => {
  for (const cancel of [true,false]) {
    const {promise,resolve} = Promise.withResolvers()
    const {call,finished,calls,status} = setup(t,{timeoutMs:cancel?5000:80,compile:()=>promise})
    const {task} = call(input())
    for (let i=0; i<32 && !calls.signal; i++) await wait(3)
    if (cancel) call({action:'cancel',task})
    const end = await finished(task)
    assert.equal(end.phase,cancel?'cancelled':'failed')
    if (!cancel) assert.equal(end.reason,'timeout')
    assert.ok(calls.signal.aborted)
    resolve({deps:[]})
    await wait(5)
    assert.deepEqual(status(task),end)
    assert.equal(calls.save,0)
  }
})

test('compiler failures do not expose diagnostic text, update a draft or return a proof', async t => {
  const {call,finished,calls} = setup(t,{compile:()=>({issue:{kind:'syntax',file:'App.tsx',line:2,message:'never-logged'}})})
  const {task} = call(input())
  const end = await finished(task)
  assert.equal(end.reason,'compile')
  assert.equal(end.issue.line,2)
  assert.doesNotMatch(JSON.stringify(end),/never-logged|patch|proof/)
  assert.throws(()=>call({action:'confirm',task,proof:'fake'}), {status:409})
  assert.equal(calls.save,0)
})

test('operations backup restores only usage and the account deletion trigger', t => {
  const root = mkdtempSync(join(tmpdir(),'generation-restore-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:3}))
  const live = join(root,'ops.db'), copy = join(root,'copy.db'), restored = join(root,'restored.db')
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE accounts(id TEXT,name TEXT); CREATE TABLE sessions(account TEXT)')
    openOperations({db,file:live,check})
    openGeneration({db,check,enabled:true}).close()
    db.exec("INSERT INTO ops.people(id) VALUES('tester'); INSERT INTO ops.generation_usage VALUES('tester','hash','hash','task',1)")
    assert.equal(db.prepare("SELECT 1 FROM main.sqlite_schema WHERE name LIKE 'generation_%'").get(),undefined)
  } finally {db.close()}
  copyStore(live,copy,false)
  copyStore(copy,restored,true)
  const next = new DatabaseSync(restored)
  try {
    const count = next.prepare('SELECT count(*) AS n FROM generation_usage')
    assert.equal(count.get().n,1)
    next.exec('DELETE FROM people')
    assert.equal(count.get().n,0)
  } finally {next.close()}
})

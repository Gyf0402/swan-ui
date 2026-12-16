import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { openStudio } from '../src/studio.mjs'
import { compileStats } from '../src/compile-service.mjs'
import { frames,policy } from '../src/preview-frame.mjs'

const check=(ok,message,status=400)=>{
  if(!ok)throw Object.assign(Error(message),{status})
}
const actor={id:'author'}
const id='sw-'+'1'.repeat(20)
const source={format:'code',code:'export default function App(){return <b>PrivateSynthetic</b>}'}
function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`
    ATTACH ':memory:' AS ops;
    CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT);
    INSERT INTO accounts VALUES ('author','A'), ('other','B');
    CREATE TABLE ops.people(id TEXT PRIMARY KEY,disabled INTEGER);
    CREATE TABLE ops.hidden(id TEXT PRIMARY KEY);
    CREATE TABLE ops.settings(id INTEGER,revision INTEGER);
    CREATE TABLE ops.audit(actorId TEXT,actor TEXT,action TEXT,target TEXT,detail TEXT,time INTEGER);
  `)
  const studio=openStudio(db,{disabled:()=>false,revision:()=>1},check)
  db.prepare("INSERT INTO ops.works VALUES (?,?,?,'published',1,1,'',?,?,NULL)")
    .run(id,actor.id,'Synthetic','{"format":"code"}',source.code)
  db.prepare("INSERT INTO ops.editions VALUES (?,1,?,?,NULL)").run(id,'{"format":"code"}',
    'export default function App(){return <b>PublicSynthetic</b>}')
  return {db,studio}
}

test('caller validates drafts, caches only compiler data, and keeps passive HTML and isolated frame contracts',async t=>{
  const {studio}=fixture(t)
  const before=compileStats().studio.requests
  await assert.rejects(studio.compile(null,source),{status:401})
  await assert.rejects(studio.compile(actor,{format:'code',code:''}),{status:400})
  await assert.rejects(studio.compile(actor,{format:'html',code:'<script>bad()</script>'}),{status:400})
  const html=await studio.compile(actor,{format:'html',code:'<div>Synthetic</div>'})
  assert.match(html.preview,/default-src 'none'/)
  assert.equal(compileStats().studio.requests,before)
  const first=await studio.compile(actor,source)
  assert.match(first.suffix,/PrivateSynthetic/)
  assert.match(first.prefix,/script-src 'nonce-/)
  assert.match(first.prefix,/connect-src 'none'/)
  const next=await studio.compile(actor,{...source,known:first.runtimeId,validateOnly:true})
  assert.notEqual(next.token,first.token)
  assert.notEqual(next.prefix,first.prefix)
  assert.equal(next.runtimeId,first.runtimeId)
  assert.equal(next.runtime,undefined)
  const previous=compileStats()
  const checked=await studio.compile(actor,source,{validateOnly:true})
  assert.deepEqual(Object.keys(checked),['deps'])
  assert.ok(checked.deps.includes('react'))
  // User-provided validateOnly in the public body had no effect. An internal
  // check must bypass a local artifact but may reuse a worker-built one.
  assert.equal(compileStats().workerTasks,previous.workerTasks+(previous.mode==='local'?1:0))
  const checkedAgain=await studio.compile(actor,source,{validateOnly:true})
  assert.deepEqual(checkedAgain,checked)
  assert.equal(compileStats().workerTasks,previous.workerTasks+(previous.mode==='local'?1:0))
  await assert.rejects(studio.compile(actor,source,{recheck:()=>null}),{status:401})
  await assert.rejects(studio.compile(actor,source,{recheck:()=>({id:'other'})}),{status:409})
  assert.throws(()=>studio.privateWork({id:'other'},id),{status:404})
  assert.doesNotMatch(JSON.stringify(compileStats()),/PrivateSynthetic|author/)
})

test('published preview checks the live edition and access again after compilation, even on a cache hit',async t=>{
  const {db,studio}=fixture(t)
  const work=studio.detail(id)
  const initial=compileStats().studio.requests
  await assert.rejects(studio.publishedPreview({...work,price:1}),{status:404})
  assert.equal(compileStats().studio.requests,initial)
  const result=await studio.publishedPreview(work,latest=>latest)
  assert.match(result.suffix,/PublicSynthetic/)
  assert.doesNotMatch(result.suffix,/PrivateSynthetic/)
  await assert.rejects(studio.publishedPreview(work,current=>({...current,price:1,unlocked:false})),{status:404})
  const hidden=studio.publishedPreview(work,current=>current)
  db.prepare('INSERT INTO ops.hidden VALUES (?)').run(id)
  await assert.rejects(hidden,{status:404})
  db.exec('DELETE FROM ops.hidden')
  const changed=studio.publishedPreview(work,current=>current)
  db.exec('UPDATE ops.editions SET published=2')
  await assert.rejects(changed,{status:404})
})

test('snapshot failures keep the sandboxed browser failure document and never include raw errors',async()=>{
  const render=frames({get:()=>undefined})
  const fallback=await render({sourceId:'demo',category:'buttons',
    files:[{path:'demo.tsx',content:"import 'https://example.invalid/restricted'"}]})
  assert.match(fallback,/window.swanState\(false,"compile"\)/)
  assert.doesNotMatch(fallback,/example\.invalid|Unsupported import/)
  assert.match(policy,/sandbox allow-scripts/)
  assert.doesNotMatch(policy,/allow-same-origin/)
})

import { termsVersion } from '../src/community-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { openLibrary } from '../src/snapshot-store.mjs'
import { createSwanServer } from '../server.mjs'

test('本机目录可热更新、去重及收藏，未附源码记录独立标记，错误导入保留原目录',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'swan-import-'))
  const file = join(dir,'library.db')
  const path = join(dir,'index.jsonl')
  const library = openLibrary(file)
  const server = createSwanServer({database:':memory:',libraryFile:file,site:join(dir,'no-site')})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    const closed = once(server,'close')
    server.close()
    await closed
    library.close()
    await rm(dir,{recursive:true,force:true})
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const api = async route => (await fetch(base+'/api/21st'+route)).json()
  const first = await fetch(base+'/api/21st')
  assert.deepEqual(await first.json(), [])
  const original = first.headers.get('etag')
  assert.ok(original)
  const refresh = () => fetch(base+'/api/21st', { headers: { 'If-None-Match': original } })
  const unchanged = await refresh()
  assert.equal(unchanged.status, 304)
  assert.equal(await unchanged.text(), '')
  const row = {id:1,author:'Studio',title:'Login Form',code:'export default function Login() { return null }',category:'auth'}
  const second = {id:2,author:'Other',title:'Pricing plans',category:'Pricing'}
  await writeFile(path, [row,row,second].map(x=>JSON.stringify(x)).join('\n'))
  const report = await library.import(path,'a')
  assert.equal(report.imported,2)
  assert.equal(report.withCode,1)
  const updated = await refresh()
  assert.equal(updated.status, 200)
  assert.notEqual(updated.headers.get('etag'), original)
  const entries = await updated.json()
  const login = entries.find(item=>item.category==='auth')
  assert.equal(login.count,1)
  assert.equal(entries.find(e=>e.category==='pricing').count,0)
  assert.equal(login.files, undefined)
  assert.equal((await api('/'+login.id)).files[0].content, row.code)
  const frame = base + '/api/21st/' + login.id + '/preview'
  assert.equal((await fetch(frame)).status,403)
  const headers = {'Sec-Fetch-Dest':'iframe'}
  assert.equal((await fetch(frame,{headers:{...headers,Origin:'https://example.org'}})).status,403)
  const rendered = await fetch(frame+'?tile',{headers})
  assert.equal(rendered.status,200)
  assert.match(rendered.headers.get('content-security-policy'),/sandbox allow-scripts;/)
  assert.match(rendered.headers.get('content-security-policy'),/default-src 'none'/)
  assert.equal(rendered.headers.get('cross-origin-resource-policy'),'same-origin')
  assert.match(await rendered.text(),/data-tile/)
  const result = await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'test',password:randomUUID(),consent:termsVersion})})
  const cookie = result.headers.get('set-cookie').split(';')[0]
  const saved = await fetch(base+'/api/state',{method:'PATCH',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({bookmark:login.id,visit:login.id})})
  assert.equal(saved.status,200)
  const {names,state} = await (await fetch(base+'/api/me',{headers:{cookie}})).json()
  assert.equal(names[login.id], row.title)
  assert.deepEqual(state.saved,[login.id])
  await writeFile(path,'')
  await assert.rejects(library.import(path,'b'))
  assert.deepEqual(await api(''),entries)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, blob, inspect, snapshot } from '../scripts/upstream.mjs'

const hash = value => blob(Buffer.from(value))
const empty = { mode:'100644', type:'blob', size:4 }
function entry(name, content) {
  return { ...empty, path:'src/components/liquid-glass/'+name, sha:hash(content) }
}
const watched = ['LICENSE','package.json','pnpm-lock.yaml','src/docs/content.ts','src/docs/demos','src/site/doc-page.tsx']
const tracked = watched.map(path=>({path,sha:hash(path)}))
const first = snapshot(hash('before'), { tree:[...tracked,entry('a.ts','original\n'),entry('remove.ts','old')] })
const next = snapshot(hash('after'), { tree:[
  ...tracked, {path:'src/docs/content.ts',sha:hash('doc')},
  entry('a.ts','revised'),entry('controls/Tab.tsx','new'),
] })
const get = path=>Promise.resolve(Buffer.from(path === 'a.ts' ? 'revised' : 'new'))

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'swan-kit-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const folder = join(root,'src/components/liquid-glass')
  mkdirSync(folder,{recursive:true})
  const path = name=>join(folder,name)
  const lock = join(root,'upstream.json')
  writeFileSync(lock,JSON.stringify(first))
  writeFileSync(path('a.ts'),'original\r\n')
  writeFileSync(path('remove.ts'),'old')
  writeFileSync(path('custom.ts'),'local')
  return {root,path,lock}
}

test('只更新已核对的组件源码，保留自有文件并标出文档变动',async t=>{
  const {root,path,lock}=fixture(t)
  const report=inspect(root,first,next)
  assert.deepEqual(report.conflicts,[])
  assert.deepEqual(report.manual,['src/docs/content.ts'])
  assert.deepEqual(report.changes.map(c=>c.kind),['更新','移除','新增'])
  await apply(root,first,next,get)
  assert.equal(readFileSync(path('a.ts'),'utf8'),'revised')
  assert.equal(readFileSync(path('controls/Tab.tsx'),'utf8'),'new')
  assert.equal(existsSync(path('remove.ts')),false)
  assert.equal(readFileSync(path('custom.ts'),'utf8'),'local')
  assert.deepEqual(JSON.parse(readFileSync(lock)),next)
  assert.deepEqual(inspect(root,next,next).conflicts,[])
})

test('本地有修改时拒绝下载或覆盖，原始清单保持原样',async t=>{
  const {root,path,lock}=fixture(t)
  writeFileSync(path('a.ts'),'mine')
  await assert.rejects(apply(root,first,next,()=>assert.fail('不应下载')),/基线/)
  assert.equal(readFileSync(path('a.ts'),'utf8'),'mine')
  assert.deepEqual(JSON.parse(readFileSync(lock)),first)
})

test('下载内容不匹配时不写任何文件',async t=>{
  const {root,path}=fixture(t)
  await assert.rejects(apply(root,first,next,name=>name==='a.ts'?get(name):Buffer.from('wrong')),/校验/)
  assert.equal(readFileSync(path('a.ts'),'utf8'),'original\r\n')
  assert.equal(readFileSync(path('remove.ts'),'utf8'),'old')
})

test('下载期间被编辑的文件不覆盖，已写入项可回退',async t=>{
  const {root,path,lock}=fixture(t)
  await assert.rejects(apply(root,first,next,async name=>{
    writeFileSync(path('remove.ts'),'concurrent')
    return get(name)
  }),/本地改动/)
  assert.equal(readFileSync(path('a.ts'),'utf8'),'original\r\n')
  assert.equal(readFileSync(path('remove.ts'),'utf8'),'concurrent')
  assert.deepEqual(JSON.parse(readFileSync(lock)),first)
})

test('遇到上游不完整目录、非源码或链接时中止',()=>{
  assert.throws(()=>snapshot(first.revision,{truncated:true,tree:[]}),/完整/)
  assert.throws(()=>snapshot(first.revision,{tree:[...tracked,entry('extra.css','x')]}),/未知/)
  assert.throws(()=>snapshot(first.revision,{tree:[...tracked,{...entry('x.ts','x'),mode:'120000'}]}),/人工核对/)
})

test('许可变化需先人工确认并更新两处许可',async t=>{
  const {root}=fixture(t)
  const target={...next,review:{...next.review,LICENSE:hash('change')}}
  writeFileSync(join(root,'LICENSE'),'before')
  await assert.rejects(apply(root,first,target,get),/授权/)
})

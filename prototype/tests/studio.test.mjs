import { termsVersion } from '../src/community-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { createCanvas } from '@napi-rs/canvas'
import { openOperations } from '../src/operations.mjs'
import { previewDocument, workFields, cleanCover } from '../src/studio-content.mjs'
import { dateRecords, editDesk } from '../src/desk.mjs'
import { createSwanServer } from '../server.mjs'
import { folderPath, projectIssue, readProject, writeProject } from '../../liquid-glass/src/site/space/lab-project.ts'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const sample={
  title:'雪峰试验按钮', category:'buttons', credit:'Snow', kind:'component', format:'html', origin:'original',
  description:'可操作的按钮', tags:'UI,测试,UI', code:'<style>button:hover{color:red}</style><button>Try</button>',
  license:'MIT',rights:true,ai:true,
}
const makeCover=()=>createCanvas(160,100).toDataURL('image/png')

test('投稿预览只生成无脚本、无外链、无表单的隔离文档',()=>{
  const doc=previewDocument('<style>button{border-radius:20px}</style><button>&lt;text&gt;</button>',check)
  assert.match(doc,/default-src 'none'/)
  assert.match(doc,/&lt;text&gt;/)
  assert.match(previewDocument('<style>path{stroke:url( "#line" )}</style><svg><path fill="url(#fill)"/></svg>',check),/url\(#fill\)/)
  for(const code of [
    '<script>window.example=1</script>','<img src="x">','<input type="password">',
    '<svg onload="1"></svg>','<a href="https://example.org">a</a>','<iframe></iframe>',
    '<div style="background:url(https://example.org)"></div>',
    '<svg><rect fill="url(https://example.org/a.svg#fill)"/></svg>',
    '<style>@import "https://example.org";</style><div>hi</div>','<div>'.repeat(50),
  ])assert.throws(()=>previewDocument(code,check))
})

test('站外收录禁止携带转载源码，二创必须提供完整改动说明和原作者',()=>{
  const find={...sample,origin:'find',source:'https://example.org/showcase',author:'原创团队'}
  const result=workFields(find,true,true,check)
  assert.equal(result.code,'')
  assert.equal(result.format,'link')
  assert.equal(result.license,'reference')
  assert.equal(result.ai,false)
  assert.equal(result.tags,'UI, 测试')
  assert.throws(()=>workFields(find,true,false,check))
  for(const source of ['javascript:open()','http://localhost','https://127.0.0.1','https://user@example.org/','https://test.local/']){
    assert.throws(()=>workFields({...find,source},true,true,check))
  }
  assert.throws(()=>workFields({...sample,rights:false},true,true,check))
  assert.throws(()=>workFields({...find,origin:'remix'},true,true,check))
  assert.throws(()=>workFields({...find,author:''},true,true,check))
  assert.equal(workFields({...sample,license:'reference'},true,false,check).ai,false)
  assert.equal(workFields({},false,false,check).format,'html')
})

test('封面需符合大小、尺寸与格式限制。写入前转换成 WebP',async()=>{
  const compressed=await cleanCover(makeCover(),check)
  assert.equal(compressed.toString('ascii',8,12),'WEBP')
  for (const invalid of ['data:image/svg+xml;base64,AAA','data:image/png;base64,AA',createCanvas(961,140).toDataURL('image/png')])
    await assert.rejects(cleanCover(invalid,check))
})

test('迁移保留未知日期和原顺序，收进多个收藏夹后取消收藏不再残留',()=>{
  const prev={saved:['button','card'],recent:['card','slider']}
  const dated=dateRecords(prev,{...prev,recent:['button',...prev.recent]},{visit:'button'},300)
  assert.deepEqual(dated._desk.savedAt,{})
  assert.deepEqual(dated._desk.recentAt,{button:300})
  let state=dated
  for(const name of ['一','二'])state=editDesk(state,{action:'newFolder',name,id:'card'},{valid:()=>true},check)
  assert.equal(state._desk.folders.length,2)
  assert.throws(()=>editDesk(state,{action:'newFolder',name:' 一 '},{},check))
  const result=editDesk(state,{action:'unsave',id:'card'},{},check)
  assert.deepEqual(result.saved,['button'])
  assert.ok(result._desk.folders.every(f=>!f.items.length))
  assert.deepEqual(result.recent,['button','card','slider'])
})

async function fixture(t,staticSite=false){
  const dir=await mkdtemp(join(tmpdir(),'swan-creation-test-'))
  if(staticSite) {
    const site=join(dir,'site')
    await mkdir(site)
    const frame='<html><head><title>社区</title><meta name="description" content="社区"/><meta property="og:url" content="https://example.org/community"/><link rel="canonical" href="https://example.org/community"/><link rel="alternate" hrefLang="en" href="https://example.org/en/community"/></head></html>'
    for(const page of ['index','community','404'])await writeFile(join(site,page+'.html'),frame)
    await writeFile(join(site,'sitemap.xml'),'<urlset></urlset>')
  }
  const database=join(dir,'accounts.db'),opsFile=join(dir,'operations.db')
  let server,base
  async function stop(){
    if(server?.listening){
      const closed=once(server,'close')
      server.close()
      await closed
    }
  }
  async function start(){
    await stop()
    server=createSwanServer({database,opsFile,site:join(dir,'site'),dist:join(dir,'build'),libraryFile:':memory:',motionFile:':memory:',publicOrigin:''})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port
  }
  await start()
  t.after(async()=>{await stop();await rm(dir,{recursive:true,force:true,maxRetries:3})})
  function client(){
    let cookie='',id=''
    const request=async(url,data,status=200,headers={})=>{
      const method=data===undefined?'GET':url.startsWith('/api/admin/')||['/api/desk','/api/state'].includes(url)?'PATCH':'POST'
      const r=await fetch(base+url,{method,headers:{cookie,origin:base,'content-type':'application/json','x-swan-account':id,...headers},body:JSON.stringify(data)})
      if (r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
      const json=r.headers.get('content-type')?.startsWith('application/json')
      const output=json?await r.json():{bytes:Buffer.from(await r.arrayBuffer()),headers:r.headers}
      assert.equal(r.status,status,method+' '+url+' '+(output.error||''))
      if (output.user?.id)id=output.user.id
      return output
    }
    return request
  }
  async function signup(name){
    const session=client()
    const auth={name,password:randomUUID(),consent:termsVersion}
    const {user}=await session('/api/register',auth)
    return Object.assign(session,{id:user.id,auth})
  }
  const owner=await signup('测试运营员')
  const db=new DatabaseSync(database)
  try{openOperations({db,file:opsFile}).bootstrap(owner.id)}finally{db.close()}
  await owner('/api/login',owner.auth)
  const creator=await signup('隐藏账号名称')
  return {creator,owner,guest:client(),signup,restart:start}
}

const sourceBundle=()=>({
  entry:'App.tsx',files:[
    {path:'App.tsx',content:"import { useState } from 'react'\nimport './style.css'\nimport { value } from './src/start'\nexport default function App(){const [n, set]=useState<number>(value);return <button onClick={()=>set(n+1)}>{n}</button>}"},
    {path:'style.css',content:'button {color:blue}\r\n'},
    {path:'src/start.ts',content:"import data from '../seed.json'\nexport const value:number = data.value"},
    {path:'seed.json',content:'{"value":28}'},
  ],
})

test('作者作品分析只汇总公开作品的匿名数据，尊重停用与隐私设置',async t=>{
  const {creator,owner,guest,signup}=await fixture(t)
  const fan=await signup('按日统计')
  const draft=await creator('/api/studio',{action:'save',work:sample})
  const item=draft.id,link='/api/insights?item='+item
  const event=(event,headers)=>guest('/api/work-event',{item,event},204,headers)
  const read=()=>creator(link+'&days=7')
  await event('view')
  await creator(link,undefined,404)
  const sent=await creator('/api/studio',{action:'submit',id:item,version:1,work:sample})
  await owner('/api/admin/review',{action:'approve',id:item,version:sent.version})
  await guest(link,undefined,401)
  await owner(link,undefined,404)
  await fan(link,undefined,404)
  await creator(link+'&days=91',undefined,400)
  for(const invalid of [null,[],{}, {item,event:'click'}, {item:'unknown',event:'view'}])
    await guest('/api/work-event',invalid,400)
  await guest('/api/work-event',{item:'sw-00000000000000000000',event:'view'},204)
  await guest('/api/work-event',{item,event:'view',query:'test'},400)
  await guest('/api/work-event',{item,event:'view'},403,{origin:'https://example.org'})
  await event('view',{dnt:'1'})
  await event('copy',{'sec-gpc':'1'})
  const empty=await read()
  assert.equal(empty.series.length,7)
  assert.equal(empty.earnings,null)
  assert.ok(empty.series.every(row=>row.views===null&&row.copies===null))
  await event('view')
  assert.equal((await read()).series.at(-1).copies,0)
  await event('view')
  await event('copy')
  await creator('/api/desk',{action:'save',id:item})
  await fan('/api/desk',{action:'save',id:item})
  const remix=await fan('/api/studio',{action:'submit',work:{...sample,credit:'彩虹',title:'新色',origin:'remix',
    source:'/community?item='+item,author:sample.credit,changes:'颜色'}})
  assert.equal((await read()).remixes.length,0)
  await owner('/api/admin/review',{action:'approve',id:remix.id,version:remix.version})
  const stats=await read()
  const {day,...today}=stats.series.at(-1)
  assert.match(day,/^\d{4}-\d\d-\d\d$/)
  assert.deepEqual(today,{views:2,copies:1,saved:1,earned:null,remixes:1})
  assert.equal(stats.saved,1)
  assert.equal(stats.remixes[0].id,remix.id)
  assert.equal((await fan('/api/insights?item='+remix.id)).parent.id,item)
  assert.ok(!JSON.stringify(stats).includes(fan.id))
  assert.ok(!JSON.stringify(stats).includes(sample.code))
  await owner('/api/admin/settings',{registration:true,analytics:false,announcement:''})
  await event('view')
  const paused=await read()
  assert.equal(paused.enabled,false)
  assert.equal(paused.series.at(-1).views,2)
  await owner('/api/admin/users',{id:fan.id,disabled:true})
  assert.equal((await read()).saved,0)
  assert.equal((await read()).remixes.length,0)
  await owner('/api/admin/resources',{ids:[item],published:false})
  await creator(link,undefined,404)
  await event('view')
})

test('仅参考或禁止复用的作品不会记录源码复制，累计与单日均不伪造为零',async t=>{
  const {creator,owner,guest}=await fixture(t)
  const work=await creator('/api/studio',{action:'submit',work:{...sample,title:'仅参考组件',license:'reference'}})
  await owner('/api/admin/review',{action:'approve',id:work.id,version:work.version})
  await guest('/api/work-event',{item:work.id,event:'view'},204)
  await guest('/api/work-event',{item:work.id,event:'copy'},204)
  const stats=await creator('/api/insights?item='+work.id+'&days=7')
  assert.equal(stats.copyAvailable,false)
  assert.equal(stats.series.at(-1).views,1)
  assert.equal(stats.series.at(-1).copies,null)
  assert.ok(stats.series.slice(0,-1).every(point=>point.views===null&&point.copies===null))
})

test('连续保存保持同一作品，历史和预览封面状态对作者可见，旧版本不能覆盖本次编辑',async t=>{
  const {creator,owner,guest}=await fixture(t)
  const first=await creator('/api/studio',{action:'save',work:sample,cover:makeCover(),coverStatus:'preview'})
  assert.equal(first.version,1)
  assert.equal(first.picture,true)
  const read=()=>creator('/api/studio?item='+first.id)
  assert.equal((await read()).updated,first.updated)
  assert.equal((await read()).coverStatus,'preview')
  const list={action:'history',id:first.id}
  const save={action:'save',version:1,id:first.id}
  await guest('/api/studio',list,401)
  await owner('/api/studio',list,404)
  const second=await creator('/api/studio',{...save,work:{...sample,code:'<button>New</button>'}})
  assert.equal(second.id,first.id)
  assert.equal(second.version,2)
  assert.equal((await read()).coverStatus,'stale')
  await creator('/api/studio',{...save,work:sample},409)
  const result=await creator('/api/studio',list)
  assert.deepEqual(result.items,[{version:1,updated:first.updated,format:sample.format}])
  await owner('/api/studio',{...list,revision:1},404)
  assert.equal((await creator('/api/studio',{...list,revision:1})).code,sample.code)
  await creator('/api/studio',{...save,version:2,work:sample})
  assert.equal((await read()).coverStatus,'preview')
  await creator('/api/studio',{...save,version:3,work:sample,cover:makeCover()})
  assert.equal((await read()).coverStatus,undefined)
  for(let i=4;i<15;i++)await creator('/api/studio',{...save,version:i,work:{...sample,code:'<p>'+i+'</p>'}})
  assert.deepEqual((await creator('/api/studio',list)).items.map(x=>x.version),[14,13,12,11,10,9,8,7,6,5])
  await creator('/api/studio',{...list,revision:1},404)
  await creator('/api/studio',{...save,action:'delete',version:15})
  await creator('/api/studio',list,404)
})
test('导入文件夹保留 Clock 等组件及相对路径，过滤依赖、锁文件和工程配置',()=>{
  for(const file of ['App.tsx','src/Clock.tsx','src/CodeBlock.jsx','src/Unlock.ts','src/block.css','src/clock.json']){
    assert.equal(folderPath('作品/'+file),file)
  }
  for(const file of ['node_modules/react/index.js','dist/app.js','package-lock.json','src/npm-shrinkwrap.json',
    'pnpm-lock.yaml','yarn.lock','tsconfig.app.json','src/jsconfig.json','vite.config.ts','src/Clock.test.tsx','src/credentials.json']){
    assert.equal(folderPath('作品/'+file),'',file)
  }
})
test('创作项目按入口、格式、路径和字符数校验，旧单文件源码兼容',()=>{
  const project=sourceBundle()
  const code=writeProject(project)
  assert.deepEqual(readProject(code),project)
  assert.equal(workFields({...sample,format:'code',code},true,true,check).code,code)
  assert.equal(readProject(sample.code),null)
  assert.equal(projectIssue({...project,entry:'style.css'}),'entry')
  assert.equal(projectIssue({...project,files:[...project.files,{path:'app.tsx',content:''}]}),'duplicate')
  for(const path of ['node_modules/pkg.js','./x.ts','C:/tmp/app.js','../foo.css','.env.js','package.json','src/z.png','x/../../A.jsx']){
    const invalid={...project,files:[...project.files,{path,content:'x'}]}
    assert.equal(readProject(writeProject(invalid)),null)
    assert.throws(()=>workFields({...sample,format:'code',code:writeProject(invalid)},false,false,check))
  }
  const entry='演示/App.tsx'
  assert.equal(projectIssue({entry,files:[{path:entry,content:'a'.repeat(96000)}]}),null)
  assert.equal(projectIssue({entry,files:[{path:entry,content:'a'.repeat(96001)}]}),'tooBig')
  assert.equal(projectIssue({entry,files:[{path:entry,content:'a\x00'}]}),'binary')
  assert.equal(projectIssue({entry,files:Array.from({length:13},(_,n)=>({path:n+'.js',content:''}))}),'count')
})
test('交互预览只转换虚拟工程，识别本地文件、复用运行库、返回源文件位置',async t=>{
  const {creator,guest}=await fixture(t)
  const url='/api/studio/preview'
  const code=writeProject(sourceBundle())
  const run=(text,known)=>creator(url,{format:'code',code:text,known})
  await guest(url,{format:'code',code},401)
  const result=await run(code)
  assert.equal(result.issue,undefined)
  assert.match(result.prefix,/connect-src 'none'/)
  assert.match(result.prefix,/script-src 'nonce-/)
  assert.match(result.suffix,/src\/start\.ts/)
  assert.ok(result.runtime.length>10000)
  const guarded=await run(writeProject({entry:'App.tsx',files:[{
    path:'App.tsx',content:"export default function App(){queueMicrotask(function again(){again()});return <b>ok</b>}",
  }]}))
  assert.equal(guarded.issue,undefined)
  assert.match(guarded.suffix,/function again\(\) \{__swanGuard\(\);/)
  assert.match(guarded.suffix,/queueMicrotask/)
  assert.match(guarded.suffix,/Studio execution budget reached/)
  const shadow=await run("export default function App(__swanGuard){while(true){}return <b>no</b>}")
  assert.equal(shadow.issue.kind,'unsafe')
  const next=await run(code,result.runtimeId)
  assert.notEqual(result.token,next.token)
  assert.equal(next.runtime,undefined)
  assert.equal(result.runtimeId,next.runtimeId)
  const html=await run(writeProject({entry:'index.html',files:[
    {path:'index.html',content:'<button id="n">28</button><script src="./click.js"></script>'},
    {path:'click.js',content:"document.getElementById('n').addEventListener('click',()=>{})"},
  ]}))
  assert.match(html.prefix,/<button id="n">28/)
  assert.match(html.suffix,/click\.js/)
  assert.equal((await run('throw Error("Only the browser runs this file")')).issue,undefined)
  const state=await run("import {useState} from 'react'\nexport default function App(){ const [open,setOpen]=useState(false);return <button onClick={()=>setOpen(!open)}>{String(open)}</button> }")
  assert.equal(state.issue,undefined)
  const syntax=await run('export default function App(){\n return <span>Oops</button>\n}')
  assert.equal(syntax.issue.file,'App.tsx')
  assert.equal(syntax.issue.kind,'syntax')
  assert.equal(syntax.issue.line,2)
  for(const text of ["import x from 'node:fs'\nconsole.log(x)","import x from 'https://example.org/a.js'\nconsole.log(x)",
    "import('./unknown')","fetch('/api/studio')",'<div><img src="https://example.org/a.png"></div>']){
    assert.ok((await run(text)).issue,text)
  }
  assert.deepEqual(await guest('/api/community'),[])
})
test('多文件作品从私稿到审核、二创和撤下，只有公开且已获权的详情可请求预览',async t=>{
  const {creator,guest,owner,signup}=await fixture(t)
  const code=writeProject(sourceBundle())
  const work={...sample,format:'code',code}
  const draft=await creator('/api/studio',{action:'save',work,cover:makeCover()})
  const url='/api/community?item='+draft.id
  const preview=url+'&preview=1'
  await guest(preview,undefined,404)
  const saved=await creator('/api/studio?item='+draft.id)
  assert.deepEqual(readProject(saved.code),sourceBundle())
  const sent=await creator('/api/studio',{action:'submit',work,id:draft.id,version:saved.version})
  await guest(preview,undefined,404)
  await owner('/api/admin/review',{...sent,action:'approve'})
  assert.deepEqual(readProject((await guest(url)).code),sourceBundle())
  assert.equal((await guest('/api/community'))[0].code,undefined)
  assert.match((await guest(preview)).suffix,/App\.tsx/)
  const second=await signup('二创用户')
  const remix={...work,origin:'remix',credit:'Nova',author:work.credit,source:'/community?item='+draft.id,changes:'更换按钮色调'}
  const dupe=await second('/api/studio',{action:'save',work:remix})
  assert.equal((await second('/api/studio?item='+dupe.id)).source,remix.source)
  await owner('/api/admin/resources',{ids:[sent.id],published:false})
  await guest(preview,undefined,404)
})

test('分享链接只显示已公开的署名和封面。标题安全转义，撤下后取消收录',async t=>{
  const {creator,owner,guest}=await fixture(t,true)
  const work={...sample,title:'砂岩 "A" <B>',description:'日落 & 夜色 </title>'}
  const sent=await creator('/api/studio',{action:'submit',work,cover:makeCover()})
  const url='/community?item='+sent.id
  const links=async()=> (await guest('/sitemap.xml')).bytes.toString()
  assert.ok(!(await links()).includes(sent.id))
  await guest(url,undefined,404)
  await owner('/api/admin/review',{...sent,action:'approve'})
  const live=(await guest(url)).bytes.toString()
  assert.match(live,/砂岩 &quot;A&quot; &lt;B&gt; · Snow · 天鹅 UI/)
  assert.match(live,/日落 &amp; 夜色 &lt;\/title&gt;/)
  assert.ok(live.includes('community?item='+sent.id))
  assert.ok(live.includes('/api/showcase/'+sent.id+'/cover?v='))
  assert.ok(!live.includes(creator.auth.name)&&!live.includes(sample.code))
  assert.equal((await links()).split(sent.id).length-1,5)
  await owner('/api/admin/resources',{ids:[sent.id],published:false})
  await guest(url,undefined,404)
  assert.ok(!(await links()).includes(sent.id))
})

test('收藏夹、时间、暂停、跨账号隔离和重启恢复',async t=>{
  const {creator:user,owner,guest,restart}=await fixture(t)
  await guest('/api/desk',undefined,401)
  assert.equal((await guest('/api/desk?optional=1')).user,null)
  await user('/api/desk',{action:'save',id:'button'},409,{'x-swan-account':owner.id})
  const edit=(action,extra={},status=200)=>user('/api/desk',{action,...extra},status)
  const first=await user('/api/state',{visit:'card',save:'card'})
  assert.equal(first.state._desk,undefined)
  const initial=await edit('newFolder',{id:'card',name:'手感'})
  assert.ok(initial.savedAt.card&&initial.recentAt.card)
  const folder=initial.folders[0].id
  await edit('newFolder',{name:'手感'},409)
  await edit('save',{id:'unknown'},404)
  await edit('save',{id:'switch'})
  await edit('file',{id:'switch',folder,include:true})
  await edit('rename',{name:'控件',folder})
  await edit('pause',{paused:true})
  await user('/api/state',{visit:'card'})
  await user('/api/state',{visit:'button'})
  await restart()
  const next=await user('/api/desk')
  assert.equal(next.paused,true)
  assert.equal(next.folders[0].name,'控件')
  assert.deepEqual(next.folders[0].items,['switch','card'])
  assert.deepEqual(next.recent,['card'])
  assert.equal(next.recentAt.card,initial.recentAt.card)
  assert.deepEqual((await owner('/api/desk')).records,[])
  assert.deepEqual((await edit('deleteFolder',{folder})).saved,['switch','card'])
  await edit('pause',{paused:false})
  await user('/api/state',{visit:'button'})
  assert.deepEqual((await edit('forget',{id:'card'})).recent,['button'])
  const cleared=await edit('clear')
  assert.deepEqual(cleared.recentAt,{})
  assert.deepEqual(cleared.saved,['switch','card'])
})

test('私稿、审核、线上版本和撤下隔离。只收录作者允许 AI 读取的公开版本',async t=>{
  const {creator,owner,guest,restart}=await fixture(t)
  const path='/api/studio', review='/api/admin/review'
  const draft=await creator(path,{action:'save',work:sample,cover:makeCover()})
  const {id}=draft
  const item='/api/community?item='+id,ai='/api/ai/item?id='+id, asset='/api/showcase/'+id+'/'
  await guest(item,undefined,404)
  await guest(asset+'cover',undefined,404)
  await owner(asset+'draft',undefined,404)
  await guest(asset+'draft',undefined,401)
  await owner(path+'?item='+id,undefined,404)
  assert.equal((await creator(asset+'draft')).bytes.toString('ascii',8,12),'WEBP')
  await creator(review,undefined,403)
  await guest(ai,undefined,404)
  const sent=await creator(path,{...draft,action:'submit',work:sample})
  await guest(item,undefined,404)
  assert.equal((await owner(review)).counts.pending,1)
  assert.match((await owner(review+'?item='+id)).preview,/Try/)
  await owner(review,{...sent,action:'approve'},409,{'x-swan-account':creator.id})
  await owner(review,{...sent,action:'reject'},400)
  await owner(review,{...sent,action:'reject',reason:'请补充说明'})
  const rejected=(await creator('/api/desk')).works[0]
  assert.equal(rejected.reason,'请补充说明')
  await creator(path,{...sent,action:'submit',work:sample},409)
  const again=await creator(path,{id,version:rejected.version,action:'submit',work:sample})
  await owner(review,{...again,action:'approve'})
  const publicWork=await guest(item)
  assert.equal(publicWork.title,sample.title)
  assert.equal(publicWork.code,sample.code)
  const index=await guest('/api/community')
  assert.equal(index[0].code,undefined)
  for (const v of [creator.auth.name,creator.id,'请补充说明'])assert.ok(!JSON.stringify(publicWork).includes(v))
  const html=await guest(asset+'preview')
  assert.match(html.headers.get('content-security-policy'),/sandbox/)
  assert.match(html.bytes.toString('utf8'),/Try/)
  assert.equal((await guest(asset+'cover')).bytes.toString('ascii',8,12),'WEBP')
  assert.equal((await guest(ai)).content,sample.code)
  assert.equal((await guest(ai)).untrustedContent,true)
  assert.equal((await guest('/api/ai/search?source=community&q='+encodeURIComponent('雪峰试验'))).items[0].id,id)
  const next={...sample,ai:false,title:'更新版本',code:'<button>Updated</button>'}
  const newer=await creator(path,{id,version:again.version+1,action:'save',work:next,cover:null})
  await restart()
  assert.equal((await guest(item)).title,sample.title)
  assert.equal((await guest(ai)).content,sample.code)
  const submit=await creator(path,{...newer,action:'submit',work:next})
  await owner(review,{...submit,action:'approve'})
  assert.equal((await guest(item)).code,next.code)
  await guest(asset+'cover',undefined,404)
  await guest(ai,undefined,404)
  const off=await creator(path,{id,version:submit.version+1,action:'unpublish'})
  await guest(item,undefined,404)
  await guest(asset+'preview',undefined,404)
  await creator(path,{...off,action:'delete'})
  assert.deepEqual((await creator('/api/desk')).works,[])
})

test('公开热榜按有效独立收藏计数，排除作者、停用用户、历史和下架资源',async t=>{
  const {creator,owner,guest,signup}=await fixture(t)
  const sent=await creator('/api/studio',{action:'submit',work:sample})
  const {id}=sent
  await owner('/api/admin/review',{...sent,action:'approve'})
  const users=[owner,await signup('读者甲'),await signup('读者乙')]
  const chart=async(days='7',kind='component')=>(await guest('/api/charts?days='+days+'&kind='+kind)).items
  await creator('/api/state',{save:id})
  await users[0]('/api/state',{save:id})
  await users[1]('/api/state',{save:id})
  await users[1]('/api/state',{save:id})
  await users[2]('/api/state',{visit:id})
  assert.deepEqual(await chart(),[])
  await users[2]('/api/state',{save:id})
  assert.equal((await chart())[0].saves,3)
  assert.equal((await chart('30'))[0].id,id)
  assert.deepEqual(await chart('all','site'),[])
  assert.deepEqual(await guest('/api/popular'),[id])
  await owner('/api/admin/users',{id:users[1].id,disabled:true})
  assert.deepEqual(await chart(),[])
  await owner('/api/admin/users',{id:users[1].id,disabled:false})
  assert.equal((await chart('all'))[0].saves,3)
  await owner('/api/admin/resources',{ids:[id],published:false})
  assert.deepEqual(await guest('/api/community'),[])
  assert.deepEqual(await chart(),[])
  assert.deepEqual((await creator('/api/desk')).records,[])
  await owner('/api/admin/resources',{ids:[id],published:true})
  await users[2]('/api/desk',{action:'unsave',id})
  assert.deepEqual(await chart(),[])
  await owner('/api/admin/users',{id:creator.id,disabled:true})
  assert.deepEqual(await guest('/api/community'),[])
  await guest('/api/ai/item?id='+id,undefined,404)
  await guest('/api/charts?days=31',undefined,400)
})

test('二创沿用原作署名授权，运营不能自审，举报处理后保持下架状态',async t=>{
  const {creator,owner,guest,signup}=await fixture(t)
  const parent=await creator('/api/studio',{action:'submit',work:sample})
  const review='/api/admin/review'
  await owner(review,{...parent,action:'approve'})
  const other=await signup('二创测试员')
  const remix={...sample,origin:'remix',credit:'Remixer',source:'/community?item='+parent.id,changes:'改写样式与颜色',author:sample.credit}
  await other('/api/studio',{action:'submit',work:{...remix,author:'冒名'}},400)
  await other('/api/studio',{action:'submit',work:{...remix,license:'CC0'}},400)
  const sent=await other('/api/studio',{action:'submit',work:remix})
  const related='/api/community?related='
  assert.deepEqual(await guest(related+parent.id),{parent:null,remixes:[]})
  await guest(related+sent.id,undefined,404)
  await owner('/api/admin/users',{id:other.id,role:'editor'})
  await other('/api/login',other.auth)
  await other(review,{...sent,action:'approve'},403)
  await owner(review,{...sent,action:'approve'})
  const derivatives=await guest(related+parent.id)
  assert.deepEqual(derivatives.remixes.map(work=>work.id),[sent.id])
  assert.equal(derivatives.remixes[0].code,undefined)
  assert.equal((await guest(related+sent.id)).parent.id,parent.id)
  const report={action:'report',id:sent.id,note:'请复查署名',reason:'copyright'}
  assert.equal((await creator('/api/studio',report)).created,true)
  assert.equal((await creator('/api/studio',report)).created,false)
  const pending=await owner(review+'?status=reports')
  assert.equal(pending.counts.reports,1)
  const {ticket}=pending.items[0]
  await owner(review,{ticket,action:'hide'},400)
  await owner(review,{ticket,action:'hide',reason:'需修正来源'})
  assert.deepEqual((await guest(related+parent.id)).remixes,[])
  await guest(related+sent.id,undefined,404)
  assert.equal((await owner(review+'?status=reports')).counts.reports,0)
  await guest('/api/community?item='+sent.id,undefined,404)
  const row=(await other('/api/desk')).works[0]
  assert.equal(row.hidden,true)
  const fix=await other('/api/studio',{action:'submit',id:sent.id,version:row.version,work:remix})
  assert.equal((await owner(review,{...fix,action:'approve'})).hidden,true)
  await guest('/api/community?item='+sent.id,undefined,404)
  await owner('/api/admin/resources',{ids:[sent.id],published:true})
  assert.equal((await guest('/api/community?item='+sent.id)).author,sample.credit)
})

test('专题分享卡 · 只允许当前展示期，清单、海报与分享信息随下架同步失效',async t=>{
  const {owner,guest}=await fixture(t,true)
  const ids=(await guest('/api/discover')).items.slice(0,3).map(w=>w.id)
  const admin='/api/admin/features'
  const draft={action:'draft',title:'分享 "光" <A>',summary:'排版 & 层次 </title>',tone:'iris',
    starts:Date.now()-100,ends:Date.now()+3600000,items:ids}
  const {id}=await owner(admin,draft)
  const link='/community?tab=picks&feature='+id
  const url='/api/features/'+id+'/zh.jpg'
  const page=async()=> (await guest(link)).bytes.toString()
  const site=async()=> (await guest('/sitemap.xml')).bytes.toString()
  assert.ok(!(await page()).includes('排版'))
  await guest(url,undefined,404)
  await owner(admin,{...draft,action:'schedule',id,revision:1})
  const head=await page()
  assert.match(head,/分享 &quot;光&quot; &lt;A&gt; · 天鹅 UI/)
  assert.match(head,/排版 &amp; 层次 &lt;\/title&gt;/)
  assert.ok(head.includes(url+'?v=2-3'))
  assert.ok(head.includes('picks&amp;feature='+id))
  assert.equal((await site()).split(id).length-1,5)
  const image=(await guest(url)).bytes
  assert.equal(image.readUInt16BE(0),0xffd8)
  assert.deepEqual((await guest(url)).bytes,image)
  await owner('/api/admin/resources',{ids:[ids[1]],published:false})
  await guest(url,undefined,404)
  assert.ok(!(await site()).includes(id))
  assert.ok(!(await page()).includes('排版'))
})

test('分享作者与公开作品集时不暴露登录名，作者被停用后不保留预览',async t=>{
  const {owner,creator,guest}=await fixture(t,true)
  await creator('/api/network',{action:'profile',nickname:'晴天 & 蓝',bio:'设计 <工作室>',theme:'iris'})
  const row=await creator('/api/studio',{action:'submit',work:sample,cover:makeCover()})
  await owner('/api/admin/review',{...row,action:'approve'})
  await creator('/api/network',{action:'album',title:'设计 "A"',items:[row.id]})
  const handle=(await creator('/api/desk')).access.handle
  const album=(await guest('/api/creator?id='+handle)).albums[0]
  const head=async(suffix='')=>(await guest('/community?author='+handle+suffix)).bytes.toString()
  assert.match(await head(),/晴天 &amp; 蓝 · 天鹅 UI/)
  assert.match(await head(),/设计 &lt;工作室&gt;/)
  const card=await head('&album='+album.id)
  assert.ok(card.includes('设计 &quot;A&quot; · 晴天 &amp; 蓝'))
  assert.ok(!card.includes(creator.auth.name))
  await owner('/api/admin/users',{id:creator.id,disabled:true})
  assert.ok(!(await head()).includes('晴天'))
})

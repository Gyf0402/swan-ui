import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {createSwanServer} from '../server.mjs'
import {openLibrary} from '../src/snapshot-store.mjs'
import {registryStyles} from '../src/preview-styles.mjs'
import {requiredInputs} from '../src/preview-inputs.mjs'
import {tileHash,tileRoot} from '../src/gallery-tiles.mjs'
import {canGzip} from '../src/compression.mjs'
import {buildRelatedIndex} from '../src/recommendations.mjs'
import {buildGrid,unavailableSources} from '../../liquid-glass/src/site/collection/grid.ts'
import {DatabaseSync} from 'node:sqlite'
import {createCanvas} from '@napi-rs/canvas'

const sample=(n,props={})=>({id:'button-'+n,title:'Button '+n,category:'buttons',author:'Writer '+n,
  code:'export default function Action(){return <button>Continue</button>}',...props})
async function trial(t,count=53) {
  const dir=await mkdtemp(join(tmpdir(),'swan-slice-'))
  const libraryFile=join(dir,'library.db'),data=join(dir,'source.jsonl')
  const library=openLibrary(libraryFile)
  async function load(items,stamp){
    await writeFile(data,items.map(r=>JSON.stringify(r)).join('\n'))
    return library.import(data,stamp)
  }
  const rows=Array.from({length:count},(_,n)=>sample(n))
  await load(rows,'v1')
  const index=JSON.parse(library.index())
  const db=new DatabaseSync(libraryFile,{readOnly:true})
  const raw=db.prepare('SELECT payload FROM components WHERE id=?').get(index[0].id).payload
  db.close()
  const folder=tileRoot(libraryFile),tag=tileHash(raw)
  await mkdir(folder,{recursive:true})
  const file=join(folder,index[0].id+'-'+tag+'.webp')
  await writeFile(file,createCanvas(416,260).toBuffer('image/webp'))
  const web=join(dir,'web')
  await mkdir(join(web,'components'),{recursive:true})
  await mkdir(join(web,'en','components'),{recursive:true})
  await writeFile(join(web,'index.html'),'<html lang="zh">home</html>')
  await writeFile(join(web,'404.html'),'<html lang="zh">missing</html>')
  await writeFile(join(web,'en','404.html'),'<html lang="en">missing</html>')
  await writeFile(join(web,'components','21st.html'),'<html lang="zh">component shell</html>')
  await writeFile(join(web,'en','components','21st.html'),'<html lang="en">component shell</html>')
  const app=createSwanServer({database:':memory:',opsFile:':memory:',libraryFile,motionFile:':memory:',dist:web,site:web,publicOrigin:''})
  app.listen(0,'127.0.0.1');await once(app,'listening')
  const url='http://127.0.0.1:'+app.address().port
  const request=(path,headers={})=>fetch(url+path,{headers})
  const json=async path=>{const r=await request(path);assert.equal(r.status,200);return r.json()}
  t.after(async()=>{
    const closing=once(app,'close');app.close();app.closeAllConnections();await closing
    library.close()
    await rm(dir,{recursive:true,force:true,maxRetries:3})
  })
  return {request,json,load,rows,index,library,tag,file}
}

test('空来源依据完整目录判断，未知库存和关键词零命中不移除来源',()=>{
  assert.deepEqual(unavailableSources({}),[])
  assert.deepEqual(unavailableSources({totals:{'21st':0,all:0}}),['21st'])
  assert.deepEqual(unavailableSources({archiveSize:0,works:[{kind:'inspiration'}]}),['creator','21st'])
  assert.deepEqual(unavailableSources({archiveSize:1,works:[{kind:'component'}],builtins:[{kind:'glass'}]}),['community'])
  assert.deepEqual(unavailableSources({archiveSize:1,works:[{kind:'component'}]}),[])
})

test('浏览无匹配的分类时仍保留有内容的来源，空投稿来源可移除',async t=>{
  const {json}=await trial(t,2)
  const page=await json('/api/gallery?group=21st&category=ai&preview=1&page=2')
  assert.equal(page.total,0)
  assert.equal(page.sources['21st'],2)
  assert.deepEqual(unavailableSources({totals:page.sources}),['creator'])
})

test('浏览 53 个组件只下发当前页，分页、分类、来源、压缩和本地搜索顺序保持一致',async t=>{
  const {request,json,index}=await trial(t)
  const first=await request('/api/gallery?group=21st')
  assert.equal(first.headers.get('content-encoding'),'gzip')
  const slice=await first.json()
  assert.equal(slice.items.length,24)
  assert.equal(slice.sources['21st'],53)
  assert.equal(slice.total,53)
  assert.ok(slice.sources.all>53)
  assert.ok(!JSON.stringify(slice).includes('Continue'))
  const second=await json('/api/gallery?group=21st&page=2')
  const third=await json('/api/gallery?group=21st&page=999')
  assert.equal(third.page,3)
  assert.equal(third.items.length,5)
  assert.deepEqual([...slice.items,...second.items,...third.items].map(x=>x.id),index.map(x=>x.id))
  const ids=buildGrid(index.map(info=>({kind:'snapshot',id:info.id,info})),'21st',undefined,'featured',[],[],false).filtered.map(x=>x.id)
  assert.deepEqual(ids,index.map(r=>r.id))
  const category=Object.keys(slice.counts)[0]
  const scoped=await json('/api/gallery?group=21st&category='+category)
  assert.equal(scoped.total,slice.counts[category])
  assert.ok(scoped.items.every(r=>r.snapshot.category===category))
  for(const key of ['page=0','page=1.5','page=99999999999999999999','group=bad','category=constructor','sort=unknown'])
    assert.equal((await request('/api/gallery?'+key)).status,400)
  const raw=await request('/api/21st',{'accept-encoding':'gzip;q=0'})
  assert.equal(raw.headers.get('content-encoding'),null)
  const zipped=await request('/api/21st',{'accept-encoding':'gzip'})
  assert.equal(zipped.headers.get('content-encoding'),'gzip')
  assert.equal(zipped.headers.get('vary'),'Accept-Encoding')
  assert.ok(Number(zipped.headers.get('content-length'))<Number(raw.headers.get('content-length')))
  assert.deepEqual(await zipped.json(),await raw.json())
  const cached=await request('/api/21st',{'if-none-match':raw.headers.get('etag')})
  assert.equal(cached.status,304)
})

test('缩略图只允许当前源码指纹，源库重导后旧图失效，新增条目可见且旧条目日期保留',async t=>{
  const {json,request,load,index,tag,file,library}=await trial(t,3)
  const id=index[0].id
  const first=await json('/api/gallery?group=21st')
  assert.equal(first.items[0].snapshot.tile,tag)
  assert.equal(first.previews,1)
  const ready=await json('/api/gallery?group=21st&preview=1')
  assert.deepEqual(ready.items.map(v=>v.id),[id])
  assert.equal(ready.sources['21st'],3)
  assert.equal(ready.total,1)
  const validPage=await request('/components/21st?item='+id)
  assert.equal(validPage.status,200)
  const localizedPage=await request('/en/components/21st?item='+id)
  assert.equal(localizedPage.status,200)
  assert.equal((await request('/components/21st?item=not-a-component')).status,404)
  assert.equal((await request('/components/21st?item=')).status,404)
  assert.equal((await request('/en/components/21st?item=21st-00000000000000000000')).status,404)
  const search=await json('/api/21st?grid=1')
  assert.deepEqual(search.filter(it=>it.tile).map(it=>it.id),[id])
  assert.ok(!search.some(it=>it.fingerprint||it.files))
  assert.equal((await json('/api/21st/'+id)).tile,tag)
  assert.deepEqual(await json('/api/21st/tiles?ids='+id),{[id]:tag})
  const cover='/api/21st/'+id+'/tile/'+tag+'.webp'
  const img=await request(cover)
  assert.equal(img.status,200)
  assert.equal(img.headers.get('content-type'),'image/webp')
  assert.match(img.headers.get('cache-control'),/private/)
  assert.deepEqual(Buffer.from(await img.arrayBuffer()),await readFile(file))
  assert.equal((await request(cover,{'if-none-match':img.headers.get('etag')})).status,304)
  assert.equal((await request('/api/21st/tiles?ids='+Array(49).fill(id).join(','))).status,400)
  assert.equal((await request('/api/21st/tiles?ids=bad')).status,400)
  await new Promise(resolve=>setTimeout(resolve,6))
  await load([sample(0,{code:'export default function Button(){ return <strong>New</strong> }'}),sample(19)],'v2')
  const next=await json('/api/gallery?group=21st&sort=latest')
  assert.equal(next.items.length,2)
  assert.equal(next.previews,0)
  assert.equal((await json('/api/gallery?group=21st&preview=1')).total,0)
  assert.equal((await json('/api/21st?grid=1')).some(v=>v.tile),false)
  assert.equal(next.items[0].snapshot.title,'Button 19')
  assert.equal(next.items[1].snapshot.importedAt,index[0].importedAt)
  assert.equal(library.has(index[1].id),false)
  assert.equal((await request(cover)).status,404)
  assert.equal((await request('/api/related?id='+index[1].id)).status,404)
  assert.equal((await request('/api/21st/'+index[1].id)).status,404)
  assert.equal((await request('/components/21st?item='+index[1].id)).status,404)
  assert.equal((await request('/components/21st?item='+id)).status,200)
})

test('媒体推荐先看用途，近期发布不破坏相关性，手动置顶、排除和作者去重可预期',()=>{
  const now=Date.UTC(2026,11,14)
  function row(id,title,days,author='user-'+id){
    const snapshot={author,title,category:'media',tags:[],count:1,importedAt:days==null?undefined:now-days*86400000}
    return {id,title,author,snapshot,kind:'component',source:'21st',category:'图片与媒体'}
  }
  const rows=[row('a','Signal Waveform'),row('b','Sound Waveform',70,'one'),row('c','Waveform Player',3,'one'),
    row('d','图片画廊',1),row('e','音频波形',2),row('f','Microphone',4),row('g','Music waveform demo',8,'one'),
    row('h','Video editor',0),row('i','Waveform card',-2)]
  const matcher=buildRelatedIndex(rows)
  const opts={now,policy:{window:14,strict:false},featured:new Set(['h']),popular:new Map([['d',1000000]])}
  const list=matcher.match('a',opts)
  assert.ok(list.every(r=>!r.signals))
  for(const entry of matcher.match('a',{...opts,explain:true})){
    assert.equal(entry.signals.reduce((sum,v)=>sum+v,0),entry.score)
  }
  assert.ok(list.length>=3)
  assert.ok(list.some(r=>r.target.r.id==='e'))
  assert.ok(!list.some(r=>['d','h','a'].includes(r.target.r.id)))
  assert.ok(list.filter(r=>r.target.by==='one').length<=2)
  const recent=matcher.match('a',{...opts,sort:'new'})
  assert.ok(!recent.some(r=>['a','b','d','h','i'].includes(r.target.r.id)))
  assert.equal(recent[0].target.r.id,'e')
  const excluded=buildRelatedIndex(rows.map(r=>r.id==='e'?{...r,snapshot:{...r.snapshot,issue:'blank'}}:r))
  assert.ok(!excluded.match('a',opts).some(r=>r.target.r.id==='e'))
  assert.ok(excluded.match('a',{...opts,pins:['e']})[0].target.r.id==='e')
  const manual=matcher.match('a',{...opts,pins:['missing','d'],exclude:['e']})
  assert.equal(manual[0].target.r.id,'d')
  assert.ok(!manual.some(r=>r.target.r.id==='e'))
  assert.deepEqual(matcher.match('a',{...opts,policy:{window:0,strict:true},sort:'new'}),[])
})

test('预览主题从静态配置生成动画与配色，不加载脚本、外部样式或数据',()=>{
  const style=registryStyles({files:[{path:'registry-config.json',content:JSON.stringify({
    cssVars:{light:{'--ink':'#002d83'},theme:{'animate-appear':'appear 1s ease'}},
    css:{'@keyframes appear':{'0%, 10%':{opacity:'0'},to:{opacity:1}},'.card':{backgroundColor:'var(--ink)',object:'url(https://example.com/)',overflow:'hidden;} .injected{'}},
    tailwind:{config:{theme:{extend:{colors:{gold:'#ffe973'}}}}},
  })}]})
  for(const s of ['.animate-appear{','@keyframes appear{','opacity:1','--ink:#002d83','background-color:var(--ink)', '.bg-gold{'])assert.ok(style.includes(s))
  assert.doesNotMatch(style,/injected|https:|url\(/)
  assert.equal(registryStyles({files:[{path:'registry-config.json',content:'?'}]}),'')
})
test('没有传默认内容的 TSX 控件只在第二次尝试时补齐可选内容',()=>{
  const item={files:[{path:'components/Chip',content:'export function Chip({children,label="Live"}:{children?:string;label?:string;className?:string}){return <span>{children}</span>}'}]}
  assert.equal(requiredInputs(item).Chip,undefined)
  assert.deepEqual({...requiredInputs(item,true).Chip},{children:'text'})
})

test('预览输入分析不运行代码，保持默认参数，有限展开嵌套属性',()=>{
  const schema=requiredInputs({files:[{path:'demo.tsx',content:[
    'throw new Error("must never run")',
    'type Row={id:number;title:string;imageUrl:string;sub?:string}',
    'interface Props{items:Row[];optional?:string;onChange:(v:string)=>void;active:boolean;dangerouslySetInnerHTML:string}',
    'export default function Demo({items,active=true,onChange}:Props){return null}',
  ].join('\n')}]})
  assert.deepEqual(JSON.parse(JSON.stringify(schema.default)),{items:[{id:'num',title:'text',imageUrl:'text'}],onChange:'fn'})
  assert.deepEqual(requiredInputs({files:[{path:'x.tsx',content:'export (('}]}),{})
  assert.deepEqual(requiredInputs({files:[]}),{})
  assert.equal(canGzip('br, gzip;q=0, *;q=1'),false)
  assert.equal(canGzip('gzip, deflate, br'),true)
  assert.equal(canGzip('gzip;q=0.2'),true)
  assert.equal(canGzip('x-gzipx'),false)
})

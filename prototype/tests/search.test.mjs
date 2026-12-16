import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createCanvas} from '@napi-rs/canvas'
import {collection} from '../../liquid-glass/src/site/collection/catalog.ts'
import {buildGrid} from '../../liquid-glass/src/site/collection/grid.ts'
import {createSearchDocument,createSearchQuery} from '../../liquid-glass/src/site/collection/search.ts'
import {publicSearchPhrase} from '../../liquid-glass/src/site/collection/search-terms.ts'
import {indexCreators,searchCatalog,snapshotDocument} from '../../liquid-glass/src/site/collection/search-catalog.ts'
import {declaredDetails,hasFlag,licenseFlag} from '../../liquid-glass/src/site/collection/search-meta.ts'
import {describePixels,sampleSize,vectorSize,visualScore} from '../../liquid-glass/src/site/collection/search-visual.ts'
import {openLibrary} from '../src/snapshot-store.mjs'
import {tileHash,tileRoot} from '../src/gallery-tiles.mjs'
import {indexDeclaredDetails,indexVisualTiles,visualIndex} from '../src/visual-index.mjs'

test('搜索文档支持多语言别名、拼音、纠错、组合词与自然中文',()=>{
  const exact=createSearchDocument({title:'Login'})
  const login=createSearchDocument({title:['极光玻璃登录','Aurora Glass Login'],keywords:'liquid glass'})
  const card=createSearchDocument({title:'Login Card'})
  const signIn=createSearchDocument({title:'Sign In'})
  const glassButton=createSearchDocument({title:'Button',keywords:'液态玻璃 玻璃按钮 glass'})
  const plainButton=createSearchDocument({title:'Button',keywords:'plain'})
  const pricing=createSearchDocument({title:'Pricing'})
  const pricingCard=createSearchDocument({title:'Pricing Card'})
  for (const phrase of ['登录','登入','登陆','登录框','登录页','login','giriş','ログイン','로그인','denglu','denglukuang']) {
    assert.ok(createSearchQuery(phrase)(login)>0,phrase)
    assert.ok(createSearchQuery(phrase)(exact)>0,phrase)
  }
  assert.ok(createSearchQuery('login')(exact)>createSearchQuery('login')(card))
  assert.ok(createSearchQuery('login')(card)>0)
  assert.ok(createSearchQuery('登录')(signIn)>0)
  assert.ok(createSearchQuery('请帮我找一个好看的登录页面')(signIn)>0)
  const combo=createSearchQuery('玻璃按钮')
  assert.ok(combo(glassButton)>0)
  assert.equal(combo(plainButton),0)
  assert.equal(combo(glassButton),createSearchQuery('玻璃 按钮')(glassButton))
  const typo=createSearchQuery('pricng')
  assert.ok(typo(pricing)>0)
  assert.ok(createSearchQuery('pricing')(pricing)>typo(pricing))
  assert.ok(createSearchQuery('pricing')(pricing)>createSearchQuery('pricing')(pricingCard))
  for (const hostile of ['[a-z]+','.*','(?:)','🔮','a'.repeat(5000),'   ']) {
    const score=createSearchQuery(hostile)
    assert.equal(typeof score(plainButton),'number')
  }
  const untouched=[plainButton,pricing]
  assert.deepEqual(untouched.map(createSearchQuery('   ')),[1,1])
})

test('公开搜索词缓存只保留有限公共词表组合',()=>{
  for (const value of ['登录','玻璃 按钮','Login  Glass Button','glass button','denglu','登录 玻璃按钮']) {
    assert.equal(publicSearchPhrase(value),true,value)
  }
  for (const value of ['','我的账号 123','https://example.com','登录 我的密码','root@example','a'.repeat(40),null,42]) {
    assert.equal(publicSearchPhrase(value),false,String(value))
  }
})

test('目录搜索合并原创作品与 21st 快照，隐藏项不泄漏且相关度排序稳定',()=>{
  const id='21st-'+'a'.repeat(20)
  const info={id,title:'Aurora Login',category:'auth',author:'snapshot-author',tags:['glass'],image:false,count:1}
  const snapshot={kind:'snapshot',id,slug:id,info,document:snapshotDocument(info)}
  const visible=collection.filter(entry=>entry.kind!=='scene')
  const creator={kind:'creator',id:'sw-search-creator',slug:'sw-search-creator',work:{
    id:'sw-search-creator',title:'原创登录界面',author:'作者',credit:'作者',tags:['玻璃','登录'],
    source:'community',category:'auth',description:'手写玻璃登录',kind:'component',hidden:false,published:100,
  }}
  const creators=indexCreators([
    creator,
    {...creator,id:'sw-hidden',work:{...creator.work,id:'sw-hidden',hidden:true}},
    {...creator,id:'sw-site',work:{...creator.work,id:'sw-site',kind:'site'}},
  ])
  assert.deepEqual(creators.map(row=>row.entry.id),['sw-search-creator'])
  const found=searchCatalog('登录',visible,creators,[snapshot])
  assert.ok(found.library.some(entry=>entry.id===snapshot.id))
  assert.ok(found.library.some(entry=>entry.id==='sw-search-creator'))
  const grid=buildGrid(found.library,'all',undefined,'featured',[],[],true,false,found.scores)
  const ranked=grid.filtered.map(entry=>found.scores.get(entry.id)??0)
  assert.deepEqual(ranked,[...ranked].sort((a,b)=>b-a))
  assert.equal(buildGrid(found.library,'all',undefined,'featured',[],[],true,false,found.scores)
    .filtered.some(entry=>entry.id==='sw-hidden'),false)
  const only=buildGrid(found.library,'21st',undefined,'featured',[],[],true,false,found.scores)
  assert.ok(only.filtered.every(entry=>entry.kind==='snapshot'))
  const missing=searchCatalog('绝不会匹配的检索词xyz',visible,creators,[snapshot])
  assert.equal(missing.scores.size,0)
  assert.equal(missing.library.length+missing.scenes.length+missing.ideas.length,0)
})

test('像素描述符与有限元数据位图保持确定性且不暴露原始依赖文本',()=>{
  const pixels=new Uint8Array(sampleSize*sampleSize*4)
  for(let i=0;i<pixels.length;i+=4){pixels[i]=20;pixels[i+1]=80;pixels[i+2]=220;pixels[i+3]=255}
  const vector=describePixels(pixels)
  assert.equal(vector.length,vectorSize)
  assert.equal(visualScore(vector,vector),100000)
  const other=describePixels(Uint8Array.from(pixels,(value,i)=>i%4===3?255:255-value))
  assert.ok(visualScore(vector,other)<100000)
  assert.equal(hasFlag(licenseFlag('MIT License'),'mit'),true)
  assert.equal(hasFlag(licenseFlag(''),'unreported'),true)
  assert.equal(hasFlag(licenseFlag('custom private terms'),'other'),true)
  const facts=declaredDetails('Apache-2.0',['next','tailwindcss','gsap','three','@scope/private'])
  assert.ok(['apache','next','tailwind','gsap','three'].every(name=>hasFlag(facts,name)))
  assert.equal(hasFlag(declaredDetails(undefined,['react@19']),'react'),true)
})

test('视觉索引只列出当前可见封面，保留指纹校验并支持重建和详情缓存失效',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'swan-search-'))
  const database=join(dir,'library.db')
  const library=openLibrary(database)
  t.after(async()=>{
    library.close()
    await rm(dir,{recursive:true,force:true,maxRetries:3})
  })
  const source=join(dir,'snapshot.jsonl')
  const rows=[
    {id:'aurora-login',title:'Aurora Login',author:'tester',category:'auth',tags:['glass'],license:'MIT',dependencies:['react','motion'],code:'export default function Login(){return <button>Login</button>}'},
    {id:'pricing-card',title:'Pricing Card',author:'tester',category:'pricing',tags:['pricing'],code:'export default function Price(){return <article>Price</article>}'},
    {id:'toggle',title:'Toggle',author:'tester',category:'buttons',tags:['switch'],code:'export default function Toggle(){return <button>Toggle</button>}'},
  ]
  await writeFile(source,rows.map(row=>JSON.stringify(row)).join('\n'))
  await library.import(source,'search-fixture')
  const summaries=JSON.parse(library.index())
  assert.equal(summaries.length,3)
  const db=new DatabaseSync(database,{readOnly:true})
  const raw=id=>db.prepare('SELECT payload FROM components WHERE id=?').get(id).payload
  const payloads=summaries.map(row=>raw(row.id))
  db.close()
  const root=tileRoot(database)
  await mkdir(root,{recursive:true})
  const picture=(id,color)=>{
    const canvas=createCanvas(416,260), ctx=canvas.getContext('2d')
    ctx.fillStyle=color
    ctx.fillRect(0,0,416,260)
    return writeFile(join(root,id+'-'+tileHash(payloads[summaries.findIndex(row=>row.id===id)])+'.webp'),
      canvas.toBuffer('image/webp'))
  }
  await picture(summaries[0].id,'#1d46dc')
  await picture(summaries[1].id,'#20cfa7')
  library.scanTiles(true)
  assert.deepEqual(await indexVisualTiles(root),{total:2,indexed:2,reused:0,removed:0,skipped:0})
  const first=visualIndex(library,database,'image')
  const image=JSON.parse(first.body)
  assert.equal(image.version,1)
  assert.deepEqual(image.items.map(row=>row[0]).sort(),[summaries[0].id,summaries[1].id].sort())
  for(const row of image.items){
    assert.equal(row[1],summaries.find(item=>item.id===row[0]).fingerprint)
    assert.equal(Buffer.from(row[2],'base64').length,vectorSize)
  }
  assert.equal(first.current(),true)
  assert.equal(visualIndex(library,database,'image').body,first.body)
  const publicBody=library.readIndex().body
  const visible=(()=>{
    const entries=JSON.parse(publicBody).filter(row=>row.id===summaries[0].id)
    const body=JSON.stringify(entries)
    return {...library,readIndex:()=>({body,etag:'"limited"'}),scanTiles:()=>library.scanTiles()}
  })()
  assert.deepEqual(JSON.parse(visualIndex(visible,database,'image').body).items.map(row=>row[0]),[summaries[0].id])

  assert.deepEqual(await indexVisualTiles(root),{total:2,indexed:0,reused:2,removed:0,skipped:0})
  await picture(summaries[2].id,'#f5b32b')
  library.scanTiles(true)
  assert.deepEqual(await indexVisualTiles(root),{total:3,indexed:1,reused:2,removed:0,skipped:0})
  assert.equal(first.current(),false)
  assert.equal(JSON.parse(visualIndex(library,database,'image').body).items.length,3)

  assert.equal(await indexDeclaredDetails(database,root),3)
  const details=visualIndex(library,database,'details')
  const items=JSON.parse(details.body).items
  assert.equal(items.length,3)
  const bits=items.find(row=>row[0]===summaries[0].id)[1]
  assert.ok(['mit','react','motion'].every(name=>hasFlag(bits,name)))
  assert.deepEqual(JSON.parse(visualIndex(visible,database,'details').body).items.map(row=>row[0]),[summaries[0].id])

  const change=new DatabaseSync(database)
  const old=change.prepare('SELECT summary,payload FROM components WHERE id=?').get(summaries[0].id)
  const payload=JSON.parse(old.payload)
  payload.license='Apache-2.0'
  payload.dependencies=['gsap']
  const nextRaw=JSON.stringify(payload)
  const summary=JSON.parse(old.summary)
  summary.fingerprint=tileHash(nextRaw)
  change.prepare('UPDATE components SET summary=?,payload=? WHERE id=?').run(JSON.stringify(summary),nextRaw,summaries[0].id)
  change.close()
  assert.equal(JSON.parse(visualIndex(library,database,'details').body).items.some(row=>row[0]===summaries[0].id),false)
  assert.equal(await indexDeclaredDetails(database,root),3)
  const updated=JSON.parse(visualIndex(library,database,'details').body).items.find(row=>row[0]===summaries[0].id)[1]
  assert.ok(['apache','gsap'].every(name=>hasFlag(updated,name)))
  assert.equal(hasFlag(updated,'mit'),false)
})

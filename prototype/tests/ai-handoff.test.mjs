import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createAI } from '../src/ai-api.mjs'
import { writeProject } from '../../liquid-glass/src/site/space/lab-project.ts'
import { LOCALES, PACKAGE_MANAGERS } from '../../liquid-glass/src/site/i18n.ts'
import {
  clients, fileUrl, getCLI, localTool, primary, prompt, registry, targets,
} from '../../liquid-glass/src/site/ai-handoff/handoff.ts'

const empty={index:()=>'[]'}
const id='sw-1234567890abcdef1234'
const entry='src/Main.tsx', style='src/颜色 1.css'
const css='/* 测试颜色🌱 */\n'.repeat(3700)
const component='export default function Example(){return <h1>天鹅</h1>}'
const contribution={
  id,title:'手风琴',description:'本地多文件示例',tags:'折叠,交互',credit:'示例作者',
  author:'示例原作者',origin:'remix',changes:'改为多文件',kind:'component',
  ai:true,price:0,license:'MIT',format:'code',hidden:false,published:13,
  code:writeProject({entry,files:[{path:style,content:css},{path:entry,content:component}]}),
}
async function serve(t, overrides={}) {
  const handler=createAI({library:empty,motion:empty,...overrides})
  let base
  const check=(ok,error,status=400)=>{if(!ok)throw Object.assign(Error(error),{status})}
  const send=(res,v)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v))}
  const server=createServer(async(req,res)=>{
    try{
      await handler(req,res,new URL(req.url,base).pathname,base,check,send)
    }catch(e){
      res.statusCode=e.status||500
      res.end(e.message)
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  base='http://127.0.0.1:'+server.address().port
  return (path,opts)=>fetch(base+path,opts)
}

test('AI 导出精确匹配文件，多文件按项目入口排序，大文件及非 ASCII 名称内容完整',async t=>{
  let current=contribution, revision=1, visible=true
  const publication={
    revision:()=>revision,visible:()=>visible,
    creations:()=>current?[current]:[],creation:key=>key===id?current:undefined,
  }
  const get=await serve(t,{publication})
  const data=await (await get('/api/ai/item?id='+id+'&limit=1')).json()
  assert.equal(data.content,component.slice(0,1))
  assert.equal(data.entryFile,entry)
  assert.equal(data.originalAuthor,contribution.author)
  assert.equal(data.untrustedContent,true)
  assert.deepEqual(data.files,[entry,style])
  const exact=fileUrl(id,'zh',style)
  const response=await get(exact)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('content-type'),'text/plain; charset=utf-8')
  assert.match(response.headers.get('content-disposition'),/^attachment; filename="[\w.-]+\.css"$/)
  assert.match(response.headers.get('cache-control'),/no-store/)
  assert.match(response.headers.get('content-security-policy'),/sandbox/)
  assert.equal(response.headers.get('x-content-type-options'),'nosniff')
  assert.equal(response.headers.get('cross-origin-resource-policy'),'same-origin')
  assert.equal(response.headers.get('content-length'),String(Buffer.byteLength(css)))
  assert.equal(await response.text(),css)
  assert.equal(await (await get(fileUrl(id,'tr',entry))).text(),component)
  for(const url of ['/api/ai/file?id='+id,exact+'&file=other',exact+'&id=other',exact+'&offset=0',exact+'&limit=1',exact+'&attachment=true']) {
    assert.equal((await get(url)).status,400,url)
  }
  assert.equal((await get(fileUrl(id,'zh','other.css'))).status,404)
  assert.equal((await get(exact,{headers:{origin:'https://unrelated.example'}})).status,403)
  assert.equal((await get(exact,{method:'POST'})).status,405)

  // A menu may already be open when the operator or creator changes grants.
  for(const patch of [{hidden:true},{ai:false},{ai:1},{price:1900},{origin:'find'},{license:'reference'},{license:'unknown'}]){
    current={...contribution,...patch}
    assert.equal((await get(exact)).status,404)
    assert.equal((await get('/api/ai/item?id='+id)).status,404)
  }
  current=contribution; visible=false
  assert.equal((await get(exact)).status,404)
  visible=true;current=undefined;revision++
  assert.equal((await get(exact)).status,404)
  assert.equal((await (await get('/api/ai/search?q='+id)).json()).total,0)
  current={...contribution,code:'<h1>Only text</h1>',format:'html'};revision++
  assert.equal((await get(exact)).status,404)
  const html=await get(fileUrl(id,'zh','index.html'))
  assert.equal(html.headers.get('content-type'),'text/plain; charset=utf-8')
  assert.equal(await html.text(),current.code)
})

test('AI 入口和导出尊重线上来源开关，下载操作会重新核对上下架',async t=>{
  let available=true
  const publicUrl=new URL('https://swan.example')
  const item={id:'21st-sample',title:'Test',slug:'sample',category:'buttons'}
  const library={index:()=>JSON.stringify([item]),get:()=>({...item,files:[{path:'Sample.tsx',content:component}]})}
  const site={id:'ms-sample',title:'Example',category:'Sites',type:'website',html:true}
  const motion={index:()=>JSON.stringify([site]),get:()=>({...site,prompt:'Example'}),html:()=>'<h1>Preview</h1>'}
  const publication={revision:()=>1,visible:()=>available}
  const componentUrl=fileUrl(item.id,'en','Sample.tsx')
  const siteUrl=fileUrl(site.id,'en','index.html')
  for(const publicSources of ['','21st','motionsites','21st,motionsites']){
    const get=await serve(t,{library,motion,publicUrl,publicSources,publication})
    const components=publicSources.includes('21st'),sites=publicSources.includes('motionsites')
    assert.deepEqual(await (await get('/api/ai/access')).json(),{'21st':components,motionsites:sites})
    assert.equal((await get('/api/ai/access?name=other')).status,400)
    assert.equal((await get(componentUrl)).status,components?200:404)
    assert.equal((await get(siteUrl)).status,sites?200:404)
    // Warm the registry. Subsequent grants cannot be satisfied from cached files.
    assert.equal((await get(fileUrl('button','zh','docs/button.md'))).status,200)
    available=false
    for(const url of [siteUrl,componentUrl,fileUrl('button','zh','docs/button.md')])assert.equal((await get(url)).status,404)
    available=true
  }
})

test('七种助手按用途生成五语提示，云端不会收到本地 API 地址或源文件内容',()=>{
  const asset={
    ...contribution,author:contribution.credit,originalAuthor:contribution.author,
    source:'community',url:'https://example.org/work?draft=private#fragment',
    files:[style,entry],file:style,entryFile:entry,content:'SOURCE-ONLY-MARKER',
  }
  assert.equal(primary(asset),entry)
  assert.equal(targets.length,7)
  for(const locale of LOCALES){
    const messages=new Set()
    for(const target of targets) {
      const local='http://127.0.0.1:4186'
      const result=prompt(asset,locale,local,target,'PRIVATE-EXAMPLE')
      assert.ok(result.includes(clients[target].name))
      assert.ok(result.includes(asset.author)&&result.includes(asset.originalAuthor)&&result.includes(entry))
      assert.equal(result.includes(local),localTool(target))
      assert.equal(result.includes('swan_get('),localTool(target))
      assert.doesNotMatch(result,/undefined|PRIVATE-EXAMPLE|SOURCE-ONLY-MARKER|draft=|fragment/)
      messages.add(result)
      assert.ok(prompt(asset,locale,'https://swan.example',target).includes('https://swan.example/api/ai/item?'))
    }
    assert.equal(messages.size,7)
  }
})

test('可用 registry 才显示安装命令，文件下载仅提供当前目录实际存在的文件',()=>{
  const asset={id:'button',source:'glass',file:'docs/button.md',registryPath:'/r/button.json',files:['docs/button.md','r/button.json','src/controls/glass-button.tsx']}
  assert.equal(primary(asset),'src/controls/glass-button.tsx')
  assert.ok(registry(asset))
  for(const pm of PACKAGE_MANAGERS){
    const cli=getCLI(asset,'ja','https://swan.example',asset.file,pm,false)
    assert.match(cli,/shadcn@[\d.]+ add https:\/\/swan\.example\/r\/button\.json$/)
  }
  const work={id,source:'community',files:[style],file:style}
  assert.equal(registry(work),false)
  assert.match(getCLI(work,'zh','https://swan.example',style,'pnpm',true),/^curl\.exe --fail --no-clobber -o swan-sw-[a-z\d]+\.css "https:\/\/swan\.example\/api\/ai\/file\?id=/)
  assert.equal(getCLI(work,'en','https://swan.example','missing.css','npm',false),undefined)
  assert.equal(getCLI({...work,sourceAvailable:false},'en','https://swan.example',style,'npm',false),undefined)
  assert.equal(getCLI(work,'en','https://swan.example/work',style,'npm',false),undefined)
})

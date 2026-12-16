import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {runInNewContext} from 'node:vm'
import {createServer,request} from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {mediaStore,keyFor,extractMedia} from '../src/preview-assets.mjs'
import {fitDocument,assetPolicy} from '../src/frame-layout.mjs'
import {previewDocument} from '../src/studio-content.mjs'
import {createSwanServer} from '../server.mjs'

async function temp(t) {
  const dir=await mkdtemp(join(tmpdir(),'swan-preview-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return dir
}
const asset='https://images.higgs.ai/?default=1&url=asset.png&size=800'

test('页面、组件和投稿预览的横纵滚动条都在框内适配，保留内容和无脚本约束',()=>{
  const media={localize:html=>({html,fallback:{}})}
  const original='<main style="overflow:auto"><p>Keep this body</p></main>'
  const passive=previewDocument(original,assert.ok)
  for(const html of [passive,fitDocument('<head></head>'+original,media),fitDocument(original,media,{site:true})]){
    assert.equal((html.match(/<style data-swan-scroll>/g)||[]).length,1)
    const style=html.split('<style data-swan-scroll>')[1].split('</style>')[0]
    assert.match(style,/::-webkit-scrollbar-thumb/)
    assert.match(style,/width:10px;height:10px/)
    assert.match(style,/scrollbar-color:/)
    assert.match(style,/forced-colors:none/)
    assert.doesNotMatch(style,/overflow\s*:|url\s*\(/)
    assert.ok(html.includes('Keep this body'))
  }
  assert.doesNotMatch(passive,/<script/i)
})

// Exercise only our injected layout script with synthetic dimensions. No
// website code, external resources or installed browser are needed.
function layoutFrame({site=true,tile=false,height=6400}={}) {
  const media={localize:html=>({html,fallback:{}})}
  const doc=fitDocument('<head></head><body></body>',media,{site,tile})
  const events={},messages=[],styles=new Map()
  const parent={postMessage:message=>messages.push(message)}
  const body={
    children:[],scrollWidth:1280,scrollHeight:height,
    getBoundingClientRect:()=>({left:0,top:0,right:1280,bottom:height}),
    querySelector:()=>true
  }
  const root={scrollHeight:height,style:{
    getPropertyValue:k=>styles.get(k) || '',getPropertyPriority:()=>'',
    setProperty:(k,v)=>styles.set(k,v)
  }}
  const on=(name,handler)=>{events[name]=handler}
  const env={
    parent,innerWidth:1280,innerHeight:800,scrollX:0,scrollY:0,
    scrollTo:()=>{env.scrollY=0},addEventListener:on,setTimeout:()=>1,
    ResizeObserver:class {observe(){}},
    document:{body,documentElement:root,getElementById:()=>body,addEventListener:on,querySelectorAll:()=>[]}
  }
  runInNewContext(doc.match(/<script>([\s\S]*?)<\/script>/)[1],env)
  events.DOMContentLoaded()
  return {env,styles,messages,send:data=>events.message({source:parent,data})}
}
test('长网页预览允许滚动，布局重算和切换原始大小不重置位置',()=>{
  const frame=layoutFrame()
  assert.ok(frame.messages.includes('swan:ready'))
  assert.ok(frame.messages.includes('swan:flow'))
  frame.env.scrollY=950
  frame.send('swan:natural')
  frame.send('swan:fit')
  assert.equal(frame.env.scrollY,950)
  assert.equal(frame.styles.size,0)
  const tile=layoutFrame({tile:true})
  assert.equal(tile.styles.has('transform'),false)
  assert.equal(tile.messages.includes('swan:flow'),false)
})
test('单屏场景及独立组件保留适应窗口缩放',()=>{
  const scene=layoutFrame({height:860})
  assert.equal(scene.messages.includes('swan:flow'),false)
  assert.match(scene.styles.get('transform'),/scale\(0\.93/)
  const widget=layoutFrame({site:false,height:1600})
  assert.match(widget.styles.get('transform'),/scale\(0\.5\)/)
  widget.send('swan:natural')
  assert.equal(widget.styles.get('transform'),'')
})

test('原图、缓存及独立素材域名可切换，来源只取自快照',async t=>{
  const dir=await temp(t)
  const key=keyFor(asset)
  const name=key+'.webp'
  const html='<html><head></head><body><img src="'+asset.replaceAll('&','&amp;')+'"></body></html>'
  const client=mediaStore({dir,mode:'auto'})
  assert.equal(client.link(asset),undefined)
  const doc=fitDocument(html,client,{site:true})
  assert.ok(doc.includes('swan:fit') && doc.includes(key+'.auto') && doc.includes('https://images.higgs.ai/'))
  assert.deepEqual(extractMedia('file:///tmp/a.png http://localhost/test.jpg https://localhost/test.png https://example.com/file.png'),[])
  assert.equal(client.register('https://images.higgs.ai:9000/'),undefined)
  await writeFile(join(dir,name),'test')
  const local=mediaStore({dir,base:'/preview-assets/'})
  const cdn=mediaStore({dir,base:'https://static.example.com/swan/'})
  assert.ok(local.localize(html).html.includes('src="/preview-assets/'+name+'"'))
  assert.equal(cdn.link(asset),'https://static.example.com/swan/'+name)
  assert.ok(assetPolicy('img-src https:; connect-src data:','https://ui.example.com',cdn.base).includes('https://static.example.com/swan/'))
  assert.equal(mediaStore({dir,mode:'direct'}).localize(html).html,html)
})
test('本地素材响应支持视频分段请求，拒绝未知散列',async t=>{
  const dir=await temp(t)
  const file=keyFor('sample')+'.mp4'
  await writeFile(join(dir,file),'123456')
  const store=mediaStore({dir})
  const server=createServer((req,res)=>store.serve(req,res,req.url))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port+'/preview-assets/'
  const res=await fetch(base+file,{headers:{range:'bytes=1-3'}})
  assert.equal(res.status,206)
  assert.equal(res.headers.get('content-range'),'bytes 1-3/6')
  assert.equal(res.headers.get('content-type'),'video/mp4')
  assert.equal(await res.text(),'234')
  assert.equal((await fetch(base+keyFor('none')+'.auto')).status,404)
  assert.equal((await fetch(base+file,{headers:{range:'bytes=50-'}})).status,416)
})
test('反向代理仅接受显式配置的 HTTPS 域名',async t=>{
  assert.throws(()=>createSwanServer({publicOrigin:'http://ui.example.com'}),/HTTPS/)
  const server=createSwanServer({database:':memory:',libraryFile:':memory:',publicOrigin:'https://ui.example.com'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  function get(host,origin){
    return new Promise((resolve,reject)=>{
      const req=request({host:'127.0.0.1',port:server.address().port,path:'/api/sites',headers:{host,origin}},res=>{
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error',reject).end()
    })
  }
  assert.equal(await get('ui.example.com','https://ui.example.com'),200)
  assert.equal(await get('other.example.com','https://ui.example.com'),403)
  assert.equal(await get('ui.example.com','https://other.example.com'),403)
})

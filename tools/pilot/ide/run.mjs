// Run from liquid-glass with pnpm exec node ../tools/pilot/ide/run.mjs [screenshot directory].
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { cleanCover } from '../../../prototype/src/studio-content.mjs'

const root=resolve(import.meta.dirname,'../../../liquid-glass')
const require=createRequire(join(root,'package.json'))
const {createCanvas}=createRequire(join(root,'../prototype/package.json'))('@napi-rs/canvas')
const fromApp=name=>import(pathToFileURL(require.resolve(name)).href)
const {build}=await fromApp('vite')
const {default:tailwind}=await fromApp('@tailwindcss/vite')
const host='127.0.0.1',port=4559,origin='http://'+host+':'+port
const entry=join(root,'ide-pilot.js').replaceAll('\\','/')
const result=await build({
  root,configFile:false,logLevel:'warn',resolve:{alias:{'@':join(root,'src'),'#':join(root,'src')}},
  define:{__SWAN_PUBLIC_ORIGIN__:JSON.stringify(origin)},
  plugins:[tailwind(),{
    name:'ide-pilot',
    resolveId(id){if(id===entry)return entry},
    load(id){
      if(id!==entry)return
      return `
        import '/src/styles.css'
        import '/src/site/space/workspace.css'
        import {createElement} from 'react'
        import {createRoot} from 'react-dom/client'
        import {Editor} from '/src/site/space/editor.tsx'
        const query=new URLSearchParams(location.search)
        const locale=document.documentElement.lang=query.get('lang')||'en'
        const theme=document.documentElement.dataset.theme=query.get('theme')||'light'
        document.documentElement.style.colorScheme=theme
        createRoot(document.querySelector('main')).render(createElement(Editor,{
          locale,account:'pilot',access:{},finish:()=>{},id:location.hash.split('=')[1]
        }))
      `
    },
  }],
  build:{write:false,copyPublicDir:false,cssCodeSplit:false,rollupOptions:{input:entry}},
})
const assets=new Map(result.output.map(asset=>['/'+asset.fileName,asset]))
const main=result.output.find(asset=>asset.isEntry)
const style=result.output.find(asset=>asset.fileName.endsWith('.css'))
const page='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/'+style.fileName+'">'+
  '<body class="ws-shell"><main class="ws-main"></main><script type="module" src="/'+main.fileName+'"></script>'

// Production studio operations on a disposable in-memory database, no accounts
// or sessions from the host. The extra approval endpoint is only for this fixture.
const db=new DatabaseSync(':memory:')
db.exec(`
  ATTACH DATABASE ':memory:' AS ops;
  CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT);
  INSERT INTO accounts VALUES('pilot','Pilot'),('review','Review');
  CREATE TABLE ops.people(id TEXT,disabled INTEGER);
  CREATE TABLE ops.hidden(id TEXT,reason TEXT);
  CREATE TABLE ops.settings(id INTEGER,revision INTEGER);
  INSERT INTO ops.settings VALUES(1,0);
  CREATE TABLE ops.audit(actorId TEXT,actor TEXT,action TEXT,target TEXT,detail TEXT,time INTEGER);
`)
const actor={id:'pilot'}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
const studio=openStudio(db,{disabled:()=>false,role:id=>id==='review'?'editor':'user'},check)
const server=createServer(async(req,res)=>{
  function send(status,type,body){
    res.writeHead(status,{'content-type':type,'cache-control':'no-store'})
    res.end(body)
  }
  const json=(body,status=200)=>send(status,'application/json',JSON.stringify(body))
  try{
    check(req.headers.host===host+':'+port,'host',403)
    const url=new URL(req.url,origin),path=url.pathname,id=url.searchParams.get('item')
    if(path==='/')return send(200,'text/html',page)
    if(assets.has(path)){
      const asset=assets.get(path)
      return send(200,asset.type==='chunk'?'text/javascript':'text/css',asset.code??asset.source)
    }
    if(/^\/fonts\/[\w.-]+\.(css|woff2)$/.test(path)){
      return send(200,path.endsWith('css')?'text/css':'font/woff2',readFileSync(join(root,'public',path)))
    }
    if(path==='/api/studio'&&req.method==='GET')return json(studio.privateWork(actor,id))
    if(path==='/api/generation')return json({enabled:false})
    if(path==='/api/community')return json(studio.detail(id))
    if(path.startsWith('/api/showcase/'))return send(200,'image/webp',studio.asset(path.split('/')[3],'draft',actor))
    if(req.method!=='POST'||req.headers.origin!==origin)return json({error:'missing'},404)
    check(req.headers['x-swan-account']===actor.id,'actor',403)
    let raw=''
    req.setEncoding('utf8')
    for await(const data of req){raw+=data;check(raw.length<3900000,'size')}
    const body=JSON.parse(raw)
    if(path==='/api/studio/preview')return json(await studio.compile(actor,body))
    if(path==='/api/studio'){
      check(['save','history'].includes(body.action),'action')
      return json(await studio.save(actor,body,await cleanCover(body.cover,check)))
    }
    if(path==='/fixture/approve'){
      const work=studio.privateWork(actor,id)
      const saved=await studio.save(actor,{action:'submit',id,version:work.version,work:{
        ...work,title:'Pilot',credit:'Pilot',description:'Synthetic fixture',rights:true,
      }},await cleanCover(createCanvas(160,100).toDataURL('image/png'),check))
      await studio.decide({id:'review'},{action:'approve',id,version:saved.version})
      return json(studio.detail(id))
    }
    return json({error:'missing'},404)
  }catch(e){
    if(!e.status)console.error(e)
    json({error:e.message},e.status||500)
  }
})
server.listen(port,host)
await once(server,'listening')
try{
  const child=spawn(process.env.PYTHON||'python',[join(import.meta.dirname,'browser.py'),...process.argv.slice(2)],{stdio:'inherit',windowsHide:true})
  const [status]=await once(child,'exit')
  process.exitCode=status??1
}finally{
  server.close();server.closeAllConnections()
  db.close()
}

// CLI-only, read-only compiler for render-tiles.py. The web app never starts
// Chromium and never executes imported code in the server or build process.
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { libraryPath } from './snapshot-store.mjs'
import { frames,policy } from './preview-frame.mjs'
import { mediaStore } from './preview-assets.mjs'
import { fitDocument,assetPolicy } from './frame-layout.mjs'
import { tileRoot,tileHash } from './gallery-tiles.mjs'

const path=resolve(process.argv[2]||libraryPath)
const db=new DatabaseSync(path,{readOnly:true})
db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000')
const read=db.prepare('SELECT summary,payload FROM components WHERE id=? AND active=1')
const byId=id=>{
  const row=read.get(id)
  return row && {...JSON.parse(row.summary),...JSON.parse(row.payload)}
}
const build=frames({get:byId},{poster:false})
const media=mediaStore({base:'/preview-assets/',mode:'local',registeredOnly:true,offline:true})
const secret=randomBytes(24).toString('hex')
const app=createServer(async(req,res)=>{
  try{
    const url=req.url
    if(req.method==='GET' && /^\/preview-assets\/[a-f0-9]{64}\.(?:webp|woff2?|ttf|otf|png|jpe?g|gif|avif|mp4|webm|mp3|glb|auto)$/.test(url))return await media.serve(req,res,url)
    if(req.method==='GET' && /^\/preview-assets\/hdri\/[a-z0-9_]+\.hdr$/.test(url))return await media.serve(req,res,url)
    if(req.headers['x-render-key']!==secret||req.method!=='GET')return res.writeHead(404).end()
    const match=/^\/frame\/(21st-[a-f0-9]{20})\/(\w{24})$/.exec(url)
    if(!match)return res.writeHead(404).end()
    const raw=read.get(match[1])
    if (!raw||tileHash(raw.payload)!==match[2]) return res.writeHead(404).end()
    let html=fitDocument(await build({...JSON.parse(raw.summary),...JSON.parse(raw.payload)},true),media,{tile:true})
    if(req.headers['x-swan-trace']==='1'){
      html=html.replace('window.swanState =','window.__trace="";window.addEventListener("error",e=>{if(e.error)window.__trace=e.message});window.swanState =')
      html=html.replace('onUncaughtError:()=>queueMicrotask(()=>{','onUncaughtError:(__err)=>queueMicrotask(()=>{window.__trace=__err?.message||String(__err);')
    }
    const csp=assetPolicy(policy,'http://127.0.0.1:'+app.address().port,media.base).replaceAll(/ https:[^; ]*/g,'')
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':csp,'Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), clipboard-write=(), autoplay=()'})
    res.end(html)
  } catch {res.writeHead(500).end()}
})
app.listen(0,'127.0.0.1')
await once(app,'listening')
const entries=[]
for(const row of db.prepare('SELECT id, summary, payload FROM components WHERE active=1 ORDER BY rowid').iterate()){
  const item=JSON.parse(row.summary)
  if(item.count>0)entries.push([row.id,item.category,tileHash(row.payload)])
}
process.stdout.write(JSON.stringify({port:app.address().port,secret,root:tileRoot(path),entries})+'\n')
process.stdin.resume()
process.stdin.once('end',()=>{app.closeAllConnections();app.close(()=>db.close())})

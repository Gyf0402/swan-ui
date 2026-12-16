import { writeFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { defaultDir, mediaStore, extractMedia } from './preview-assets.mjs'

const args = process.argv.slice(2)
const count = Number(args.find(s=>s.startsWith('--limit='))?.slice(8) || Infinity)
const mib = Number(args.find(s=>s.startsWith('--max-mb='))?.slice(9) || 32)
const dry = args.includes('--list')
const scope = args.find(s=>s.startsWith('--scope='))?.slice(8)||'sites'
const dir = join(import.meta.dirname,'../.data')
const report = join(dir,'preview-'+scope+(dry?'-inventory':'-report')+'.json')
const components=scope==='21st'||scope==='posters'
const dbFile = components ? process.env.SWAN_LIBRARY || join(dir,'library.db') : process.env.SWAN_MOTION || join(dir,'motion.db')
if (!['21st','covers','sites','posters'].includes(scope) || !(count>0 && mib>0 && mib<=256)) throw Error('Invalid options')
const db=new DatabaseSync(dbFile,{readOnly:true})
const store=mediaStore()
const catalog=new Map(), hosts=new Map()
let scanned=0
function include(url,id) {
  const key=store.register(url)
  if (!key) return
  if (!catalog.has(key)) catalog.set(key,{key,url,refs:[]})
  catalog.get(key).refs.push(id)
}
if(components){
  for (const {payload,id} of db.prepare('SELECT id,payload FROM components WHERE active=1 ORDER BY rowid').iterate()){
    if (scanned++>=count) break
    for(const url of extractMedia(JSON.parse(payload).files.map(f=>f.content).join('\n'))){
      if(scope==='posters'&&!/^https:\/\/assets\.21st\.dev\/ascii-recipes\/thumbnails\/[a-zA-Z0-9_\/-]+\.(?:webp|png|jpe?g)$/.test(url))continue
      include(url,id)
    }
  }
}else{
  for(const {id,summary,html,prompt} of db.prepare('SELECT motion.id,summary,html,prompt FROM motion LEFT JOIN motion_html USING(id) WHERE active=1 ORDER BY motion.rowid').iterate()){
    if(scanned++>=count) break
    const item=JSON.parse(summary)
    if (item.image) include(item.image,id)
    if (scope!=='covers') for (const url of extractMedia(html||(!item.image?prompt:''))) include(url,id)
  }
}
db.close()
const queue=[...catalog.values()]
let saved=0,failed=0,bytes=0,existing=0
async function work(){
  while(queue.length) {
    const row=queue.shift()
    const host=new URL(row.url).host
    hosts.set(host,(hosts.get(host)||0)+1)
    if(store.files.has(row.key)){row.file=store.files.get(row.key);existing++;continue}
    if(dry) continue
    try {
      const result=await store.cache(row.key,mib*1024*1024)
      row.file=result.filename
      bytes+=result.bytes
      saved++
    } catch (e){row.error=e.message;failed++}
    if((saved+failed)%50===0) console.log({saved,failed,remaining:queue.length})
  }
}
console.log('References',catalog.size,'Cache',defaultDir)
await Promise.all(Array.from({length:scope==='posters'?3:5},work))
const stats={scope,scanned:Math.min(scanned,count),total:catalog.size,saved,existing,failed,bytes}
await mkdir(dirname(report),{recursive:true})
await writeFile(report,JSON.stringify({stats,hosts:Object.fromEntries(hosts),entries:[...catalog.values()]},null,2))
console.log(stats,report)

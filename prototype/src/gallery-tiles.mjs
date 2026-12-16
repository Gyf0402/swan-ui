import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

// Rendering style version belongs to the output folder and cache key.
const cacheName = 'card-v3'
export const tileRoot = database => database === ':memory:' ? undefined :
  resolve(process.env.SWAN_TILE_DIR || join(dirname(database),'component-tiles',cacheName))

// The hash covers every source file, not just the slug. A fresh import can
// keep its bookmarks but can never display a cover for an earlier version.
export const tileHash = raw => createHash('sha256').update(cacheName).update(raw).digest('hex').slice(0,24)
const tilePattern=/^(21st-[a-f0-9]{20})-([a-f0-9]{24})\.webp$/

// This index is built after publication has removed hidden IDs. It contains
// only public metadata. Private account state and source code never enter it.
const indexes=new WeakMap()
export function galleryIndex(library) {
  const base=library.readIndex(),serial=library.scanTiles()
  const previous=indexes.get(library)
  if(previous&&previous.base===base&&previous.serial===serial)return previous
  const entries=JSON.parse(base.body)
  if(library.annotateVisible)library.annotateVisible(entries)
  else for(const item of entries) {
    item.tile=library.tileTag(item.id,item.fingerprint)||null
    if(!item.tile)item.issue=library.tileIssue?.(item.id,item.fingerprint)
    delete item.fingerprint
  }
  const result={base,serial,entries}
  indexes.set(library,result)
  return result
}
export function searchIndex(library){
  const result=galleryIndex(library)
  if(!result.wire){
    const body=JSON.stringify(result.entries)
    result.wire={body,etag:'"'+createHash('sha256').update(body).digest('base64url')+'"'}
  }
  return result.wire
}

export function galleryTiles(database) {
  const folder=tileRoot(database)
  let lastScan=-Infinity, serial=0, files=new Map(), issues=new Map(), stamp
  const problemNames=new Set(['compile','runtime','blank','empty','utility','values'])
  function scan(force=false){
    if(!folder || !force && Date.now()-lastScan<20000) return serial
    lastScan=Date.now()
    const time=statSync(folder,{throwIfNoEntry:false})?.mtimeMs
    if(!force&&time===stamp)return serial
    stamp=time
    const next=new Map(), failed=new Map()
    if(time!==undefined)for(const entry of readdirSync(folder,{withFileTypes:true})){
      if(!entry.isFile())continue
      const match=tilePattern.exec(entry.name)
      if(match) next.set(match[1],match[2])
    }
    const report=join(folder,'status.json')
    if(statSync(report,{throwIfNoEntry:false})?.size<4*1024*1024)try{
      for(const [id,value] of Object.entries(JSON.parse(readFileSync(report,'utf8')))){
        if(!Array.isArray(value)||!tilePattern.test(id+'-'+value[0]+'.webp')||!problemNames.has(value[1])) continue
        failed.set(id,value)
      }
    }catch{/* A partial or invalid file never disables live previews. */}
    files=next
    issues=failed
    serial++
    return serial
  }
  return {
    folder,scan,
    tag(id,fingerprint){
      const tag=files.get(id)
      return !fingerprint||fingerprint===tag ? tag:undefined
    },
    issue(id,fingerprint){
      const result=issues.get(id)
      return result&&(!fingerprint||fingerprint===result[0])?result[1]:undefined
    },
    async read(id,key,raw) {
      if(!folder||!raw||!tilePattern.test(id+'-'+key+'.webp')||tileHash(raw)!==key)return
      const data=await readFile(join(folder,id+'-'+key+'.webp')).catch(()=>undefined)
      if(data && data.length<=1000000 && data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP')return data
    },
  }
}

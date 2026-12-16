import { galleryIndex } from './gallery-tiles.mjs'
import { collection } from '../../liquid-glass/src/site/collection/catalog.ts'
import { categories } from '../../liquid-glass/src/site/collection/classify.ts'
import { buildGrid,groups,pageSize } from '../../liquid-glass/src/site/collection/grid.ts'

// This endpoint handles browsing only. A keyword search stays in the tab.
// Cache ordered IDs and small summaries, never source code or account state.
export function galleryQuery({publishing,rankings,discover,check}){
  const {library}=publishing
  const sorted=new Map()
  let revision,snapshotIndex,base,previous
  return params=>{
    const read=(key,fallback)=>params.get(key)||fallback
    const group=read('group','all'),sort=read('sort','featured'),category=read('category',undefined)
    const n=Number(read('page',1))
    check(groups.includes(group)&&['featured','popular','latest'].includes(sort)&&
      (category===undefined||Object.hasOwn(categories,category))&&Number.isSafeInteger(n)&&n>=1,
      '请选择有效的栏目、页码和排序方式。')
    const requirePreview=group==='21st'&&params.get('preview')==='1'
    const index=galleryIndex(library),version=publishing.revision()
    const discovery=sort==='featured'?discover():null
    const picks=[...new Set([...(discovery?.feature?.items||[]),...(discovery?.items||[]).map(row=>row.id)])]
    const rank=sort==='popular'?rankings.rank().map(row=>row.id):[]
    const works=publishing.creations()
    if(!base||revision!==version||snapshotIndex!==index||previous.length!==works.length||works.some((work,i)=>work!==previous[i])){
      base=[
        ...collection.filter(e=>e.kind!=='scene'&&publishing.visible(e.id)),
        ...works.filter(w=>w.kind==='component').map(work=>({kind:'creator',id:work.id,slug:work.id,work})),
        ...index.entries.map(info=>({kind:'snapshot',id:info.id,slug:info.id,info}))
      ]
      sorted.clear()
      revision=version
      snapshotIndex=index
      previous=works
    }
    const key=JSON.stringify([group,sort,category,picks,rank,requirePreview])
    let result=sorted.get(key)
    if(!result) {
      result=buildGrid(base,group,category,sort,rank,picks,false,requirePreview)
      sorted.set(key,result)
      if(sorted.size>36)sorted.delete(sorted.keys().next().value)
    }
    const {filtered,counts,sources,quiet}=result
    const page=Math.min(n,Math.max(1,Math.ceil(filtered.length/pageSize)))
    const items=filtered.slice((page-1)*pageSize,page*pageSize).map(e=>{
      if(e.kind==='snapshot')return {id:e.id,snapshot:e.info}
      if(e.kind==='creator')return {id:e.id,work:e.work}
      return {id:e.id}
    })
    return {revision:version,page,items,counts,sources,previews:result.previews,total:filtered.length,quiet,refreshIn:discovery?.refreshIn??null}
  }
}

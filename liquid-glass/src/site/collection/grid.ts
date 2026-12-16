// Identical order for the server's small browse pages and private, in-tab searches.
import { recentPages } from '../../docs/directory.ts'
import { collection, type Entry } from './catalog.ts'
import { classify, type Category } from './classify.ts'
import type { SnapshotEntry } from './snapshot'
import type { CreatorEntry } from '../space/model'

export const groups = ['all','glass','community','creator','21st'] as const
export type Filter = typeof groups[number]

// Use whole-source inventories, never counts from a filtered search. An omitted
// inventory is unknown (still loading, failed or not requested) and stays usable.
export function unavailableSources(inventory: {
  totals?: Partial<Record<Filter, number>>
  archiveSize?: number
  works?: readonly { kind: string }[]
  builtins?: readonly { kind: string }[]
}): Filter[] {
  const { totals, archiveSize, works, builtins } = inventory
  return groups.filter(key => {
    if (key === 'all') return false
    if (totals) return totals[key] === 0
    if (key === '21st') return archiveSize === 0
    if (key === 'creator') return works?.some(work => work.kind === 'component') === false
    return builtins?.some(item => item.kind === key) === false
  })
}

export type Result = Entry | SnapshotEntry | CreatorEntry
export type Sort = 'popular' | 'latest' | 'featured'
export const pageSize = 24
const byCategory = new Map(collection.map(entry => [entry.id, classify({title:entry.title.en,slug:entry.slug})]))
export const categoryOf = (e:Result) => e.kind==='creator' ? e.work.category :
  e.kind==='snapshot' ? e.info.category : byCategory.get(e.id)!
export const sourceOf = (e:Result) => e.kind==='snapshot' ? '21st' : e.kind

const curated = ['glass-sign-in','card','button','tabs','tier-pricing','slide-to-confirm','slider','quickstart-checklist','switch']
const recent = [...collection.filter(e=>e.kind==='community').map(e=>e.slug),
  ...recentPages]
function rank(order:(string|undefined)[], slug:string) {
  const i=order.indexOf(slug)
  return i<0 ? order.length : i
}
export function buildGrid(library:Result[],group:Filter,category:Category|undefined,sort:Sort,
  ranking:string[],picks:string[],searching:boolean,onlyPreviews=false,scores?:ReadonlyMap<string,number>,
  include?:(entry:Result)=>boolean) {
  let previews=0
  const counts:Partial<Record<Category,number>>={}
  const sources:Record<Filter,number>={all:0,glass:0,community:0,creator:0,'21st':0}
  const filtered:Result[]=[]
  // Entries in the structural scope before the optional predicate. Facet
  // option counts use this pool so alternatives remain visible when a
  // discovery filter is active.
  const scope:Result[]=[]
  for(const entry of library) {
    const source=sourceOf(entry)
    if(source==='scene')continue
    sources.all++
    sources[source]++
    if(group!=='all'&&group!==source)continue
    const key=categoryOf(entry)
    const snapshot=entry.kind==='snapshot'?entry:undefined
    const hasPreview=!!(snapshot&&(snapshot.info.tile||snapshot.info.image))
    if(group==='21st'&&snapshot&&!hasPreview&&onlyPreviews)continue
    if(!category||category===key)scope.push(entry)
    if(include&&!include(entry))continue
    counts[key]=(counts[key]??0)+1
    if(group==='21st'&&hasPreview&&(!category||category===key))previews++
    if(!category||category===key)filtered.push(entry)
  }
  const popularity=new Map(ranking.map((id,i)=>[id,i]))
  const editorial=new Map(picks.map((id,i)=>[id,i]))
  const order=sort==='latest'?recent:curated
  const readiness=(e:SnapshotEntry)=>e.info.tile||e.info.image?0:e.info.issue||!e.info.count?2:1
  const snapshotsFirst=sort==='latest'||group==='21st'
  const added=(e:Result)=>e.kind==='creator'?e.work.published||0:e.kind==='snapshot'?e.info.importedAt||0:0
  filtered.sort((a,b)=>{
    if(sort==='popular') {
      const score=(popularity.get(a.id)??ranking.length)-(popularity.get(b.id)??ranking.length)
      if(score)return score
    }
    if(sort==='latest') {
      const difference=added(b)-added(a)
      if(difference)return difference
    }
    // Popularity and publishing dates are explicit choices. Relevance breaks
    // their ties and is the primary sort for a default search.
    if(searching && scores) {
      const difference=(scores.get(b.id)??0)-(scores.get(a.id)??0)
      if(difference)return difference
      if(sort==='featured'&&editorial.size) {
        const priority=(editorial.get(a.id)??editorial.size)-(editorial.get(b.id)??editorial.size)
        if(priority)return priority
      }
    }
    if(sort==='latest'&&(a.kind==='creator'||b.kind==='creator'))return Number(b.kind==='creator')-Number(a.kind==='creator')
    if(a.kind==='snapshot'&&b.kind==='snapshot')return sort==='featured'?readiness(a)-readiness(b):0
    if(a.kind==='snapshot'||b.kind==='snapshot')return (a.kind==='snapshot')===snapshotsFirst?-1:1
    return rank(order,a.slug)-rank(order,b.slug)
  })
  if(sort==='featured'&&group==='all'&&!searching) {
    const start=filtered.findIndex(item=>item.kind==='snapshot')
    if(start>=pageSize)filtered.splice(9,0,...filtered.splice(start,6))
    if(!category) {
      const works=filtered.filter(e=>e.kind==='creator').slice(0,3)
      for(const post of works)filtered.splice(filtered.indexOf(post),1)
      if(works.length)filtered.splice(3,0,...works)
    }
  }
  if(sort==='featured'&&editorial.size&&(!searching||!scores))filtered.sort((a,b)=>(editorial.get(a.id)??100)-(editorial.get(b.id)??100))
  return {counts,sources,filtered,previews,quiet:sort==='popular'&&filtered.length>0&&!filtered.some(e=>popularity.has(e.id)),scope}
}

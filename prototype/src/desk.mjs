import { randomUUID } from 'node:crypto'

// Private, server-dated metadata lives beside each account's existing ID lists.
// Legacy imports keep their ordering. An unknown date never becomes "today".
export function dateRecords(current, next, action, now=Date.now()) {
  const meta=current._desk || {}
  const savedAt={...meta.savedAt}, recentAt={...meta.recentAt}
  const saved=new Set(next.saved), recent=new Set(next.recent)
  const original=new Set(current.saved)
  const visited=new Set(current.recent)
  for (const id of saved) if (!original.has(id)) savedAt[id]=now
  for (const id of recent) if (!visited.has(id)||id===action.visit) recentAt[id]=now
  for (const id of Object.keys(savedAt)) if (!saved.has(id)) delete savedAt[id]
  for (const id of Object.keys(recentAt)) if (!recent.has(id)) delete recentAt[id]
  const folders=(meta.folders || []).map(f=>({...f,items:f.items.filter(id=>saved.has(id))}))
  return {...next,_desk:{savedAt,recentAt,folders,paused:!!meta.paused}}
}

export function editDesk(current, data, library, check, now=Date.now()) {
  const {action,id,folder}=data
  const state=dateRecords(current,current,{},now)
  const meta=state._desk
  const list=meta.folders
  const target=list.find(f=>f.id===folder)
  const visible=()=>check(typeof id==='string' && library.valid(id),'资源不可用，请刷新页面。',404)
  if (action==='save') {
    visible()
    if (!state.saved.includes(id)) state.saved=[id,...state.saved]
  } else if (action==='unsave'||action==='forget') {
    const key=action==='unsave'?'saved':'recent'
    check(typeof id==='string' && id.length<=150,'资源编号无效')
    state[key]=state[key].filter(x=>x!==id)
  } else if (action==='clear') {
    state.recent=[]
  } else if (action==='pause') {
    check(typeof data.paused==='boolean','设置无效')
    meta.paused=data.paused
  } else if (action==='newFolder'||action==='rename') {
    const name=typeof data.name==='string'?data.name.normalize('NFKC').trim():''
    check(name && [...name].length<=32 && !/[\x00-\x1f\x7f]/.test(name),'收藏夹名字需在 1 至 32 字之间')
    check(!list.some(f=>f.name.toLowerCase()===name.toLowerCase() && (action==='newFolder'||f!==target)), '收藏夹已存在',409)
    if (action==='newFolder') {
      check(list.length<40,'每人最多创建 40 个收藏夹')
      if (id!==undefined) {
        visible()
        check(state.saved.includes(id),'请先收藏该资源',409)
      }
      list.unshift({id:randomUUID(),name,items:id===undefined?[]:[id]})
    } else {
      check(target,'收藏夹不存在',404)
      target.name=name
    }
  } else if (action==='deleteFolder') {
    check(target,'收藏夹不存在',404)
    meta.folders=list.filter(f=>f!==target)
  } else if (action==='file') {
    check(target,'收藏夹不存在',404)
    check(typeof data.include==='boolean' && state.saved.includes(id),'请先收藏该资源',409)
    target.items=target.items.filter(x=>x!==id)
    if (data.include) target.items.unshift(id)
  } else check(false,'不支持此操作',400)
  return dateRecords({...current,_desk:meta},state,{},now)
}

export function readDesk(state,publication,works) {
  const {saved, recent, _desk={}}=state
  const lookup=publication.lookup()
  const records=[]
  for (const id of new Set([...saved,...recent])) {
    const item=lookup.get(id)
    if (item && publication.visible(id)) records.push(item)
  }
  return {saved,recent,records,works,folders:_desk.folders||[],paused:!!_desk.paused,
    savedAt:_desk.savedAt||{},recentAt:_desk.recentAt||{}}
}

// An enabled account can contribute at most one active bookmark to a work.
// Time windows use Beijing calendar days; private browsing history never enters ranking.
export function charts(db, publication) {
  const votes=db.prepare("SELECT s.value AS id,COUNT(DISTINCT a.id) AS saves "+
    "FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id, json_each(a.state,'$.saved') s "+
    "WHERE COALESCE(p.disabled,0)=0 AND NOT EXISTS(SELECT 1 FROM ops.works w WHERE w.id=s.value AND w.owner=a.id) "+
    "AND (?=0 OR json_extract(a.state,'$._desk.savedAt.'||s.value)>=?) "+
    "GROUP BY s.value HAVING COUNT(DISTINCT a.id)>=3 ORDER BY saves DESC,s.value ASC")
  const dataVersion=db.prepare('PRAGMA main.data_version')
  const changeVersion=db.prepare('PRAGMA ops.data_version')
  const cache=new Map()
  function rank(days=0,now=Date.now()) {
    const day=86400000,offset=28800000
    const since=days ? (Math.floor((now+offset)/day)-days+1)*day-offset : 0
    const key=[since,publication.revision(),dataVersion.get().data_version,changeVersion.get().data_version].join('-')
    let prior=cache.get(days)
    if (prior?.key!==key) {
      prior={key,rows:votes.all(since,since)}
      cache.set(days,prior)
    }
    const lookup=publication.lookup()
    return prior.rows.filter(r=>lookup.has(r.id)&&publication.visible(r.id))
  }
  return {
    clear:()=>cache.clear(),
    rank,
    list(params,check) {
      const window=params.get('days')||'all'
      const kind=params.get('kind')||'all'
      check(['7','30','all'].includes(window)&&['all','component','site','inspiration'].includes(kind),'不支持该榜单')
      const lookup=publication.lookup()
      const rows=rank(window==='all'?0:Number(window))
      const result=[]
      for (const {id,saves} of rows) {
        const entry=lookup.get(id)
        if (kind!=='all' && entry.kind!==kind) continue
        result.push({...entry,saves})
        if (result.length===60) break
      }
      return {items:result,threshold:3}
    },
  }
}

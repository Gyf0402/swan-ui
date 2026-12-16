import { key,day } from './community-store.mjs'

// Scheduled editions are an ordered subset of the live editorial picks.
// Only IDs are stored. Withdrawing a resource also removes it from the
// front page and the public feed, even in the middle of a campaign.
export function editions(ctx,editor,clock=Date.now){
  const {get,rows,run,tx,text,check,change,audit,role}=ctx
  const state=(row,now)=>!row.scheduled?'draft':now<row.starts?'next':now>=row.ends?'ended':'live'
  function discover(){
    const now=clock(),items=editor.spots()
    const active=get('SELECT id,title,summary,tone,items,starts,ends,revision FROM ops.features WHERE scheduled=1 AND starts<=? AND ends>? ORDER BY starts DESC LIMIT 1',now,now)
    const next=get('SELECT MIN(starts) upcoming FROM ops.features WHERE scheduled=1 AND starts>?',now).upcoming
    const ids=new Set(items.map(w=>w.id))
    const picks=active?JSON.parse(active.items).filter(id=>ids.has(id)):[]
    const feature=picks.length>=3?{...active,items:picks}:null
    const recheck=active?.ends||next
    return {items,feature,refreshIn:recheck?Math.max(1,Math.ceil((recheck-now)/1000)):null}
  }
  function board(){
    const now=clock()
    const picks=editor.spots()
    const ids=new Set(picks.map(w=>w.id))
    const entries=rows('SELECT * FROM ops.features ORDER BY scheduled AND ends>? DESC,starts DESC,updated DESC LIMIT 100',now)
    return {now,picks:picks.map(({id,title,author,path,source})=>({id,title,author,path,source})),
      entries:entries.map(row=>{
        const items=JSON.parse(row.items)
        return {...row,items,state:state(row,now),missing:items.filter(id=>!ids.has(id)).length}
      })}
  }
  function manage(actor,body){
    role(actor)
    if(!body)return board()
    return tx(()=>{
      const now=clock(),{action}=body
      const id=text(body.id,20)
      const old=id&&get('SELECT * FROM ops.features WHERE id=?',id)
      check(!id||old&&old.revision===body.revision,'专题已更新或已移除，请重新打开。',409)
      if(action==='remove'||action==='pause'){
        check(old,'找不到专题。',404)
        if(action==='remove'){
          check(!old.scheduled||old.ends<=now,'请先撤下已发布的专题。',409)
          run('DELETE FROM ops.features WHERE id=?',id)
        }else run('UPDATE ops.features SET scheduled=0,revision=revision+1,updated=? WHERE id=?',now,id)
        audit(actor,action==='pause'?'撤下专题':'删除专题',id)
        change()
        return {ok:true,id}
      }
      check(action==='draft'||action==='schedule','请选择保存方式。')
      const scheduled=action==='schedule'
      check(!old||!old.scheduled||scheduled||old.ends<=now,'撤下专题后才能保存为草稿。',409)
      const title=text(body.title,54,true),summary=text(body.summary,160)
      const {items,starts,ends,tone}=body
      check(['sea','iris','citrus','ink'].includes(tone),'请选择专题色。')
      check(Array.isArray(items)&&items.length<=9&&items.length===new Set(items).size&&items.every(id=>typeof id==='string'&&id.length<=192),'最多可选 9 项不重复的资源。')
      const live=new Set(editor.spots().map(w=>w.id))
      check(items.every(id=>live.has(id)),'部分资源已下架或不在编辑精选中，请移除后再保存。',409)
      check(Number.isSafeInteger(starts)&&Number.isSafeInteger(ends)&&starts>=0&&ends>starts&&ends<=now+730*day&&ends-starts<=183*day,
        '请核对起止时间。单个专题最长可展示 183 天。')
      check(old||get('SELECT COUNT(*) n FROM ops.features').n<100,'已有 100 期专题，请先清理过期内容。',409)
      if(scheduled){
        check(items.length>=3,'至少选择 3 个可见资源才能发布。')
        check(ends>now,'结束时间应晚于当前时间。')
        check(!get('SELECT 1 FROM ops.features WHERE scheduled=1 AND id<>? AND starts<? AND ends>?',id,ends,Math.max(starts,now)),
          '首页同一时间只展示一期专题，请调整起止时间。',409)
      }
      const target=id||key()
      run('INSERT OR REPLACE INTO ops.features VALUES(?,?,?,?,?,?,?,?,?,?)',
        target,title,summary,tone,JSON.stringify(items),starts,ends,+scheduled,now,(old?.revision||0)+1)
      audit(actor,scheduled?starts>now?'定时发布专题':'发布专题':'保存专题草稿',target,items.length+' 项资源')
      if(scheduled||old?.scheduled)change()
      return {ok:true,id:target}
    })
  }
  return {manage,discover}
}

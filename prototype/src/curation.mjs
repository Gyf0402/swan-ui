import { key,day } from './community-store.mjs'
import { createHash } from 'node:crypto'
import { categories,classify } from '../../liquid-glass/src/site/collection/classify.ts'
import { collection } from '../../liquid-glass/src/site/collection/catalog.ts'
import { cleanCover } from './studio-content.mjs'
import { paths } from './source-index.mjs'
import { ensureGrowthSchema } from './creator-network.mjs'

// An administrator may add a source for manual recommendations. Network
// requests only ever go to these fixed, public, metadata-only endpoints.
export const feeds={
  shadcn:{name:'shadcn/ui',url:'https://ui.shadcn.com',include:/^\/docs\/components\/radix\/[\w-]+$/},
  animate:{name:'Animate UI',url:'https://animate-ui.com',include:/^\/docs\/(?:backgrounds|components|primitives|effects)\/[\w/-]+$/},
  reactbits:{name:'React Bits',url:'https://reactbits.dev',include:/^\/(?:animations|text-animations|components|backgrounds)\/[\w-]+$/},
}
export function canonical(source){
  const url=new URL(source)
  url.hash=''
  url.hostname=url.hostname.toLowerCase().replace(/^www\./,'')
  url.pathname=url.pathname.replace(/\/+$/,'')||'/'
  for(const key of [...url.searchParams.keys()])if(/^(utm_.*|ref|fbclid|gclid|from|spm)$/i.test(key))url.searchParams.delete(key)
  url.searchParams.sort()
  return url.href
}
const hostname=v=>new URL(v).hostname.replace(/^www\./,'')
export function candidateUrl(source,check){
  const original=new URL(source)
  const clean=new URL(canonical(source))
  clean.hostname=original.hostname
  check(![...original.searchParams.keys()].some(k=>/token|authorization|credential|secret|passw|session|api.?key|signature|^sig$/i.test(k)),
    '请使用不含密钥或临时凭据的公开链接。')
  check(clean.href.length<=650,'公开链接过长。')
  return clean.href
}
const curatedSources=new Set(collection.filter(w=>w.kind==='community'&&w.sample.source?.startsWith('https:')).map(w=>canonical(w.sample.source)))
function entry(spec,path){
  const parts=path.split('/').filter(Boolean),last=parts.pop()
  const title=last.replaceAll('-',' ').replace(/\b[a-z]/g,s=>s.toUpperCase()).slice(0,72)
  return {source:spec.url+path,title,category:classify({title,slug:last,description:parts.join(' ')})}
}
export async function fetchDirectory(id) {
  const spec=Object.hasOwn(feeds,id)&&feeds[id]
  if(!spec)throw Error('Unknown source')
  const response=await fetch(spec.url+'/sitemap.xml',{headers:{accept:'application/xml,text/xml'},redirect:'error',signal:AbortSignal.timeout(18000)})
  if(!response.ok||!response.body)throw Error('Unavailable source')
  const chunks=[]
  let bytes=0
  for await (const part of response.body){
    if((bytes+=part.length)>2_000_000)throw Error('Oversized index')
    chunks.push(part)
  }
  const xml=Buffer.concat(chunks).toString()
  // Never evaluate XML directives, script or HTML from the source.
  const result=[]
  for(const m of xml.matchAll(/<loc>\s*(https:\/\/[^\s<]{3,620})\s*<\/loc>/gi)){
    const u=URL.canParse(m[1])?new URL(m[1]):null
    if(!u||u.origin!==spec.url||!spec.include.test(u.pathname)||u.username||u.password)continue
    result.push(entry(spec,u.pathname))
    if(result.length>=600)break
  }
  if(!result.length)throw Error('No eligible URLs')
  return result
}

export function curator(ctx,readDirectory=fetchDirectory) {
  const {get,rows,run,tx,role,text,link,check,audit,change,studio,publishing,notify,active,identity,ops}=ctx
  ensureGrowthSchema(ctx)
  for(const [id,spec] of Object.entries(feeds)){
    run("INSERT OR IGNORE INTO ops.channels VALUES(?,?,?,?,1,0,NULL,'')",id,spec.name,spec.url,id)
  }
  if(!get("SELECT 1 FROM ops.preferences WHERE name='picked'")){
    const presets=['sample-orbit-study','sample-signal-data-grid','sample-tilt-pass','sample-budget-range-slider','sample-spring-drag','sample-quick-command']
    presets.forEach((id,i)=>run("INSERT OR IGNORE INTO ops.spotlight VALUES(?,'','system',?)",id,Date.now()-i*100))
    ctx.put('picked',{initialized:true})
  }
  const workSources=()=>rows("SELECT w.id,json_extract(w.summary,'$.source') source FROM ops.works w WHERE w.status IN ('pending','published') AND json_extract(w.summary,'$.origin')='find' UNION SELECT e.id,json_extract(e.summary,'$.source') FROM ops.editions e WHERE json_extract(e.summary,'$.origin')='find'")
  function duplicate(url,ignore) {
    const normalized=canonical(url)
    return curatedSources.has(normalized)||workSources().some(r=>r.id!==ignore&&r.source&&canonical(r.source)===normalized)
  }
  function submission(work,id) {
    if(work.origin==='find')check(!duplicate(work.source,id),'该来源已被收录或正在审核。请先搜索已有作品。',409)
  }
  // A published edition stays online during review of an update. Keep both
  // URLs reserved until that review finishes, including user-originated finds.
  function reconcile(id) {
    const links=new Set(rows(`SELECT json_extract(summary,'$.source') source FROM ops.works
      WHERE id=? AND status='pending' AND json_extract(summary,'$.origin')='find'
      UNION SELECT json_extract(summary,'$.source') FROM ops.editions
      WHERE id=? AND json_extract(summary,'$.origin')='find'`,id,id).filter(r=>r.source).map(r=>canonical(r.source)))
    for(const old of rows("SELECT canonical FROM ops.candidates WHERE work=? AND state='submitted'",id)){
      if(!links.has(old.canonical))run("UPDATE ops.candidates SET state='new',reviewed=NULL,work='' WHERE canonical=?",old.canonical)
    }
    for(const link of links)run("UPDATE ops.candidates SET state='submitted',reviewed=?,work=? WHERE canonical=? AND state='new'",Date.now(),id,link)
  }
  function append(id,items) {
    const known=new Set([...curatedSources,...workSources().filter(x=>x.source).map(x=>canonical(x.source))])
    let count=0
    for(const item of items){
      const source=candidateUrl(link(item.source,true),check),normal=canonical(source)
      if(known.has(normal))continue
      const title=text(item.title,72,true)
      const category=Object.hasOwn(categories,item.category)?item.category:classify({title})
      count+=Number(run("INSERT OR IGNORE INTO ops.candidates VALUES(?,?,?,?,?,?,?,?,'new','',NULL)",
        key(),id,title,source,normal,text(item.note,400),category,Date.now()).changes)
    }
    return {added:count,duplicates:items.length-count}
  }
  // Paste-only TSV. No external requests, scraping, uploads or publication.
  // Recreate the preview under the write lock before applying the selection.
  function batch(actor,body){
    check(typeof body.lines==='string'&&body.lines.length<=65000,'请缩短每批内容。')
    const lines=body.lines.split(/\r\n?|\n/).map((line,i)=>({line,index:i+1})).filter(v=>v.line.trim())
    check(lines.length&&lines.length<=100,'每批可检查 1 至 100 行。')
    const byHost=new Map()
    for(const channel of rows('SELECT id,url,name,active FROM ops.channels ORDER BY active DESC, rowid')){
      const host=hostname(channel.url)
      if(!byHost.has(host))byHost.set(host,channel)
    }
    const seen=new Set([...curatedSources,...workSources().filter(x=>x.source).map(x=>canonical(x.source))])
    const entries=lines.map(({line,index})=>{
      try{
        const [raw,label,note,...extra]=line.split('\t').map(v=>v.trim())
        if(extra.some(Boolean)||/\s/.test(raw))return {index,state:'invalid',reason:'列格式有误'}
        const source=candidateUrl(link(raw,true),check)
        const origin=byHost.get(hostname(source))
        const url=new URL(source)
        if(!origin||!origin.active)return {index,state:'unknown',reason:origin?'来源已暂停':'尚未登记来源',domain:url.hostname}
        const normalized=canonical(source)
        const title=text(label||decodeURIComponent(url.pathname.split('/').filter(Boolean).pop()||origin.name)
          .replace(/[-_]+/g,' ').trim().slice(0,72)||origin.name,72,true)
        const cleanNote=text(note,400)
        const known=seen.has(normalized)||get('SELECT 1 FROM ops.candidates WHERE canonical=?',normalized)
        seen.add(normalized)
        return {index,source,title,note:cleanNote,category:classify({title,description:url.pathname}),
          channel:origin.id,domain:origin.name,state:known?'duplicate':'new',reason:known?'重复链接':''}
      }catch(error){
        if(error.status!==400&&!(error instanceof URIError))throw error
        // Never echo a rejected row or private URL back into a report.
        return {index,state:'invalid',reason:'请核对公开地址、标题或备注'}
      }
    })
    const signature=createHash('sha256').update(JSON.stringify(entries)).digest('hex')
    if(body.action==='inspect')return {entries,signature}
    check(body.signature===signature,'来源、内容或候选状态已变化，请重新检查。',409)
    const chosen=new Set(body.selected)
    check(Array.isArray(body.selected)&&chosen.size>0&&chosen.size===body.selected.length,'请勾选待加入的链接。')
    const selected=entries.filter(v=>v.state==='new'&&chosen.has(v.index))
    check(selected.length===chosen.size,'只可选择可加入的链接。',409)
    for(const row of selected){
      run("INSERT INTO ops.candidates VALUES(?,?,?,?,?,?,?,?,'new','',NULL)",
        key(),row.channel,row.title,row.source,canonical(row.source),row.note,row.category,Date.now())
    }
    audit(actor,'批量添加候选',selected.length+' 条','来源 '+new Set(selected.map(v=>v.channel)).size+' 个')
    return {added:selected.length}
  }
  const busy=new Set()
  // A recommendation is an editorial lead only. A public URL never creates
  // an outbound sync target, downloads content or publishes a work.
  function accept(actor,{url,title}){
    role(actor)
    const host=value=>new URL(value).hostname.replace(/^www\./,'')
    const channel=rows('SELECT * FROM ops.channels WHERE active=1 ORDER BY rowid').find(c=>host(c.url)===host(url))
    check(channel,'请先在来源管理登记并启用同域名来源。',409)
    const normalized=canonical(url)
    check(append(channel.id,[{source:url,title}]).added,'链接已进入候选池、审核或收录，请直接回复处理结果。',409)
    const id=get('SELECT id FROM ops.candidates WHERE canonical=?',normalized).id
    audit(actor,'采纳资源推荐',id,channel.name)
    return id
  }
  if(!get("SELECT 1 FROM ops.preferences WHERE name='source-2026-12'"))tx(()=>{
    for(const [id,routes] of Object.entries(paths)){
      const spec=feeds[id]
      append(id,routes.filter(path=>spec.include.test(path)).map(path=>entry(spec,path)))
    }
    ctx.put('source-2026-12',{initialized:true})
  })
  if(!get("SELECT 1 FROM ops.preferences WHERE name='matched-sources'"))tx(()=>{
    const ids=new Set(rows("SELECT DISTINCT work FROM ops.candidates WHERE state='submitted'").map(row=>row.work))
    for(const row of workSources())ids.add(row.id)
    for(const id of ids)reconcile(id)
    ctx.put('matched-sources',{initialized:true})
  })
  let stopped=false
  const channel=id=>typeof id==='string'&&get('SELECT * FROM ops.channels WHERE id=?',id)
  async function sync(id,member){
    const source=channel(id)
    check(source?.active&&Object.hasOwn(feeds,source.feed),'来源已暂停或只支持手动添加。')
    check(!busy.has(id),'此来源正在更新。',409)
    busy.add(id)
    try{
      let items
      try{items=await readDirectory(source.feed)}
      catch{
        if(!stopped)run("UPDATE ops.channels SET checked=?,lastError='目录暂不可用，已保留现有候选。' WHERE id=?",Date.now(),id)
        check(false,'暂时读不到该来源，保留原有内容。',502)
      }
      if(stopped)return
      if(member)role(member())
      check(channel(id)?.active,'来源已暂停。',409)
      return tx(()=>{
        const result=append(id,items)
        run("UPDATE ops.channels SET checked=?,lastError='' WHERE id=?",Date.now(),id)
        audit(member?member():{id:'system',name:'系统'},'更新来源目录',source.name,'新增 '+result.added+' · 重复 '+result.duplicates)
        return result
      })
    }finally{busy.delete(id)}
  }
  const runDaily=()=>{
    if(stopped)return
    for(const c of rows("SELECT id FROM ops.channels WHERE active=1 AND auto=1 AND feed<>'' AND (checked IS NULL OR checked<=?)",Date.now()-day))void sync(c.id).catch(()=>{})
  }
  const timer=ctx.autoSources?setInterval(runDaily,3600000):null
  if(timer){timer.unref();queueMicrotask(runDaily)}
  function spots(){
    const lookup=publishing.lookup()
    return rows('SELECT work,note FROM ops.spotlight ORDER BY updated DESC,work').flatMap(r=>{
      const entry=lookup.get(r.work)
      return entry&&publishing.visible(r.work)?[{...entry,editorNote:r.note}]:[]
    })
  }
  function board(params) {
    const scope=params.get('channel')||''
    const state=params.get('state')||'new'
    const q=(params.get('q')||'').trim().toLowerCase().slice(0,100)
    const page=Math.max(1,Math.min(10000,Number.parseInt(params.get('page')||'1',10)||1))
    const filter=" FROM ops.candidates c WHERE (?='' OR c.channel=?) AND c.state=? AND instr(lower(c.title||' '||c.source),?)>0"
    const args=[scope,scope,state,q]
    const items=rows('SELECT c.*'+filter+' ORDER BY created DESC,title,id LIMIT 20 OFFSET ?',...args,(page-1)*20)
    const picks=rows('SELECT work,note,updated FROM ops.spotlight ORDER BY updated DESC,work')
    const lookup=publishing.lookup()
    const shorten=row=>({id:row.id,title:row.title,author:row.author,source:row.source,path:row.path})
    const person=owner=>{
      const profile=get('SELECT handle,nickname FROM ops.profiles WHERE owner=?',owner)
      return {handle:profile?.handle||'',nickname:profile?.nickname||'社区成员'}
    }
    const titleOf=id=>lookup.get(id)?.title||id
    const results=[]
    for(const row of lookup.values()){
      if(publishing.visible(row.id)&&(!q||[row.title,row.author,row.id].join(' ').toLowerCase().includes(q)))results.push(shorten(row))
      if(results.length>=24)break
    }
    const comments=rows(`SELECT c.id,c.work,c.owner,c.parent,c.body,c.created,c.updated,c.state,c.reason,
      (SELECT COUNT(*) FROM ops.comment_reports r WHERE r.comment=c.id AND r.closed IS NULL) reports
      FROM ops.work_comments c ORDER BY reports>0 DESC,c.created DESC LIMIT 40`).map(row=>({
        ...row,author:person(row.owner),workTitle:titleOf(row.work)
      }))
    const commentReports=rows(`SELECT r.id,r.comment,r.reporter,r.reason,r.note,r.sent,
      c.work,c.body,c.state,c.owner FROM ops.comment_reports r
      JOIN ops.work_comments c ON c.id=r.comment WHERE r.closed IS NULL ORDER BY r.sent LIMIT 30`).map(row=>({
        ...row,author:person(row.owner),reporterProfile:person(row.reporter),workTitle:titleOf(row.work)
      }))
    const workReports=rows(`SELECT ticket,work,reporter,reason,note,sent,edition
      FROM ops.reports WHERE closed IS NULL ORDER BY sent LIMIT 20`).map(row=>({
        ...row,title:titleOf(row.work),reporterProfile:person(row.reporter)
      }))
    const collections=rows(`SELECT c.id,c.owner,c.title,c.description,c.kind,c.visibility,c.state,c.created,c.updated,c.published,c.reason,
      (SELECT COUNT(*) FROM ops.collection_items i WHERE i.collection=c.id) items
      FROM ops.public_collections c ORDER BY (c.state='pending') DESC,c.updated DESC LIMIT 60`).map(row=>({
        ...row,ownerProfile:person(row.owner)
      }))
    const challenges=rows(`SELECT c.id,c.owner,c.title,c.brief,c.rules,c.theme,c.state,c.starts,c.ends,c.featured,c.created,c.updated,c.published,
      (SELECT COUNT(*) FROM ops.challenge_entries e WHERE e.challenge=c.id) entries,
      (SELECT COUNT(*) FROM ops.challenge_entries e WHERE e.challenge=c.id AND e.state='pending') pending
      FROM ops.challenges c ORDER BY (c.state='open') DESC,c.ends DESC,c.updated DESC LIMIT 30`).map(row=>({
        ...row,ownerProfile:person(row.owner)
      }))
    const entries=rows(`SELECT e.id,e.challenge,e.work,e.owner,e.note,e.state,e.created,e.reviewed,e.featured,c.title challengeTitle
      FROM ops.challenge_entries e JOIN ops.challenges c ON c.id=e.challenge
      ORDER BY (e.state='pending') DESC,e.created DESC LIMIT 80`).map(row=>({
        ...row,author:person(row.owner),workTitle:titleOf(row.work)
      }))
    const pendingEntries=entries.filter(row=>row.state==='pending')
    return {channels:rows('SELECT s.*,(SELECT COUNT(*) FROM ops.candidates c WHERE c.channel=s.id AND c.state=\'new\') total FROM ops.channels s ORDER BY s.rowid'),
      items,page,total:get('SELECT COUNT(*) n'+filter,...args).n,results,
      picks:picks.map(p=>({...p,title:lookup.get(p.work)?.title||p.work,online:lookup.has(p.work)&&publishing.visible(p.work)})),
      comments,commentReports,workReports,collections,challenges,entries,pendingEntries,
      moderation:{comments:comments.filter(row=>row.reports>0||row.state==='hidden').length,
        commentReports:commentReports.length,workReports:workReports.length,
        collections:collections.filter(row=>row.state==='pending').length,
        entries:pendingEntries.length}}
  }
  const challengeStates=['draft','open','review','closed']
  function collectionReview(actor,body){
    const item=typeof body.id==='string'&&get('SELECT * FROM ops.public_collections WHERE id=?',body.id)
    check(item,'没有这个公开作品集。',404)
      check(item.owner!==actor.id,'不能审核自己的主题合集。',403)
    const decision=body.decision
    check(['approve','reject','hide','restore'].includes(decision),'请选择有效的合集处理方式。')
    const reason=text(body.reason,240,decision==='reject')
    const now=Date.now()
    if(decision==='approve'){
      check(item.state==='pending','只有待审核合集可以通过。',409)
      run("UPDATE ops.public_collections SET state='published',visibility='public',published=?,updated=?,reviewer=?,reason='' WHERE id=?",now,now,actor.id,item.id)
    }else if(decision==='reject'){
      check(item.state==='pending','只有待审核合集可以退回。',409)
      run("UPDATE ops.public_collections SET state='rejected',updated=?,reviewer=?,reason=? WHERE id=?",now,actor.id,reason,item.id)
    }else if(decision==='hide'){
      run("UPDATE ops.public_collections SET visibility='hidden',updated=?,reviewer=?,reason=? WHERE id=?",now,actor.id,reason,item.id)
    }else{
      check(item.state==='published'&&item.visibility==='hidden','只有已发布的隐藏合集可以恢复公开。',409)
      run("UPDATE ops.public_collections SET visibility='public',updated=?,reviewer=?,reason='' WHERE id=?",now,actor.id,item.id)
    }
    const labels={approve:'主题合集已通过',reject:'主题合集需修改',hide:'主题合集已隐藏',restore:'主题合集已恢复公开'}
    if(item.owner!==actor.id&&active(item.owner))notify(item.owner,'review',labels[decision],reason||item.title,'#albums')
    audit(actor,labels[decision],item.title,reason)
    change()
    return {ok:true,id:item.id}
  }
  function challengeSave(actor,body){
    const current=typeof body.id==='string'&&get('SELECT * FROM ops.challenges WHERE id=?',body.id)
    if(body.id!==undefined)check(current,'没有这个挑战。',404)
    const now=Date.now(),starts=body.starts===undefined?(current?.starts||now):body.starts,ends=body.ends===undefined?(current?.ends||now+7*day):body.ends
    check(Number.isSafeInteger(starts)&&Number.isSafeInteger(ends)&&starts<ends&&ends-starts>=3600000&&ends-starts<=366*day,'请核对开始和截止时间。')
    const state=body.state===undefined?(current?.state||'draft'):body.state
    check(challengeStates.includes(state),'请选择有效的征集状态。')
    if(current)check(state===current.state,'请使用开放、结束投稿或公布结果操作切换状态。',409)
    else check(state==='draft','新挑战请先保存为草稿，再开放征集。',409)
    if(state==='open')check(starts<=now&&ends>now,'只能在开始时间之后、截止时间之前开放征集。',409)
    const title=text(body.title===undefined?current?.title:body.title,48,true)
    const brief=text(body.brief===undefined?current?.brief:body.brief,600)
    const rules=text(body.rules===undefined?current?.rules:body.rules,900)
    const theme=text(body.theme===undefined?current?.theme:body.theme,32)
    const featured=body.featured===undefined?(current?!!current.featured:false):!!body.featured
    const id=current?current.id:key(),published=state==='draft'?current?.published||null:(current?.published||now)
    run(`INSERT INTO ops.challenges(id,owner,title,brief,rules,theme,state,starts,ends,featured,created,updated,published)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,brief=excluded.brief,rules=excluded.rules,theme=excluded.theme,
      state=excluded.state,starts=excluded.starts,ends=excluded.ends,featured=excluded.featured,
      updated=excluded.updated,published=excluded.published`,
      id,actor.id,title,brief,rules,theme,state,starts,ends,Number(featured),current?.created||now,now,published)
    audit(actor,current?'更新设计挑战':'创建设计挑战',title,state)
    change()
    return {ok:true,id}
  }
  function challengeState(actor,body){
    const item=typeof body.id==='string'&&get('SELECT * FROM ops.challenges WHERE id=?',body.id)
    check(item,'没有这个挑战。',404)
    const next=body.state
    check(challengeStates.includes(next)&&next!=='draft','请选择有效的征集状态。')
    const allowed={draft:['open'],open:['review','closed'],review:['open','closed'],closed:['review']}
    check(allowed[item.state]?.includes(next),'不能直接切换到该状态。',409)
    if(next==='open')check(item.starts<=Date.now()&&item.ends>Date.now(),'只能在开始时间之后、截止时间之前开放征集。',409)
    const now=Date.now()
    run('UPDATE ops.challenges SET state=?,updated=?,published=COALESCE(published,?) WHERE id=?',next,now,now,item.id)
    const labels={open:'开放挑战投稿',review:'结束投稿并进入评审',closed:'公布并结束挑战'}
    audit(actor,labels[next],item.title,'')
    change()
    return {ok:true,id:item.id,state:next}
  }
  function entryReview(actor,body){
    const entry=typeof body.id==='string'&&get(`SELECT e.*,c.title challengeTitle,c.state challengeState
      FROM ops.challenge_entries e JOIN ops.challenges c ON c.id=e.challenge WHERE e.id=?`,body.id)
    check(entry,'没有这条挑战投稿。',404)
    check(entry.owner!==actor.id,'不能审核自己的挑战投稿。',403)
    const decision=body.decision,now=Date.now()
    check(['approve','reject','feature','unfeature'].includes(decision),'请选择有效的投稿处理方式。')
    const reason=text(body.reason,300,decision==='reject')
    if(decision==='approve'||decision==='reject'){
      check(entry.state==='pending','这条投稿已经处理。',409)
      run('UPDATE ops.challenge_entries SET state=?,reviewed=?,reviewer=?,reason=? WHERE id=?',
        decision==='approve'?'approved':'rejected',now,actor.id,reason,entry.id)
    }else{
      check(entry.state==='approved','只有已通过的作品可以调整精选。',409)
      run('UPDATE ops.challenge_entries SET featured=? WHERE id=?',decision==='feature'?1:0,entry.id)
    }
    const label={approve:'挑战投稿已通过',reject:'挑战投稿需修改',feature:'作品已进入挑战精选',unfeature:'作品已移出挑战精选'}[decision]
    if(entry.owner!==actor.id&&active(entry.owner))notify(entry.owner,'review',label,
      entry.challengeTitle+(reason?' · '+reason:''),'/community?challenge='+entry.challenge)
    audit(actor,label,entry.challengeTitle,reason)
    change()
    return {ok:true,id:entry.id}
  }
  function commentModerate(actor,body){
    const item=typeof body.id==='string'&&get('SELECT * FROM ops.work_comments WHERE id=?',body.id)
    check(item,'评论已不存在。',404)
      check(item.owner!==actor.id,'不能审核自己的评论。',403)
    const decision=body.decision,reason=text(body.reason,180)
    check(['hide','restore','delete'].includes(decision),'请选择有效的评论处理方式。')
    const now=Date.now()
    if(decision==='hide'){
      check(item.state!=='deleted','评论已删除。',409)
      run("UPDATE ops.work_comments SET state='hidden',reason=?,reviewer=?,updated=? WHERE id=?",reason,actor.id,now,item.id)
    }else if(decision==='restore'){
      check(item.state==='hidden','只有已隐藏的评论可以恢复。',409)
      run("UPDATE ops.work_comments SET state='visible',reason='',reviewer=?,updated=? WHERE id=?",actor.id,now,item.id)
    }else{
      run("UPDATE ops.work_comments SET state='deleted',body='',reason=?,reviewer=?,updated=? WHERE id=?",reason,actor.id,now,item.id)
    }
    if(decision==='hide'||decision==='delete')
      run('UPDATE ops.comment_reports SET closed=?,resolution=?,reviewer=? WHERE comment=? AND closed IS NULL',now,decision,actor.id,item.id)
    const label={hide:'隐藏社区评论',restore:'恢复社区评论',delete:'删除社区评论'}[decision]
    if(decision!=='restore'&&item.owner!==actor.id&&active(item.owner))
      notify(item.owner,'follow',decision==='hide'?'你的评论已被隐藏':'你的评论已被删除',reason||'请遵守社区交流规范。','/community?item='+item.work)
    audit(actor,label,item.work,reason)
    return {ok:true,id:item.id}
  }
  function commentReportReview(actor,body){
    const report=typeof body.id==='string'&&get(`SELECT r.*,c.owner commentOwner,c.work,c.state commentState
      FROM ops.comment_reports r JOIN ops.work_comments c ON c.id=r.comment WHERE r.id=? AND r.closed IS NULL`,body.id)
    check(report,'举报已处理或不存在。',409)
      check(report.commentOwner!==actor.id,'不能审核针对自己评论的举报。',403)
    const decision=body.decision
    check(['hide','dismiss'].includes(decision),'请选择有效的举报处理方式。')
    const now=Date.now(),reason=text(body.reason,240)
    if(decision==='hide'){
      if(report.commentState==='visible'){
        run("UPDATE ops.work_comments SET state='hidden',reason=?,reviewer=?,updated=? WHERE id=?",reason||'经举报核实后隐藏',actor.id,now,report.comment)
        if(report.commentOwner!==actor.id&&active(report.commentOwner))
          notify(report.commentOwner,'follow','你的评论已被隐藏',reason||'经举报核实后隐藏','/community?item='+report.work)
      }
      run('UPDATE ops.comment_reports SET closed=?,resolution=?,reviewer=? WHERE comment=? AND closed IS NULL',
        now,report.commentState==='deleted'?'deleted':'hide',actor.id,report.comment)
    }else{
      run('UPDATE ops.comment_reports SET closed=?,resolution=?,reviewer=? WHERE id=?',now,'dismiss',actor.id,report.id)
    }
    audit(actor,decision==='hide'?'核实评论举报并隐藏':'驳回评论举报',report.comment,reason)
    return {ok:true,id:report.id}
  }
  function workReportReview(actor,body){
    const ticket=typeof body.ticket==='string'?body.ticket:body.id
      const report=typeof ticket==='string'&&get(`SELECT r.ticket,w.owner FROM ops.reports r
        LEFT JOIN ops.works w ON w.id=r.work WHERE r.ticket=? AND r.closed IS NULL`,ticket)
      check(report,'举报已处理或不存在。',409)
      check(report.owner!==actor.id,'不能处理自己作品的举报。',403)
    const decision=body.decision,reason=text(body.reason,400,decision==='hide')
    if(decision==='hide')return studio.decide(actor,{action:'hide',ticket,reason})
    check(decision==='dismiss','请选择有效的举报处理方式。')
    return studio.decide(actor,{action:'resolve',ticket,reason})
  }
  async function handle(actor,body,params,member) {
    role(actor)
    if(!body)return board(params)
    let result
    const {id,action}=body
    if(action==='channel'){
      const prev=channel(id)
      check(prev||!id,'来源不存在。',404)
      const name=text(body.name,40,true)
      const url=prev?.feed?prev.url:candidateUrl(link(body.url,true),check)
      check(!rows('SELECT id,url FROM ops.channels').some(c=>c.id!==id&&canonical(c.url)===canonical(url)),'此来源已存在。',409)
      const auto=!!prev?.feed&&!!body.auto
      run(`INSERT INTO ops.channels VALUES(?,?,?,?,?,?,NULL,'') ON CONFLICT(id) DO UPDATE SET name=excluded.name,
        url=excluded.url,active=excluded.active,auto=excluded.auto`,id||key(),name,url,prev?.feed||'',Number(body.active!==false),Number(auto))
      audit(actor,'维护设计来源',name,auto?'每日更新':'手动管理')
    }else if(action==='sync')result=await sync(id,member)
    else if(action==='inspect'||action==='batch'){
      if(action==='batch')check(Array.isArray(body.selected)&&body.selected.length<=100,'请检查选中行。')
      return action==='batch'?tx(()=>batch(actor,body)):batch(actor,body)
    }
    else if(action==='candidate'){
      const c=channel(id)
      check(c?.active,'来源不存在或已暂停。')
      const source=link(body.source,true)
      check(hostname(source)===hostname(c.url),'链接域名需与来源相同。')
      result=append(id,[body])
      check(result.added,'相同链接已存在，已去掉跟踪参数后去重。',409)
      audit(actor,'加入选题',c.name,body.title)
    }else if(action==='omit'||action==='reopen'){
      check(typeof id==='string','缺少条目。')
      const c=get('SELECT * FROM ops.candidates WHERE id=?',id)
      check(c&&(!c.work||!get('SELECT 1 FROM ops.works WHERE id=?',c.work)),'投稿已在处理，请前往作品管理。',409)
      if(action==='reopen')check(!duplicate(c.source),'该来源已被收录或正在审核。',409)
      run("UPDATE ops.candidates SET state=?,reviewed=?,work='' WHERE id=?",action==='omit'?'dismissed':'new',Date.now(),id)
      audit(actor,action==='omit'?'忽略选题':'恢复选题',c.title)
    }else if(action==='submit'){
      const cover=await cleanCover(body.cover,check)
      role(member())
      const c=typeof id==='string'&&get("SELECT * FROM ops.candidates WHERE id=? AND state='new'",id)
      check(c&&channel(c.channel)?.active,'选题状态已更改。',409)
      const source=channel(c.channel)
      const item=studio.save(actor,{action:'submit',work:{origin:'find',title:c.title,credit:'天鹅 UI 编辑部',
        source:c.source,description:body.description,category:body.category||c.category,tags:body.tags,
        author:body.author||source.name,kind:body.kind||'component',rights:body.rights}},cover)
      result={work:item.id}
    }else if(action==='pick'||action==='unpick'){
      check(typeof id==='string','缺少资源。')
      if(action==='pick'){
        const item=publishing.lookup().get(id)
        check(item&&publishing.visible(id),'请选择可访问的资源。')
        check(get('SELECT count(*) n FROM ops.spotlight WHERE work<>?',id).n<36,'精选最多 36 项。')
        run('INSERT OR REPLACE INTO ops.spotlight VALUES(?,?,?,?)',id,text(body.note,95),actor.id,Date.now())
      }else run('DELETE FROM ops.spotlight WHERE work=?',id)
      audit(actor,action==='pick'?'加入编辑精选':'移出编辑精选',id)
      change()
    }else if(action==='collectionReview'){
      result=collectionReview(actor,body)
    }else if(action==='challengeSave'){
      result=challengeSave(actor,body)
    }else if(action==='challengeState'){
      result=challengeState(actor,body)
    }else if(action==='entryReview'){
      result=entryReview(actor,body)
    }else if(action==='commentModerate'){
      result=commentModerate(actor,body)
    }else if(action==='commentReportReview'){
      result=commentReportReview(actor,body)
    }else if(action==='workReportReview'){
      result=workReportReview(actor,body)
    }else check(false,'未知的选题操作。')
    return {ok:true,...result}
  }
  return {handle,spots,submission,reconcile,accept,stop(){stopped=true;if(timer)clearInterval(timer)}}
}

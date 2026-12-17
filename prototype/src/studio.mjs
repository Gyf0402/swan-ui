import { createHash, randomBytes } from 'node:crypto'
import { categories } from '../../liquid-glass/src/site/collection/classify.ts'
import { workFields, limits, previewDocument, studioProject } from './studio-content.mjs'

const identifier=()=>randomBytes(10).toString('hex')
const valid=id=>typeof id==='string' && /^sw-[0-9a-f]{20}$/.test(id)
const workJoin=" FROM ops.works w JOIN main.accounts a ON a.id=w.owner LEFT JOIN ops.people p ON p.id=w.owner LEFT JOIN ops.editions e ON e.id=w.id LEFT JOIN ops.hidden h ON h.id=w.id "
const publicOnly=" e.id IS NOT NULL AND h.id IS NULL AND COALESCE(p.disabled,0)=0 "
const summary="w.id,w.creator,w.version,w.status,w.updated,w.reason,w.summary,w.cover IS NOT NULL AS picture,e.published,h.id IS NOT NULL AS hidden"
const clean=({summary,picture,hidden,...row})=>({...row,...JSON.parse(summary),picture:!!picture,hidden:!!hidden})
const labels={submit:'提交审核',withdraw:'撤回审核',unpublish:'撤下作品',approve:'通过投稿',reject:'退回投稿',hide:'处理举报并下架',resolve:'关闭举报'}
const reportReasons=['copyright','broken','unsafe','other']
const coverDigest=code=>createHash('sha256').update(code).digest('hex')
function atomic(db,fn) {
  db.exec('BEGIN IMMEDIATE')
  try {const result=fn();db.exec('COMMIT');return result}
  catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
}

export function openStudio(db,ops,check,hooks={}) {
  // Draft and public edition are deliberately distinct. Editing a published
  // item never changes the live HTML, cover or AI content until another review.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.works (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, creator TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('draft','pending','published','rejected')),
      version INTEGER NOT NULL, updated INTEGER NOT NULL, reason TEXT NOT NULL,
      summary TEXT NOT NULL, code TEXT NOT NULL, cover BLOB
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.works_owner ON works(owner,updated);
    CREATE INDEX IF NOT EXISTS ops.works_queue ON works(status,updated);
    CREATE TABLE IF NOT EXISTS ops.studio_history (
      id TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL,
      format TEXT NOT NULL, code TEXT NOT NULL, PRIMARY KEY(id,version)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.studio_art (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS ops.studio_clear_private AFTER DELETE ON works
    BEGIN
      DELETE FROM studio_history WHERE id=OLD.id;
      DELETE FROM studio_art WHERE id=OLD.id;
    END;
    CREATE TABLE IF NOT EXISTS ops.editions (
      id TEXT PRIMARY KEY, published INTEGER NOT NULL, summary TEXT NOT NULL,
      code TEXT NOT NULL, cover BLOB
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.reports (
      ticket TEXT PRIMARY KEY, work TEXT NOT NULL, reporter TEXT NOT NULL,
      reason TEXT NOT NULL, note TEXT NOT NULL, sent INTEGER NOT NULL, closed INTEGER,
      edition INTEGER NOT NULL
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS ops.open_ticket ON reports(work,reporter) WHERE closed IS NULL;
    CREATE INDEX IF NOT EXISTS ops.reports_queue ON reports(closed,sent);
  `)
  const latest=db.prepare('SELECT '+summary+workJoin+'WHERE w.owner=? ORDER BY w.updated DESC')
  const find=db.prepare('SELECT '+summary+',w.owner,w.code'+workJoin+'WHERE w.id=?')
  const live=db.prepare('SELECT w.id,w.creator,e.published,e.summary,e.code,e.cover IS NOT NULL AS picture'+workJoin+'WHERE '+publicOnly+' AND w.id=?')
  const list=db.prepare('SELECT w.id,w.creator,w.owner,e.published,e.summary,e.cover IS NOT NULL AS picture,h.id IS NOT NULL AS hidden'+workJoin+
    'WHERE e.id IS NOT NULL AND COALESCE(p.disabled,0)=0 ORDER BY e.published DESC,w.id')
  const change=db.prepare('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
  const audit=db.prepare('INSERT INTO ops.audit(actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?)')
  const userById=db.prepare('SELECT id,name FROM main.accounts WHERE id=?')
  const nowPublished=id=>!!db.prepare('SELECT 1'+workJoin+'WHERE '+publicOnly+' AND w.id=?').get(id)
  function signed(actor,admin=false) {
    const user=actor && userById.get(actor.id)
    check(user&&!ops.disabled(user.id),'请先登录',401)
    if (admin) {
      if (typeof hooks.authorizeAdmin === 'function') hooks.authorizeAdmin(user)
      else check(['editor','owner'].includes(ops.role(user.id)),'没有审核权限',403)
    }
    return user
  }
  const mine=id=>latest.all(id).map(clean)
  let last,listCache
  function index() {
    const version=ops.revision()
    if (version!==last) {
      last=version
      listCache=list.all().map(({owner,...row})=>{
        const work=clean(row)
        if(hooks.certified?.(owner))work.certified=true
        return work
      })
    }
    return listCache
  }
  function catalog() {
    return index().map(work=>({
      id:work.id,title:work.title,source:'creator',author:work.origin==='find'?work.author:work.credit,
      category:categories[work.category].zh,kind:work.kind,path:'/community?item='+work.id,work,
    }))
  }
  const detail=id=>{
    const row=valid(id)&&live.get(id)
    if (!row) return
    const {hidden,...item}=clean(row)
    if(hooks.certified||hooks.photo){
      const owner=find.get(id).owner
      if(hooks.certified?.(owner))item.certified=true
      const photo=hooks.photo?.(owner)
      if(photo)item.avatar=photo
    }
    return item
  }
  function checkParent(body,id) {
    if (!body.source.startsWith('/community?item=')) return
    const parentId=body.source.slice('/community?item='.length)
    const original=detail(parentId)
    check(id!==parentId&&original&&!original.price&&original.license!=='reference'&&original.origin!=='find'&&original.code,
      '原作不可二创或已撤下。',409)
    check(body.origin==='remix'&&body.author===original.credit,'请保留原作者署名。')
    check(body.license===original.license,'站内二创沿用原作许可。')
    body.originalLicense=original.license
    body.originalEdition=original.published
  }
  function contents(row) {
    const {owner,...item}=clean(row)
    return {...item,preview:item.format==='html' && item.code?attemptPreview(item.code):''}
  }
  function attemptPreview(code){
    try {return previewDocument(code,check)} catch {return ''}
  }
  function privateWork(actor,id) {
    const row=valid(id)&&find.get(id)
    check(row && row.owner===actor.id,'未找到作品',404)
    const art=row.picture&&db.prepare('SELECT digest FROM ops.studio_art WHERE id=?').get(id)
    return {...contents(row),coverStatus:art?(art.digest===coverDigest(row.code)?'preview':'stale'):undefined}
  }
  // History never leaves the author's authenticated editor. Store only changed
  // source and its rendering mode, with no images, pricing, or rights consent.
  function history(actor,{id,revision}) {
    signed(actor)
    const row=valid(id)&&find.get(id)
    check(row && row.owner===actor.id,'未找到作品',404)
    if(revision===undefined)return {items:db.prepare(
      'SELECT version,updated,format FROM ops.studio_history WHERE id=? ORDER BY version DESC LIMIT 10'
    ).all(id)}
    const item=Number.isSafeInteger(revision)&&db.prepare(
      'SELECT version,updated,format,code FROM ops.studio_history WHERE id=? AND version=?'
    ).get(id,revision)
    check(item,'未找到版本',404)
    return item
  }
  function remember(row,code,format){
    if(!row?.code)return
    const previous=JSON.parse(row.summary).format
    if(code===row.code&&format===previous)return
    db.prepare('INSERT INTO ops.studio_history VALUES (?,?,?,?,?)')
      .run(row.id,row.version,row.updated,previous,row.code)
    db.prepare('DELETE FROM ops.studio_history WHERE id=? AND version NOT IN (SELECT version FROM ops.studio_history WHERE id=? ORDER BY version DESC LIMIT 10)')
      .run(row.id,row.id)
  }
  const scopes=new Map()
  const previewScope=identifier()
  async function compile(actor,data,{signal,validateOnly=false,recheck}={}){
    signed(actor)
    signal?.throwIfAborted()
    if(data.format!=='code')return {preview:previewDocument(data.code,check)}
    const project=studioProject(data.code,check)
    const now=Date.now()
    if(scopes.size>500)for(const [key,bucket] of scopes)if(bucket.until<=now)scopes.delete(key)
    let slot=scopes.get(actor.id)
    if(!slot||slot.until<=now){
      check(scopes.size<10000,'工作台正在处理其他项目。',429)
      scopes.set(actor.id,slot={left:150,until:now+60000})
    }
    check(slot.left>0,'编译过于频繁，请稍后再试。',429)
    slot.left--
    const {renderProject}=await import('./studio-runtime.mjs')
    const result=await renderProject(project,data.known,check,{
      scope:previewScope+'/draft/'+actor.id,signal,validateOnly,compiler:hooks.studioCompiler,
    })
    signal?.throwIfAborted()
    const current=signed(recheck?recheck():actor)
    check(current.id===actor.id,'当前账号已改变，请刷新工作台',409)
    return result
  }
  async function publishedPreview(work,recheck){
    // The caller has already applied publication and purchase checks. Public
    // requests cannot supply source text or reference a private draft.
    check(work?.format==='code'&&work.code&&(!work.price||work.unlocked),'作品不可预览。',404)
    const project=studioProject(work.code,check)
    const {renderProject}=await import('./studio-runtime.mjs')
    const result=await renderProject(project,null,check,{
      scope:previewScope+'/edition/'+work.id+'/'+work.published,compiler:hooks.studioCompiler,
    })
    // A queued task can outlive an edition, a session, or a paid entitlement.
    const latest=detail(work.id)
    check(latest?.format==='code'&&latest.published===work.published&&latest.code===work.code,'作品不可预览。',404)
    const allowed=recheck?recheck(latest):work
    check(allowed?.code===work.code&&(!(allowed.price||latest.price)||allowed.unlocked),'作品不可预览。',404)
    return result
  }
  function asset(id,mode,actor) {
    check(valid(id),'找不到作品',404)
    if (mode==='preview') {
      const item=detail(id)
      check(item && item.format==='html','找不到预览',404)
      return previewDocument(item.code,check)
    }
    const row=mode==='cover'
      ?db.prepare('SELECT e.cover'+workJoin+'WHERE '+publicOnly+' AND w.id=?').get(id)
      :db.prepare("SELECT cover FROM ops.works WHERE id=? AND (owner=? OR (?=1 AND status<>'draft'))").get(id,actor.id,Number(hooks.isStaff?hooks.isStaff(actor):['owner','editor'].includes(ops.role(actor.id))))
    check(row?.cover,'找不到封面',404)
    return row.cover
  }
  const log=(actor,action,title,note)=>audit.run(actor.id,actor.name,labels[action],title,note,Date.now())
  function report(actor,input) {
    const item=detail(input.id)
    check(item,'作品不可用',404)
    check(reportReasons.includes(input.reason)&&typeof input.note==='string' && input.note.length<=480,'请填写有效的举报类型和说明。')
    check(db.prepare('SELECT COUNT(*) n FROM ops.reports WHERE reporter=? AND sent>?').get(actor.id,Date.now()-86400000).n<12,'提交过于频繁，请稍后再试。',429)
    const result=db.prepare('INSERT OR IGNORE INTO ops.reports(ticket,work,reporter,reason,note,sent,edition) VALUES (?,?,?,?,?,?,?)')
      .run(identifier(),item.id,actor.id,input.reason,input.note.trim(),Date.now(),item.published)
    return {ok:true,created:!!result.changes}
  }
  function save(actor,input,cover) {
    if(input.action==='history')return history(actor,input)
    return atomic(db,()=>{
      const by=signed(actor)
      const {id,version,action}=input
      if (action==='report') return report(by,input)
      check(['save','submit','withdraw','unpublish','delete'].includes(action),'不支持此操作')
      const row=valid(id)&&find.get(id)
      if (id!==undefined || (action!=='save'&&action!=='submit')) {
        check(row && row.owner===by.id,'未找到作品',404)
        check(row.version===version,'作品有更新，请刷新后重试。',409)
      }
      const now=Date.now()
      if (action==='withdraw') {
        check(row.status==='pending','当前没有待审稿件',409)
        db.prepare("UPDATE ops.works SET status='draft',version=version+1,updated=? WHERE id=?").run(now,id)
        log(by,action,JSON.parse(row.summary).title,id)
      } else if (action==='unpublish') {
        check(row.published && row.status!=='pending','请先撤回待审版本，再撤下作品。',409)
        db.prepare("UPDATE ops.works SET status='draft',version=version+1,updated=? WHERE id=?").run(now,id)
        db.prepare('DELETE FROM ops.editions WHERE id=?').run(id)
        change.run()
        log(by,action,JSON.parse(row.summary).title,id)
      } else if (action==='delete') {
        check(!row.published && row.status!=='pending','只能删除未发布且不在审核中的作品。',409)
        db.prepare('DELETE FROM ops.works WHERE id=?').run(id)
        db.prepare('DELETE FROM ops.hidden WHERE id=?').run(id)
        hooks.onEdition?.(id)
        return {ok:true}
      } else {
        check(!row||row.status!=='pending','请先撤回待审稿件。',409)
        const submit=action==='submit'
        const limitsRow=db.prepare("SELECT COUNT(*) n,SUM(status='pending') waiting FROM ops.works WHERE owner=?").get(by.id)
        check(!!row || limitsRow.n<limits.draft,'作品空间已满，请先整理草稿。',429)
        if (submit) {
          check(limitsRow.waiting<limits.pending,'已有多份作品等待审核，请稍后再试。',429)
          check(db.prepare("SELECT count(*) n FROM ops.audit WHERE actorId=? AND action='提交审核' AND time>?").get(by.id,now-86400000).n<18,'今日投稿已达上限。',429)
        }
        const picture=cover===undefined ? !!row?.picture : !!cover
        const {code,...body}=workFields(input.work,submit,picture,check)
        if(row&&JSON.parse(row.summary).price&&!input.work.price){
          check(input.confirmFree===true,'此操作将改为免费内容。请先明确确认公开源码。')
        }
        const key=row?.id || 'sw-'+identifier()
        hooks.priced?.(by,input.work,body,submit)
        if (submit) {
          checkParent(body,key)
          hooks.submitted?.(by,body,key)
        }
        const creator=row?.creator || hooks.identity?.(by.id) || db.prepare('SELECT creator FROM ops.works WHERE owner=? LIMIT 1').get(by.id)?.creator || identifier()
        const status=submit?'pending':'draft'
        if (row) {
          remember(row,code,body.format)
          db.prepare('UPDATE ops.works SET version=version+1,status=?,updated=?,reason=?,summary=?,code=? WHERE id=?')
            .run(status,now,submit?'':row.reason,JSON.stringify(body),code,key)
        } else {
          db.prepare('INSERT INTO ops.works VALUES (?,?,?,?,?,?,?,?,?,NULL)')
            .run(key,by.id,creator,status,1,now,'',JSON.stringify(body),code)
        }
        if (cover!==undefined) {
          db.prepare('UPDATE ops.works SET cover=? WHERE id=?').run(cover,key)
          if(cover&&['preview','stale'].includes(input.coverStatus)){
            db.prepare('INSERT OR REPLACE INTO ops.studio_art VALUES (?,?)').run(key,input.coverStatus==='preview'?coverDigest(code):'')
          }else db.prepare('DELETE FROM ops.studio_art WHERE id=?').run(key)
        }
        if (submit) hooks.onEdition?.(key)
        if (submit) log(by,action,body.title,key+' · 已确认发布权 · '+body.license+(body.ai?' · 允许 AI 接入':''))
        return {ok:true,id:key,version:(row?.version||0)+1,updated:now,picture,price:body.price||0}
      }
      hooks.onEdition?.(id)
      return {ok:true,id,version:version+1}
    })
  }

  function review(actor,params) {
    signed(actor,true)
    const item=params.get('item')
    if (item) {
      const row=valid(item)&&find.get(item)
      check(row && row.status!=='draft','稿件已撤回或不存在。',404)
      return {...contents(row),self:row.owner===actor.id}
    }
    const status=params.get('status')||'pending'
    check(['pending','published','rejected','reports'].includes(status),'筛选项无效。')
    const counts={pending:0,published:0,rejected:0,reports:0}
    for (const r of db.prepare("SELECT status,count(*) n FROM ops.works WHERE status<>'draft' GROUP BY status").all()) counts[r.status]=r.n
    counts.reports=db.prepare('SELECT count(*) n FROM ops.reports WHERE closed IS NULL').get().n
    const page=Math.max(1,Math.min(Math.ceil(counts[status]/12),Number(params.get('page')||1)))
    check(Number.isSafeInteger(page),'页码无效。')
    const offset=(page-1)*12
    const items=status==='reports'
      ? db.prepare('SELECT ticket,work AS id,reason,note,sent,edition FROM ops.reports WHERE closed IS NULL ORDER BY sent LIMIT 12 OFFSET ?')
        .all(offset).map(r=>({...r,work:detail(r.id)}))
      : db.prepare('SELECT '+summary+',w.owner'+workJoin+'WHERE w.status=? ORDER BY w.updated '+(status==='pending'?'ASC':'DESC')+',w.id LIMIT 12 OFFSET ?')
        .all(status,offset).map(({owner,...r})=>({...clean(r),self:owner===actor.id}))
    return {counts,items,page}
  }
  function decide(actor,input) {
    return atomic(db,()=>{
      const by=signed(actor,true)
      const {action,id,version,ticket}=input
      const reason=typeof input.reason==='string'?input.reason.trim():''
      check(reason.length<=400,'审核意见过长。')
      if (action==='hide' || action==='resolve') {
        const row=typeof ticket==='string'&&db.prepare('SELECT work,edition,reporter FROM ops.reports WHERE ticket=? AND closed IS NULL').get(ticket)
        check(row,'反馈已处理。',409)
        const item=detail(row.work)
        if (action==='hide') {
          check(item && item.published===row.edition,'公开版本有变更，请先重新核对。',409)
          check(reason,'请填写下架原因。')
          db.prepare('INSERT OR IGNORE INTO ops.hidden(id) VALUES(?)').run(row.work)
          db.prepare('UPDATE ops.works SET reason=?,version=version+1 WHERE id=?').run(reason,row.work)
          hooks.onVisibility?.(row.work,true,reason)
          change.run()
        }
        db.prepare('UPDATE ops.reports SET closed=? WHERE ticket=?').run(Date.now(),ticket)
        hooks.reported?.(row.reporter)
        log(by,action,item?.title||row.work,row.work+' · '+reason)
        return {ok:true}
      }
      check(action==='approve'||action==='reject','请选择审核结果。')
      const row=valid(id)&&find.get(id)
      check(row && row.version===version && row.status==='pending','稿件已变更或已处理，请刷新。',409)
      check(by.id!==row.owner||ops.role(by.id)==='owner','运营人员不能审核自己的投稿。',403)
      const now=Date.now()
      const approve=action==='approve'
      if (approve) {
        check(!ops.disabled(row.owner),'作者已被停用。',409)
        const body=JSON.parse(row.summary)
        hooks.approving?.(row.owner,body)
        const submitted=body.originalEdition
        checkParent(body,id)
        check(submitted===body.originalEdition,'原作已更新，请退回投稿让作者核对原作。',409)
        db.prepare('INSERT OR REPLACE INTO ops.editions SELECT id,?,summary,code,cover FROM ops.works WHERE id=?').run(now,id)
        // A takedown stays in force until an operator explicitly relists it.
        change.run()
      } else check(reason,'退回作品时请填写修改建议。')
      db.prepare('UPDATE ops.works SET status=?,version=version+1,updated=?,reason=? WHERE id=?')
        .run(approve?'published':'rejected',now,reason,id)
      log(by,action,JSON.parse(row.summary).title,id+(reason?' · '+reason:''))
      hooks.onEdition?.(id)
      hooks.onReview?.(row,approve,reason)
      return {ok:true,hidden:!!row.hidden}
    })
  }
  return {index:()=>index().filter(w=>!w.hidden),catalog,mine,privateWork,save,asset,review,decide,detail,compile,publishedPreview,
    has:id=>valid(id)&&nowPublished(id)}
}

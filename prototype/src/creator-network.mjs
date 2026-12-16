import {day,key} from './community-store.mjs'
import {cleanProfileImage,coverBytes,webpUrl} from './profile-media.mjs'

const palettes=['lagoon','night','iris','peach','mint','silver']
const layouts=['editorial','gallery','studio','minimal']
const visibilities=['public','hidden']
const collectionKinds=['portfolio','topic']
const reportReasons=['spam','abuse','privacy','copyright','other']
const title=row=>row?.summary?JSON.parse(row.summary).title:''

export function ensureGrowthSchema({run}) {
  const statements=[
    `CREATE TABLE IF NOT EXISTS ops.profile_growth (
      owner TEXT PRIMARY KEY, cover TEXT NOT NULL DEFAULT '', layout TEXT NOT NULL DEFAULT 'editorial',
      pinned TEXT NOT NULL DEFAULT '[]', skills TEXT NOT NULL DEFAULT '[]', links TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL DEFAULT 'public', updated INTEGER NOT NULL
    ) STRICT`,
    `CREATE TABLE IF NOT EXISTS ops.album_meta (
      album TEXT PRIMARY KEY, owner TEXT NOT NULL, visibility TEXT NOT NULL DEFAULT 'public', updated INTEGER NOT NULL
    ) STRICT`,
    `CREATE TABLE IF NOT EXISTS ops.work_likes (
      work TEXT NOT NULL, owner TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(work,owner)
    ) STRICT`,
    `CREATE TABLE IF NOT EXISTS ops.work_comments (
      id TEXT PRIMARY KEY, work TEXT NOT NULL, owner TEXT NOT NULL, parent TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, edited INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'visible', reason TEXT NOT NULL DEFAULT '', reviewer TEXT NOT NULL DEFAULT ''
    ) STRICT`,
    `CREATE TABLE IF NOT EXISTS ops.comment_reports (
      id TEXT PRIMARY KEY, comment TEXT NOT NULL, reporter TEXT NOT NULL, reason TEXT NOT NULL, note TEXT NOT NULL,
      sent INTEGER NOT NULL, closed INTEGER, resolution TEXT NOT NULL DEFAULT '', reviewer TEXT NOT NULL DEFAULT ''
    ) STRICT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ops.open_comment_report ON comment_reports(comment,reporter) WHERE closed IS NULL`,
    `CREATE INDEX IF NOT EXISTS ops.comment_report_queue ON comment_reports(closed,sent)`,
    `CREATE TABLE IF NOT EXISTS ops.social_rate (
      owner TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL
    ) STRICT`,
    `CREATE INDEX IF NOT EXISTS ops.social_rate_owner ON social_rate(owner,kind,at)`,
    `CREATE TABLE IF NOT EXISTS ops.social_notices (
      target TEXT NOT NULL, actor TEXT NOT NULL, kind TEXT NOT NULL, sent INTEGER NOT NULL,
      PRIMARY KEY(target,actor,kind)
    ) STRICT`,
    `CREATE INDEX IF NOT EXISTS ops.work_likes_work ON work_likes(work,created)`,
    `CREATE INDEX IF NOT EXISTS ops.work_comments_work ON work_comments(work,created)`,
    `CREATE INDEX IF NOT EXISTS ops.work_comments_owner ON work_comments(owner,created)`,
    `CREATE TABLE IF NOT EXISTS ops.public_collections (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL, visibility TEXT NOT NULL DEFAULT 'public', state TEXT NOT NULL DEFAULT 'published',
      created INTEGER NOT NULL, updated INTEGER NOT NULL, published INTEGER, reviewer TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT ''
    ) STRICT`,
    `CREATE INDEX IF NOT EXISTS ops.public_collections_state ON public_collections(state,visibility,updated)`,
    `CREATE TABLE IF NOT EXISTS ops.collection_items (
      collection TEXT NOT NULL, work TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL, added INTEGER NOT NULL, PRIMARY KEY(collection,work)
    ) STRICT`,
    `CREATE INDEX IF NOT EXISTS ops.collection_items_order ON collection_items(collection,position)`,
    `CREATE TABLE IF NOT EXISTS ops.challenges (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, brief TEXT NOT NULL DEFAULT '',
      rules TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'draft',
      starts INTEGER NOT NULL, ends INTEGER NOT NULL, featured INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL, updated INTEGER NOT NULL, published INTEGER
    ) STRICT`,
    `CREATE INDEX IF NOT EXISTS ops.challenges_state ON challenges(state,ends)`,
    `CREATE TABLE IF NOT EXISTS ops.challenge_entries (
      id TEXT PRIMARY KEY, challenge TEXT NOT NULL, work TEXT NOT NULL, owner TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL,
      reviewed INTEGER, reviewer TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0
    ) STRICT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ops.challenge_entry_once ON challenge_entries(challenge,work)`,
    `CREATE INDEX IF NOT EXISTS ops.challenge_entries_queue ON challenge_entries(challenge,state,reviewed)`,
  ]
  for(const sql of statements)run(sql)
}

export function network(ctx) {
  const {get,run,rows,tx,check,text,link,role,notify,active,ownerOf,identity,certified,change,studio,audit,publishing,ops}=ctx
  ensureGrowthSchema(ctx)
  const profileFor=id=>get('SELECT handle,nickname,bio,url,theme,updated,avatar IS NOT NULL AS picture FROM ops.profiles WHERE owner=?',id)
  const growthFor=id=>{
    // Keep the legacy storage format. Only the dedicated image response and
    // the owner's data export need to read the actual image.
    const row=get(`SELECT p.handle,g.updated,octet_length(g.cover)>0 AS picture,
      g.layout,g.pinned,g.skills,g.links,g.visibility
      FROM ops.profile_growth g LEFT JOIN ops.profiles p ON p.owner=g.owner WHERE g.owner=?`,id)
    let pinned=[],skills=[],links=[]
    try{
      const a=JSON.parse(row?.pinned||'[]'),b=JSON.parse(row?.skills||'[]'),c=JSON.parse(row?.links||'[]')
      pinned=Array.isArray(a)?a.filter(x=>typeof x==='string'):[]
      skills=Array.isArray(b)?b.filter(x=>typeof x==='string'):[]
      links=Array.isArray(c)?c.filter(x=>x&&typeof x.label==='string'&&typeof x.url==='string').map(x=>({label:x.label,url:x.url})):[]
    }catch{}
    const cover=row?.handle&&row.picture?'/api/profile-cover/'+row.handle+'?v='+row.updated:''
    return {cover,layout:layouts.includes(row?.layout)?row.layout:'editorial',
      pinned,skills,links,visibility:visibilities.includes(row?.visibility)?row.visibility:'public'}
  }
  const visible=id=>(get('SELECT visibility FROM ops.profile_growth WHERE owner=?',id)?.visibility??'public')==='public'
  const publicProfile=id=>!!id&&active(id)&&visible(id)
  const picturePath=p=>p?.picture?'/api/avatar/'+p.handle+'?v='+p.updated:''
  const photo=(id,privateView=false)=>privateView||publicProfile(id)?picturePath(profileFor(id)):''
  const badge=id=>get('SELECT status,proof,note,reason,updated FROM ops.badges WHERE owner=?',id)||null
  const staff=actor=>!!actor?.id&&active(actor.id)&&(
    ctx.roles?.can?.(actor.id,'review.decide')||ctx.roles?.can?.(actor.id,'support.manage')||
    ['editor','owner'].includes(ops.role(actor.id)))
  function byHandle(handle) {
    if(typeof handle!=='string'||!(/^[0-9a-f]{20}$/).test(handle))return
    return get('SELECT owner FROM ops.profiles WHERE handle=?',handle)?.owner||get('SELECT owner FROM ops.works WHERE creator=?',handle)?.owner
  }
  const followerCount=id=>get('SELECT count(*) n FROM ops.follows f JOIN main.accounts a ON a.id=f.follower LEFT JOIN ops.people p ON p.id=f.follower WHERE f.target=? AND COALESCE(p.disabled,0)=0',id).n
  function summary(id,work,privateView=false) {
    if(!active(id))return
    if(!privateView&&!publicProfile(id))return
    const profile=profileFor(id)
    if(!profile&&!work)work=studio.index().find(w=>w.creator===identity(id))
    if(!profile&&!work)return
    const handle=profile?.handle||work.creator
    return {handle,nickname:profile?.nickname||work.credit,theme:profile?.theme||'lagoon',
      bio:profile?.bio||'',url:profile?.url||'',certified:certified(id),avatar:picturePath(profile)}
  }
  function publicIdentity(owner,viewerId) {
    if(!owner||!active(owner))return {nickname:'社区成员',handle:'',avatar:'',certified:false,profileHidden:true}
    const profile=profileFor(owner),visible=publicProfile(owner)
    if(!visible&&owner!==viewerId)return {nickname:'社区成员',handle:'',avatar:'',certified:false,profileHidden:true}
    return {handle:visible&&profile?.handle||'',nickname:profile?.nickname||'社区成员',
      avatar:visible?picturePath(profile):'',certified:visible&&certified(owner),profileHidden:!visible}
  }
  function noticeOnce(owner,actorKey,kind,window=day) {
    if(!owner||!active(owner))return false
    const now=Date.now(),last=get('SELECT sent FROM ops.social_notices WHERE target=? AND actor=? AND kind=?',owner,actorKey,kind)
    if(last&&last.sent>now-window)return false
    run(`INSERT INTO ops.social_notices(target,actor,kind,sent) VALUES(?,?,?,?)
      ON CONFLICT(target,actor,kind) DO UPDATE SET sent=excluded.sent`,owner,actorKey,kind,now)
    return true
  }
  function albums(owner,items,publicPage) {
    const visible=new Set(items.map(w=>w.id))
    return rows(`SELECT a.id,a.title,a.blurb,a.items,a.updated,COALESCE(m.visibility,'public') visibility
      FROM ops.albums a LEFT JOIN ops.album_meta m ON m.album=a.id WHERE a.owner=? ORDER BY a.updated DESC`,owner)
      .map(a=>({...a,items:JSON.parse(a.items).filter(id=>visible.has(id))}))
      .filter(a=>!publicPage||(a.visibility==='public'&&a.items.length))
  }
  function published(owner) {
    const handle=identity(owner)
    return handle?studio.index().filter(w=>w.creator===handle):[]
  }
  function likeCounts(ids) {
    const result=new Map()
    for(let offset=0;offset<ids.length;offset+=400){
      const chunk=ids.slice(offset,offset+400),ph=chunk.map(()=>'?').join(',')
      for(const row of rows(`SELECT l.work,count(*) n FROM ops.work_likes l JOIN main.accounts a ON a.id=l.owner
        LEFT JOIN ops.people p ON p.id=l.owner WHERE l.work IN (${ph}) AND COALESCE(p.disabled,0)=0 GROUP BY l.work`,...chunk))
        result.set(row.work,row.n)
    }
    return result
  }
  const likeCount=work=>likeCounts([work]).get(work)||0
  function decorate(works) {
    if(!works.length)return []
    const ids=works.map(w=>w.id),likes=likeCounts(ids),comments=new Map()
    for(let offset=0;offset<ids.length;offset+=400){
      const chunk=ids.slice(offset,offset+400),ph=chunk.map(()=>'?').join(',')
      for(const r of rows(`SELECT c.work,count(*) n FROM ops.work_comments c
        JOIN main.accounts ca ON ca.id=c.owner LEFT JOIN ops.people cp ON cp.id=c.owner
        LEFT JOIN ops.work_comments p ON p.id=c.parent
        LEFT JOIN main.accounts pa ON pa.id=p.owner LEFT JOIN ops.people pp ON pp.id=p.owner
        WHERE c.work IN (${ph}) AND c.state='visible' AND COALESCE(cp.disabled,0)=0
          AND (c.parent='' OR (p.state IN ('visible','deleted') AND pa.id IS NOT NULL AND COALESCE(pp.disabled,0)=0))
        GROUP BY c.work`,...chunk))comments.set(r.work,r.n)
    }
    return works.map(w=>({...w,likes:likes.get(w.id)||0,comments:comments.get(w.id)||0}))
  }
  function relations(owner,works) {
    const own=new Set(works.map(w=>w.id)),all=studio.index()
    const remixes=works.filter(w=>w.origin==='remix'&&w.source&&w.source.startsWith('/community?item='))
    const derived=all.filter(w=>w.origin==='remix'&&w.source&&own.has(w.source.slice('/community?item='.length)))
    return {remixes:decorate(remixes),derived:decorate(derived)}
  }
  function itemCard(entry,note='') {
    const work=entry.work||entry
    return {work:entry.id,title:entry.title||work.title||'',creator:work.credit||entry.author||'',
      kind:work.kind||entry.kind||'component',category:entry.category||work.category||'',
      license:work.license||'',source:work.source||entry.source||'',origin:work.origin||'',
      picture:work.picture?('/api/showcase/'+entry.id+'/cover?v='+(work.published||'')):'',
      published:work.published||null,note}
  }
  function publicCollections(owner,viewerId,includePrivate=false) {
    const filter=includePrivate&&viewerId===owner?'':"AND c.state='published' AND c.visibility='public'"
    const lookup=publishing.lookup()
    return rows(`SELECT c.id,c.owner,c.title,c.description,c.kind,c.visibility,c.state,c.created,c.updated,c.published
      FROM ops.public_collections c WHERE c.owner=? ${filter} ORDER BY c.updated DESC LIMIT 24`,owner).flatMap(c=>{
      if(c.visibility==='public'&&c.state==='published'&&!publicProfile(owner))return []
      const items=rows('SELECT i.work,i.note FROM ops.collection_items i WHERE i.collection=? ORDER BY i.position,i.added',c.id)
        .flatMap(i=>{
          const entry=lookup.get(i.work)
          return entry&&publishing.visible(i.work)?[{...itemCard(entry,i.note),work:i.work}]:[]
        })
      if(c.state==='published'&&c.visibility==='public'&&!items.length)return []
      return [{id:c.id,title:c.title,description:c.description,kind:c.kind,visibility:c.visibility,state:c.state,
        created:c.created,updated:c.updated,published:c.published,owner:publicIdentity(c.owner,viewerId),items}]
    })
  }
  function challengeList(owner,viewerId,onlyApproved=true) {
    const lookup=publishing.lookup()
    const filter=viewerId===owner&&!onlyApproved?'':"AND e.state='approved'"
    return rows(`SELECT e.id,e.challenge,e.work,e.owner,e.note,e.state,e.created,e.reviewed,e.featured
      FROM ops.challenge_entries e WHERE e.owner=? ${filter} ORDER BY e.created DESC LIMIT 30`,owner).flatMap(e=>{
      const entry=lookup.get(e.work)
      if(!entry||!publishing.visible(e.work))return []
      const likes=likeCount(e.work)
      const challenge=get('SELECT title FROM ops.challenges WHERE id=?',e.challenge)
      return [{id:e.id,challenge:e.challenge,challengeTitle:challenge?.title||'',work:e.work,title:entry.title||'',
        credit:(entry.work||entry).credit||entry.author||'',note:e.note,state:e.state,created:e.created,
        approvedAt:e.reviewed,likes,editorPick:!!e.featured}]
    })
  }
  function feedFor(owner) {
    const followed=new Set(rows('SELECT target FROM ops.follows WHERE follower=?',owner)
      .filter(f=>active(f.target)&&publicProfile(f.target)).map(f=>identity(f.target)).filter(Boolean))
    return decorate(studio.index().filter(w=>followed.has(w.creator))
      .sort((a,b)=>(b.published||b.updated||0)-(a.published||a.updated||0)).slice(0,24))
  }
  function publishedPublicWork(id) {
    if(typeof id!=='string'||id.length>140)return
    const entry=publishing.lookup().get(id)
    if(!entry||!publishing.visible(id))return
    return {entry,work:studio.detail(id)||entry.work||entry}
  }
  function publicSocial(work,actor) {
    const found=publishedPublicWork(work)
    if(!found)return null
    const owner=ownerOf(work),viewerId=actor?.id||null,canModerate=staff(actor)||(owner&&owner===viewerId)
    const likes=likeCount(work)
    const liked=!!viewerId&&!!get('SELECT 1 FROM ops.work_likes WHERE work=? AND owner=?',work,viewerId)
    const stateFilter=canModerate?'':" AND state<>'hidden'"
    const raw=rows(`SELECT id,work,owner,parent,body,created,updated,edited,state,reason,reviewer FROM (
      SELECT id,work,owner,parent,body,created,updated,edited,state,reason,reviewer
      FROM ops.work_comments WHERE work=?${stateFilter} ORDER BY created DESC,id DESC LIMIT 300
    ) ORDER BY created ASC,id ASC`,work)
    const mapped=new Map()
    for(const row of raw){
        if(!canModerate&&!active(row.owner))continue
      const mine=row.owner===viewerId
      const state=active(row.owner)?row.state:'deleted'
      mapped.set(row.id,{id:row.id,body:state==='deleted'?'':row.body,parent:row.parent,created:row.created,updated:row.updated,
        edited:!!row.edited,state,reason:canModerate||mine?row.reason:'',author:publicIdentity(row.owner,viewerId),
        mine,canManage:mine&&row.state==='visible',canModerate,canReply:false,replies:[]})
    }
    const top=[]
    for(const row of mapped.values()){
      if(!row.parent){top.push(row);continue}
      const parent=mapped.get(row.parent)
      if(parent)parent.replies.push(row)
    }
    for(const row of top){
      row.replies=row.replies.filter(r=>canModerate||r.state==='visible')
      row.canReply=row.state==='visible'
    }
    const visible=top.filter(row=>row.state==='visible'||(canModerate||row.replies.length))
    const total=visible.reduce((n,c)=>n+(c.state==='visible'?1:0)+c.replies.filter(r=>r.state==='visible').length,0)
    visible.reverse()
    return {work:{id:found.entry.id,title:found.entry.title||found.work.title||'',creator:found.work.credit||found.entry.author||'',
      kind:found.work.kind||found.entry.kind||'component',license:found.work.license||''},
      likes:{count:likes,liked},comments:{total,sort:'new',items:visible,canComment:true},viewer:{signedIn:!!viewerId}}
  }
  function publicHub(actor) {
    const lookup=publishing.lookup(),now=Date.now()
    const collections=rows(`SELECT c.id,c.owner,c.title,c.description,c.kind,c.created,c.updated,c.published
      FROM ops.public_collections c WHERE c.state='published' AND c.visibility='public'
      ORDER BY c.published DESC,c.updated DESC LIMIT 24`).flatMap(c=>{
      if(!publicProfile(c.owner))return []
      const items=rows('SELECT work,note FROM ops.collection_items WHERE collection=? ORDER BY position,added',c.id).flatMap(i=>{
        const entry=lookup.get(i.work)
        return entry&&publishing.visible(i.work)?[{...itemCard(entry,i.note),work:i.work}]:[]
      })
      return items.length?[{id:c.id,title:c.title,description:c.description,kind:c.kind,created:c.created,
        updated:c.updated,published:c.published,owner:publicIdentity(c.owner,actor?.id),items}]:[]
    })
    const challenges=rows(`SELECT id,owner,title,brief,rules,theme,state,starts,ends,featured,created,updated,published
      FROM ops.challenges WHERE state IN ('open','review','closed') ORDER BY CASE state WHEN 'open' THEN 0 WHEN 'review' THEN 1 ELSE 2 END,
      ends DESC,updated DESC LIMIT 12`).flatMap(c=>{
      const hasProfile=!!get('SELECT 1 FROM ops.profiles WHERE owner=?',c.owner)
      if(!active(c.owner)||(hasProfile&&!publicProfile(c.owner)))return []
      const {owner:_owner,...visibleChallenge}=c
      const state=visibleChallenge.state==='open'&&visibleChallenge.ends<=now?'review':visibleChallenge.state
      const entries=rows(`SELECT e.id,e.work,e.owner,e.note,e.reviewed,e.featured FROM ops.challenge_entries e
        WHERE e.challenge=? AND e.state='approved'`,c.id).flatMap(e=>{
        if(!active(e.owner))return []
        const entry=lookup.get(e.work)
        if(!entry||!publishing.visible(e.work))return []
        const likes=get('SELECT count(*) n FROM ops.work_likes WHERE work=?',e.work).n
        return [{id:e.id,work:e.work,title:entry.title||'',credit:(entry.work||entry).credit||entry.author||'',
          likes,editorPick:!!e.featured,note:e.note,approvedAt:e.reviewed}]
      }).sort((a,b)=>Number(b.editorPick)-Number(a.editorPick)||b.likes-a.likes||(a.approvedAt||0)-(b.approvedAt||0))
      return {...visibleChallenge,state,featured:!!visibleChallenge.featured,entryCount:entries.length,entries}
    })
    return {hub:true,collections,challenges,counts:{collections:collections.length,challenges:challenges.length}}
  }
  function publicPage(handle,actor) {
    if(handle==='community')return publicHub(actor)
    if(typeof handle==='string'&&handle.startsWith('work:')){
      const social=publicSocial(handle.slice(5),actor)
      check(social,'作品不存在或暂未公开',404)
      return social
    }
    const id=byHandle(handle)
    const profile=id&&summary(id,null,actor?.id===id)
    check(profile,'创作者未公开主页或已停用。',404)
    const works=decorate(published(id)),visibleIds=new Set(works.map(w=>w.id)),growth=growthFor(id)
    growth.pinned=growth.pinned.filter(work=>visibleIds.has(work))
    return {...profile,cover:growth.cover,growth,followers:followerCount(id),works:works.length,
      workItems:works,albums:albums(id,works,true),relations:relations(id,works),
      collections:publicCollections(id,actor?.id),challengeEntries:challengeList(id,actor?.id,actor?.id!==id),
      mine:actor?.id===id,following:!!actor&&!!get('SELECT 1 FROM ops.follows WHERE follower=? AND target=?',actor.id,id)}
  }
  function followList(id) {
    return rows('SELECT target FROM ops.follows WHERE follower=? ORDER BY since DESC LIMIT 500',id)
      .map(f=>summary(f.target)).filter(Boolean)
  }
  function metrics(owner) {
    const live=published(owner)
    const visible=new Map(live.map(w=>[w.id,{id:w.id,title:w.title,kind:w.kind,saved:0,week:0,month:0}]))
    const offset=28800000,start=Math.floor((Date.now()+offset)/day)*day-offset-29*day
    const series=Array(30).fill(0)
    if(visible.size){
      const votes=rows(`SELECT s.value AS work, a.id AS voter, MAX(json_extract(a.state,'$._desk.savedAt.'||s.value)) AS since
        FROM main.accounts a JOIN json_each(a.state,'$.saved') s
        JOIN ops.works w ON w.id=s.value LEFT JOIN ops.people p ON p.id=a.id
        WHERE w.owner=? AND a.id<>w.owner AND COALESCE(p.disabled,0)=0 GROUP BY a.id,s.value`,owner)
      for(const v of votes){
        const row=visible.get(v.work)
        if(!row)continue
        row.saved++
        const i=Math.floor((v.since-start)/day)
        if(i>=0&&i<30){series[i]++;row.month++;if(i>=23)row.week++}
      }
    }
    const works=[...visible.values()].sort((a,b)=>b.saved-a.saved)
    return {works,series,total:works.reduce((n,w)=>n+w.saved,0),followers:followerCount(owner)}
  }
  function data(owner) {
    const works=decorate(published(owner))
    return {profile:summary(owner,null,true)||null,badge:badge(owner),growth:growthFor(owner),
      followers:followerCount(owner),following:followList(owner),feed:feedFor(owner),
      albums:albums(owner,works,false),works,collections:publicCollections(owner,owner,true),
      challengeEntries:challengeList(owner,owner,false)}
  }
  function rate(owner,kind,max,window){
    const now=Date.now()
    run('DELETE FROM ops.social_rate WHERE owner=? AND at<?',owner,now-day)
    if(get('SELECT count(*) n FROM ops.social_rate WHERE owner=? AND kind=? AND at>?',owner,kind,now-window).n>=max)
      check(false,'操作过于频繁，请稍后再试。',429)
    run('INSERT INTO ops.social_rate VALUES(?,?,?)',owner,kind,now)
  }
  const commentBody=value=>{
    const clean=text(value,600,true).replace(/<[^>]*>/g,'').replace(/[<>]/g,'').replace(/\n{3,}/g,'\n\n').trim()
    check(clean.length>=2&&clean.length<=600,'评论需为 2 至 600 个字符，请使用纯文本。')
    return clean
  }
  function albumSave(id,body){
    const current=typeof body.id==='string'&&get('SELECT id FROM ops.albums WHERE id=? AND owner=?',body.id,id)
    if(body.action==='removeAlbum'||body.id!==undefined)check(current,'没有这个作品集。',404)
    if(body.action==='removeAlbum'){
      run('DELETE FROM ops.albums WHERE id=?',body.id)
      run('DELETE FROM ops.album_meta WHERE album=?',body.id)
    }else{
      const mine=new Set(published(id).map(w=>w.id))
      check(current||get('SELECT COUNT(*) n FROM ops.albums WHERE owner=?',id).n<12,'最多 12 个作品集。')
      check(Array.isArray(body.items)&&body.items.length&&body.items.length<=50&&body.items.every(work=>mine.has(work)),
        '只可加入本人已发布的作品。')
      const visibility=visibilities.includes(body.visibility)?body.visibility:
        (current?get('SELECT visibility FROM ops.album_meta WHERE album=?',current.id)?.visibility:'public')||'public'
      const albumId=current?body.id:key(),now=Date.now()
      run('INSERT OR REPLACE INTO ops.albums VALUES(?,?,?,?,?,?)',albumId,id,text(body.title,42,true),
        text(body.blurb,150),JSON.stringify([...new Set(body.items)]),now)
      run('INSERT INTO ops.album_meta VALUES(?,?,?,?) ON CONFLICT(album) DO UPDATE SET visibility=excluded.visibility,updated=excluded.updated',
        albumId,id,visibility,now)
    }
  }
  function parseLinks(input){
    check(Array.isArray(input)&&input.length<=5,'最多添加 5 个公开外链。')
    const seen=new Set(),result=[]
    for(const item of input){
      check(item&&typeof item==='object'&&!Array.isArray(item),'请检查外链格式。')
      const label=text(item.label,24,true),url=link(item.url,true)
      check(!seen.has(url),'同一外链无需重复添加。')
      seen.add(url)
      result.push({label,url})
    }
    return result
  }
  function parseSkills(input){
    check(Array.isArray(input)&&input.length<=8,'最多添加 8 项技能标签。')
    const seen=new Set(),result=[]
    for(const value of input){
      const skill=text(value,24,true),tag=skill.toLowerCase()
      if(seen.has(tag))continue
      seen.add(tag)
      result.push(skill)
    }
    return result
  }
  function ownCollection(actor,body){
    const id=actor.id,now=Date.now()
    if(body.action==='collectionRemove'){
      check(typeof body.id==='string'&&get('SELECT 1 FROM ops.public_collections WHERE id=? AND owner=?',body.id,id),'没有这个作品集。',404)
      run('DELETE FROM ops.collection_items WHERE collection=?',body.id)
      run('DELETE FROM ops.public_collections WHERE id=? AND owner=?',body.id,id)
      return
    }
    const current=typeof body.id==='string'&&get('SELECT * FROM ops.public_collections WHERE id=? AND owner=?',body.id,id)
    if(body.id!==undefined)check(current,'没有这个作品集。',404)
    check(current||get('SELECT count(*) n FROM ops.public_collections WHERE owner=?',id).n<12,'最多创建 12 个公开作品集。')
    const title=text(body.title,42,true),description=text(body.description,240)
    check(collectionKinds.includes(body.kind),'请选择有效的作品集类型。')
    check(visibilities.includes(body.visibility),'请选择公开或隐藏作品集。')
    const kind=body.kind,visibility=body.visibility
    check(Array.isArray(body.items)&&body.items.length<=30,'每个作品集最多放入 30 件作品。')
    const lookup=publishing.lookup(),ownIds=kind==='portfolio'?new Set(published(id).map(w=>w.id)):null
    const seen=new Set(),items=[]
    for(const raw of body.items){
      const value=typeof raw==='string'?{work:raw,note:''}:raw
      check(value&&typeof value==='object'&&typeof value.work==='string','请检查作品格式。')
      const entry=lookup.get(value.work)
      check(entry&&publishing.visible(value.work)&&(!ownIds||ownIds.has(value.work)),
        ownIds?'个人作品集只能收录本人当前公开的作品。':'只能收录当前公开的作品。')
      if(seen.has(value.work))continue
      seen.add(value.work)
      items.push({work:value.work,note:text(value.note,120)})
    }
    check(items.length>0,'请至少选择一件公开作品。')
    const state=kind==='topic'?'pending':'published'
    const collectionId=current?current.id:key()
    run(`INSERT INTO ops.public_collections(id,owner,title,description,kind,visibility,state,created,updated,published,reviewer,reason)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,kind=excluded.kind,
      visibility=excluded.visibility,state=excluded.state,updated=excluded.updated,published=excluded.published,
      reviewer='',reason=''`,
      collectionId,id,title,description,kind,visibility,state,current?.created||now,now,
      state==='published'?now:null,'','')
    run('DELETE FROM ops.collection_items WHERE collection=?',collectionId)
    items.forEach((item,index)=>run('INSERT INTO ops.collection_items VALUES(?,?,?,?,?)',collectionId,item.work,item.note,index,now))
  }
  function contestAction(actor,body){
    const id=actor.id,now=Date.now()
    if(body.action==='entryWithdraw'){
      const entry=typeof body.id==='string'&&get('SELECT * FROM ops.challenge_entries WHERE id=? AND owner=?',body.id,id)
      check(entry,'没有这个投稿。',404)
      const challenge=get('SELECT * FROM ops.challenges WHERE id=?',entry.challenge)
      check(entry.state==='pending'||entry.state==='approved','当前投稿状态不可撤回。',409)
      check(challenge&&challenge.state==='open'&&challenge.ends>now,'该挑战已截止，不能撤回投稿。',409)
      run("UPDATE ops.challenge_entries SET state='withdrawn',reviewed=? WHERE id=?",now,entry.id)
      return
    }
    const challenge=typeof body.challenge==='string'&&get("SELECT * FROM ops.challenges WHERE id=? AND state='open'",body.challenge)
    check(challenge&&challenge.ends>now&&challenge.starts<=now,'该挑战当前不接受投稿。',409)
    const own=published(actor.id).find(w=>w.id===body.work)
    check(own,'只能投递本人已发布的作品。')
    check(get("SELECT count(*) n FROM ops.challenge_entries WHERE challenge=? AND owner=? AND state IN ('pending','approved')",challenge.id,id).n<3,
      '同一挑战最多同时投递 3 件作品。')
    const note=text(body.note,180)
    const existing=get('SELECT * FROM ops.challenge_entries WHERE challenge=? AND work=?',challenge.id,own.id)
    if(existing){
      check(existing.state==='rejected'||existing.state==='withdrawn','这件作品已投递该挑战。',409)
      run("UPDATE ops.challenge_entries SET state='pending',note=?,created=?,reviewed=NULL,reviewer='',reason='',featured=0 WHERE id=?",
        note,now,existing.id)
      return
    }
    run("INSERT INTO ops.challenge_entries(id,challenge,work,owner,note,state,created) VALUES(?,?,?,?,?,'pending',?)",
      key(),challenge.id,own.id,id,note,now)
  }
  async function update(actor,body,member) {
    const id=actor.id
    if(!body)return data(id)
    member()
    const {action}=body
    if(action==='profile'){
      check((body.owner===undefined||body.owner===id)&&(body.id===undefined||body.id===id)&&
        (body.handle===undefined||body.handle===identity(id)),'只能编辑自己的主页。',403)
      const avatar=await cleanProfileImage(body.avatar,'avatar',check)
      const cover=await cleanProfileImage(body.cover,'cover',check)
      // Check the session again and read defaults after the asynchronous
      // image work. A concurrent edit may have changed the privacy setting.
      member()
      const current=profileFor(id),currentGrowth=growthFor(id)
      const nickname=text(body.nickname===undefined?current?.nickname:body.nickname,32,true)
      const bio=text(body.bio===undefined?current?.bio:body.bio,180)
      const url=link(body.url===undefined?current?.url:body.url)
      const theme=body.theme===undefined?(current?.theme||'lagoon'):body.theme
      check(palettes.includes(theme)&&!/[\r\n]/.test(nickname),'请检查公开名称和主题。')
      const layout=body.layout===undefined?currentGrowth.layout:body.layout
      check(layouts.includes(layout),'请选择有效的主页版式。')
      const visibility=body.visibility===undefined?currentGrowth.visibility:body.visibility
      check(visibilities.includes(visibility),'请选择公开或隐藏主页。')
      const mine=new Set(published(id).map(w=>w.id)),pinned=body.pinned===undefined?currentGrowth.pinned:body.pinned
      check(Array.isArray(pinned)&&pinned.length<=3&&pinned.every(w=>typeof w==='string'&&mine.has(w)),'最多置顶 3 件本人已发布的作品。')
      const skills=body.skills===undefined?currentGrowth.skills:parseSkills(body.skills)
      const links=body.links===undefined?currentGrowth.links:parseLinks(body.links)
      return tx(()=>{
        const handle=identity(id)||key(),now=Math.max(Date.now(),(current?.updated||0)+1)
        run(`INSERT INTO ops.profiles(owner,handle,nickname,bio,url,theme,updated) VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET nickname=excluded.nickname,bio=excluded.bio,url=excluded.url,
          theme=excluded.theme,updated=excluded.updated`,id,handle,nickname,bio,url,theme,now)
        if(avatar!==undefined)run('UPDATE ops.profiles SET avatar=? WHERE owner=?',avatar,id)
        run(`INSERT INTO ops.profile_growth(owner,layout,pinned,skills,links,visibility,updated) VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET layout=excluded.layout,pinned=excluded.pinned,
          skills=excluded.skills,links=excluded.links,visibility=excluded.visibility,updated=excluded.updated`,
          id,layout,JSON.stringify([...new Set(pinned)]),JSON.stringify(skills),
          JSON.stringify(links),visibility,now)
        if(cover!==undefined)run('UPDATE ops.profile_growth SET cover=? WHERE owner=?',webpUrl(cover),id)
        change()
        return data(id)
      })
    }
    if(action==='album'||action==='removeAlbum'){
      tx(()=>{albumSave(id,body);change()})
    }else if(action==='follow'){
      const owner=byHandle(body.handle),target=owner&&summary(owner)
      check(target&&owner!==id&&typeof body.follow==='boolean','无法关注这个账号。')
      if(body.follow){
        check(get('SELECT count(*) n FROM ops.follows WHERE follower=?',id).n<500,'关注数量已达 500 人。')
        const done=run('INSERT OR IGNORE INTO ops.follows VALUES(?,?,?)',id,owner,Date.now())
        if(done.changes){
          const person=publicProfile(id)?summary(id,null,false):null,dest=person&&person.handle?'/community?author='+person.handle:'#network'
          if(noticeOnce(owner,id,'follow'))
            notify(owner,'follow','有新关注',person?person.nickname+' 关注了你。':'一位读者关注了你。',dest)
        }
      }else run('DELETE FROM ops.follows WHERE follower=? AND target=?',id,owner)
      return publicPage(body.handle,actor)
    }else if(action==='apply'){
      check(profileFor(id),'请先保存公开主页。',409)
      const current=badge(id)
      check(!current||['rejected','revoked'].includes(current.status),'已有申请或认证。',409)
      const proof=link(body.proof,true),note=text(body.note,480,true)
      run("INSERT OR REPLACE INTO ops.badges VALUES(?,'pending',?,?,'',?,NULL)",id,proof,note,Date.now())
    }else if(action==='collectionSave'||action==='collectionRemove'){
      tx(()=>{ownCollection(actor,body);change()})
    }else if(action==='entrySubmit'||action==='entryWithdraw'){
      tx(()=>{contestAction(actor,body);change()})
    }else if(action==='react'){
      check(typeof body.work==='string'&&typeof body.liked==='boolean'&&publishedPublicWork(body.work),'作品不存在或暂未公开。',404)
      rate(id,'react',180,600000)
      if(body.liked)run('INSERT OR IGNORE INTO ops.work_likes VALUES(?,?,?)',body.work,id,Date.now())
      else run('DELETE FROM ops.work_likes WHERE work=? AND owner=?',body.work,id)
      return {ok:true,likes:publicSocial(body.work,actor).likes}
    }else if(action==='comment'){
      check(typeof body.work==='string'&&publishedPublicWork(body.work),'作品不存在或暂未公开。',404)
      const clean=commentBody(body.body)
      const recent=get('SELECT id,body FROM ops.work_comments WHERE work=? AND owner=? AND created>? ORDER BY created DESC LIMIT 1',body.work,id,Date.now()-15000)
      if(recent&&recent.body===clean)return {ok:true,...publicSocial(body.work,actor)}
      let parent=''
      if(body.parent!==undefined&&body.parent!==''){
        check(typeof body.parent==='string','回复目标有误。')
        const top=get("SELECT id,owner FROM ops.work_comments WHERE id=? AND work=? AND parent='' AND state='visible'",body.parent,body.work)
        check(top,'回复的评论已不存在。',404)
        parent=top.id
      }
      rate(id,'comment',12,600000)
      rate(id,'comment-day',60,day)
      const commentId=key(),now=Date.now(),dest='/community?item='+body.work
      run("INSERT INTO ops.work_comments(id,work,owner,parent,body,created,updated,state) VALUES(?,?,?,?,?,?,?,'visible')",
        commentId,body.work,id,parent,clean,now,now)
      if(parent){
        const top=get('SELECT owner FROM ops.work_comments WHERE id=?',parent)
        if(top&&top.owner!==id&&active(top.owner))notify(top.owner,'follow','有人回复了你的评论','打开作品查看回复。',dest)
      }
      const owner=ownerOf(body.work),parentOwner=parent?get('SELECT owner FROM ops.work_comments WHERE id=?',parent)?.owner:null
      if(owner&&owner!==id&&owner!==parentOwner&&active(owner)){
        const prior=get("SELECT 1 FROM ops.inbox WHERE owner=? AND kind='follow' AND label='你的作品有新评论' AND target=? AND sent>?",owner,dest,Date.now()-day)
        if(!prior)notify(owner,'follow','你的作品有新评论','打开作品查看评论。',dest)
      }
      return {ok:true,...publicSocial(body.work,actor)}
    }else if(action==='editComment'){
      const row=typeof body.id==='string'&&get('SELECT * FROM ops.work_comments WHERE id=?',body.id)
      check(row&&row.owner===id&&row.state==='visible','只能编辑自己的公开评论。',404)
      const clean=commentBody(body.body)
      rate(id,'comment-edit',12,600000)
      run('UPDATE ops.work_comments SET body=?,updated=?,edited=1 WHERE id=?',clean,Date.now(),row.id)
      return {ok:true,...publicSocial(row.work,actor)}
    }else if(action==='deleteComment'||action==='hideComment'||action==='restoreComment'){
      const row=typeof body.id==='string'&&get('SELECT * FROM ops.work_comments WHERE id=?',body.id)
      check(row,'评论已不存在。',404)
      const workOwner=ownerOf(row.work),moderator=staff(actor)||(workOwner&&workOwner===id)
      if(action==='deleteComment'){
        check(row.owner===id||moderator,'没有删除这条评论的权限。',403)
        run("UPDATE ops.work_comments SET state='deleted',body='',updated=?,reviewer=? WHERE id=?",Date.now(),moderator?id:'',row.id)
      }else if(action==='hideComment'){
        check(moderator,'只有作品作者或运营可以隐藏评论。',403)
        check(row.state!=='deleted','评论已删除。',409)
        const reason=text(body.reason,180)
        run("UPDATE ops.work_comments SET state='hidden',reason=?,reviewer=?,updated=? WHERE id=?",reason,id,Date.now(),row.id)
        if(row.owner!==id&&active(row.owner))notify(row.owner,'follow','你的评论已隐藏',reason||'作者暂时隐藏了这条评论。','/community?item='+row.work)
      }else{
        check(staff(actor)||(workOwner&&workOwner===id),'只有作品作者或运营可以恢复评论。',403)
        check(row.state==='hidden','只有已隐藏的评论可以恢复。',409)
        run("UPDATE ops.work_comments SET state='visible',reason='',reviewer=?,updated=? WHERE id=?",id,Date.now(),row.id)
      }
      return {ok:true,...publicSocial(row.work,actor)}
    }else if(action==='reportComment'){
      const row=typeof body.id==='string'&&get("SELECT * FROM ops.work_comments WHERE id=? AND state='visible'",body.id)
      check(row,'评论已不存在。',404)
      check(row.owner!==id,'不能举报自己的评论。')
      check(reportReasons.includes(body.reason),'请选择有效的举报类型。')
      const note=text(body.note,300)
      const existing=get('SELECT id FROM ops.comment_reports WHERE comment=? AND reporter=? AND closed IS NULL',row.id,id)
      if(existing)return {ok:true,reported:true,id:existing.id}
      rate(id,'comment-report',12,day)
      const reportId=key()
      run('INSERT INTO ops.comment_reports(id,comment,reporter,reason,note,sent) VALUES(?,?,?,?,?,?)',
        reportId,row.id,id,body.reason,note,Date.now())
      return {ok:true,reported:true,id:reportId}
    }else check(false,'不支持的创作者操作。')
    return data(id)
  }
  function badges(actor,body){
    role(actor)
    if(body)tx(()=>{
      const owner=byHandle(body.handle),record=owner&&badge(owner)
      check(record&&active(owner),'找不到申请。',404)
      check(owner!==actor.id,'不能审核自己的认证申请。',403)
      const status={approve:'approved',reject:'rejected',revoke:'revoked'}[body.action]
      check(typeof status==='string'&&record.updated===body.updated&&
        (status==='revoked'?record.status==='approved':record.status==='pending'),'申请有变化，请刷新。',409)
      const reason=text(body.reason,340,status!=='approved')
      run('UPDATE ops.badges SET status=?,reason=?,updated=?,reviewer=? WHERE owner=?',status,reason,Date.now(),actor.id,owner)
      const label={approved:'认证设计师申请通过',rejected:'设计师认证需补充',revoked:'认证标记已撤销'}[status]
      notify(owner,'account',label,reason,'#profile')
      audit(actor,label,body.handle,reason)
      change()
    })
    return {items:rows("SELECT * FROM ops.badges ORDER BY (status='pending') DESC,updated DESC").map(row=>{
      const {owner,reviewer,...info}=row,profile=summary(owner,null,true)
      if(profile&&owner!==actor.id&&!visible(owner))profile.avatar=''
      return profile?{...info,profile,self:owner===actor.id}:null
    }).filter(Boolean)}
  }
  function messages(id,body) {
    if(body){
      if(body.action==='readAll')run('UPDATE ops.inbox SET opened=? WHERE owner=? AND opened IS NULL',Date.now(),id)
      else {
        check(Number.isSafeInteger(body.id),'消息编号有误。')
        if(body.action==='read')run('UPDATE ops.inbox SET opened=COALESCE(opened,?) WHERE id=? AND owner=?',Date.now(),body.id,id)
        else if(body.action==='delete')run('DELETE FROM ops.inbox WHERE id=? AND owner=?',body.id,id)
        else check(false,'不支持的消息操作。')
      }
    }
    return {unread:ctx.news(id),items:rows('SELECT id,kind,label,text,sent,opened,target FROM ops.inbox WHERE owner=? ORDER BY id DESC LIMIT 300',id)}
  }
  function profileImage(handle,kind,viewerId){
    const owner=get('SELECT owner FROM ops.profiles WHERE handle=?',handle)?.owner
    check(owner&&active(owner)&&(owner===viewerId||visible(owner)),'图片不存在。',404)
    const bytes=kind==='avatar'?get('SELECT avatar FROM ops.profiles WHERE owner=?',owner)?.avatar:
      coverBytes(get('SELECT cover FROM ops.profile_growth WHERE owner=?',owner)?.cover)
    check(bytes?.length,'图片不存在。',404)
    return bytes
  }
  function reviewed(row,approve,reason) {
    const dest='/community?item='+row.id
    notify(row.owner,'review',approve?'作品审核通过':'作品需要修改',title(row)+(reason?' · '+reason:''),approve&&!row.hidden?dest:'#works')
    if(!approve||row.hidden)return
    const w=JSON.parse(row.summary),followers=rows('SELECT follower FROM ops.follows WHERE target=?',row.owner)
    for(const f of followers){
      const label=w.credit+(row.published?' 更新了作品':' 发布了作品')
      const prior=get("SELECT 1 FROM ops.inbox WHERE owner=? AND kind='follow' AND label=? AND text=? AND target=? AND sent>?",f.follower,label,w.title,dest,Date.now()-day)
      if(!prior)notify(f.follower,'follow',label,w.title,dest)
    }
    if(!row.published&&w.origin==='remix'&&w.source.startsWith('/community?item=')){
      const parent=ownerOf(w.source.split('=')[1])
      if(parent&&parent!==row.owner)notify(parent,'follow','你的作品有了新二创',w.title,dest)
    }
  }
  function workChange(work,hidden,reason='') {
    const owner=ownerOf(work)
    if(owner)notify(owner,'review',hidden?'作品已下架':'作品已恢复',reason||title(get('SELECT summary FROM ops.works WHERE id=?',work)),'#works')
  }
  return {profileImage,photo,data,update,metrics,publicPage,badges,messages,reviewed,workChange,summary,
    workSocial:publicSocial,publicIdentity,staff,parseLinks}
}

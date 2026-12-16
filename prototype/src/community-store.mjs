import { randomBytes } from 'node:crypto'

export const key=()=>randomBytes(10).toString('hex')
export const day=86_400_000
export {termsVersion} from '../../liquid-glass/src/site/space/policy-version.ts'

export function foundation({db,ops,check,...options}) {
  // Stored in the paired operations database. Old account files and their strict
  // backup format never need to be rewritten to enable these services.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.preferences (name TEXT PRIMARY KEY, settings TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ops.emails (owner TEXT PRIMARY KEY, address TEXT NOT NULL UNIQUE, verified INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ops.consents (owner TEXT PRIMARY KEY, version TEXT NOT NULL, agreed INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ops.profiles (
      owner TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL, bio TEXT NOT NULL,
      url TEXT NOT NULL, theme TEXT NOT NULL, avatar BLOB, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.albums (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, blurb TEXT NOT NULL,
      items TEXT NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.albums_owner ON albums(owner,updated);
    CREATE TABLE IF NOT EXISTS ops.follows (
      follower TEXT NOT NULL, target TEXT NOT NULL, since INTEGER NOT NULL,
      PRIMARY KEY(follower,target), CHECK(follower<>target)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.follows_creator ON follows(target,since);
    CREATE TABLE IF NOT EXISTS ops.inbox (
      id INTEGER PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL,
      text TEXT NOT NULL, target TEXT NOT NULL, sent INTEGER NOT NULL, opened INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.inbox_owner ON inbox(owner,id DESC);
    CREATE TABLE IF NOT EXISTS ops.badges (
      owner TEXT PRIMARY KEY, status TEXT NOT NULL, proof TEXT NOT NULL, note TEXT NOT NULL,
      reason TEXT NOT NULL, updated INTEGER NOT NULL, reviewer TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.cases (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, work TEXT NOT NULL,
      subject TEXT NOT NULL, evidence TEXT NOT NULL, detail TEXT NOT NULL,
      sent INTEGER NOT NULL, resolution TEXT, outcome TEXT, closed INTEGER, reviewer TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.case_owner ON cases(owner,sent);
    CREATE TABLE IF NOT EXISTS ops.feedback (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
      resource TEXT NOT NULL, url TEXT NOT NULL, assigned TEXT, candidate TEXT,
      status TEXT NOT NULL CHECK(status IN ('open','active','replied','closed')),
      created INTEGER NOT NULL, updated INTEGER NOT NULL, waiting INTEGER, revision INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.feedback_member ON feedback(owner,updated DESC);
    CREATE INDEX IF NOT EXISTS ops.feedback_queue ON feedback(status,waiting);
    CREATE TABLE IF NOT EXISTS ops.feedback_notes (
      id INTEGER PRIMARY KEY, thread TEXT NOT NULL, staff INTEGER NOT NULL,
      message TEXT NOT NULL, sent INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.notes_by_thread ON feedback_notes(thread,id);
    CREATE TABLE IF NOT EXISTS ops.validations (
      item TEXT PRIMARY KEY, reviewer TEXT NOT NULL, confirmed INTEGER NOT NULL,
      signature TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.orders (
      id TEXT PRIMARY KEY,buyer TEXT NOT NULL,seller TEXT NOT NULL,sku TEXT NOT NULL,title TEXT NOT NULL,
      kind TEXT NOT NULL,price INTEGER NOT NULL,cut INTEGER NOT NULL,duration INTEGER NOT NULL,
      created INTEGER NOT NULL,paid INTEGER,ends INTEGER,returned INTEGER,refused TEXT,
      state TEXT NOT NULL CHECK(state IN ('pending','paid','cancelled','refunding','refunded')),
      edition INTEGER NOT NULL, note TEXT NOT NULL DEFAULT ''
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.buyer_orders ON orders(buyer,sku,state);
    CREATE INDEX IF NOT EXISTS ops.seller_orders ON orders(seller,paid);
    CREATE UNIQUE INDEX IF NOT EXISTS ops.pending_order ON orders(buyer,sku) WHERE state='pending';
    CREATE UNIQUE INDEX IF NOT EXISTS ops.unlock_order ON orders(buyer,sku) WHERE kind='component' AND state IN ('paid','refunding');
    CREATE TABLE IF NOT EXISTS ops.settlements (
      id TEXT PRIMARY KEY, seller TEXT NOT NULL, amount INTEGER NOT NULL,
      sent INTEGER NOT NULL, decided INTEGER, state TEXT NOT NULL, note TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.channels (
      id TEXT PRIMARY KEY,name TEXT NOT NULL,url TEXT NOT NULL,feed TEXT NOT NULL,
      active INTEGER NOT NULL,auto INTEGER NOT NULL,checked INTEGER,lastError TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.candidates (
      id TEXT PRIMARY KEY, channel TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL,
      canonical TEXT NOT NULL UNIQUE, note TEXT NOT NULL, category TEXT NOT NULL, created INTEGER NOT NULL,
      state TEXT NOT NULL, work TEXT NOT NULL, reviewed INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.channel_inbox ON candidates(channel,state,created);
    CREATE INDEX IF NOT EXISTS ops.candidate_work ON candidates(work);
    CREATE TABLE IF NOT EXISTS ops.spotlight (
      work TEXT PRIMARY KEY, note TEXT NOT NULL, editor TEXT NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.features (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, tone TEXT NOT NULL,
      items TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL,
      scheduled INTEGER NOT NULL, updated INTEGER NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.features_schedule ON features(scheduled,starts,ends);
    CREATE INDEX IF NOT EXISTS ops.creator_handles ON works(creator,owner);
  `)
  const cache=new Map()
  function statement(sql){
    if(!cache.has(sql))cache.set(sql,db.prepare(sql))
    return cache.get(sql)
  }
  const get=(sql,...args)=>statement(sql).get(...args)
  const rows=(sql,...args)=>statement(sql).all(...args)
  const run=(sql,...args)=>statement(sql).run(...args)
  const tx=fn=>{
    if(db.isTransaction)return fn()
    db.exec('BEGIN IMMEDIATE')
    try{
      const result=fn()
      if(result?.then)throw Error('Transaction cannot span an await')
      db.exec('COMMIT')
      return result
    }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
  }
  function text(value,max,required=false) {
    if(value==null&&!required)return ''
    check(typeof value==='string'&&value.length<=max&&(!required||value.trim())&&!/[\x00-\x08\x0b-\x1f\x7f]/.test(value),'请核对必填内容与字数限制。')
    return value.trim()
  }
  function link(input,required=false) {
    const s=text(input,650,required)
    if(!s)return ''
    const u=URL.canParse(s)?new URL(s):null
    check(u&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/\.[a-z][a-z0-9-]+$/i.test(u.hostname)&&
      !/\.(?:local|internal|localhost|lan)$/i.test(u.hostname),'请填写公开的 HTTPS 地址。')
    return u.href
  }
  const config=(name,defaults={})=>({...defaults,...JSON.parse(get('SELECT settings FROM ops.preferences WHERE name=?',name)?.settings||'{}')})
  const put=(name,data)=>run('INSERT OR REPLACE INTO ops.preferences VALUES(?,?)',name,JSON.stringify(data))
  const change=()=>run('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
  function audit(actor,action,target,detail='') {
    run('INSERT INTO ops.audit(actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?)',
      actor.id,actor.name,action,target,detail,Date.now())
  }
  function notify(owner,kind,label,message='',target='') {
    if(!owner)return
    run('INSERT INTO ops.inbox(owner,kind,label,text,target,sent) VALUES(?,?,?,?,?,?)',owner,kind,label,message,target,Date.now())
    run('DELETE FROM ops.inbox WHERE owner=? AND id<=(SELECT id FROM ops.inbox WHERE owner=? ORDER BY id DESC LIMIT 1 OFFSET 300)',owner,owner)
  }
  const ownerOf=work=>get('SELECT owner FROM ops.works WHERE id=?',work)?.owner
  const active=id=>id&&!!get('SELECT 1 FROM main.accounts WHERE id=?',id)&&!ops.disabled(id)
  const certified=owner=>!!get("SELECT 1 FROM ops.badges WHERE owner=? AND status='approved'",owner)
  function role(actor,ownerOnly=false){
    check(actor&&active(actor.id),'请先登录。',401)
    check((ownerOnly?['owner']:['editor','owner']).includes(ops.role(actor.id)),ownerOnly?'仅站长可操作。':'没有运营权限。',403)
  }
  const news=owner=>get('SELECT count(*) n FROM ops.inbox WHERE owner=? AND opened IS NULL',owner).n
  const identity=owner=>get('SELECT handle FROM ops.profiles WHERE owner=?',owner)?.handle||
    get('SELECT creator FROM ops.works WHERE owner=? ORDER BY updated LIMIT 1',owner)?.creator
  return {db,ops,check,get,rows,run,tx,text,link,config,put,change,audit,notify,ownerOf,active,certified,role,news,identity,...options}
}

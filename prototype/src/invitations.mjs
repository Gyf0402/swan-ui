import { createHash, randomBytes, randomUUID } from 'node:crypto'

// The public registration flag stays off in invitation mode. An older release
// without support for the gate therefore treats an invite-only site as closed.
const day = 86400000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const digest = value => createHash('sha256').update(value).digest('hex')
const valid = "revoked IS NULL AND expires > ? AND used < capacity"
const columns = "id, created, expires, capacity, used, revoked"
const invalid = '邀请码无效、已过期或名额已用完。'

export function invitations(db, check, audit) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.invitation_gate (
      id INTEGER PRIMARY KEY CHECK(id=1)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.invitation_batches (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, created INTEGER NOT NULL,
      expires INTEGER NOT NULL, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 100),
      used INTEGER NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND capacity), revoked INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.invitation_expiry ON invitation_batches(expires);
  `)
  const gate = db.prepare('SELECT 1 FROM ops.invitation_gate WHERE id=1')
  const find = db.prepare('SELECT 1 FROM ops.invitation_batches WHERE digest=? AND '+valid)
  const consume = db.prepare('UPDATE ops.invitation_batches SET used=used+1 WHERE digest=? AND '+valid)
  const cancel = db.prepare('UPDATE ops.invitation_batches SET revoked=? WHERE id=? AND '+valid)
  const remaining = db.prepare('SELECT COUNT(*) count,COALESCE(SUM(capacity-used),0) seats FROM ops.invitation_batches WHERE '+valid)
  const recent = db.prepare('SELECT '+columns+' FROM ops.invitation_batches WHERE expires>? ORDER BY ('+valid+') DESC, created DESC, rowid DESC LIMIT 30')
  function setMode(inviteOnly) {
    if (inviteOnly) db.exec('INSERT OR IGNORE INTO ops.invitation_gate VALUES(1)')
    else {
      db.exec('DELETE FROM ops.invitation_gate')
      const now=Date.now()
      db.prepare('UPDATE ops.invitation_batches SET revoked=? WHERE '+valid).run(now,now)
    }
  }
  function admit(value,commit) {
    // Both checks use the same generic error. Claim the seat only in the
    // account INSERT transaction, after hashing and the username uniqueness check.
    const normalized=typeof value==='string' && value.length<=64
      ? value.normalize('NFKC').replace(/[\s-]/g,'').toUpperCase() : ''
    check(normalized.length===20,invalid,403)
    const key=digest(normalized),now=Date.now()
    if(commit) {
      check(db.isTransaction,'邀请码校验暂不可用。',503)
      check(consume.run(key,now).changes===1,invalid,403)
    } else check(find.get(key,now),invalid,403)
  }
  function handle(actor,body,enabled) {
    const now=Date.now()
    let issued
    if(body) {
      check(enabled,'请先启用并保存仅限邀请注册。',409)
      const {action,id,capacity,days}=body
      if(action==='issue'){
        check(Object.keys(body).length===3 && [1,5,10,25,50,100].includes(capacity) && [1,3,7,14,30].includes(days),'请核对名额和有效期。')
        check(remaining.get(now).count<12,'同时生效的邀请最多 12 批，请先撤回不再使用的批次。',409)
        const code=Array.from(randomBytes(20),v=>alphabet[v%32]).join('')
        const batch=randomUUID()
        db.prepare('DELETE FROM ops.invitation_batches WHERE expires<=?').run(now-90*day)
        db.prepare('INSERT INTO ops.invitation_batches(id,digest,created,expires,capacity) VALUES(?,?,?,?,?)')
          .run(batch,digest(code),now,now+days*day,capacity)
        audit(actor,'生成邀请码','批次 '+batch.slice(0,8),capacity+' 个名额 · '+days+' 天')
        issued={id:batch,code:code.match(/.{5}/g).join('-')}
      } else {
        check(action==='revoke'&&Object.keys(body).length===2&&typeof id==='string'&&id.length===36,'请选择有效的邀请批次。')
        check(cancel.run(now,id,now).changes===1,'本批邀请已失效，请刷新查看。',409)
        audit(actor,'撤回邀请码','批次 '+id.slice(0,8),'剩余名额已关闭')
      }
    }
    return {now,enabled,entries:recent.all(now-90*day,now),seats:remaining.get(now).seats,...issued&&{issued}}
  }
  return {active:()=>!!gate.get(),setMode,admit,handle,seats:()=>remaining.get(Date.now()).seats}
}

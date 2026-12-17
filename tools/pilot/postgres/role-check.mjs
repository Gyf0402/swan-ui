import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { files, frozen, isolated, serve } from './inventory.mjs'
import { importBatch, migrate, readBatch, sealBatch, verifiedRestore } from './migrate.mjs'
import { withPostgres } from './postgres.mjs'
import { capture } from './source.mjs'
import { buildWriter } from './role-writer.mjs'
import { sealRoles, replayRoles } from './role-replay.mjs'

let stage='isolation'
const digest=()=>randomBytes(32).toString('hex')
const number=n=>{ const v=Number(n); assert(Number.isSafeInteger(v)); return v }
const row=async(db,sql,values)=>(await db.query(sql,values)).rows[0]
const readRevision=async db=>number((await row(db,'SELECT revision FROM ops.settings WHERE id=1')).revision)
const request=(Digest,Target,Previous,Roles)=>({Digest,Target,Previous,Roles})

async function snapshot(db,account) {
  const info=await row(db,`SELECT coalesce(p.role,'user') AS base,s.roles,s.revision,s.assigned_by,s.assigned_at
    FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id LEFT JOIN ops.staff_access s ON s.account=a.id
    WHERE a.id=$1`,[account])
  const access=info.roles===null ? null : {
    roles:info.roles,revision:number(info.revision),assignedBy:info.assigned_by,assignedAt:number(info.assigned_at),
  }
  return {base:info.base,access}
}

async function evidence(db) {
  // Only compare in this process. Never log statement data, even on failure.
  const query=async q=>(await db.query(q)).rows
  return {
    people:await query('SELECT id,role,disabled FROM ops.people ORDER BY id'),
    grants:await query('SELECT * FROM ops.staff_access ORDER BY account'),
    sessions:await query('SELECT digest,account,expires FROM main.sessions ORDER BY digest'),
    audits:await query('SELECT * FROM ops.audit ORDER BY id'),
    revision:await readRevision(db),
    journal:await query('SELECT * FROM ops.role_journal ORDER BY revision'),
  }
}

async function rehearse(db,source,batch,open,key) {
  stage='migration'
  await migrate(db,source.inventory)
  const imported=await importBatch(db,batch)
  assert(imported.applied && imported.verification.tables===62 && imported.verification.orphans===0)
  const account=source.user.id
  const actor=digest(),expired=digest(),member=digest(),revoked=digest()
  const future=Date.now()+600_000
  for (const [hash,id] of [[actor,'chief'],[revoked,'chief'],[expired,'chief'],[member,account],
    [digest(),account],[digest(),'staff']]) {
    await db.query('INSERT INTO main.sessions(digest,expires,account) VALUES ($1,$2,$3)',
      [hash,hash===expired ? 1 : future,id])
  }
  stage='writer privileges'
  const {run,user}=await open(db)
  const target=request(actor,account,0,['support','reviewer'])
  const staff=request(actor,'staff',1,['finance'])
  const prior=new Map([[account,await snapshot(db,account)],['staff',await snapshot(db,'staff')]])
  const head=await readRevision(db)
  const empty={Changed:false,Revision:0,Revoked:0,AuditID:0}
  async function reject(input,status) {
    const before=await evidence(db)
    const result=await run(input)
    assert.deepEqual(result,[{Status:status,Result:empty}])
    assert.deepEqual(await evidence(db),before)
  }
  stage='authorization'
  for(const [test,expected] of [
    [{Digest:expired},'session'],[{Digest:digest()},'session'],[{Digest:member},'forbidden'],
    [{Target:'chief'},'forbidden'],[{Target:'retiring'},'conflict'],[{Target:'missing'},'missing'],
    [{Previous:1},'conflict'],[{Roles:['owner']},'invalid'],[{Roles:['auditor','auditor']},'invalid'],
  ]) await reject({...target,...test},expected)
  stage='transaction failure'
  for(const table of ['audit','role_journal']) {
    // The child must undo all earlier changes even when the last insert fails.
    await db.query('ALTER TABLE ops.'+table+' ADD CONSTRAINT stop_trial CHECK (false) NOT VALID')
    try { await reject(staff,'unavailable') }
    finally { await db.query('ALTER TABLE ops.'+table+' DROP CONSTRAINT stop_trial') }
  }

  stage='session recheck'
  const before=await evidence(db)
  await db.query('BEGIN')
  let result,committed=false
  try {
    // The owner of this temporary cluster only simulates revocation. Wait until
    // the writer is parked on this exact table, never depend on a fixed sleep.
    await db.query('LOCK TABLE ops.audit IN SHARE MODE')
    result=run({...target,Digest:revoked})
    result.catch(()=>{})
    let waiting=false
    for(let attempt=0;attempt<120&&!waiting;attempt++){
      await db.query('SELECT pg_stat_clear_snapshot()')
      const wait=await row(db,`SELECT EXISTS(
        SELECT 1 FROM pg_catalog.pg_locks l JOIN pg_catalog.pg_stat_activity a USING(pid)
        WHERE a.usename=$1 AND l.relation='ops.audit'::regclass AND NOT l.granted) AS blocked`,[user])
      waiting=wait.blocked
      if(!waiting) await delay(20)
    }
    assert(waiting)
    assert.equal((await db.query('DELETE FROM main.sessions WHERE digest=$1',[revoked])).rowCount,1)
    await db.query('COMMIT')
    committed=true
  } finally {
    if(!committed) await db.query('ROLLBACK')
    if(result) await result.catch(()=>{})
  }
  assert.deepEqual(await result,[{Status:'session',Result:empty}])
  before.sessions=before.sessions.filter(s=>s.digest!==revoked)
  assert.deepEqual(await evidence(db),before)

  stage='parallel writers'
  const pair=await run(target,target)
  assert.deepEqual(pair.map(r=>r.Status).sort(),['conflict','ok'])
  assert.deepEqual(pair.find(r=>r.Status==='conflict').Result,empty)
  const first=pair.find(r=>r.Status==='ok').Result
  assert(first.Changed && first.Revision===1 && first.Revoked===2)
  const steady=await evidence(db)
  assert.equal(steady.journal.length,1)
  assert.equal(steady.revision,head+1)
  assert.equal(steady.audits.length,before.audits.length+1)
  assert.deepEqual(await run({...target,Previous:1}),[{Status:'ok',Result:{...empty,Revision:1}}])
  assert.deepEqual(await evidence(db),steady)
  await reject({...staff,Digest:member},'session')
  const changed=[first]
  for(const [req,revokedCount] of [[staff,1],[request(actor,'staff',2,[]),0],[request(actor,account,1,['auditor']),0]]){
    const [reply]=await run(req)
    assert.equal(reply.Status,'ok')
    assert(reply.Result.Changed && reply.Result.Revision===req.Previous+1 && reply.Result.Revoked===revokedCount)
    changed.push(reply.Result)
  }

  stage='seal'
  await db.query('ALTER ROLE '+user+' NOLOGIN')
  assert.equal(number((await row(db,'SELECT count(*) FROM pg_stat_activity WHERE usename=$1',[user])).count),0)
  const ledger=await evidence(db)
  assert.equal(ledger.revision,head+changed.length)
  assert.equal(ledger.journal.length,changed.length)
  assert.equal(ledger.audits.length,before.audits.length+changed.length)
  assert(ledger.sessions.every(session=>session.account==='chief'))
  const events=ledger.journal.map((entry,index)=>{
    const seq=index+1, revision=number(entry.revision), target=entry.target
    const previous=prior.get(target)
    const audit=ledger.audits[before.audits.length+index]
    assert(revision===head+seq && previous && number(audit.id)===changed[index].AuditID && audit.id===entry.audit_id)
    const after={base:'user',access:{
      roles:entry.roles,revision:number(entry.member_revision),assignedBy:audit.actorId,assignedAt:number(audit.time),
    }}
    prior.set(target,after)
    return {seq,revision,target,before:previous,after,audit:{...audit,id:number(audit.id),time:number(audit.time)}}
  })
  for(const [id,current] of prior) assert.deepEqual(await snapshot(db,id),current)
  return sealRoles(batch.digest,events,key)
}

// Derive the entire expected SQLite image independently of the SQL replayer.
// Keep the exact baseline for untouched tables, rows and columns.
function projectedDigest(before,events) {
  // Clone only mutable row arrays. structuredClone converts Buffer cells to
  // Uint8Array and would change the canonical digest of unchanged BLOBs.
  const tables=before.tables.map(t=>({...t,rows:t.rows.map(row=>row.slice())}))
  function records(name) {
    const {columns,rows}=tables.find(t=>t.schema==='ops' && t.name===name)
    const column=field=>{
      const k=columns.findIndex(c=>c.name===field)
      assert(k>=0)
      return k
    }
    return {
      update(field,id,changes) {
        const row=rows.find(r=>r[column(field)]===id)
        assert(row)
        for (const [key,value] of Object.entries(changes)) row[column(key)]=String(value)
      },
      append(data) {
        rows.push(columns.map(c=>{
          assert(Object.hasOwn(data,c.name))
          return String(data[c.name])
        }))
      },
      remove(field,id) {
        const i=rows.findIndex(r=>r[column(field)]===id)
        if (i>=0) rows.splice(i,1)
      }
    }
  }
  const staff=records('staff_access')
  for(const {before,after,audit,target,revision} of events) {
    if(before.base==='editor') records('people').update('id',target,{role:'user'})
    const access=after.access
    staff.remove('account',target)
    staff.append({account:target,roles:JSON.stringify(access.roles),revision:access.revision,
      assigned_by:access.assignedBy,assigned_at:access.assignedAt})
    records('settings').update('id','1',{revision})
    records('audit').append(audit)
  }
  return sealBatch(tables).digest
}

function restore(directory,source,batch,envelope,key) {
  source.restore(directory)
  const baseline=verifiedRestore(source,batch,directory)
  const expected=projectedDigest(baseline,envelope.events)
  const db=new DatabaseSync(join(directory,files.main))
  try {
    db.prepare('ATTACH DATABASE ? AS ops').run(join(directory,files.ops))
    const initial=db.prepare('SELECT revision FROM ops.settings').get().revision
    const broken=structuredClone(envelope)
    broken.events[0].after.access.roles=['finance']
    assert.throws(()=>replayRoles(db,batch.digest,broken,key))
    db.exec(`CREATE TEMP TRIGGER stop_play BEFORE INSERT ON ops.audit
      WHEN NEW.id=${number(envelope.events[1].audit.id)} BEGIN SELECT RAISE(ABORT,'stop'); END;`)
    assert.throws(()=>replayRoles(db,batch.digest,envelope,key))
    db.exec('DROP TRIGGER temp.stop_play')
    assert.equal(db.prepare('SELECT revision FROM ops.settings').get().revision,initial)
    assert.equal(readBatch({...source,staged:directory}).digest,baseline.digest)
    assert.equal(db.prepare("SELECT count(*) n FROM ops.staff_access").get().n,1)
    assert.equal(replayRoles(db,batch.digest,envelope,key),4)
    assert.equal(replayRoles(db,batch.digest,envelope,key),0)
    assert.equal(db.prepare('SELECT count(*) n FROM main.sessions').get().n,0)
    assert.equal(db.prepare("SELECT roles FROM ops.staff_access WHERE account='staff'").get().roles,'[]')
    assert.equal(db.prepare('PRAGMA main.integrity_check').get().integrity_check,'ok')
  } finally {db.close()}
  assert.equal(readBatch({...source,staged:directory}).digest,expected)
}

async function verifyLogin(dir,source) {
  await serve(dir,async origin=>{
    const call=async (path,cookie,body,status=200,method=body?'POST':'GET')=>{
      const r=await fetch(origin+path,{method,redirect:'error',signal:AbortSignal.timeout(9000),
        headers:{origin,'content-type':'application/json',...cookie&&{cookie},...cookie&&body&&{'X-Swan-Account':source.user.id}},body:JSON.stringify(body)})
      assert.equal(r.status,status)
      return {body:await r.json(), cookie:r.headers.get('set-cookie')?.split(';')[0]}
    }
    assert.equal((await call('/api/me',source.cookie)).body.user,null)
    const fresh=await call('/api/login',null,source.login)
    assert(fresh.cookie && fresh.cookie!==source.cookie)
    const {user}=(await call('/api/me',fresh.cookie)).body
    assert.equal(user.id,source.user.id)
    assert.deepEqual(user.roles,['auditor'])
    assert(user.permissions.includes('audit.read')&&!user.permissions.includes('roles.manage'))
    const staff=await call('/api/admin/roles?view=staff',fresh.cookie)
    assert.equal(staff.body.canManage,false)
    await call('/api/admin/roles',fresh.cookie,{id:'staff',previous:3,roles:['reviewer']},403,'PATCH')
    await call('/api/logout',fresh.cookie,{})
    assert.equal((await call('/api/me',fresh.cookie)).body.user,null)
  })
}

// This executable has no input parameters, URL, production data or output file.
const report=console.error
console.error=()=>{}
try {
  const summary=await isolated(async root=>{
    const started=performance.now()
    stage='build'
    const open=buildWriter(root)
    stage='capture'
    const source=await capture(root)
    return frozen(root,async()=>{
      const key=randomBytes(32)
      const batch=readBatch(source)
      const envelope=await withPostgres(root,db=>rehearse(db,source,batch,open,key))
      const restoreStart=performance.now()
      stage='restore'
      const directory=join(root,'role-restored')
      restore(directory,source,batch,envelope,key)
      const restored=performance.now()
      stage='relogin'
      await verifyLogin(directory,source)
      stage='cleanup'
      return {tables:batch.tables.length,fullReplayDigest:true,events:4,members:2,revoked:3,concurrentWinners:1,
        auditRollback:true,journalRollback:true,revocationRollback:true,retryApplied:0,relogin:true,
        restoreMs:Math.round(restored-restoreStart),totalMs:Math.round(performance.now()-started)}
    })
  })
  console.log(JSON.stringify(summary))
} catch {
  report('Role exercise failed during '+stage)
  process.exitCode=1
} finally {
  console.error=report
}

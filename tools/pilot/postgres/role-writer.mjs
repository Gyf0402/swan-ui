import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from 'pg'
import { host,port } from './inventory.mjs'

const api = fileURLToPath(new URL('../../../backend/apps/api/', import.meta.url))
const hex = size => randomBytes(size).toString('hex')

// No caller-selected role, host, file or query. Only the checked-in Go
// test is compiled. The restricted role lives in this run's new cluster.
export function buildWriter(root) {
  const exe = join(root,process.platform==='win32'?'roles.test.exe':'roles.test')
  const keep = /^(path|pathext|systemroot|windir|comspec|home|userprofile|appdata|localappdata|temp|tmp|tmpdir|gopath|gomodcache|gocache|cc|cxx)$/i
  const env = Object.fromEntries(Object.entries(process.env).filter(([name])=>keep.test(name)))
  execFileSync('go',['test','-c','-mod=readonly','-o',exe,'./internal/rolewrite'],{
    env:{...env, GOWORK:'off', GOENV:'off', GOTOOLCHAIN:'local', GOPROXY:'off'},
    cwd:api, stdio:'ignore', windowsHide:true, timeout:120_000,
  })
  return async function open(db) {
    const user='grant_'+hex(12), password=hex(32)
    await grant(db,user,password)
    await verifyGrants(user,password)
    // Pass only ephemeral test inputs via an anonymous pipe. The program
    // cannot take a target URL. The output is a bounded list of counts.
    const run = (...attempt) => new Promise((resolve,reject)=>{
      const fail=()=>reject(Error('role writer failed'))
      const child=execFile(exe,['-test.run=^TestRoleHandoff$','-test.timeout=18s'],{
        cwd:root,env:{SWAN_ROLE_EXERCISE:'1',...process.platform==='win32' && { SystemRoot:process.env.SystemRoot }},
        windowsHide:true,timeout:20_000,encoding:'utf8',maxBuffer:8192,
      },(error,output,stderr)=>{
        if (error || stderr) return fail()
        try {
          const fragment=/^ROLE_OUTCOMES ([^\r\n]+)\r?\nPASS\r?\n$/.exec(output)
          const rows=JSON.parse(fragment[1])
          assert(Array.isArray(rows)&&rows.length===attempt.length)
          resolve(rows)
        } catch { fail() }
      })
      child.stdin.on('error',fail)
      child.stdin.end(JSON.stringify({User:user,Secret:password,Attempt:attempt}))
    })
    return { run, user }
  }
}

async function grant(db, writer, password) {
  // Interpolation is confined to locally generated ASCII identifiers and hex.
  assert.match(writer,/^grant_[a-f0-9]{24}$/)
  assert.match(password,/^[a-f0-9]{64}$/)
  await db.query(`
    CREATE TABLE ops.role_journal (
      revision bigint PRIMARY KEY CHECK(revision>0),
      target text NOT NULL REFERENCES main.accounts(id),
      roles json NOT NULL CHECK(json_typeof(roles)='array'),
      member_revision bigint NOT NULL CHECK(member_revision>0),
      audit_id bigint UNIQUE NOT NULL REFERENCES ops.audit(id),
      UNIQUE(target,member_revision)
    );
    CREATE ROLE ${writer} LOGIN PASSWORD '${password}'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS CONNECTION LIMIT 3;
    REVOKE CREATE,TEMP ON DATABASE postgres FROM PUBLIC;
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
    GRANT USAGE ON SCHEMA main,ops TO ${writer};
    GRANT SELECT(id,name) ON main.accounts TO ${writer};
    GRANT SELECT(digest,expires,account), DELETE ON main.sessions TO ${writer};
    GRANT SELECT(id,role,disabled), UPDATE(role) ON ops.people TO ${writer};
    GRANT SELECT(account,roles,revision), INSERT(account,roles,revision,assigned_by,assigned_at),
       UPDATE(roles,revision,assigned_by,assigned_at) ON ops.staff_access TO ${writer};
    GRANT SELECT(id,revision), UPDATE(revision) ON ops.settings TO ${writer};
    GRANT INSERT("actorId",actor,action,target,detail,time), SELECT(id) ON ops.audit TO ${writer};
    GRANT INSERT(revision,target,roles,member_revision,audit_id) ON ops.role_journal TO ${writer};
    ALTER TABLE ops.people ENABLE ROW LEVEL SECURITY;
    CREATE POLICY observe ON ops.people FOR SELECT TO ${writer} USING (true);
    CREATE POLICY demote_legacy ON ops.people FOR UPDATE TO ${writer}
      USING (role='editor' AND disabled=0) WITH CHECK (role='user' AND disabled=0);
    ALTER TABLE main.sessions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY observe ON main.sessions FOR SELECT TO ${writer} USING (true);
    CREATE POLICY expire_member ON main.sessions FOR DELETE TO ${writer}
      USING (NOT EXISTS(SELECT 1 FROM ops.people p WHERE p.id=account AND p.role='owner'));
    ALTER TABLE ops.staff_access ENABLE ROW LEVEL SECURITY;
    CREATE POLICY observe ON ops.staff_access FOR SELECT TO ${writer} USING (true);
    CREATE POLICY insert_member ON ops.staff_access FOR INSERT TO ${writer}
      WITH CHECK (EXISTS(SELECT 1 FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id
                 WHERE a.id=account AND coalesce(p.disabled,0)=0 AND coalesce(p.role,'user')<>'owner'));
    CREATE POLICY update_member ON ops.staff_access FOR UPDATE TO ${writer}
      USING (NOT EXISTS(SELECT 1 FROM ops.people p WHERE p.id=account AND (p.disabled=1 OR p.role='owner')))
      WITH CHECK (NOT EXISTS(SELECT 1 FROM ops.people p WHERE p.id=account AND (p.disabled=1 OR p.role='owner')));
  `)
}

async function verifyGrants(user,password) {
  const restricted=new Client({host,port,user,password,ssl:false,database:'postgres',connectionTimeoutMillis:4000})
  try {
    await restricted.connect()
    await restricted.query('BEGIN')
    for (const sql of [
      'SELECT password_hash FROM main.accounts', 'SELECT login FROM main.accounts',
      'UPDATE main.accounts SET name=name WHERE false', 'UPDATE main.sessions SET expires=0 WHERE false',
      'SELECT * FROM ops.member_recovery', 'SELECT * FROM ops.emails',
      'UPDATE ops.settings SET registration=1 WHERE false', 'DELETE FROM ops.staff_access WHERE false',
      'UPDATE ops.people SET disabled=1 WHERE false','SELECT detail FROM ops.audit','DELETE FROM ops.audit WHERE false',
      'DELETE FROM ops.role_journal WHERE false', 'SELECT * FROM ops.role_journal',
    ]) {
      await restricted.query('SAVEPOINT denied')
      await assert.rejects(restricted.query(sql), {code:'42501'})
      await restricted.query('ROLLBACK TO SAVEPOINT denied')
    }
    assert.equal((await restricted.query("UPDATE ops.people SET role='user' WHERE id='chief'")).rowCount,0)
    assert.equal((await restricted.query("DELETE FROM main.sessions WHERE account='chief'")).rowCount,0)
    await restricted.query('ROLLBACK')
  } finally { await restricted.end() }
}

// Run separately from role-check.mjs (same disposable loopback listener).
// Exercise the restored SQLite pair across connection boundaries, without a Go writer.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { files, frozen, isolated, serve } from './inventory.mjs'
import { readBatch, verifiedRestore } from './migrate.mjs'
import { replayRoles, sealRoles } from './role-replay.mjs'
import { capture } from './source.mjs'

let stage = 'capture'
const writes = db => db.prepare('SELECT total_changes() AS n').get().n

function pair(directory, run) {
  const db = new DatabaseSync(join(directory, files.main), { timeout: 0 })
  try {
    db.prepare('ATTACH DATABASE ? AS ops').run(join(directory, files.ops))
    return run(db)
  } finally {
    db.close()
  }
}

// One newly registered member, two successive role changes and no legacy demotion.
function history(db, target) {
  const { revision } = db.prepare('SELECT revision FROM ops.settings WHERE id=1').get()
  const { id } = db.prepare('SELECT max(id) AS id FROM ops.audit').get()
  const { name } = db.prepare('SELECT name FROM main.accounts WHERE id=?').get(target)
  const now = Date.now()
  const events = []
  for (const [role, detail] of [['reviewer', '无团队角色 → 审核员'], ['auditor', '审核员 → 只读审计']]) {
    const seq = events.length + 1
    const time = now - 2 + seq
    events.push({
      seq, revision: revision + seq, target,
      before: events.at(-1)?.after ?? { base: 'user', access: null },
      after: { base: 'user', access: { roles: [role], revision: seq, assignedBy: 'chief', assignedAt: time } },
      audit: {
        id: id + seq, actorId: 'chief', actor: 'Chief', action: '变更团队角色',
        target: name, detail: detail + '；已撤销现有登录', time,
      },
    })
  }
  return events
}

function exercise(directory, source, batch) {
  source.restore(directory)
  const baseline = verifiedRestore(source, batch, directory)
  const read = () => readBatch({ staged: directory, inventory: source.inventory })
  const key = randomBytes(32)
  const events = pair(directory, db => history(db, source.user.id))
  const sealed = sealRoles(batch.digest, events, key)
  const replay = db => replayRoles(db, batch.digest, sealed, key)

  stage = 'busy attached database'
  const blocker = new DatabaseSync(join(directory, files.ops))
  try {
    blocker.exec('BEGIN IMMEDIATE')
    pair(directory, db => {
      assert.throws(() => db.exec('BEGIN IMMEDIATE'), { errcode: 5 }) // SQLITE_BUSY
      const start = writes(db)
      assert.throws(() => replay(db), { message: 'role replay rejected' })
      assert(!db.isTransaction && writes(db) === start)
      // While ops is still busy, main must already be available to a new connection.
      const probe = new DatabaseSync(join(directory, files.main), { timeout: 0 })
      try { probe.exec('BEGIN IMMEDIATE; ROLLBACK') } finally { probe.close() }
    })
  } finally {
    blocker.close()
  }
  assert(read().digest === baseline.digest)

  stage = 'second audit interrupted'
  pair(directory, db => {
    db.exec(`CREATE TEMP TRIGGER stop_second BEFORE INSERT ON ops.audit
      WHEN NEW.id=${events[1].audit.id} BEGIN SELECT RAISE(ABORT,'stop'); END`)
    const start = writes(db)
    assert.throws(() => replay(db), { message: 'role replay rejected' })
    assert(!db.isTransaction && writes(db) > start)
  })
  // total_changes counts successful statements even in a rolled-back transaction.
  assert(read().digest === baseline.digest)

  stage = 'clean replay'
  pair(directory, db => {
    const start = writes(db)
    assert.equal(replay(db), 2)
    assert.equal(writes(db) - start, 6) // staff access, site revision and audit per event
    assert(!db.isTransaction)
  })
  const applied = read()
  const changed = applied.tables.filter((table, i) => {
    const before = baseline.tables[i]
    assert(table.schema === before.schema && table.name === before.name)
    return table.expected.sha256 !== before.expected.sha256
  }).map(t => t.schema + '.' + t.name).sort()
  assert.deepEqual(changed, ['ops.audit', 'ops.settings', 'ops.staff_access'])

  stage = 'retry after reopening'
  pair(directory, db => {
    const start = writes(db)
    assert.equal(replay(db), 0)
    assert(!db.isTransaction && writes(db) === start)
  })
  assert(read().digest === applied.digest)
  return events
}

async function checkAudit(directory, source, events) {
  stage = 'read-only audit after login'
  const grants = () => pair(directory, db => db.prepare(
    'SELECT account,roles,revision,assigned_by,assigned_at FROM ops.staff_access ORDER BY account'
  ).all())
  const prior = grants()
  await serve(directory, async origin => {
    const call = async (path, cookie, data, method = data ? 'POST' : 'GET', status = 200) => {
      // capture() just closed a different server on this port. Do not reuse a pooled socket.
      const req = request(origin + '/api/' + path, {
        agent: false, method, signal: AbortSignal.timeout(9000),
        headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }),
          ...(cookie && data && { 'X-Swan-Account': source.user.id }) },
      })
      const ready = once(req, 'response')
      req.end(JSON.stringify(data))
      const [response] = await ready
      let body = ''
      for await (const chunk of response.setEncoding('utf8')) body += chunk
      assert.equal(response.statusCode, status)
      return { data: JSON.parse(body), session: response.headers['set-cookie']?.[0]?.split(';')[0] }
    }
    assert.equal((await call('me', source.cookie)).data.user, null)
    const { session } = await call('login', null, source.login)
    assert(session && session !== source.cookie)
    const { user } = (await call('me', session)).data
    assert(user.id === source.user.id && user.permissions.includes('audit.read'))
    assert.deepEqual(user.roles, ['auditor'])
    assert(!user.permissions.includes('roles.manage'))
    const audit = async () => (await call('admin/audit?q=' + encodeURIComponent('变更团队角色'), session)).data.items
    const first = await audit()
    assert.equal(first.length, events.length)
    for (const { audit: expected } of events) {
      const rows = first.filter(row => row.id === expected.id)
      assert.equal(rows.length, 1)
      assert(rows[0].target === expected.target && rows[0].detail === expected.detail && rows[0].time === expected.time)
    }
    await call('admin/roles', session, { id: 'staff', previous: 1, roles: ['finance'] }, 'PATCH', 403)
    assert.deepEqual(await audit(), first)
    await call('logout', session, {})
    assert.equal((await call('me', session)).data.user, null)
  })
  assert.deepEqual(grants(), prior)
}

const report = console.error
console.error = () => {}
try {
  await isolated(async root => {
    const source = await capture(root)
    await frozen(root, async () => {
      stage = 'restore'
      const directory = join(root, 'reopen')
      const events = exercise(directory, source, readBatch(source))
      await checkAudit(directory, source, events)
    })
    stage = 'cleanup'
  })
  console.log('PASS paired database lock, interrupted replay, reopened retry and read-only audit')
} catch {
  report('Role reopen check failed during ' + stage)
  process.exitCode = 1
} finally {
  console.error = report
}

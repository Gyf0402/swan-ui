import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { replayRoles, sealRoles } from './role-replay.mjs'

const batch = 'a'.repeat(64)
const maker = randomUUID()
const assigned = (roles, revision, assignedAt) => ({ roles, revision, assignedBy: 'chief', assignedAt })
const staff = { base: 'editor', access: assigned(['reviewer'], 1, 100) }
const user = { base: 'user', access: null }
function change(seq, id, target, before, roles, detail) {
  const time = 100 + seq
  return {
    seq, revision: 7 + seq, target, before,
    after: { base: 'user', access: assigned(roles, (before.access?.revision ?? 0) + 1, time) },
    audit: {
      id, actorId: 'chief', actor: 'Chief', action: '变更团队角色',
      target: target === 'staff' ? 'Staff' : '注册样本', detail: detail + '；已撤销现有登录', time
    }
  }
}

const first = change(1, 44, 'staff', staff, ['finance', 'support'], '审核员 → 财务、客服')
const grant = change(2, 46, maker, user, ['auditor'], '无团队角色 → 只读审计')
const events = [first, grant,
  change(3, 47, 'staff', first.after, ['reviewer'], '财务、客服 → 审核员'),
  change(4, 52, maker, grant.after, [], '只读审计 → 无团队角色')]

function create(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`ATTACH DATABASE ':memory:' AS ops;
    CREATE TABLE main.accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
    CREATE TABLE main.sessions(account TEXT NOT NULL) STRICT;
    CREATE TABLE ops.people(id TEXT PRIMARY KEY, role TEXT NOT NULL, disabled INTEGER NOT NULL) STRICT;
    CREATE TABLE ops.staff_access(account TEXT PRIMARY KEY, roles TEXT NOT NULL, revision INTEGER NOT NULL,
      assigned_by TEXT NOT NULL, assigned_at INTEGER NOT NULL) STRICT;
    CREATE TABLE ops.settings(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL) STRICT;
    CREATE TABLE ops.audit(id INTEGER PRIMARY KEY, actorId TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL, time INTEGER NOT NULL) STRICT;
    INSERT INTO main.accounts VALUES ('chief','Chief'), ('staff','Staff');
    INSERT INTO ops.people VALUES ('chief','owner',0), ('staff','editor',0);
    INSERT INTO ops.staff_access VALUES ('staff','["reviewer"]',1,'chief',100);
    INSERT INTO ops.settings VALUES (1,7);
    INSERT INTO ops.audit VALUES (40,'chief','Chief','review','work','',1);`)
  db.prepare('INSERT INTO main.accounts VALUES (?,?)').run(maker, '注册样本')
  const key = randomBytes(32)
  const envelope = sealRoles(batch, events, key)
  const run = (value = envelope) => replayRoles(db, batch, value, key)
  return { db, key, envelope, run }
}

function rejected(run) {
  assert.throws(run, error => error.message === 'role replay rejected' && !error.cause &&
    !error.stack.includes('private-trigger-data') && !error.stack.includes(maker) && !Object.keys(error).length)
}

const writes = db => db.prepare('SELECT total_changes() AS n').get().n
function unchanged(db, run) {
  const snapshot = () => ['main.accounts', 'main.sessions', 'ops.people', 'ops.staff_access', 'ops.settings', 'ops.audit']
    .map(table => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
  const before = snapshot()
  rejected(run)
  assert(!db.isTransaction)
  assert.deepEqual(snapshot(), before)
}

test('signed role history recovers a legacy base, grants then revokes, and retries without writing', t => {
  const { db, key, envelope, run } = create(t)
  const bytes = JSON.stringify({ batch, events })
  assert.equal(envelope.signature, createHmac('sha256', key).update(bytes).digest('hex'))
  assert.equal(run(JSON.parse(JSON.stringify(envelope))), 4)
  assert.equal(db.prepare("SELECT role FROM ops.people WHERE id='staff'").get().role, 'user')
  assert(!db.prepare('SELECT 1 FROM ops.people WHERE id=?').get(maker))
  assert.equal(db.prepare('SELECT revision FROM ops.settings').get().revision, 11)
  const access = db.prepare('SELECT * FROM ops.staff_access WHERE account=?')
  for (const { target, after } of events.slice(-2)) {
    const { roles, revision, assignedBy, assignedAt } = after.access
    assert.deepEqual({ ...access.get(target) }, {
      account: target, roles: JSON.stringify(roles), revision, assigned_by: assignedBy, assigned_at: assignedAt
    })
  }
  const audits = db.prepare('SELECT * FROM ops.audit WHERE id>40 ORDER BY id').all()
  assert.deepEqual(audits.map(row => ({ ...row })), events.map(event => event.audit))
  const committed = writes(db)
  assert.equal(run(), 0)
  assert.equal(writes(db), committed)
})

test('an implicit editor may be revoked explicitly by a different sole owner', t => {
  const { db, key, run } = create(t)
  db.exec(`DELETE FROM ops.staff_access;
    UPDATE main.accounts SET id='other' WHERE id='chief';
    UPDATE ops.people SET id='other' WHERE id='chief'`)
  const entry = change(1, 41, 'staff', { base: 'editor', access: null }, [], '旧版运营身份 → 无团队角色')
  entry.audit.actorId = entry.after.access.assignedBy = 'other'
  assert.equal(run(sealRoles(batch, [entry], key)), 1)
  assert.equal(db.prepare("SELECT roles FROM ops.staff_access WHERE account='staff'").get().roles, '[]')
})

test('batch, signature, ordered bytes and key are all required before touching SQLite', t => {
  const { db, key, envelope, run } = create(t)
  const start = writes(db)
  const other = 'b'.repeat(64)
  const snapshot = structuredClone(events)
  const sealed = sealRoles(batch, snapshot, key)
  snapshot[0].audit.id++
  assert.deepEqual(sealed, envelope)
  for (const invalid of ['a'.repeat(63), 'A'.repeat(64), [batch], null]) rejected(() => sealRoles(invalid, events, key))
  for (const invalid of [Buffer.alloc(31), Buffer.alloc(33), new Uint8Array(32), key.toString('hex'), null]) {
    rejected(() => sealRoles(batch, events, invalid))
    rejected(() => replayRoles(db, batch, envelope, invalid))
  }
  rejected(() => replayRoles(db, batch, envelope, randomBytes(32)))
  rejected(() => replayRoles(db, other, envelope, key))
  rejected(() => replayRoles(db, other, { ...envelope, batch: other }, key))
  for (const invalid of [
    { ...envelope, signature: '0'.repeat(64) }, { ...envelope, signature: envelope.signature + 'ff' },
    { ...envelope, private: true }, { ...envelope, events: snapshot },
    { ...envelope, events: events.slice(0, -1) }, { ...envelope, events: events.toReversed() }
  ]) rejected(() => run(invalid))
  assert.equal(writes(db), start)
})

test('strict event and chain validation also runs on a correctly signed retry', t => {
  const { db, key, run } = create(t)
  assert.equal(run(), 4)
  const committed = writes(db)
  for (const mutate of [
    list => list.splice(0), list => list.push(list[0]), list => { list[1].seq = 3 },
    list => { list[1].revision++ }, list => { list[1].audit.id = 44 }, list => { list[1].audit.id = 43 },
    list => { list[0].audit.id = Number.MAX_SAFE_INTEGER + 1 }, list => { list[0].target = 'chief' },
    list => { list[0].before.base = 'owner' }, list => { list[0].after.base = 'editor' },
    list => { list[2].before.access.assignedAt++ }, list => { list[2].before.access.assignedBy = maker },
    list => { list[0].after.access.revision++ }, list => { list[0].after.access.assignedBy = 'staff' },
    list => { list[0].after.access.roles = ['owner'] }, list => { list[0].after.access.roles.reverse() },
    list => { list[0].after.access.roles = ['finance', 'finance'] }, list => { list[1].after.access = null },
    list => { list[0].audit.time++ }, list => { list[0].audit.detail = 'private' },
    list => { list[0].audit.action = 'private' }, list => { list[0].audit.actorId = 'staff' },
    list => { list[0].before.extra = true }, list => { list[0].audit.extra = true },
    list => { list[0].after.access.extra = true }, list => { list[0].extra = 'private' }
  ]) {
    const invalid = JSON.parse(JSON.stringify(events))
    mutate(invalid)
    rejected(() => sealRoles(batch, invalid, key))
    const signature = createHmac('sha256', key).update(JSON.stringify({ batch, events: invalid })).digest('hex')
    rejected(() => run({ batch, events: invalid, signature }))
  }
  for (const noop of [change(1, 41, maker, user, [], '无团队角色 → 无团队角色'),
    change(1, 41, 'staff', staff, ['reviewer'], '审核员 → 审核员')]) {
    rejected(() => sealRoles(batch, [noop], key))
  }
  assert.equal(writes(db), committed)
})

test('bound JSON byte size, reject holes, getters and hidden data', () => {
  const key = randomBytes(32)
  const list = []
  for (let i = 0; i < 180; i++) {
    list.push(change(i + 1, 44 + i, 'staff', list.at(-1)?.after ?? staff, i % 2 ? ['reviewer'] : ['finance'],
      i % 2 ? '财务 → 审核员' : '审核员 → 财务'))
  }
  assert(sealRoles(batch, list.slice(0, 100), key))
  assert(Buffer.byteLength(JSON.stringify(list)) > 64 * 1024)
  rejected(() => sealRoles(batch, list, key))
  rejected(() => sealRoles(batch, new Array(257), key))
  rejected(() => sealRoles(batch, new Array(1), key))
  rejected(() => sealRoles(batch, [Object.defineProperty({ ...first }, 'extra', { value: null })], key))
  rejected(() => sealRoles(batch, [Object.defineProperty({ ...first }, 'seq', { get: () => 1 })], key))
  rejected(() => sealRoles(batch, Object.assign([first], { extra: true }), key))
})

test('a competing update and a stale grant cannot be accepted as completed', t => {
  const { db, key, run } = create(t)
  const initial = sealRoles(batch, [first], key)
  const competitor = sealRoles(batch, [change(1, 44, 'staff', staff, ['finance'], '审核员 → 财务')], key)
  assert.equal(run(initial), 1)
  unchanged(db, () => run(competitor))
  unchanged(db, run)
  const second = change(1, 46, 'staff', first.after, ['reviewer'], '财务、客服 → 审核员')
  second.revision = 9
  assert.equal(run(sealRoles(batch, [second], key)), 1)
  unchanged(db, () => run(initial))
})

test('reject ineligible accounts, sessions, audit collisions and mismatched prior or terminal state', t => {
  for (const completed of [false, true]) {
    const drift = [
      "INSERT INTO main.sessions VALUES ('staff')", "UPDATE ops.people SET disabled=1 WHERE id='staff'",
      "UPDATE ops.people SET disabled=1 WHERE id='chief'", "DELETE FROM ops.people WHERE id='chief'",
      "INSERT INTO ops.people VALUES ('orphan','owner',0)", "UPDATE ops.people SET role='owner' WHERE id='staff'",
      "UPDATE main.accounts SET name='private' WHERE id='chief'", "DELETE FROM main.accounts WHERE id='staff'",
      "UPDATE main.accounts SET name='private' WHERE id='staff'", 'UPDATE ops.settings SET revision=9',
      "DELETE FROM main.accounts WHERE id NOT IN ('staff','chief')",
      "UPDATE ops.staff_access SET assigned_by='private'", 'UPDATE ops.staff_access SET assigned_at=1',
      'UPDATE ops.staff_access SET revision=2', "UPDATE ops.staff_access SET roles='[]' WHERE account='staff'",
      "INSERT INTO ops.audit VALUES (45,'a','b','c','d','e',1)"
    ]
    if (completed) drift.push("DELETE FROM ops.audit WHERE id=46", "UPDATE ops.audit SET detail='private' WHERE id=44",
      "UPDATE ops.people SET role='editor' WHERE id='staff'", "DELETE FROM ops.staff_access WHERE account<>'staff'")
    for (const sql of drift) {
      const copy = create(t)
      if (completed) assert.equal(copy.run(), 4)
      copy.db.exec(sql)
      unchanged(copy.db, copy.run)
    }
  }
})

test('late SQL errors and post-write drift roll back all permission, audit and revision writes', t => {
  for (const fault of [
    "SELECT RAISE(ABORT,'private-trigger-data')", "UPDATE staff_access SET revision=77 WHERE account='staff'",
    "UPDATE people SET disabled=1 WHERE id='chief'", "UPDATE audit SET time=3 WHERE id=44",
    "INSERT INTO sessions VALUES ('staff')", "UPDATE audit SET time=3 WHERE id=40"
  ]) {
    const { db, run } = create(t)
    db.exec(`CREATE TEMP TRIGGER interrupt AFTER INSERT ON ops.audit WHEN NEW.id=52 BEGIN ${fault}; END`)
    const start = writes(db)
    unchanged(db, run)
    assert(writes(db) > start)
    db.exec('DROP TRIGGER temp.interrupt')
    assert.equal(run(), 4)
  }
})

test('a failed BEGIN leaves the caller transaction alone', t => {
  const { db, run } = create(t)
  db.exec('BEGIN IMMEDIATE; UPDATE ops.settings SET revision=8')
  rejected(run)
  assert(db.isTransaction)
  assert.equal(db.prepare('SELECT revision FROM ops.settings').get().revision, 8)
  db.exec('ROLLBACK')
  assert.equal(run(), 4)
})

import { createHmac, timingSafeEqual } from 'node:crypto'
import { isDeepStrictEqual, types } from 'node:util'
import { ROLE_CATALOG, roleIds } from '../../../prototype/src/ops-roles.mjs'

const labels = new Map(ROLE_CATALOG.map(role => [role.id, role.label]))
const describe = roles => roles.length ? roles.map(id => labels.get(id)).join('、') : '无团队角色'
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const positive = value => Number.isSafeInteger(value) && value > 0
const name = value => typeof value === 'string' && value.length > 0 && value.length <= 128 &&
  value.isWellFormed() && !/[\x00-\x1f\x7f]/.test(value)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function check(ok) {
  if (!ok) throw new Error('role replay rejected')
}

// Only plain data properties can be signed. Reject holes, getters and extra
// fields (including ones JSON.stringify would silently discard).
function data(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key)
  return descriptor?.enumerable && Object.hasOwn(descriptor, 'value')
}

function fields(object, keys) {
  check(object && typeof object === 'object' && !types.isProxy(object) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(object)) &&
    Reflect.ownKeys(object).length === keys.length && keys.every(key => data(object, key)))
}

function list(array, limit) {
  check(Array.isArray(array) && !types.isProxy(array) && Object.getPrototypeOf(array) === Array.prototype &&
    array.length <= limit && Reflect.ownKeys(array).length === array.length + 1)
  for (let i = 0; i < array.length; i++) check(data(array, i))
}

function state(value, actor, prior) {
  fields(value, ['base', 'access'])
  const { base, access } = value
  check(base === 'user' || (prior && base === 'editor'))
  if (prior && access === null) return
  fields(access, ['roles', 'revision', 'assignedBy', 'assignedAt'])
  check(positive(access.revision) && positive(access.assignedAt) && access.assignedBy === actor)
  list(access.roles, roleIds.length)
  check(isDeepStrictEqual(access.roles, roleIds.filter(id => access.roles.includes(id))))
}

function validate(events) {
  list(events, 256)
  check(events.length > 0)
  const latest = new Map()
  for (const [index, event] of events.entries()) {
    fields(event, ['seq', 'revision', 'target', 'before', 'after', 'audit'])
    const { seq, revision, target, before, after, audit } = event
    check(seq === index + 1 && positive(revision) && (target === 'staff' || (name(target) && uuid.test(target))))
    fields(audit, ['id', 'actorId', 'actor', 'action', 'target', 'detail', 'time'])
    check(positive(audit.id) && name(audit.actorId) && /^[A-Za-z0-9_-]+$/.test(audit.actorId) &&
      name(audit.actor) && name(audit.target) && audit.actorId !== target && audit.action === '变更团队角色')
    if (index) {
      const previous = events[index - 1]
      check(revision === previous.revision + 1 && audit.id > previous.audit.id &&
        audit.actorId === previous.audit.actorId && audit.actor === previous.audit.actor)
    }
    state(before, audit.actorId, true)
    state(after, audit.actorId, false)
    const prior = latest.get(target)
    if (prior) check(isDeepStrictEqual(prior.after, before) && prior.audit.target === audit.target)
    const legacy = !before.access && before.base === 'editor'
    const roles = before.access?.roles ?? []
    const next = after.access
    check(next.revision === (before.access?.revision ?? 0) + 1 && next.assignedAt === audit.time)
    check(legacy || !isDeepStrictEqual(roles, next.roles))
    const from = legacy ? '旧版运营身份' : describe(roles)
    check(audit.detail === `${from} → ${describe(next.roles)}；已撤销现有登录`)
    latest.set(target, event)
  }
}

// The caller supplies a disposable key for this synthetic export. Keep the
// signed bytes independent of subsequent mutations to the caller's objects.
export function sealRoles(batch, events, key) {
  try {
    check(hex(batch) && Buffer.isBuffer(key) && key.length === 32)
    validate(events)
    const bytes = Buffer.from(JSON.stringify({ batch, events }))
    const signature = createHmac('sha256', key).update(bytes).digest('hex')
    check(bytes.length + Buffer.byteLength(`,"signature":"${signature}"`) <= 64 * 1024)
    return { ...JSON.parse(bytes), signature }
  } catch {
    throw new Error('role replay rejected')
  }
}

function apply(db, events) {
  const first = events[0]
  const last = events.at(-1)
  const settings = db.prepare('SELECT revision FROM ops.settings WHERE id=1')
  const sessions = db.prepare('SELECT 1 FROM main.sessions LIMIT 1')
  const owners = db.prepare(`SELECT p.id, p.disabled, a.name FROM ops.people p
    LEFT JOIN main.accounts a ON a.id=p.id WHERE p.role='owner' LIMIT 2`)
  const member = db.prepare(`SELECT a.name, coalesce(p.role,'user') AS base, coalesce(p.disabled,0) AS disabled,
    s.roles, s.revision, s.assigned_by, s.assigned_at FROM main.accounts a
    LEFT JOIN ops.people p ON a.id=p.id LEFT JOIN ops.staff_access s ON a.id=s.account WHERE a.id=?`)
  function eligible() {
    const rows = owners.all()
    check(!sessions.get() && rows.length === 1 && rows[0].disabled === 0 &&
      rows[0].id === first.audit.actorId && rows[0].name === first.audit.actor)
  }
  function matches({ target, audit }, { base, access }) {
    const row = member.get(target)
    check(row && row.name === audit.target && row.disabled === 0 && row.base === base)
    if (!access) check(row.roles === null)
    else check(row.roles === JSON.stringify(access.roles) && row.revision === access.revision &&
      row.assigned_by === access.assignedBy && row.assigned_at === access.assignedAt)
  }

  eligible()
  const current = settings.get()?.revision
  const retry = current === last.revision
  if (!retry) {
    check(current === first.revision - 1 && !db.prepare('SELECT 1 FROM ops.audit WHERE id>=? LIMIT 1').get(first.audit.id))
    const demote = db.prepare("UPDATE ops.people SET role='user' WHERE id=? AND role='editor' AND disabled=0")
    const store = db.prepare(`INSERT INTO ops.staff_access(account,roles,revision,assigned_by,assigned_at)
      VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET roles=excluded.roles, revision=excluded.revision,
      assigned_by=excluded.assigned_by, assigned_at=excluded.assigned_at`)
    const bump = db.prepare('UPDATE ops.settings SET revision=revision+1 WHERE id=1 AND revision=?')
    const log = db.prepare('INSERT INTO ops.audit(id,actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?,?)')
    // The pilot schema has no triggers on these tables. Reject unexpected
    // side effects, even if the final role and audit rows still match.
    const writes = db.prepare('SELECT total_changes() AS n')
    let expected = writes.get().n
    for (const event of events) {
      const { target, before, after, audit } = event
      matches(event, before)
      if (before.base === 'editor') check(demote.run(target).changes === 1)
      const { roles, revision, assignedBy, assignedAt } = after.access
      check(store.run(target, JSON.stringify(roles), revision, assignedBy, assignedAt).changes === 1)
      check(bump.run(event.revision - 1).changes === 1)
      check(log.run(audit.id, audit.actorId, audit.actor, audit.action, audit.target, audit.detail, audit.time).changes === 1)
      expected += before.base === 'editor' ? 4 : 3
    }
    check(writes.get().n === expected)
    eligible()
  }

  // A repeated role set can have a different revision. Require the complete
  // audit suffix (including changes superseded later in this same export).
  check(settings.get()?.revision === last.revision)
  const latest = new Map(events.map(event => [event.target, event]))
  for (const event of latest.values()) matches(event, event.after)
  const rows = db.prepare(`SELECT id,actorId,actor,action,target,detail,time FROM ops.audit
    WHERE id>=? ORDER BY id LIMIT ?`).all(first.audit.id, events.length + 1)
  check(isDeepStrictEqual(rows.map(row => ({ ...row })), events.map(event => event.audit)))
  check(db.prepare('PRAGMA ops.integrity_check').get().integrity_check === 'ok')
  return retry ? 0 : events.length
}

export function replayRoles(db, batch, envelope, key) {
  try {
    fields(envelope, ['batch', 'events', 'signature'])
    check(envelope.batch === batch && hex(envelope.signature))
    const { signature, events } = sealRoles(batch, envelope.events, key)
    check(timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(envelope.signature, 'hex')))
    db.exec('BEGIN IMMEDIATE')
    try {
      const applied = apply(db, events)
      db.exec('COMMIT')
      return applied
    } finally {
      if (db.isTransaction) db.exec('ROLLBACK')
    }
  } catch {
    // SQLite diagnostics can include trigger text, file paths and row data.
    throw new Error('role replay rejected')
  }
}

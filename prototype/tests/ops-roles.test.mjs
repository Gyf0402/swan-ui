import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { openOperations } from '../src/operations.mjs'
import {
  PERMISSION_CATALOG, ROLE_CATALOG, assertStaffRequest, opsRoles, requiredPermission,
} from '../src/ops-roles.mjs'

function check(ok, message, status = 400) {
  if (ok) return
  const error = new Error(message)
  error.status = status
  throw error
}

function harness(options = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE main.accounts (
      id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt BLOB NOT NULL, password_hash BLOB NOT NULL, state TEXT NOT NULL
    ) STRICT;
    CREATE TABLE main.sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL,
      account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
    ) STRICT;
  `)
  const operations = openOperations({db, file:':memory:', check})
  const add = (id, name, role = 'user', disabled = 0) => {
    db.prepare('INSERT INTO main.accounts VALUES(?,?,?,?,?,?)')
      .run(id, name.toLowerCase(), name, Buffer.alloc(0), Buffer.alloc(0), '{}')
    if (role !== 'user' || disabled) db.prepare('INSERT INTO ops.people(id,role,disabled) VALUES(?,?,?)')
      .run(id, role, disabled)
    return {id, name}
  }
  const owner = add('owner-1', '站长')
  operations.bootstrap(owner.id)
  const editor = add('editor-1', '旧版编辑', 'editor')
  add('reviewer-1', '审核员')
  add('finance-1', '财务')
  add('support-1', '客服')
  add('auditor-1', '审计')
  add('user-1', '普通用户')
  add('disabled-1', '停用账户', 'editor', 1)
  const changes = []
  const audit = (actor, action, target, detail = '') => db.prepare(
    'INSERT INTO ops.audit(actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?)')
    .run(actor.id, actor.name, action, target, detail, Date.now())
  const tx = fn => {
    if (db.isTransaction) return fn()
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      if (result?.then) throw new Error('transaction cannot span await')
      db.exec('COMMIT')
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }
  const ctx = {db, ops:operations, check, tx, audit}
  const roles = opsRoles(ctx, {onAuthChanged:(id, record) => changes.push({id, record}), ...options})
  return {db, operations, owner, editor, roles, changes}
}

test('role catalog is least privilege and legacy editor remains compatible', () => {
  assert.deepEqual(ROLE_CATALOG.map(role => role.id), ['editor', 'reviewer', 'finance', 'support', 'auditor'])
  const permissions = new Set(PERMISSION_CATALOG.map(item => item.id))
  assert.equal(permissions.size, PERMISSION_CATALOG.length)
  assert.ok(ROLE_CATALOG.every(role => role.permissions.every(id => permissions.has(id))))
  assert.ok(!ROLE_CATALOG.some(role => role.id === 'owner'))
  assert.ok(ROLE_CATALOG.filter(role => role.id !== 'finance').every(role => !role.permissions.includes('finance.manage')))
  assert.deepEqual(ROLE_CATALOG.find(role => role.id === 'auditor').permissions.filter(id => /manage|edit|decide/.test(id)), [])
  const {roles, editor} = harness()
  const legacy = roles.effective(editor.id)
  assert.equal(legacy.legacyEditor, true)
  assert.deepEqual(legacy.roles, ['editor'])
  assert.equal(legacy.staff, true)
  assert.equal(roles.can(editor.id, 'content.edit'), true)
  assert.equal(roles.can(editor.id, 'finance.manage'), false)
  assert.equal(roles.can(editor.id, 'roles.manage'), false)
  assert.equal(roles.can('user-1', 'dashboard.read'), false)
})

test('owner assigns granular roles, demotes legacy editor, revokes sessions and audits', () => {
  const {db, owner, editor, roles, changes} = harness()
  db.prepare('INSERT INTO main.sessions VALUES(?,?,?)').run('session-editor', Date.now() + 1e9, editor.id)
  db.prepare('INSERT INTO main.sessions VALUES(?,?,?)').run('session-user', Date.now() + 1e9, 'user-1')
  const first = roles.handle(owner, {id:editor.id, roles:['editor'], previous:0})
  assert.equal(first.unchanged, false)
  assert.equal(first.member.explicit, true)
  assert.equal(first.member.base, 'user')
  assert.deepEqual(first.member.roles, ['editor'])
  assert.equal(db.prepare('SELECT count(*) AS n FROM main.sessions WHERE account=?').get(editor.id).n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM main.sessions WHERE account=?').get('user-1').n, 1)
  assert.equal(changes.length, 1)
  assert.match(db.prepare("SELECT detail FROM ops.audit WHERE action='变更团队角色'").get().detail, /旧版运营身份.*已撤销现有登录/)

  const second = roles.handle(owner, {id:'user-1', roles:['reviewer', 'support'], previous:0})
  assert.deepEqual(second.member.roles, ['reviewer', 'support'])
  assert.deepEqual(second.member.permissionLabels, [
    '查看运营概览', '查看访问与转化统计', '查看内容与来源', '查看投稿审核', '处理投稿与版权审核',
    '管理认证与申诉', '查看质量队列', '补充质量备注', '指派与处置质量事项', '查看推荐策略与解释',
    '查看反馈收件箱', '回复与处理反馈',
  ])
  assert.equal(roles.can('user-1', 'quality.manage'), true)
  assert.equal(roles.can('user-1', 'content.edit'), false)
  assert.equal(roles.can('user-1', 'finance.read'), false)
})

test('owner identity cannot be assigned, demoted or self-modified and unknown roles fail', () => {
  const {owner, roles} = harness()
  assert.throws(() => roles.handle(owner, {id:owner.id, roles:['auditor'], previous:0}), error => error.status === 403)
  assert.throws(() => roles.handle(owner, {id:'user-1', roles:['owner'], previous:0}), error => error.status === 400)
  assert.throws(() => roles.handle(owner, {id:'user-1', roles:['admin'], previous:0}), error => error.status === 400)
  assert.equal(roles.effective(owner.id).owner, true)
  assert.equal(roles.can(owner.id, 'roles.manage'), true)
  assert.equal(roles.can(owner.id, 'anything.future'), true)
  assert.equal(roles.can('user-1', 'anything.future'), false)
})

test('ordinary staff and auditors cannot elevate themselves or change peer roles', () => {
  const {owner, roles} = harness()
  roles.handle(owner, {id:'auditor-1', roles:['auditor'], previous:0})
  roles.handle(owner, {id:'reviewer-1', roles:['reviewer'], previous:0})
  const self = roles.read('auditor-1', new URLSearchParams('view=self'))
  assert.equal(self.canManage, false)
  assert.deepEqual(self.self.roles, ['auditor'])
  assert.throws(() => roles.handle('auditor-1', {id:'auditor-1', roles:['auditor', 'editor'], previous:1}),
    error => error.status === 403)
  assert.throws(() => roles.handle('reviewer-1', {id:'support-1', roles:['support'], previous:0}),
    error => error.status === 403)
  assert.throws(() => roles.read('user-1', new URLSearchParams('view=staff')), error => error.status === 403)
  assert.equal(roles.read('user-1', new URLSearchParams('view=self')).self.staff, false)
})

test('directory is limited to roles.read and returns explicit optimistic revisions', () => {
  const {owner, roles} = harness()
  roles.handle(owner, {id:'auditor-1', roles:['auditor'], previous:0})
  const directory = roles.handle('auditor-1', null, new URLSearchParams('view=staff&size=10'))
  assert.ok(directory.items.some(member => member.id === owner.id && member.roleLabels[0] === '站长'))
  assert.ok(directory.items.some(member => member.id === 'editor-1' && member.legacyEditor))
  assert.equal(directory.canManage, false)
  assert.equal(directory.counts.users, 0)
  assert.ok(directory.items.every(member => member.editable === false))
  assert.ok(directory.items.every(member => !Object.hasOwn(member, 'login')))
  assert.throws(() => roles.handle('reviewer-1', null, new URLSearchParams('view=staff')), error => error.status === 403)
  assert.throws(() => roles.handle(owner, {id:'user-1', roles:['auditor'], previous:1}), error => error.status === 409)
  assert.throws(() => roles.handle(owner, {id:'disabled-1', roles:['auditor'], previous:0}), error => error.status === 409)
})

test('clearing explicit roles removes access, revokes sessions and keeps an auditable tombstone', () => {
  const {db, owner, roles} = harness()
  roles.handle(owner, {id:'support-1', roles:['support'], previous:0})
  db.prepare('INSERT INTO main.sessions VALUES(?,?,?)').run('session-support', Date.now() + 1e9, 'support-1')
  const cleared = roles.handle(owner, {id:'support-1', roles:[], previous:1})
  assert.equal(cleared.unchanged, false)
  assert.deepEqual(cleared.member.roles, [])
  assert.equal(cleared.member.staff, false)
  assert.equal(roles.can('support-1', 'quality.note'), false)
  assert.equal(db.prepare('SELECT count(*) AS n FROM main.sessions WHERE account=?').get('support-1').n, 0)
  assert.equal(db.prepare('SELECT revision FROM ops.staff_access WHERE account=?').get('support-1').revision, 2)
  assert.equal(db.prepare("SELECT count(*) AS n FROM ops.audit WHERE action='变更团队角色'").get().n, 2)
})

test('input validation rejects malformed or unexpected role mutations', () => {
  const {owner, roles} = harness()
  const cases = [
    [], 'auditor',
    {id:'user-1', roles:['auditor']},
    {id:'user-1', roles:['auditor'], previous:0, extra:true},
    {id:'bad id', roles:['auditor'], previous:0},
    {id:'user-1', roles:'auditor', previous:0},
    {id:'user-1', roles:['auditor', 'auditor'], previous:0},
    {id:'user-1', roles:['auditor'], previous:-1},
    {id:'missing-user', roles:['auditor'], previous:0},
  ]
  for (const body of cases) assert.throws(() => roles.handle(owner, body), error => [400, 404].includes(error.status))
  assert.throws(() => roles.save(owner, null), error => error.status === 400)
})

test('role changes can terminate a legacy editor identity after explicit conversion', () => {
  const {owner, editor, roles} = harness()
  roles.handle(owner, {id:editor.id, roles:['auditor'], previous:0})
  assert.equal(roles.can(editor.id, 'content.edit'), false)
  assert.equal(roles.can(editor.id, 'audit.read'), true)
  assert.equal(roles.effective(editor.id).legacyEditor, false)
})

test('finance decisions block self-payout and related refunds for every approver', () => {
  const {db, owner, roles} = harness()
  db.exec(`
    CREATE TABLE ops.orders(id TEXT PRIMARY KEY,buyer TEXT NOT NULL,seller TEXT NOT NULL) STRICT;
    CREATE TABLE ops.settlements(id TEXT PRIMARY KEY,seller TEXT NOT NULL) STRICT;
    INSERT INTO ops.orders VALUES('ord-other','user-1','other-seller');
    INSERT INTO ops.orders VALUES('ord-own','finance-1','other-seller');
    INSERT INTO ops.orders VALUES('ord-sale','user-1','finance-1');
    INSERT INTO ops.settlements VALUES('set-own','finance-1');
    INSERT INTO ops.settlements VALUES('set-other','other-seller');
  `)
  roles.handle(owner, {id:'finance-1', roles:['finance'], previous:0})
  roles.assertFinanceDecision('finance-1', {action:'approve', type:'payout', id:'set-other'})
  roles.assertFinanceDecision('finance-1', {action:'approve', type:'refund', id:'ord-other'})
  assert.throws(() => roles.assertFinanceDecision('finance-1', {action:'approve', type:'payout', id:'set-own'}),
    error => error.status === 403)
  assert.throws(() => roles.assertFinanceDecision('finance-1', {action:'deny', type:'refund', id:'ord-own'}),
    error => error.status === 403)
  assert.throws(() => roles.assertFinanceDecision('finance-1', {action:'approve', type:'refund', id:'ord-sale'}),
    error => error.status === 403)
  assert.throws(() => roles.assertFinanceDecision('user-1', {action:'approve', type:'payout', id:'set-other'}),
    error => error.status === 403)
})

test('requiredPermission maps legacy routes and dynamic quality/finance actions', () => {
  assert.equal(requiredPermission('GET', '/api/admin/overview'), 'dashboard.read')
  assert.equal(requiredPermission('GET', '/api/admin/audit'), 'audit.read')
  assert.equal(requiredPermission('GET', '/api/admin/roles'), 'authenticated')
  assert.equal(requiredPermission('PATCH', '/api/admin/roles'), 'roles.manage')
  assert.equal(requiredPermission('GET', '/api/admin/quality'), 'quality.read')
  assert.equal(requiredPermission('PATCH', '/api/admin/quality', {action:'note'}), 'quality.note')
  assert.equal(requiredPermission('PATCH', '/api/admin/quality', {action:'resolve'}), 'quality.manage')
  assert.equal(requiredPermission('PATCH', '/api/admin/recommend'), 'recommend.manage')
  assert.equal(requiredPermission('PATCH', '/api/admin/business', {action:'settings'}), 'finance.settings')
  assert.equal(requiredPermission('PATCH', '/api/admin/business', {action:'approve'}), 'finance.manage')
  assert.equal(requiredPermission('GET', '/api/admin/users'), 'members.read')
  assert.equal(requiredPermission('PATCH', '/api/admin/users'), 'owner')
  assert.equal(requiredPermission('GET', '/api/admin/unknown'), 'owner')
})

test('staff mutation request guard rejects cross-site, wrong-account and opaque requests', () => {
  const actor = {id:'owner-1'}
  assert.doesNotThrow(() => assertStaffRequest({
    method:'PATCH', origin:'https://swan.example.com', fetchSite:'same-origin',
    headers:{'x-swan-account':actor.id},
  }, actor, 'https://swan.example.com'))
  assert.throws(() => assertStaffRequest({
    method:'PATCH', origin:'https://evil.example', fetchSite:'cross-site',
    headers:{'x-swan-account':actor.id},
  }, actor, 'https://swan.example.com'), error => error.status === 403)
  assert.throws(() => assertStaffRequest({
    method:'PATCH', origin:'https://swan.example.com', fetchSite:'cross-site',
    headers:{'x-swan-account':actor.id},
  }, actor, 'https://swan.example.com'), error => error.status === 403)
  assert.throws(() => assertStaffRequest({
    method:'PATCH', origin:'https://swan.example.com', fetchSite:'same-origin',
    headers:{'x-swan-account':'another-account'},
  }, actor, 'https://swan.example.com'), error => error.status === 409)
  assert.throws(() => assertStaffRequest({method:'PATCH'}, actor, 'https://swan.example.com'), error => error.status === 403)
  assert.doesNotThrow(() => assertStaffRequest({method:'PATCH', sameOriginVerified:true,
    headers:{'x-swan-account':actor.id}}, actor, 'https://swan.example.com'))
  assert.throws(() => assertStaffRequest({method:'TRACE'}, actor, 'https://swan.example.com'), error => error.status === 405)
})

test('audit failure rolls back role row, base profile, session revocation and revision', () => {
  const {db, owner, editor, roles} = harness()
  db.prepare('INSERT INTO main.sessions VALUES(?,?,?)').run('keep-session', Date.now() + 1e9, editor.id)
  const revision = db.prepare('SELECT revision FROM ops.settings WHERE id=1').get().revision
  db.exec(`CREATE TRIGGER ops.deny_role_audit BEFORE INSERT ON ops.audit
    WHEN NEW.action='变更团队角色' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`)
  assert.throws(() => roles.handle(owner, {id:editor.id, roles:['auditor'], previous:0}), /audit unavailable/)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.staff_access').get().n, 0)
  assert.equal(db.prepare('SELECT role FROM ops.people WHERE id=?').get(editor.id).role, 'editor')
  assert.equal(db.prepare('SELECT count(*) AS n FROM main.sessions WHERE account=?').get(editor.id).n, 1)
  assert.equal(db.prepare('SELECT revision FROM ops.settings WHERE id=1').get().revision, revision)
})

test('role assignment rate limit returns 429 without mutating the next attempt', () => {
  let time = 1000
  const second = harness({limits:{roleChange:{count:2, ms:60_000}}, now:() => time})
  second.roles.handle(second.owner, {id:'user-1', roles:['auditor'], previous:0})
  second.roles.handle(second.owner, {id:'user-1', roles:['support'], previous:1})
  assert.throws(() => second.roles.handle(second.owner, {id:'user-1', roles:['reviewer'], previous:2}),
    error => error.status === 429)
  assert.deepEqual(second.roles.effective('user-1').roles, ['support'])
  time += 61_000
  assert.equal(second.roles.handle(second.owner, {id:'user-1', roles:['reviewer'], previous:2}).member.roles[0], 'reviewer')
})

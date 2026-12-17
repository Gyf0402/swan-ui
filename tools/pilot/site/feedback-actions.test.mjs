import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { feedbackActions } from './feedback-actions.mjs'

// Exercise the real handlers in memory. The --check-site run covers HTTP and sessions.
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('owner','Owner'),('other','Other'),('author','Author');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request rejected'), { status })
  }
  const ops = openOperations({ db, file: ':memory:', check: validate })
  ops.bootstrap('owner')
  const studio = openStudio(db, ops, validate)
  const publishing = { lookup: () => new Map() }
  const platform = openPlatform({ db, ops, studio, publishing, check: validate, demo: true,
    opsFile: ':memory:', autoSources: false }, {})
  t.after(() => {
    platform.close()
    db.close()
  })
  const actions = new Set()
  function client(id) {
    const actor = id && { id, name: id }
    return Object.assign(async (path, data, expected = 200) => {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let result, status = 200
      try {
        validate(actor, '', 401)
        result = await (route.startsWith('/api/admin/') ? platform.staff(route, actor, data, params) :
          platform.user(route, actor, data, null, '', params))
      } catch (error) {
        if (!error.status) throw error
        status = error.status
      }
      assert.equal(status, expected)
      if (status === 200 && data && id !== 'other') actions.add(route + ' ' + data.action)
      return result
    }, { id })
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const clients = { author: client('author'), other: client('other'), owner: client('owner'), guest: client(), check }
  return { db, clients, actions }
}

test('all feedback and inbox actions succeed without changing seeded threads or notifications', async t => {
  const { db, clients, actions } = fixture(t)
  const { other, owner } = clients
  const seed = await other('/api/feedback', { action: 'create', kind: 'other', title: 'Existing', message: 'Seed' })
  await owner('/api/admin/feedback', { action: 'reply', id: seed.id, revision: 1, message: 'Seed reply' })
  db.exec("INSERT INTO ops.inbox(owner,kind,label,text,target,sent,opened) VALUES('author','other','','','',1,2)")
  actions.clear()
  const thread = await other('/api/feedback')
  const notes = await other('/api/inbox')
  await feedbackActions(clients)
  const expected = routes.filter(row => ['/api/inbox', '/api/feedback', '/api/admin/feedback'].includes(row.path))
    .flatMap(row => row.actions.map(action => row.path + ' ' + action))
  assert.deepEqual(actions, new Set(expected))
  assert(isDeepStrictEqual(await other('/api/feedback'), thread))
  assert(isDeepStrictEqual(await other('/api/inbox'), notes))
  assert.equal((await clients.author('/api/inbox')).items.length, 1)
  assert.equal(db.prepare("SELECT count(*) n FROM ops.feedback WHERE owner='author' AND status='closed'").get().n, 2)
})

test('a foreign read that marks the author’s notification is detected even with HTTP 200', async t => {
  const { clients } = fixture(t)
  const { other, author } = clients
  clients.other = Object.assign(async (path, data, expected) => {
    if (path === '/api/inbox' && data?.action === 'read') await author(path, data)
    return other(path, data, expected)
  }, { id: other.id })
  await assert.rejects(feedbackActions(clients), { message: 'FEEDBACK_INBOX_PRIVATE' })
})

test('an unrelated unread notification blocks bulk marking', async t => {
  const { db, clients, actions } = fixture(t)
  db.exec(`CREATE TRIGGER ops.unrelated_notice AFTER INSERT ON inbox
    WHEN NEW.kind='feedback' AND (SELECT count(*) FROM inbox WHERE owner=NEW.owner AND opened IS NULL)=2
    BEGIN INSERT INTO inbox(owner,kind,label,text,target,sent) VALUES(NEW.owner,'other','','','',NEW.sent); END`)
  await assert.rejects(feedbackActions(clients), { message: 'FEEDBACK_UNREAD' })
  assert(!actions.has('/api/inbox readAll'))
  assert.equal((await clients.author('/api/inbox')).unread, 3)
})

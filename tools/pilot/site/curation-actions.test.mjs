import assert from 'node:assert/strict'
import { Socket } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { curationActions } from './curation-actions.mjs'

const curate = '/api/admin/curate'
function fixture(t) {
  const blocked = () => assert.fail('Unexpected network request')
  const fetch = t.mock.method(globalThis, 'fetch', blocked)
  const connect = t.mock.method(Socket.prototype, 'connect', blocked)
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('owner','Owner'),('author','Author'),('other','Other');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request denied'), { status })
  }
  const hooks = {}
  const ops = openOperations({ db, file: ':memory:', check: validate, hooks })
  ops.bootstrap('owner')
  const studio = openStudio(db, ops, validate, hooks)
  const publishing = { lookup: () => new Map(), visible: studio.has }
  const platform = openPlatform({ db, ops, studio, publishing, check: validate, demo: true,
    opsFile: ':memory:', autoSources: false }, hooks)
  t.after(() => {
    platform.close()
    db.close()
    assert.equal(fetch.mock.callCount(), 0)
    assert.equal(connect.mock.callCount(), 0)
  })
  const actions = new Set()
  function client(id) {
    const actor = id && { id, name: id }
    return Object.assign(async (path, data, expected = 200) => {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let result, status = 200
      try {
        if (route === '/api/policy') result = { demo: true }
        else if (route === curate) {
          assert.notEqual(data?.action, 'sync')
          result = await platform.staff(route, actor, data, params, () => actor)
        } else if (route === '/api/studio') {
          result = data ? studio.save(actor, data) : studio.privateWork(actor, params.get('item'))
        } else {
          assert.equal(route, '/api/community')
          result = studio.detail(params.get('item'))
          validate(result, '', 404)
        }
      } catch (error) {
        if (!error.status) throw error
        status = error.status
      }
      assert.equal(status, expected)
      if (status === 200 && route === curate && data) actions.add(data.action)
      return structuredClone(result)
    }, { id })
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const clients = { author: client('author'), other: client('other'), owner: client('owner'), guest: client(), check }
  return { clients, db, actions }
}

test('manual curation leaves seeded channels and candidates intact and never publishes or connects', async t => {
  const { clients, db, actions } = fixture(t)
  const rows = () => db.prepare('SELECT * FROM ops.candidates ORDER BY id').all()
  const existing = rows()
  assert(existing.length > 0)
  await curationActions(clients)
  assert.deepEqual(actions, new Set(['channel', 'candidate', 'inspect', 'batch', 'omit', 'reopen', 'submit']))
  const after = rows()
  const ids = new Set(existing.map(row => row.id))
  assert(isDeepStrictEqual(existing, after.filter(row => ids.has(row.id))))
  const created = after.filter(row => !ids.has(row.id))
  assert.equal(created.length, 2)
  assert(created.every(row => row.state === 'dismissed' && !row.work && row.channel === created[0].channel))
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.works').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.editions').get().n, 0)
})

test('a candidate returned from an unrelated channel blocks all item changes', async t => {
  const { clients, actions } = fixture(t)
  const { owner } = clients
  const [seed] = (await owner(curate)).items
  clients.owner = Object.assign(async (path, data, expected) => {
    const result = await owner(path, data, expected)
    if (path.startsWith(curate + '?channel=')) result.items = [seed]
    return result
  }, { id: owner.id })
  await assert.rejects(curationActions(clients), { message: 'CURATE_SCOPE' })
  assert.deepEqual(actions, new Set(['channel', 'candidate']))
  assert.equal((await owner(curate)).channels.at(-1).active, 0)
})

import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { isDeepStrictEqual as same } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { editorialActions } from './editorial-actions.mjs'

const quality = '/api/admin/quality'
const recommend = '/api/admin/recommend'
const features = '/api/admin/features'
const curate = '/api/admin/curate'

// Exercise the same in-memory stores as the rehearsal without HTTP or any external sources.
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('owner','Owner'),('reader','Reader'),('author','Author');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request rejected'), { status })
  }
  const ops = openOperations({ db, file: ':memory:', check: validate })
  ops.bootstrap('owner')
  const hooks = {}
  const studio = openStudio(db, ops, validate, hooks)
  const existing = ['button', 'card', 'switch'].map(id => ({ id, title: id, kind: 'component', source: 'glass' }))
  const publishing = {
    liveCatalog: () => [...existing, ...studio.catalog()],
    lookup: () => new Map(publishing.liveCatalog().map(row => [row.id, row])),
    visible: id => publishing.lookup().has(id),
    library: { readIndex: () => ({ body: '[]' }), scanTiles: () => 0 },
  }
  const platform = openPlatform({ db, ops, studio, publishing, check: validate, demo: true,
    rankings: { rank: () => [] }, opsFile: ':memory:', autoSources: false }, hooks)
  t.after(() => {
    platform.close()
    db.close()
  })
  const handle = 'a'.repeat(20)
  db.prepare("INSERT INTO ops.profiles VALUES('author',?,'Author','','','iris',NULL,0)").run(handle)
  db.exec(`
    INSERT INTO ops.follows VALUES ('author','reader',1);
    INSERT INTO ops.spotlight VALUES ('button','prior','owner',1),('card','','owner',2),('switch','','owner',3);
    INSERT INTO ops.related_rules VALUES ('button','["card"]','[]');
    INSERT INTO ops.preferences VALUES ('related','{"window":30,"strict":true,"version":7}');
  `)
  const now = Date.now()
  db.prepare(`INSERT INTO ops.features VALUES('prior','Existing','','sea','["button","card","switch"]',?,?,1,?,2)`)
    .run(now - 1000, now + 3600000, now)
  const submitter = { id: 'author' }
  const work = { title: 'New button', category: 'buttons', credit: 'Author', description: 'Test', rights: true,
    format: 'html', origin: 'original', code: '<button>Test</button>', license: 'MIT' }
  const { id: resource, version } = studio.save(submitter, { action: 'submit', work })
  studio.decide({ id: 'owner' }, { action: 'approve', id: resource, version })
  studio.save({ id: 'reader' }, { action: 'report', id: resource, reason: 'broken', note: 'Private' })
  const actions = new Set()
  function client(id) {
    const actor = id && { id, name: id }
    async function request(path, data, expected = 200) {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let result
      try {
        if (route === '/api/related') result = platform.related(params)
        else if (route === '/api/discover') result = platform.discover()
        else if (route === '/api/community') result = studio.detail(params.get('item'))
        else if (route === '/api/desk') result = { works: studio.mine(id) }
        else if (route === '/api/studio') result = data ? studio.save(actor, data) : studio.privateWork(actor, params.get('item'))
        else if (route === '/api/admin/review') result = studio.decide(actor, data)
        else if (route === '/api/inbox') result = platform.user(route, actor, data, null, '', params)
        else result = await platform.staff(route, actor, data, params)
      } catch (error) {
        if (!error.status) throw error
        assert.equal(error.status, expected)
        return
      }
      assert.equal(expected, 200)
      if (data && [quality, recommend, features, curate].includes(path)) actions.add(path + ' ' + data.action)
      return result
    }
    return Object.assign(request, { id })
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const clients = { owner: client('owner'), author: client('author'), other: client('reader'),
    guest: client(), check, handle, resource }
  const snapshot = () => ['works', 'editions', 'spotlight', 'features', 'related_rules', 'reports', 'inbox']
    .map(table => db.prepare('SELECT * FROM ops.' + table + ' ORDER BY rowid').all())
  const before = snapshot()
  async function intact() {
    assert(same(before, snapshot()))
    const { settings } = await clients.owner(recommend + '?id=' + resource)
    assert(settings.window === 30 && settings.strict === true)
    assert.equal(db.prepare("SELECT count(*) n FROM ops.quality_cases WHERE assignee IS NOT NULL OR status<>'open'").get().n, 0)
  }
  return { clients, actions, intact }
}

test('all editorial actions preserve the published edition, report, existing program and inboxes', async t => {
  const { clients, actions, intact } = fixture(t)
  await editorialActions(clients)
  const expected = routes.filter(route => [quality, recommend, features].includes(route.path))
    .flatMap(route => route.actions.map(action => route.path + ' ' + action))
  assert.deepEqual(actions, new Set([...expected, curate + ' pick', curate + ' unpick']))
  await intact()
})

test('existing quality assignments prevent a second scan or reassignment', async t => {
  const { clients, actions } = fixture(t)
  const { owner } = clients
  await owner(quality, { action: 'scan' })
  const { selected: { id, version } } = await owner(quality + '?kind=report')
  await owner(quality, { action: 'assign', id, version, assignee: owner.id })
  const assigned = (await owner(quality + '?id=' + id)).selected
  actions.clear()
  await assert.rejects(editorialActions(clients), { message: 'QUALITY_EMPTY' })
  assert.equal(actions.size, 0)
  assert(same(assigned, (await owner(quality + '?id=' + id)).selected))
})

test('a different author handle stops before the first admin write', async t => {
  const { clients, actions, intact } = fixture(t)
  await assert.rejects(editorialActions({ ...clients, handle: 'b'.repeat(20) }), { message: 'EDITORIAL_SOURCE' })
  assert.equal(actions.size, 0)
  await intact()
})

for (const step of ['resolve', 'submit', 'approve', 'pin', 'policy', 'pick', 'schedule']) {
  test('restore temporary changes after losing the ' + step + ' response', async t => {
    const { clients, intact } = fixture(t)
    const role = step === 'submit' ? 'author' : 'owner'
    const send = clients[role]
    let lost = false
    clients[role] = Object.assign(async (path, data, status) => {
      const result = await send(path, data, status)
      if (!lost && data?.action === step) {
        lost = true
        throw new Error('Lost response')
      }
      return result
    }, { id: send.id })
    await assert.rejects(editorialActions(clients), { message: 'Lost response' })
    await intact()
  })
}

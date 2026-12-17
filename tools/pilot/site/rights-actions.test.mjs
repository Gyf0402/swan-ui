import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { isDeepStrictEqual as same } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { publication } from '../../../prototype/src/publication.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { rightsActions } from './rights-actions.mjs'

// The SQLite stores and publication catalog are in memory. HTTP is exercised by --check-site.
function fixture(t, lost) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('pilot-owner','Owner'),('pilot-reader','Reader'),('pilot-author','Author');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request rejected'), { status })
  }
  const ops = openOperations({ db, file: ':memory:', check: validate })
  ops.bootstrap('pilot-owner')
  const hooks = {}
  const studio = openStudio(db, ops, validate, hooks)
  const empty = { index: () => '[]' }
  const publishing = publication(ops, empty, empty, studio, true)
  const platform = openPlatform({ db, ops, studio, publishing, check: validate, demo: true,
    opsFile: ':memory:', autoSources: false }, hooks)
  t.after(() => {
    platform.close()
    db.close()
  })
  const handle = 'c'.repeat(20)
  db.prepare("INSERT INTO ops.profiles VALUES('pilot-author',?,'Author','','','iris',NULL,0)").run(handle)
  function publish(title) {
    const work = { title, category: 'buttons', credit: 'Author', kind: 'component', format: 'html',
      origin: 'original', description: 'Test', code: '<button>Test</button>', license: 'MIT', rights: true }
    const submission = studio.save({ id: 'pilot-author', name: 'Author' }, { action: 'submit', work })
    studio.decide({ id: 'pilot-owner', name: 'Owner' }, { ...submission, action: 'approve' })
    return submission.id
  }
  const existing = publish('Unrelated'), resource = publish('Rights check')
  const actions = new Set()
  function client(id) {
    const actor = id && { id, name: id }
    return Object.assign(async (path, data, expected = 200) => {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let result, status = 200
      try {
        if (route === '/api/studio') result = studio.privateWork(actor, params.get('item'))
        else if (route === '/api/creator') result = platform.publicCreator(params.get('id'), actor)
        else if (route === '/api/gallery') result = { items: studio.index() }
        else if (route === '/api/community') {
          result = studio.detail(params.get('item'))
          validate(result, '', 404)
        } else {
          validate(actor, '', 401)
          result = route === '/api/admin/cases' ? platform.staff(route, actor, data, params) :
            platform.user(route, actor, data, () => actor, '', params)
        }
      } catch (error) {
        if (!error.status) throw error
        status = error.status
        result = { error: 'Rejected' }
      }
      assert.equal(status, expected)
      if (status === 200 && data?.action) actions.add(route + ' ' + data.action)
      if (lost && status === 200 && (data?.action === lost || data?.kind === lost)) {
        lost = undefined
        throw new Error('Lost response')
      }
      return result
    }, { id })
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const clients = { author: client('pilot-author'), owner: client('pilot-owner'), other: client('pilot-reader'),
    guest: client(), check, resource, handle }
  return { clients, studio, existing, actions }
}

test('rights decisions restore the edition and leave another resource and its case untouched', async t => {
  const { clients, studio, existing, actions } = fixture(t)
  const { other, resource } = clients
  const before = studio.index()
  const seed = await other('/api/rights', { kind: 'copyright', work: existing, subject: 'Existing',
    detail: 'Keep open', evidence: 'https://evidence.example/seed', confirm: true })
  await rightsActions(clients)
  const expected = routes.filter(row => ['/api/rights', '/api/admin/cases'].includes(row.path))
    .flatMap(row => row.actions.map(action => row.path + ' ' + action))
  assert.deepEqual(actions, new Set(expected))
  assert(same(studio.index(), before))
  assert(studio.has(resource))
  const old = (await other('/api/rights')).items.find(row => row.id === seed.items[0].id)
  assert(same(old, seed.items[0]))
})

for (const lost of ['hide', 'appeal', 'restore']) {
  test('a lost ' + lost + ' response leaves the work visible and creates only one appeal', async t => {
    const { clients, studio } = fixture(t, lost)
    const before = studio.index()
    await assert.rejects(rightsActions(clients), { message: 'Lost response' })
    assert(same(studio.index(), before))
    const appeals = (await clients.author('/api/rights')).items.filter(row => row.kind === 'appeal')
    assert.equal(appeals.length, 1)
    assert.equal(appeals[0].status, 'restored')
  })
}

test('a private claim leaking to the gallery fails the check and still restores the original work', async t => {
  const { clients, studio } = fixture(t)
  const { guest, other, resource } = clients
  const before = studio.index()
  clients.guest = async (path, ...args) => {
    const result = await guest(path, ...args)
    if (path.startsWith('/api/gallery?') && !studio.has(resource)) {
      result.evidence = (await other('/api/rights')).items.find(row => row.work === resource).evidence
    }
    return result
  }
  await assert.rejects(rightsActions(clients), { message: 'RIGHTS_PUBLIC_PRIVACY' })
  assert(same(studio.index(), before))
})

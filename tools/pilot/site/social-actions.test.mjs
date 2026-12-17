import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { socialActions } from './social-actions.mjs'

// Use real publication, member and reviewer handlers with a private in-memory catalog.
async function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('owner','Owner'),('other','Other'),('author','Author');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request rejected'), { status })
  }
  const hooks = {}
  const ops = openOperations({ db, file: ':memory:', check: validate, hooks })
  ops.bootstrap('owner')
  const studio = openStudio(db, ops, validate, hooks)
  const publishing = { lookup: () => new Map(studio.catalog().map(row => [row.id, row])), visible: studio.has }
  const platform = openPlatform({ db, ops, studio, publishing, check: validate, demo: true,
    opsFile: ':memory:', autoSources: false }, hooks)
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
        if (route === '/api/creator') result = platform.publicCreator(params.get('id'), actor)
        else if (route.startsWith('/api/admin/')) result = await platform.staff(route, actor, data, params)
        else result = await platform.user(route, actor, data, () => actor, '', params)
      } catch (error) {
        if (!error.status) throw error
        status = error.status
      }
      assert.equal(status, expected)
      if (status === 200 && data) actions.add(route + ' ' + data.action)
      return result
    }, { id })
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const author = client('author'), owner = client('owner'), other = client('other'), guest = client()
  const profile = { action: 'profile', theme: 'iris', nickname: 'Fixture' }
  const { handle } = (await author('/api/network', profile)).profile
  await other('/api/network', { ...profile, nickname: 'Follower' })
  await other('/api/network', { action: 'apply', proof: 'https://portfolio.example/other', note: 'Existing' })
  await other('/api/network', { action: 'follow', handle, follow: true })
  await owner('/api/admin/curate', { action: 'challengeSave', title: 'Existing challenge' })
  const work = { title: 'Toggle', category: 'buttons', credit: profile.nickname, kind: 'component',
    format: 'html', origin: 'original', description: 'Test', tags: 'button',
    code: '<button>Fixture</button>', license: 'MIT', rights: true }
  const submission = studio.save({ id: author.id, name: 'Author' }, { action: 'submit', work })
  studio.decide({ id: owner.id, name: 'Owner' }, { ...submission, action: 'approve' })
  actions.clear()
  return { clients: { author, other, owner, guest, check, resource: submission.id, handle }, actions, studio }
}

test('social actions preserve the public work and unrelated records and leave the author certified', async t => {
  const { clients, actions, studio } = await fixture(t)
  const { owner, other, resource } = clients
  const before = studio.detail(resource)
  const badge = (await other('/api/network')).badge
  const [seed] = (await owner('/api/admin/curate')).challenges
  await socialActions(clients)
  const expected = new Set(routes.find(row => row.path === '/api/network').actions
    .filter(name => !['follow', 'profile'].includes(name)).map(name => '/api/network ' + name))
  for (const name of ['challengeSave', 'challengeState', 'entryReview', 'collectionReview', 'commentModerate', 'commentReportReview']) {
    expected.add('/api/admin/curate ' + name)
  }
  expected.add('/api/admin/badges reject')
  expected.add('/api/admin/badges approve')
  assert.deepEqual(actions, expected)
  assert(isDeepStrictEqual(studio.detail(resource), { ...before, certified: true }))
  assert(isDeepStrictEqual((await other('/api/network')).badge, badge))
  const after = await owner('/api/admin/curate')
  assert(isDeepStrictEqual(after.challenges.find(row => row.id === seed.id), seed))
  assert.equal(after.entries.length, 1)
  assert.equal(after.entries[0].state, 'withdrawn')
  assert.equal(after.commentReports.length, 0)
})

test('a mismatched author or a nonempty discussion blocks writes', async t => {
  const { clients, actions } = await fixture(t)
  const { other, resource } = clients
  const handle = (await other('/api/network')).profile.handle
  await assert.rejects(socialActions({ ...clients, handle }), { message: 'SOCIAL_AUTHOR' })
  assert.equal(actions.size, 0)
  await other('/api/network', { action: 'comment', work: resource, body: 'Existing comment' })
  actions.clear()
  await assert.rejects(socialActions(clients), { message: 'SOCIAL_NEW_WORK' })
  assert.equal(actions.size, 0)
})

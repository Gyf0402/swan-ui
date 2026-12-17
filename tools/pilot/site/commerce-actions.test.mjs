import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openPlatform } from '../../../prototype/src/platform.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { cleanCover } from '../../../prototype/src/studio-content.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { commerceActions } from './commerce-actions.mjs'

const business = '/api/admin/business', market = '/api/market'
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT, login TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts(id,name) VALUES ('owner','Owner'), ('other','Other'), ('author','Author');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request denied'), { status })
  }
  const ops = openOperations({ db, file: ':memory:', check: validate })
  ops.bootstrap('owner')
  const hooks = {}
  const studio = openStudio(db, ops, validate, hooks)
  const platform = openPlatform({ db, ops, studio, publishing: { lookup: () => new Map() },
    demo: true, check: validate, opsFile: ':memory:', autoSources: false }, hooks)
  t.after(() => { platform.close(); db.close() })
  db.exec(`
    INSERT INTO ops.profiles VALUES ('author','1234567890abcdef1234','Author','','','iris',NULL,1);
    INSERT INTO ops.badges VALUES ('author','approved','','','',1,'owner');
    INSERT INTO ops.settlements VALUES ('aaaaaaaaaaaaaaaaaaaa','other',100,1,NULL,'pending','');
  `)
  const actions = new Set()
  function client(id) {
    const actor = id && { id, name: id }
    return Object.assign(async (path, data, expected = 200) => {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let result, status = 200
      try {
        if (route === '/api/policy') result = { demo: true }
        else if (route === '/api/community') result = platform.publicWork(actor, studio.detail(params.get('item')))
        else if (route === '/api/studio') result = studio.save(actor, data, await cleanCover(data.cover, validate))
        else if (route === '/api/admin/review') result = studio.decide(actor, data)
        else if (route.startsWith('/api/admin/')) result = await platform.staff(route, actor, data, params)
        else result = await platform.user(route, actor, data, () => actor, '', params)
      } catch (error) {
        if (!error.status) throw error
        status = error.status
      }
      assert.equal(status, expected)
      if (status === 200 && data) actions.add(route + ' ' + data.action)
      return structuredClone(result)
    }, { id })
  }
  const register = async name => {
    db.prepare("INSERT INTO accounts(id,name) VALUES ('buyer',?)").run(name)
    return client('buyer')
  }
  const check = (ok, code) => { if (!ok) throw new Error(code) }
  const clients = { author: client('author'), other: client('other'), owner: client('owner'), guest: client(), register, check }
  return { clients, db, actions }
}

test('demo refunds and payout rejection leave earlier financial records intact', async t => {
  const { clients, db, actions } = fixture(t)
  const { owner, other } = clients
  const prior = await other(market, { action: 'order', sku: 'monthly', expected: 2900 })
  await other(market, { action: 'pay', id: prior.id, confirmDemo: true })
  await other(market, { action: 'refund', id: prior.id, note: 'Existing' })
  await owner(business, { action: 'couponSave', code: 'EARLIER', scope: 'monthly', kind: 'fixed', value: 100 })
  const before = await owner(business)
  actions.clear()
  await commerceActions(clients)
  const planned = routes.filter(row => [market, business].includes(row.path))
    .flatMap(row => row.actions.map(action => row.path + ' ' + action))
  assert.deepEqual(new Set([...actions].filter(key => key.startsWith(market) || key.startsWith(business))), new Set(planned))
  const after = await owner(business)
  for (const key of ['orders', 'payouts', 'coupons']) {
    assert(before[key].every(row => isDeepStrictEqual(row, after[key].find(item => item.id === row.id))))
  }
  assert(isDeepStrictEqual(before.settings, after.settings))
  assert.equal(after.orders.filter(row => row.buyer === 'buyer' && row.state === 'refunded').length, 2)
  assert.equal(after.payouts.filter(row => row.seller === 'author' && row.state === 'rejected').length, 1)
  assert.equal(after.coupons.filter(row => !row.active && row.used === 1).length, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.works').get().n, 0)
  assert.equal((await clients.author(market)).certified, false)
})

test('live, real payment and custom settings prevent registration and writes', async t => {
  const { clients, db, actions } = fixture(t)
  const { owner } = clients
  for (const [alter, message] of [
    [page => { page.live = true }, 'COMMERCE_DEMO'],
    [page => { page.settings.realPayments = true }, 'COMMERCE_DEMO'],
    [page => { page.settings.plans.yearly.enabled = false }, 'COMMERCE_DEFAULTS'],
  ]) {
    clients.owner = Object.assign(async (...args) => {
      const page = await owner(...args)
      alter(page)
      return page
    }, { id: owner.id })
    await assert.rejects(commerceActions(clients), { message })
  }
  assert.equal(actions.size, 0)
  assert.equal(db.prepare("SELECT count(*) AS n FROM accounts WHERE id='buyer'").get().n, 0)
})

test('a substituted payout ID cannot reach a decision even on HTTP success', async t => {
  const { clients, actions } = fixture(t)
  const { author } = clients
  clients.author = Object.assign(async (path, data, expected) => {
    const page = await author(path, data, expected)
    if (data?.action === 'withdraw') page.payouts[0].id = 'aaaaaaaaaaaaaaaaaaaa'
    return page
  }, { id: author.id })
  await assert.rejects(commerceActions(clients), { message: 'COMMERCE_NEW_ID' })
  assert(!actions.has(business + ' deny'))
  assert.equal((await clients.owner(business)).payouts.find(row => row.seller === 'other').state, 'pending')
})

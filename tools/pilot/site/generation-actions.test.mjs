import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { isDeepStrictEqual as same } from 'node:util'
import { openGeneration } from '../../../prototype/src/generation.mjs'
import { openOperations } from '../../../prototype/src/operations.mjs'
import { openStudio } from '../../../prototype/src/studio.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { generationActions } from './generation-actions.mjs'

// Use the real mock and studio transactions in memory. No HTTP or compiler process.
function fixture(t, { demo = true, enabled = true, visible = true, broken = false, intercept } = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE sessions(account TEXT);
    INSERT INTO accounts VALUES ('author','Author'),('other','Other'),('owner','Owner');
  `)
  function validate(ok, _, status = 400) {
    if (!ok) throw Object.assign(new Error('Request denied'), { status })
  }
  const ops = openOperations({ db, file: ':memory:', check: validate })
  ops.bootstrap('owner')
  const studio = openStudio(db, ops, validate)
  const actor = { id: 'author' }
  studio.save(actor, { action: 'save', work: { title: '保留作品', format: 'code', code: 'private-fragment' } })
  const snapshot = () => studio.mine(actor.id).map(row => studio.privateWork(actor, row.id))
  const before = snapshot()
  const generation = openGeneration({
    db, enabled, check: validate, stepMs: 0,
    publishing: { creations: () => [], visible: id => visible && id === 'button' },
    studio: { ...studio, async compile(_, data, { validateOnly }) {
      assert(validateOnly && data.format === 'code' && !data.code.includes('private-fragment'))
      return broken ? { issue: { kind: 'syntax' } } : { deps: ['react'] }
    } },
  })
  t.after(() => { generation.close(); db.close() })
  const actions = new Set()
  function client(id) {
    const user = { id }
    return Object.assign(async (path, data, expected = 200) => {
      const [route, query] = path.split('?')
      const params = new URLSearchParams(query)
      let value
      try {
        if (route === '/api/policy') return { demo }
        validate(id, '', 401)
        if (route === '/api/desk') value = { works: studio.mine(id) }
        else if (route === '/api/studio') {
          value = data ? studio.save(user, data) : studio.privateWork(user, params.get('item'))
        } else {
          assert.equal(route, '/api/generation')
          assert(!params.has('events'))
          value = generation.handle(() => user, data, params)
        }
      } catch (error) {
        if (!error.status) throw error
        assert.equal(error.status, expected)
        return { error: 'denied' }
      }
      assert.equal(expected, 200)
      if (data) actions.add(route + ' ' + data.action)
      const result = JSON.parse(JSON.stringify(value))
      intercept?.(data?.action ?? result.phase, result, before)
      return result
    }, { id })
  }
  function check(ok, code) {
    if (!ok) throw Object.assign(new Error('Generation check failed'), { code })
  }
  return {
    run: () => generationActions({ author: client('author'), other: client('other'),
      owner: client('owner'), guest: client(), check }),
    actions,
    intact() {
      assert(same(snapshot(), before))
      assert.equal(db.prepare('SELECT count(*) AS n FROM ops.studio_history').get().n, 0)
    },
  }
}

test('all generation actions use the local mock and leave earlier drafts intact', async t => {
  const { run, actions, intact } = fixture(t)
  await run()
  const planned = routes.find(row => row.path === '/api/generation').actions
  assert.deepEqual([...actions].filter(key => key.startsWith('/api/generation ')).sort(),
    planned.map(action => '/api/generation ' + action))
  intact()
})

for (const [options, code] of [
  [{ demo: false }, 'GEN_DEMO'], [{ enabled: false }, 'GEN_MOCK'], [{ visible: false }, 'GEN_SOURCE'],
]) {
  test('stop before any write on ' + code, async t => {
    const { run, actions, intact } = fixture(t, options)
    await assert.rejects(run(), { code })
    assert.equal(actions.size, 0)
    intact()
  })
}

for (const [step, code, change] of [
  ['save', 'GEN_DRAFT', (value, before) => { value.id = before[0].id }],
  ['cancel', 'GEN_TERMINAL', value => { value.proof = 'private-fragment' }],
  ['ready', 'GEN_REVIEW', value => { value.source.id = 'card' }],
  ['confirm', 'GEN_CONFIRM', value => { value.code = 'private-fragment' }],
  ['confirm', 'LOST_RESPONSE', () => { throw Object.assign(new Error('Transport failed'), { code: 'LOST_RESPONSE' }) }],
  ['compile', 'GEN_PROGRESS'],
]) {
  test('recover the temporary draft after ' + step + ' fails with ' + code, async t => {
    const { run, intact } = fixture(t, {
      broken: step === 'compile',
      intercept(at, ...args) { if (at === step) change(...args) },
    })
    await assert.rejects(run(), error => error.code === code && !error.stack.includes('private-fragment'))
    intact()
  })
}

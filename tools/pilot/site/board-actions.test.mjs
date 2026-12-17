import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { projectBoards } from '../../../prototype/src/project-boards.mjs'
import { routes } from '../migration-map/inventory.mjs'
import { boardActions } from './board-actions.mjs'

// Exercise the real board service without listening on a port or opening a file.
function fixture(t, intercept) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("ATTACH DATABASE ':memory:' AS ops; CREATE TABLE ops.works (id TEXT, owner TEXT, summary TEXT)")
  const catalog = [
    { id: 'card', source: 'glass' }, { id: 'button', source: 'glass' },
    { id: 'sw-12345678901234567890', source: 'creator', price: 1900, code: 'unavailable' },
  ]
  const actions = new Set()
  const boards = projectBoards({
    db, active: Boolean, text: value => value ?? '', tx: fn => fn(),
    get: (sql, ...args) => db.prepare(sql).get(...args),
    rows: (sql, ...args) => db.prepare(sql).all(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    check(ok, message, status = 400) {
      if (!ok) throw Object.assign(new Error(message), { status })
    },
  }, { catalog: () => catalog })
  const author = { id: randomUUID() }, other = { id: randomUUID() }
  for (const actor of [author, other]) {
    const { id } = boards.create(actor, { title: '保留项目' })
    boards.share(actor, { id })
  }
  const snapshot = () => [boards.exportOwner(author.id), boards.exportOwner(other.id)]
  const before = snapshot()
  function client(actor) {
    async function request(path, data, expected = 200) {
      const { pathname, searchParams } = new URL(path, 'http://fixture.invalid')
      assert(pathname === '/api/boards' || (pathname === '/api/board' && !data))
      let result
      try {
        if (pathname === '/api/boards') result = boards.handle(actor, data, searchParams)
        else if (searchParams.has('export')) result = boards.exportPublic(searchParams.get('share'), searchParams)
        else result = boards.publicView(searchParams.get('share'))
      } catch (error) {
        assert.equal(error.status, expected)
        return { error: 'denied' }
      }
      assert.equal(expected, 200)
      if (data) actions.add(data.action)
      intercept?.(searchParams.has('export') ? 'publicExport' : data?.action ?? pathname, result, before)
      return result
    }
    return Object.assign(request, { id: actor?.id })
  }
  const check = (ok, code) => {
    if (!ok) throw Object.assign(new Error('Board check failed'), { code })
  }
  return {
    run: () => boardActions({ author: client(author), other: client(other), guest: client(null), check }),
    actions,
    intact: () => assert(isDeepStrictEqual(snapshot(), before)),
  }
}

test('all inventoried board actions succeed and both accounts keep their prior boards', async t => {
  const { run, actions, intact } = fixture(t)
  await run()
  assert.deepEqual([...actions].sort(), routes.find(row => row.path === '/api/boards').actions)
  intact()
})

for (const [step, code, change] of [
  ['save', 'BOARD_REVISION', board => { board.revision-- }],
  ['share', 'BOARD_SHARE', board => { board.sharePath += '&unexpected=1' }],
  ['/api/board', 'BOARD_PUBLIC', view => { view.items[0].resource.code = 'private-fragment' }],
  ['export', 'BOARD_REDACTION', view => { view.prompt += '未购买条目的私有备注' }],
  ['publicExport', 'BOARD_REDACTION', view => { view.markdown += 'sw-12345678901234567890' }],
  ['duplicate', 'BOARD_OWNER', (board, before) => { board.id = before[0][0].id }],
  ['duplicate', 'BOARD_PRIVATE', board => { board.visibility = 'public' }],
  ['duplicate', 'LOST_RESPONSE', () => { throw Object.assign(new Error('Transport failed'), { code: 'LOST_RESPONSE' }) }],
]) {
  test('clean up after ' + step + ' fails ' + code + ' without modifying existing boards', async t => {
    const { run, intact } = fixture(t, (at, ...args) => {
      if (at === step) change(...args)
    })
    await assert.rejects(run(), error => error.code === code && !error.stack.includes('private-fragment'))
    intact()
  })
}

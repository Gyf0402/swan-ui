import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { isolated } from './inventory.mjs'
import { replay } from './replay.mjs'

const compact = '{"preferences":{"compact":true}}'
const dark = '{"preferences":{"compact":true,"dark":true}}'
const events = [
  { event: '1', account: 'a', prior: '{}', next_state: compact },
  { event: '2', account: 'a', prior: compact, next_state: dark },
  { event: '3', account: 'b', prior: '{}', next_state: compact }
]

function create(file = ':memory:') {
  const db = new DatabaseSync(file)
  db.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY, state TEXT NOT NULL); INSERT INTO accounts VALUES ('a','{}'), ('b','{}')")
  return db
}

test('one event remains idempotent after closing and reopening the restored file', () => isolated(root => {
  const file = join(root, 'test.db')
  const db = create(file)
  try {
    assert.equal(replay(db, events.slice(0, 1), 1), 1)
  } finally {
    db.close()
  }
  const reopened = new DatabaseSync(file)
  try {
    assert.equal(replay(reopened, [events[0], events[0]], 1), 0)
    assert.equal(reopened.prepare('SELECT total_changes() AS n').get().n, 0)
  } finally {
    reopened.close()
  }
}))

test('validate the complete event chain even on a retry', () => {
  const db = create()
  try {
    assert.equal(replay(db, events, 3), 3)
    const [a, b, c] = events
    const reject = (changes, stage, event) => assert.throws(() => replay(db, changes, 3), { stage, event })
    reject([b, a, c], 'sequence', 1)
    reject([a, b], 'sequence', 3)
    reject([a, b, c, { ...a, next_state: dark }], 'duplicate', 1)
    reject([a, { ...b, prior: '{}' }, c], 'chain', 2)
    assert.equal(replay(db, events, 3), 0)
  } finally {
    db.close()
  }
})

test('a partially matching terminal state cannot skip the prior check', () => {
  const db = create()
  try {
    db.prepare("UPDATE accounts SET state=? WHERE id='b'").run(compact)
    assert.throws(() => replay(db, events, 3), { stage: 'prior', event: 3 })
    assert(!db.isTransaction)
    assert(db.prepare("SELECT 1 FROM accounts WHERE id='a' AND state='{}'").get())
    assert(db.prepare("SELECT 1 FROM accounts WHERE id='b' AND state=?").get(compact))
  } finally {
    db.close()
  }
})

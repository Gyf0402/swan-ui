import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sha256 } from './inventory.mjs'

export class ReplayError extends Error {
  constructor(stage, event) {
    super(stage)
    this.stage = stage
    this.event = event
  }
}

export function readDelta(file, checksum) {
  const bytes = readFileSync(file)
  if (sha256(bytes) !== checksum) throw new ReplayError('checksum', 0)
  return JSON.parse(bytes)
}

// PostgreSQL bigint event numbers arrive as decimal strings. Keep delivery order.
// A duplicate must match the whole original event, even after later writes to that account.
function ordered(changes, count) {
  const events = new Map()
  const final = new Map()
  for (const change of changes) {
    const { event, account, prior, next_state } = change
    const seen = events.get(event)
    if (seen) {
      if (account !== seen.account || prior !== seen.prior || next_state !== seen.next_state) {
        throw new ReplayError('duplicate', Number(event))
      }
      continue
    }
    const expected = events.size + 1
    if (event !== String(expected) || expected > count) throw new ReplayError('sequence', expected)
    if (final.has(account) && prior !== final.get(account)) throw new ReplayError('chain', expected)
    events.set(event, change)
    final.set(account, next_state)
  }
  if (events.size !== count || !count) throw new ReplayError('sequence', events.size + 1)
  return { events, final }
}

// One complete, immutable export per paired restore. Only the entire terminal
// state is a retry. A mix of old and new accounts must fail the prior checks.
export function replay(db, changes, count) {
  const { events, final } = ordered(changes, count)
  db.exec('BEGIN IMMEDIATE')
  try {
    const read = db.prepare('SELECT state FROM accounts WHERE id=?')
    const complete = () => [...final].every(([id, state]) => read.get(id)?.state === state)
    const update = db.prepare('UPDATE accounts SET state=? WHERE id=? AND state=?')
    let applied = 0
    if (!complete()) {
      for (const { account, prior, next_state } of events.values()) {
        if (update.run(next_state, account, prior).changes !== 1) throw new ReplayError('prior', applied + 1)
        applied++
      }
      assert(complete())
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    db.exec('COMMIT')
    return applied
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}

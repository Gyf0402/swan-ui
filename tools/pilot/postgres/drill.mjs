import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { rehearse } from './checks.mjs'
import { files, fingerprint, isolated, sha256 } from './inventory.mjs'
import { readBatch, transaction } from './migrate.mjs'
import { withPostgres } from './postgres.mjs'
import { capture, relogin } from './source.mjs'

// A single post-cutover write. Its reverse log lives in the same PostgreSQL
// transaction. The frozen SQLite files remain closed throughout this stage.
async function cutover(db, id, file) {
  await transaction(db, async () => {
    await db.query('CREATE TABLE public.pilot_changes (event bigint PRIMARY KEY, account text NOT NULL, prior text NOT NULL, next_state text NOT NULL)')
    const prior = (await db.query('SELECT state::text AS state FROM main.accounts WHERE id=$1 FOR UPDATE', [id])).rows[0].state
    const next = JSON.parse(prior)
    next.preferences.compact = true
    const updated = (await db.query('UPDATE main.accounts SET state=$1 WHERE id=$2 RETURNING state::text AS state', [JSON.stringify(next), id])).rows[0]
    assert.notEqual(updated.state, prior)
    await db.query('INSERT INTO public.pilot_changes VALUES (1,$1,$2,$3)', [id, prior, updated.state])
  })
  return transaction(db, async () => {
    await db.query('LOCK TABLE main.accounts, public.pilot_changes IN ACCESS EXCLUSIVE MODE')
    const changes = await db.query('SELECT * FROM public.pilot_changes ORDER BY event')
    assert.equal(changes.rowCount, 1)
    const bytes = JSON.stringify(changes.rows)
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600, flush: true })
    return sha256(bytes)
  })
}

function replay(dir, file, checksum, id) {
  const bytes = readFileSync(file)
  assert.equal(sha256(bytes), checksum)
  const changes = JSON.parse(bytes)
  assert.equal(changes.length, 1)
  const [change] = changes
  assert.equal(change.event, '1')
  assert.equal(change.account, id)
  const db = new DatabaseSync(join(dir, files.main))
  try {
    db.exec('BEGIN IMMEDIATE')
    const state = db.prepare('SELECT state FROM accounts WHERE id=?').get(id).state
    if (state !== change.next_state) {
      assert.equal(state, change.prior, 'Divergent account state, cannot replay')
      assert.equal(db.prepare('UPDATE accounts SET state=? WHERE id=? AND state=?').run(change.next_state, id, change.prior).changes, 1)
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    db.exec('COMMIT')
    return state !== change.next_state
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
    db.close()
  }
}

const result = await isolated(async root => {
  const source = await capture(root)
  const batch = readBatch(source)
  const delta = join(root, 'change.json')
  const restored = join(root, 'restored')
  const { report, checksum } = await withPostgres(root, async db => {
    const report = await rehearse(db, source, batch)
    const checksum = await cutover(db, source.user.id, delta)
    return { report, checksum }
  })

  // PostgreSQL has stopped. Restore into a second fresh directory, never over the original.
  source.restore(restored)
  const recovered = readBatch({ ...source, staged: restored })
  for (const [i, table] of recovered.tables.entries()) {
    // Each paired restore assigns a fresh revocation timestamp to open invitations.
    if (table.name === 'invitation_batches') {
      const revoked = table.columns.findIndex(c => c.name === 'revoked')
      const normalized = t => t.rows.map(row => row.filter((_, index) => index !== revoked))
      assert.deepEqual(normalized(table), normalized(batch.tables[i]))
    } else assert.deepEqual(table.expected, batch.tables[i].expected, table.name + ' restore mismatch')
  }
  assert.throws(() => replay(restored, delta, 'invalid', source.user.id), { code: 'ERR_ASSERTION' })
  assert.equal(replay(restored, delta, checksum, source.user.id), true)
  assert.equal(replay(restored, delta, checksum, source.user.id), false)
  await relogin(restored, source)
  return {
    ok: true,
    inventory: { tables: source.inventory.length, fingerprint: fingerprint(source.inventory) },
    ...report,
    restore: { signed: true, sessionsCleared: true, recoveryCleared: true, invitationsRevoked: true, deltaReplayed: true, relogin: true }
  }
})
console.log(JSON.stringify(result))

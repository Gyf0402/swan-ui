import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { rehearse } from './checks.mjs'
import { files, fingerprint, frozen, isolated, sha256 } from './inventory.mjs'
import { readBatch, transaction, verifiedRestore } from './migrate.mjs'
import { withPostgres } from './postgres.mjs'
import { readDelta, replay, ReplayError } from './replay.mjs'
import { capture, relogin } from './source.mjs'

// The one PostgreSQL client is the sole writer. Record each before/after
// image alongside its preference update, including repeated writes to one id.
async function cutover(db, id, file) {
  const writes = [[id, 'compact', true], [id, 'dark', true], ['staff', 'pinned', true], [id, 'dark', false]]
  await transaction(db, async () => {
    await db.query('CREATE TABLE public.pilot_changes (event bigint PRIMARY KEY, account text NOT NULL, prior text NOT NULL, next_state text NOT NULL)')
    for (const [i, [account, key, value]] of writes.entries()) {
      const prior = (await db.query('SELECT state::text AS state FROM main.accounts WHERE id=$1 FOR UPDATE', [account])).rows[0].state
      const next = JSON.parse(prior)
      next.preferences ??= {}
      next.preferences[key] = value
      const updated = (await db.query('UPDATE main.accounts SET state=$1 WHERE id=$2 RETURNING state::text AS state', [JSON.stringify(next), account])).rows[0]
      assert.notEqual(updated.state, prior)
      await db.query('INSERT INTO public.pilot_changes VALUES ($1,$2,$3,$4)', [i + 1, account, prior, updated.state])
    }
  })
  return transaction(db, async () => {
    await db.query('LOCK TABLE main.accounts, public.pilot_changes IN ACCESS EXCLUSIVE MODE')
    const changes = await db.query('SELECT * FROM public.pilot_changes ORDER BY event')
    assert.equal(changes.rowCount, writes.length)
    const { rows } = await db.query('SELECT id, state::text AS state FROM main.accounts')
    const bytes = JSON.stringify(changes.rows)
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600, flush: true })
    return { checksum: sha256(bytes), count: writes.length, final: new Map(rows.map(row => [row.id, row.state])) }
  })
}

function checkReplay(dir, file, { checksum, count, final }, id) {
  assert.throws(() => readDelta(file, 'invalid'), { stage: 'checksum' })
  const changes = readDelta(file, checksum)
  const db = new DatabaseSync(join(dir, files.main))
  try {
    const states = () => new Map(db.prepare('SELECT id, state FROM accounts').all().map(row => [row.id, row.state]))
    const before = states()
    const expected = new Map(before)
    expected.set(id, JSON.stringify({ ...JSON.parse(before.get(id)), preferences: { compact: true, dark: false } }))
    expected.set('staff', JSON.stringify({ ...JSON.parse(before.get('staff')), preferences: { pinned: true } }))
    assert(before.size > 2)
    assert.deepEqual(final, expected)

    const reject = (events, error) => {
      assert.throws(() => replay(db, events, count), error)
      assert(!db.isTransaction)
      assert.deepEqual(states(), before)
    }
    reject(changes.toSpliced(1, 1), { stage: 'sequence', event: 2 })
    reject(changes.with(2, { ...changes[2], prior: '{}' }), { stage: 'prior', event: 3 })

    // A real SQLite error after two successful UPDATEs must undo both.
    const writes = () => db.prepare('SELECT total_changes() AS n').get().n
    db.exec("CREATE TEMP TRIGGER interrupt BEFORE UPDATE ON accounts WHEN OLD.id='staff' BEGIN SELECT RAISE(ABORT, 'interrupt'); END")
    const start = writes()
    reject(changes, { errcode: 1811 }) // SQLITE_CONSTRAINT_TRIGGER
    assert.equal(writes() - start, 2)
    db.exec('DROP TRIGGER temp.interrupt')

    const applied = replay(db, [...changes, changes[0]], count)
    assert.equal(applied, count)
    assert.deepEqual(states(), expected)
    const committed = writes()
    assert.equal(replay(db, changes, count), 0)
    assert.equal(writes(), committed)
    assert.deepEqual(states(), expected)
    return { applied, affected: 2, unchanged: before.size - 2, duplicate: true, gapRejected: true, priorRejected: true, interruptedRollback: true }
  } finally {
    db.close()
  }
}

let stage = 'isolation'
async function drill(root, source) {
  stage = 'migration'
  const batch = readBatch(source)
  const delta = join(root, 'change.json')
  const restored = join(root, 'restored')
  const { report, log } = await withPostgres(root, async db => {
    const report = await rehearse(db, source, batch)
    stage = 'cutover'
    const log = await cutover(db, source.user.id, delta)
    return { report, log }
  })

  // PostgreSQL has stopped. Restore into a second fresh directory, never over the original.
  stage = 'restore'
  source.restore(restored)
  verifiedRestore(source, batch, restored)
  stage = 'replay'
  const replayReport = checkReplay(restored, delta, log, source.user.id)
  stage = 'relogin'
  await relogin(restored, source)
  stage = 'cleanup'
  return {
    ok: true,
    inventory: { tables: source.inventory.length, fingerprint: fingerprint(source.inventory) },
    ...report,
    replay: { sourceFrozen: true, ...replayReport },
    restore: { signed: true, sessionsCleared: true, recoveryCleared: true, invitationsRevoked: true, deltaReplayed: true, relogin: true }
  }
}

// The PostgreSQL launcher can write its startup log to console.error. Never
// expose that log, assertion operands, request bodies or file paths on failure.
const reportError = console.error
console.error = () => {}
try {
  const result = await isolated(async root => {
    stage = 'capture'
    const source = await capture(root)
    stage = 'freeze'
    return frozen(root, () => drill(root, source))
  })
  console.log(JSON.stringify(result))
} catch (error) {
  reportError(JSON.stringify(error instanceof ReplayError ? { stage: error.stage, event: error.event } : { stage }))
  process.exitCode = 1
} finally {
  console.error = reportError
}

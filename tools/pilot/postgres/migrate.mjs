import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { migration } from './001.mjs'
import { files, fingerprint, quote, sha256 } from './inventory.mjs'

const qualified = table => quote(table.schema) + '.' + quote(table.name)
const columns = table => table.columns.map(c => quote(c.name))

export async function transaction(db, fn) {
  await db.query('BEGIN')
  try {
    const result = await fn()
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}

export async function migrate(db, inventory) {
  assert.equal(fingerprint(inventory), migration.match(/Source schema SHA-256 ([a-f0-9]{64})/)[1], 'SQLite schema drift')
  return transaction(db, async () => {
    await db.query('CREATE TABLE IF NOT EXISTS public.pilot_migrations (version integer PRIMARY KEY, digest text NOT NULL)')
    const digest = sha256(migration)
    const prior = (await db.query('SELECT digest FROM public.pilot_migrations WHERE version = 1')).rows[0]
    if (prior) {
      assert.equal(prior.digest, digest, 'Applied migration 001 changed')
      return false
    }
    await db.query(migration)
    await db.query('INSERT INTO public.pilot_migrations VALUES (1,$1)', [digest])
    return true
  })
}

// Use decimal strings for every integer. Never parse JSON numerics through a JS Number.
// Each table is a multiset, including duplicates in the keyless social_rate table.
function summarize(rows) {
  const hashes = rows.map(row => sha256(JSON.stringify(row))).sort()
  return { rows: rows.length, sha256: sha256(hashes.join('\n')) }
}

// A local copy can change rows without touching the source files. Recompute
// both per-table summaries and the batch digest before importing that copy.
export function sealBatch(tables) {
  const sealed = tables.map(table => ({ ...table, expected: summarize(table.rows) }))
  const digest = sha256(JSON.stringify(sealed.map(t => [qualified(t), t.expected])))
  return { tables: sealed, digest }
}

export function readBatch({ staged, inventory }) {
  const tables = []
  for (const schema of ['main', 'ops']) {
    const db = new DatabaseSync(join(staged, files[schema]), { readOnly: true })
    try {
      for (const table of inventory.filter(t => t.schema === schema)) {
        const stmt = db.prepare('SELECT ' + columns(table).join(',') + ' FROM ' + quote(table.name))
        stmt.setReturnArrays(true)
        stmt.setReadBigInts(true)
        const rows = stmt.all().map(row => row.map(v => {
          if (v instanceof Uint8Array) return Buffer.from(v)
          return typeof v === 'bigint' ? String(v) : v
        }))
        tables.push({ ...table, rows })
      }
    } finally {
      db.close()
    }
  }
  assert.equal(tables.length, 62)
  assert.deepEqual(tables.filter(t => !t.rows.length).map(t => t.name), ['sessions', 'member_recovery'])
  return sealBatch(tables)
}

// A fresh restore sets its own revocation clock only on unused invitation capacity.
// Match every other column, exhausted invitations and duplicate rows.
export function verifiedRestore(source, batch, directory) {
  const actual = readBatch({ ...source, staged: directory })
  for (const [i, table] of actual.tables.entries()) {
    const prior = batch.tables[i]
    assert.equal(qualified(table), qualified(prior))
    if (table.schema === 'ops' && table.name === 'invitation_batches') {
      const index = name => table.columns.findIndex(c => c.name === name)
      const revoked = index('revoked')
      const original = new Map(prior.rows.map(row => [row[index('id')], row]))
      const normalized = table.rows.map(row => {
        const old = original.get(row[index('id')])
        assert.ok(old)
        if (BigInt(old[index('used')]) === BigInt(old[index('capacity')])) return row
        assert.ok(row[revoked] && BigInt(row[revoked]) > 0n)
        return row.map((v, k) => k === revoked ? old[k] : v)
      })
      assert.deepEqual(summarize(normalized), prior.expected)
    } else assert.deepEqual(table.expected, prior.expected, table.name + ' restore mismatch')
  }
  return actual
}

async function insertRows(db, table) {
  const names = columns(table)
  const params = names.map((_, i) => '$' + (i + 1))
  const sql = 'INSERT INTO ' + qualified(table) + '(' + names.join(',') + ') VALUES (' + params.join(',') + ')'
  for (const row of table.rows) await db.query(sql, row)

  // Transactional RESTART, not setval(). An aborted import must not advance these sequences.
  const identity = table.columns.find(c => c.pk && c.type === 'INTEGER' && table.primary.length === 1)
  if (identity && !['invitation_gate', 'settings'].includes(table.name)) {
    const next = (await db.query('SELECT COALESCE(max(id), 0) + 1 AS n FROM ' + qualified(table))).rows[0].n
    await db.query('ALTER TABLE ' + qualified(table) + ' ALTER COLUMN id RESTART WITH ' + BigInt(next))
  }
}

// Includes the cross-file checks in paired-backup plus retained ownership and child links.
// Deidentified orders, audit history and externally sourced item IDs are intentionally exempt.
const links = {
  'main.accounts': [
    'main.sessions.account', 'people.id', 'works.owner', 'feedback.owner', 'inbox.owner', 'emails.owner',
    'consents.owner', 'profiles.owner', 'albums.owner', 'follows.follower', 'follows.target', 'badges.owner',
    'cases.owner', 'deletion_requests.owner', 'member_recovery.owner', 'profile_growth.owner',
    'staff_access.account', 'project_boards.owner', 'work_likes.owner', 'work_comments.owner',
    'album_meta.owner', 'social_rate.owner', 'public_collections.owner', 'challenges.owner', 'challenge_entries.owner'
  ],
  'ops.works': ['studio_art.id', 'studio_history.id', 'creator_activity.work', 'editions.id'],
  'ops.albums': ['album_meta.album'],
  'ops.cases': ['case_events.caseId'],
  'ops.feedback': ['feedback_notes.thread'],
  'ops.public_collections': ['collection_items.collection'],
  'ops.challenges': ['challenge_entries.challenge'],
  'ops.quality_cases': ['quality_notes.case_id'],
  'ops.project_boards': ['project_board_items.board', 'project_board_sections.board'],
  'ops.orders': ['market_orders_extra.orderId', 'market_redemptions.orderId']
}

async function verify(db, batch) {
  const checks = []
  for (const [parent, children] of Object.entries(links)) {
    for (const child of children) {
      const [name, field] = child.split('.').slice(-2)
      const schema = child.startsWith('main.') ? 'main' : 'ops'
      checks.push('SELECT 1 FROM ' + schema + '.' + quote(name) + ' c WHERE NOT EXISTS (SELECT 1 FROM ' +
        parent + ' p WHERE p.id = c.' + quote(field) + ')')
    }
  }
  checks.push('SELECT 1 FROM ops.deletion_secrets s WHERE NOT EXISTS (SELECT 1 FROM ops.deletion_requests r WHERE r.owner = s.owner)')
  // A section and a cover must belong to the same board, not merely exist.
  // PostgreSQL text equality is case-sensitive, matching SQLite IDs exactly.
  checks.push(`SELECT 1 FROM ops.project_board_items i
    WHERE i.section_id <> '' AND NOT EXISTS (
      SELECT 1 FROM ops.project_board_sections s
      WHERE s.id = i.section_id AND s.board = i.board)`)
  checks.push(`SELECT 1 FROM ops.project_boards b
    WHERE b.cover_ref <> '' AND NOT EXISTS (
      SELECT 1 FROM ops.project_board_items i
      WHERE i.board = b.id AND i.item = b.cover_ref)`)
  const orphans = (await db.query(checks.join(' UNION ALL '))).rowCount
  assert.equal(orphans, 0, 'orphaned records')
  const details = {}
  for (const table of batch.tables) {
    const projection = table.columns.map(c => quote(c.name) + (c.type === 'BLOB' ? '' : '::text'))
    const { rows } = await db.query({ text: 'SELECT ' + projection.join(',') + ' FROM ' + qualified(table), rowMode: 'array' })
    const actual = summarize(rows)
    assert.deepEqual(actual, table.expected, 'row count or SHA-256 differs for ' + qualified(table))
    details[table.schema + '.' + table.name] = actual
  }
  const rows = Object.values(details).reduce((n, entry) => n + entry.rows, 0)
  return { tables: batch.tables.length, rows, orphans, links: checks.length, digest: batch.digest, details }
}

export function importBatch(db, batch, injectOrphan = false) {
  return transaction(db, async () => {
    await db.query('LOCK TABLE public.import_batch IN EXCLUSIVE MODE')
    const prior = (await db.query('SELECT digest FROM public.import_batch WHERE id=1')).rows[0]
    if (prior) assert.equal(prior.digest, batch.digest, 'Different batch requires a fresh target')
    else {
      for (const table of batch.tables) await insertRows(db, table)
      await db.query('INSERT INTO public.import_batch VALUES (1,$1)', [batch.digest])
      if (injectOrphan) await db.query("UPDATE ops.editions SET id = 'orphan'")
    }
    return { applied: !prior, verification: await verify(db, batch) }
  })
}

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { removeCluster } from '../../../backend/tools/fixture/postgres-files.mjs'
import { DatabaseSync } from 'node:sqlite'

export const host = '127.0.0.1'
export const port = 4556
export const files = { main: 'swan.db', ops: 'ops.db', library: 'library.db', motion: 'motion.db' }
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
export const quote = name => '"' + name.replaceAll('"', '""') + '"'

// Standalone commands only. Do not inherit any application paths or database connection options.
export async function isolated(run) {
  assert.equal(process.argv.length, 2, 'This drill takes no paths, URLs or arguments')
  for (const name of Object.keys(process.env)) {
    if (/^(SWAN_|PG|DATABASE_URL$)/i.test(name)) delete process.env[name]
  }
  const parent = realpathSync(tmpdir())
  const root = mkdtempSync(join(parent, 'swan-56-'))
  process.env.SWAN_ASSET_DIR = join(root, 'assets')
  process.env.NO_PROXY = host
  process.env.no_proxy = host
  process.env.NODE_ENV = 'test'
  try {
    return await run(root)
  } finally {
    removeCluster(root)
  }
}

// capture() has closed the HTTP listener and all fixture writers. Reserve
// both source files until PostgreSQL has stopped and recovery has finished.
export async function frozen(root, run) {
  const main = join(root, 'source', files.main)
  const ops = join(root, 'source', files.ops)
  const lock = new DatabaseSync(main)
  try {
    lock.prepare('ATTACH DATABASE ? AS ops').run(ops)
    lock.exec('BEGIN IMMEDIATE')
    for (const file of [main, ops]) {
      const contender = new DatabaseSync(file, { timeout: 0 })
      try {
        assert.throws(() => contender.exec('BEGIN IMMEDIATE'), { errcode: 5 }) // SQLITE_BUSY
      } finally {
        contender.close()
      }
    }
    return await run()
  } finally {
    lock.close() // rolls back the lock-only transaction
  }
}

export async function serve(dir, run) {
  const { createSwanServer } = await import('../../../prototype/server.mjs')
  const app = createSwanServer({
    database: join(dir, files.main), opsFile: join(dir, files.ops),
    libraryFile: join(dir, files.library), motionFile: join(dir, files.motion),
    publicOrigin: '', autoSources: false, dist: dir, site: join(dir, 'blank-site')
  })
  try {
    app.listen(port, host)
    await once(app, 'listening')
    return await run('http://' + host + ':' + port)
  } finally {
    const closed = once(app, 'close')
    app.close()
    app.closeAllConnections()
    await closed
  }
}

export function readInventory(dir) {
  const inventory = []
  for (const [schema, file] of Object.entries(files)) {
    const db = new DatabaseSync(join(dir, file), { readOnly: true })
    try {
      const tables = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name").all()
      const indexSql = db.prepare("SELECT sql FROM sqlite_schema WHERE type='index' AND name=?")
      for (const { name, sql } of tables) {
        const columns = db.prepare('SELECT * FROM pragma_table_info(?)').all(name)
        const primary = columns.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name)
        const foreign = db.prepare('SELECT * FROM pragma_foreign_key_list(?) ORDER BY id,seq').all(name)
        const indexes = db.prepare('SELECT * FROM pragma_index_list(?) ORDER BY name').all(name).map(index => ({
          ...index, sql: indexSql.get(index.name).sql,
          columns: db.prepare('SELECT name, "desc", coll FROM pragma_index_xinfo(?) WHERE key=1 ORDER BY seqno').all(index.name)
        }))
        const triggers = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type='trigger' AND tbl_name=? ORDER BY name").all(name)
        inventory.push({ schema, file, name, sql, columns, primary, foreign, indexes, triggers })
      }
    } finally {
      db.close()
    }
  }
  return inventory
}

export function fingerprint(inventory) {
  return sha256(JSON.stringify(inventory).replaceAll('\\r\\n', '\\n'))
}

if (import.meta.main) await isolated(async root => {
  await serve(root, () => {})
  const tables = readInventory(root)
  console.log(JSON.stringify({ fingerprint: fingerprint(tables), tables }, null, 2))
})

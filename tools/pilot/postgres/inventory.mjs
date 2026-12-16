import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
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
    assert.equal(dirname(root), parent)
    assert.equal(realpathSync(root), root)
    assert(!existsSync(join(root, 'pgdata', 'postmaster.pid')), 'PostgreSQL still running in ' + root)
    rmSync(root, { recursive: true, maxRetries: 5 })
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

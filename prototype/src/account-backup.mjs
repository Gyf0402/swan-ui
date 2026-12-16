import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, linkSync, lstatSync, openSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

// Keep this allowlist in sync with openStore in server.mjs. A schema change
// must be reviewed before copying a store that might contain new user data.
const schema = `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    salt BLOB NOT NULL, password_hash BLOB NOT NULL, state TEXT NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    digest TEXT PRIMARY KEY, expires INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX sessions_expiry ON sessions(expires);
`
const backupId = 0x5357414e // SWAN
const usage = '用法：node src/account-backup.mjs backup <账户库> <新备份> 或 restore <备份> <新账户库>'
class BackupError extends Error {}

function definitions(db, name) {
  return db.prepare(`SELECT sql FROM ${name}.sqlite_schema WHERE sql IS NOT NULL
    AND name NOT GLOB 'sqlite_*' ORDER BY type, name`).all()
    .map(row => row.sql.toLowerCase().replace(/\s+/g, '')).join(';')
}

function checkDatabase(db, name, expected, id) {
  if (definitions(db, name) !== expected ||
      db.prepare(`PRAGMA ${name}.application_id`).get().application_id !== id) {
    throw new BackupError('数据库类型或版本不匹配，请检查操作方向和文件。')
  }
  if (db.prepare(`PRAGMA ${name}.integrity_check`).get()?.integrity_check !== 'ok') {
    throw new BackupError('数据库未通过完整性检查。')
  }
}

function requireFreshPath(target) {
  if (/-wal$|-shm$|-journal$/i.test(target) ||
      ['', '-wal', '-shm', '-journal'].some(ext => lstatSync(target + ext, { throwIfNoEntry: false }))) {
    throw new BackupError('目标路径已占用或存在 SQLite 辅助文件，请指定全新路径。')
  }
}

export function checkAccountCopy(db, restoring) {
  const template = new DatabaseSync(':memory:')
  try {
    template.exec(schema)
    checkDatabase(db, 'main', definitions(template, 'main'), restoring ? 0 : backupId)
    if (db.prepare('SELECT 1 FROM sessions LIMIT 1').get()) throw new BackupError('副本仍含登录会话。')
  } finally { template.close() }
}

export function copyAccounts([command, input, output, ...extra]) {
  if (!['backup', 'restore'].includes(command) || !input || !output || extra.length) {
    throw new BackupError(usage)
  }
  const target = resolve(output)
  requireFreshPath(target)
  if (!statSync(input, { throwIfNoEntry: false })?.isFile()) throw new BackupError('源文件不存在或不是普通文件。')
  const source = pathToFileURL(resolve(input))
  source.searchParams.set('mode', 'ro')
  const restoring = command === 'restore'
  const id = restoring ? 0 : backupId
  const staged = join(dirname(target), `.swan-${randomUUID()}.tmp`)
  closeSync(openSync(staged, 'wx', 0o600))
  try {
    // An unnamed SQLite database is temporary. One read transaction sees
    // committed WAL records and never copies session rows to the output.
    const db = new DatabaseSync('')
    let expected
    try {
      db.exec(`PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000; PRAGMA application_id=${id}; ${schema}`)
      expected = definitions(db, 'main')
      db.prepare('ATTACH DATABASE ? AS src').run(source.href)
      db.exec('BEGIN')
      checkDatabase(db, 'src', expected, restoring ? backupId : 0)
      db.exec(`INSERT INTO main.accounts SELECT id, login, name, salt, password_hash, state FROM src.accounts;
        COMMIT; DETACH DATABASE src;`)
      db.prepare('VACUUM main INTO ?').run(staged)
    } finally {
      db.close()
    }

    const result = new DatabaseSync(staged, { readOnly: true })
    try {
      checkDatabase(result, 'main', expected, id)
    } finally {
      result.close()
    }
    const fd = openSync(staged, 'r+')
    try { fsyncSync(fd) } finally { closeSync(fd) }
    requireFreshPath(target)
    linkSync(staged, target) // Atomic publication without replacing an existing file.
  } finally {
    unlinkSync(staged)
  }
  return restoring ? '账户库已恢复并通过校验，所有用户需重新登录。' : '账户库已备份并通过校验，未包含登录会话。'
}

if (import.meta.main) {
  try {
    console.log(copyAccounts(process.argv.slice(2)))
  } catch (error) {
    // SQLite errors can include stored values or filenames.
    console.error(error instanceof BackupError ? error.message : '操作失败，请检查文件完整性、目录权限、磁盘空间和硬链接支持。')
    process.exitCode = 1
  }
}

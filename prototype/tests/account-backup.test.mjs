import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const script = join(import.meta.dirname, '../src/account-backup.mjs')
const privateMarker = 'synthetic-private-data'
const sessionMarker = 'synthetic-session-value'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'swan-accounts-'))
  const file = name => join(dir, name)
  const source = file("测试 % # ' source.db")
  const backup = file('backup.db')
  const restored = file('restored.db')
  const db = new DatabaseSync(source)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA wal_autocheckpoint=0;
    CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt BLOB NOT NULL, password_hash BLOB NOT NULL, state TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL,
      account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    PRAGMA wal_checkpoint(TRUNCATE);
    INSERT INTO accounts VALUES ('a', '${privateMarker}', '测试', x'0100', x'ff00', '{"v":1}');
    INSERT INTO sessions VALUES ('${sessionMarker}', 1234, 'a');
  `)
  function run(status, ...args) {
    const result = spawnSync(process.execPath, ['--no-warnings', script, ...args], { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, status, result.stderr)
    assert.doesNotMatch(result.stdout + result.stderr, /synthetic-|source\.db|\.tmp/)
    assert.equal(readdirSync(dir).some(name => name.startsWith('.swan-')), false)
  }
  return { file, source, backup, restored, db, run }
}

test('在线备份包含 WAL 中的已提交账户，备份和恢复均不复制会话', t => {
  const { source, backup, restored, db, run } = fixture(t)
  const account = db.prepare('SELECT * FROM accounts').get()
  assert.ok(statSync(source + '-wal').size > 0)
  db.exec("BEGIN IMMEDIATE; UPDATE accounts SET state = 'uncommitted'")
  run(0, 'backup', source, backup)
  db.exec('ROLLBACK')
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n, 1)
  assert.equal(readFileSync(backup).includes(sessionMarker), false)
  const snapshot = new DatabaseSync(backup)
  try {
    assert.deepEqual(snapshot.prepare('SELECT * FROM accounts').get(), account)
    assert.equal(snapshot.prepare('SELECT count(*) AS n FROM sessions').get().n, 0)
    snapshot.exec(`INSERT INTO sessions VALUES ('${sessionMarker}', 2345, 'a')`)
  } finally {
    snapshot.close()
  }
  run(0, 'restore', backup, restored)
  for (const path of [backup, restored]) {
    if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600)
  }
  assert.equal(readFileSync(restored).includes(sessionMarker), false)
  const result = new DatabaseSync(restored)
  try {
    assert.deepEqual(result.prepare('SELECT * FROM accounts').get(), account)
    assert.equal(result.prepare('SELECT count(*) AS n FROM sessions').get().n, 0)
    assert.equal(result.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.equal(result.prepare('PRAGMA application_id').get().application_id, 0)
    result.exec("INSERT INTO sessions VALUES ('fresh', 100, 'a'); DELETE FROM accounts")
    assert.equal(result.prepare('SELECT count(*) AS n FROM sessions').get().n, 0)
  } finally {
    result.close()
  }
})

test('备份及恢复均拒绝覆盖已有文件和残留的 SQLite 辅助文件', t => {
  const { file, source, backup, restored, run } = fixture(t)
  run(0, 'backup', source, backup)
  writeFileSync(restored, privateMarker)
  run(1, 'backup', source, restored)
  run(1, 'restore', backup, restored)
  run(1, 'restore', backup, source)
  assert.equal(readFileSync(restored, 'utf8'), privateMarker)
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const target = file('stale' + suffix + '.db')
    writeFileSync(target + suffix, privateMarker)
    run(1, 'restore', backup, target)
    assert.equal(statSync(target, { throwIfNoEntry: false }), undefined)
    assert.equal(readFileSync(target + suffix, 'utf8'), privateMarker)
  }
})

test('无效参数、缺失文件、损坏文件、非账户库和架构变化均不会产生结果文件', t => {
  const { file, source, db, backup, run } = fixture(t)
  const missing = file('missing.db')
  const broken = file('broken.db')
  writeFileSync(broken, privateMarker)
  run(1, 'restore', source, backup)
  run(1, 'backup', source)
  run(1, 'backup', missing, backup)
  run(1, 'backup', broken, backup)
  db.exec('ALTER TABLE accounts ADD COLUMN extra TEXT')
  run(1, 'backup', source, backup)
  db.exec('DROP TABLE sessions; DROP TABLE accounts; CREATE TABLE motion(id INTEGER PRIMARY KEY)')
  run(1, 'backup', source, backup)
  for (const path of [missing, backup]) assert.equal(statSync(path, { throwIfNoEntry: false }), undefined)
})

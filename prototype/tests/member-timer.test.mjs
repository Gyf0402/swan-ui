import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { openOperations } from '../src/operations.mjs'
import { openStudio } from '../src/studio.mjs'
import { foundation } from '../src/community-store.mjs'
import { memberLife } from '../src/member-life.mjs'
import { openPlatform } from '../src/platform.mjs'

const check = (ok, message, status = 400) => {
  if (!ok) throw Object.assign(new Error(message), { status })
}

function createTempDb() {
  const folder = mkdtempSync(join(tmpdir(), 'swan-timer-'))
  const dbFile = join(folder, 'swan.db')
  const opsFile = join(folder, 'ops.db')
  const db = new DatabaseSync(dbFile)
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      login TEXT UNIQUE NOT NULL,
      salt BLOB NOT NULL,
      hash BLOB NOT NULL,
      state TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      digest BLOB PRIMARY KEY,
      account TEXT NOT NULL,
      expires INTEGER NOT NULL
    ) STRICT;
  `)
  const ops = openOperations({ db, file: opsFile })
  const studio = openStudio(db, ops, check)
  return { folder, dbFile, opsFile, db, ops, studio }
}

function makeStubPlatformOptions(db, ops, opsFile, studio) {
  return {
    db,
    ops,
    opsFile,
    libraryFile: ':memory:',
    motionFile: ':memory:',
    studio,
    publishing: {
      visible: () => true,
      lookup: () => new Map(),
      catalog: () => [],
      library: { has: () => false, names: () => ({}) },
      motion: { has: () => false, names: () => ({}) },
    },
    rankings: { list: () => [], clear: () => {} },
    check,
    demo: true,
    secure: false,
    autoSources: false,
    guard: { check: () => {}, record: () => {} },
    deployment: { origin: '', web: [], ai: [] },
    health: () => ({}),
  }
}

test('空队列启动不留计时器；有未到期记录时关闭两次安全，推进 24 小时无查询且不重排程', t => {
  const baseNow = 1_800_000_000_000
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseNow })

  const env = createTempDb()
  try {
    // 1. 空队列启动：不应安排定时清理回调
    const ctxEmpty = foundation(makeStubPlatformOptions(env.db, env.ops, env.opsFile, env.studio))
    let emptyQueries = 0
    const origGetEmpty = ctxEmpty.get
    ctxEmpty.get = (...args) => {
      emptyQueries++
      return origGetEmpty(...args)
    }
    const lifeEmpty = memberLife(ctxEmpty)
    emptyQueries = 0
    t.mock.timers.tick(48 * 60 * 60 * 1000)
    assert.equal(emptyQueries, 0, '空队列不应触发任何定时查询')
    lifeEmpty.stop()

    // 2. 写入一条 24 小时后到期的注销记录
    const now = Date.now()
    const due = now + 24 * 60 * 60 * 1000
    env.db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?)').run(
      'u_timer_1',
      '定时测试用户',
      'timer1',
      Buffer.from('salt'),
      Buffer.from('hash'),
      '{}',
    )
    env.db.prepare(
      'INSERT INTO ops.deletion_requests(owner, deletion, requested, due, token_hash, login, name, role, person_existed, previous_disabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run('u_timer_1', 'del_1', now, due, Buffer.from('tok_1'), 'timer1', '定时测试用户', 'user', 0, 0)

    // 3. 用 openPlatform 启动并关闭两次，随后计数 DB 查询/写入并推进 24h+
    const platform = openPlatform(makeStubPlatformOptions(env.db, env.ops, env.opsFile, env.studio), {})
    platform.close()
    platform.close()

    let postClosePrepares = 0
    const origPrepare = env.db.prepare.bind(env.db)
    env.db.prepare = (...args) => {
      postClosePrepares++
      return origPrepare(...args)
    }
    t.mock.timers.tick(25 * 60 * 60 * 1000)
    assert.equal(postClosePrepares, 0, '关库前取消定时器后，推进到期时间不应产生任何查询或写入')

    // 恢复 prepare，核对记录仍在（未在关库后被误删）
    env.db.prepare = origPrepare
    const pending = env.db.prepare('SELECT count(*) n FROM ops.deletion_requests WHERE owner=?').get('u_timer_1').n
    assert.equal(pending, 1)
  } finally {
    env.db.close()
    rmSync(env.folder, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('重启后按原到期时间恢复定时器，正常到期只清理一次且清空后不再留计时器', t => {
  const baseNow = 1_800_000_000_000
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseNow })

  const env = createTempDb()
  try {
    // 先初始化平台建表，再关闭
    const bootstrap = openPlatform(makeStubPlatformOptions(env.db, env.ops, env.opsFile, env.studio), {})
    bootstrap.close()

    const due = baseNow + 6 * 60 * 60 * 1000
    env.db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?)').run(
      'u_restart_1',
      '重启恢复用户',
      'restart1',
      Buffer.from('salt'),
      Buffer.from('hash'),
      '{}',
    )
    env.db.prepare(
      'INSERT INTO ops.deletion_requests(owner, deletion, requested, due, token_hash, login, name, role, person_existed, previous_disabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run('u_restart_1', 'del_restart_1', baseNow, due, Buffer.from('tok_2'), 'restart1', '重启恢复用户', 'user', 0, 0)

    // 第一次启动后提前关闭
    const first = openPlatform(makeStubPlatformOptions(env.db, env.ops, env.opsFile, env.studio), {})
    t.mock.timers.tick(2 * 60 * 60 * 1000)
    first.close()

    // 模拟重启（当前时间距原 due 还剩 4 小时）
    const ctx = foundation(makeStubPlatformOptions(env.db, env.ops, env.opsFile, env.studio))
    let eraseChecks = 0
    const origRows = ctx.rows
    ctx.rows = (sql, ...args) => {
      if (String(sql).includes('deletion_requests')) eraseChecks++
      return origRows(sql, ...args)
    }
    const restarted = memberLife(ctx)

    // 推进 3 小时：尚未到原 due，不应清理
    t.mock.timers.tick(3 * 60 * 60 * 1000)
    assert.equal(eraseChecks, 0)
    assert.equal(env.db.prepare('SELECT count(*) n FROM ops.deletion_requests WHERE owner=?').get('u_restart_1').n, 1)

    // 再推进 1 小时（抵达原 due）：应恰好清理一次
    t.mock.timers.tick(1 * 60 * 60 * 1000)
    assert.equal(eraseChecks, 1, '到期时应只执行一次清理')
    assert.equal(env.db.prepare('SELECT count(*) n FROM ops.deletion_requests WHERE owner=?').get('u_restart_1').n, 0)
    assert.equal(env.db.prepare('SELECT count(*) n FROM accounts WHERE id=?').get('u_restart_1').n, 0)

    // 队列已空，再推进 48 小时也不再触发任何清理查询
    t.mock.timers.tick(48 * 60 * 60 * 1000)
    assert.equal(eraseChecks, 1, '清空队列后不应继续排程')
    restarted.stop()
  } finally {
    env.db.close()
    rmSync(env.folder, { recursive: true, force: true, maxRetries: 3 })
  }
})

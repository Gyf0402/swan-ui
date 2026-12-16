import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import {
  DEFAULT_THRESHOLDS,
  createHealthCenter,
  fileDigest,
  healthHttpStatus,
} from '../src/health-center.mjs'
import { openOperations } from '../src/operations.mjs'
import { BackupCenterError, runBackupCenter } from '../../deploy/backup-center.mjs'

const MiB = 1024 * 1024
const GiB = 1024 * MiB
const HOUR = 60 * 60 * 1000

async function workspace(t, prefix = 'swan-launch-') {
  const folder = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 3 }))
  return folder
}

function accountSchema() {
  return `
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
}

async function dataFixture(folder) {
  const dataDir = join(folder, 'data')
  await mkdir(dataDir)
  const swan = join(dataDir, 'swan.db')
  const opsFile = join(dataDir, 'ops.db')
  const db = new DatabaseSync(swan)
  try {
    db.exec(accountSchema())
    db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?)')
      .run('owner-1', 'owner', '站点站长', randomBytes(16), randomBytes(32), 'active')
    openOperations({ db, file: opsFile }).bootstrap('owner-1')
  } finally {
    db.close()
  }
  const library = new DatabaseSync(join(dataDir, 'library.db'))
  try {
    library.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE items(id TEXT PRIMARY KEY, title TEXT NOT NULL) STRICT')
    library.prepare('INSERT INTO items VALUES (?,?)').run('item-wal', '共享素材')
  } finally {
    // The WAL is checkpointed on close; the backup test also exercises a live WAL below.
    library.close()
  }
  const motion = new DatabaseSync(join(dataDir, 'motion.db'))
  try {
    motion.exec('CREATE TABLE cases(id TEXT PRIMARY KEY, title TEXT NOT NULL) STRICT')
    motion.prepare('INSERT INTO cases VALUES (?,?)').run('case-1', '原生案例')
  } finally {
    motion.close()
  }
  return { dataDir, swan, opsFile }
}

function healthyProbes(now) {
  return {
    ready: async () => true,
    storage: async () => ({ freeBytes: 12 * GiB, totalBytes: 100 * GiB }),
    inventory: async () => ({ bytes: 2 * MiB, files: 12, directories: 2, skipped: 0, truncated: false }),
    backup: async () => ({
      present: true,
      configured: true,
      valid: true,
      full: true,
      scope: 'full',
      createdAt: new Date(now - 2 * HOUR).toISOString(),
      files: 4,
    }),
    retention: async () => ({ lastRetentionAt: new Date(now - 4 * HOUR).toISOString(), removed: 2 }),
    upstream: async () => ({
      status: 'current',
      pin: '1234567890abcdef1234567890abcdef12345678',
      latest: '1234567890abcdef1234567890abcdef12345678',
      checkedAt: new Date(now - HOUR).toISOString(),
      updateAvailable: false,
    }),
    preview: async () => ({
      configured: true,
      cached: 940,
      failed: 60,
      reasons: { compile: 10, runtime: 20, blank: 25, empty: 5 },
    }),
  }
}

test('健康中心 · liveness、readiness 与依赖分层且不会把临时探针留在数据目录', async t => {
  const folder = await workspace(t, 'swan-health-pass-')
  const dataDir = join(folder, 'data')
  await mkdir(dataDir)
  for (const name of ['swan.db', 'ops.db', 'library.db', 'motion.db']) await writeFile(join(dataDir, name), 'fixture')
  const now = Date.parse('2026-12-15T04:00:00.000Z')
  const center = createHealthCenter({
    dataDir,
    now: () => now,
    probes: healthyProbes(now),
    alertRoutes: ['log', { type: 'webhook', url: 'https://hooks.invalid/' + 'opaque-route' }, 'unexpected'],
  })
  assert.deepEqual(center.liveness(), {
    layer: 'liveness',
    status: 'pass',
    code: 'process_live',
    checkedAt: new Date(now).toISOString(),
    uptimeMs: 0,
  })
  const report = await center.report()
  assert.equal(report.schema, 'swan-health-v1')
  assert.equal(report.status, 'pass')
  assert.equal(report.liveness.status, 'pass')
  assert.equal(report.readiness.status, 'pass')
  assert.equal(report.dependencies.status, 'pass')
  assert.deepEqual(report.readiness.checks.map(item => item.id), ['app-ready', 'sqlite-writable'])
  assert.ok(report.dependencies.checks.some(item => item.id === 'disk-space' && item.status === 'pass'))
  assert.ok(report.dependencies.checks.some(item => item.id === 'preview-health' && item.rate === 0.06))
  assert.deepEqual(report.alertRoutes, ['log', 'webhook', 'configured'])
  assert.equal(report.alerts.length, 0)
  assert.equal(report.thresholds.diskWarnFreeBytes, DEFAULT_THRESHOLDS.diskWarnFreeBytes)
  assert.equal(healthHttpStatus(report), 200)
  assert.equal(healthHttpStatus(report, { failOnWarn: true }), 200)
  assert.ok(!JSON.stringify(report).includes(folder), '绝对路径不得出现在健康摘要中')
  assert.ok(!(await readdir(dataDir)).some(name => name.startsWith('.swan-health-')))
})

test('健康中心 · 关键依赖异常会聚合失败并能识别阈值、版本和样本不足', async t => {
  const folder = await workspace(t, 'swan-health-fail-')
  const dataDir = join(folder, 'data')
  await mkdir(dataDir)
  await writeFile(join(dataDir, 'swan.db'), 'fixture')
  const now = Date.parse('2026-12-15T04:00:00.000Z')
  const center = createHealthCenter({
    dataDir,
    now: () => now,
    thresholds: {
      diskWarnFreeBytes: 5 * GiB,
      diskFailFreeBytes: 1 * GiB,
      previewWarnRate: 0.15,
      previewFailRate: 0.4,
      previewMinSample: 10,
      backupWarnAgeHours: 24,
      backupFailAgeHours: 48,
      retentionWarnAgeHours: 30,
      retentionFailAgeHours: 60,
    },
    probes: {
      ready: async () => false,
      sqliteWritable: async () => false,
      storage: async () => ({ freeBytes: 512 * MiB, totalBytes: 10 * GiB }),
      inventory: async () => ({ bytes: 50 * GiB, files: 400_000, directories: 10, skipped: 0, truncated: false }),
      backup: async () => ({ present: true, valid: true, full: true, scope: 'full', createdAt: new Date(now - 72 * HOUR).toISOString(), files: 4 }),
      retention: async () => ({ lastRetentionAt: new Date(now - 90 * HOUR).toISOString() }),
      upstream: async () => ({
        status: 'update', pin: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', latest: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        checkedAt: new Date(now - HOUR).toISOString(), updateAvailable: true, token: 'must-not-leak',
      }),
      preview: async () => ({ configured: true, cached: 50, failed: 50, reasons: { blank: 50 } }),
    },
  })
  const report = await center.report()
  const byId = Object.fromEntries([...report.readiness.checks, ...report.dependencies.checks].map(item => [item.id, item]))
  assert.equal(report.status, 'fail')
  assert.equal(byId['app-ready'].status, 'fail')
  assert.equal(byId['sqlite-writable'].status, 'fail')
  assert.equal(byId['data-files'].code, 'core_database_missing')
  assert.equal(byId['disk-space'].code, 'disk_critical')
  assert.equal(byId['directory-size'].code, 'directory_capacity_fail')
  assert.equal(byId['backup'].code, 'backup_stale')
  assert.equal(byId['retention'].code, 'retention_overdue')
  assert.equal(byId['upstream'].code, 'upstream_update')
  assert.equal(byId['preview-health'].code, 'preview_fail_rate_fail')
  assert.equal(report.summary.fail >= 8, true)
  assert.ok(report.alerts.some(alert => alert.id === 'disk-space' && alert.delivery === 'not-configured'))
  assert.ok(!JSON.stringify(report).includes('must-not-leak'))
  assert.equal(healthHttpStatus(report), 503)

  const smallData = join(folder, 'small-data')
  await mkdir(smallData)
  await writeFile(join(smallData, 'swan.db'), 'fixture')
  await writeFile(join(smallData, 'ops.db'), 'fixture')
  const small = createHealthCenter({
    dataDir: smallData,
    now: () => now,
    probes: {
      ready: async () => true,
      storage: async () => ({ freeBytes: 8 * GiB, totalBytes: 10 * GiB }),
      inventory: async () => ({ bytes: 10, files: 1, directories: 1, skipped: 0, truncated: false }),
      backup: async () => ({ present: true, valid: true, full: true, scope: 'full', createdAt: new Date(now - HOUR).toISOString(), files: 4 }),
      retention: async () => ({ lastRetentionAt: new Date(now - HOUR).toISOString() }),
      upstream: async () => ({ status: 'current', checkedAt: new Date(now - HOUR).toISOString() }),
      preview: async () => ({ configured: true, cached: 0, failed: 2, reasons: { runtime: 2 } }),
    },
  })
  const tiny = await small.report()
  assert.equal(tiny.status, 'warn')
  assert.equal(tiny.dependencies.checks.find(item => item.id === 'preview-health').code, 'preview_sample_small')
  assert.equal(tiny.dependencies.checks.find(item => item.id === 'preview-health').status, 'unknown')
  assert.equal(tiny.dependencies.checks.find(item => item.id === 'preview-health').rate, 1)
})

// Keep unrelated filesystem latency out of timing and threshold assertions.
// The readiness and inventory integration tests above and below use real files.
const isolatedDataProbes = {
  sqliteWritable: async () => true,
  dataFiles: async () => ({ core: [true, true], imported: [false, false] }),
}

test('健康中心 · 探针超时、异常内容与路由均不会泄漏或阻塞', { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const started = Promise.withResolvers()
  const secret = 'password=TOKEN_NEVER_SHOWN user@example.com ' + ['', 'home', 'private', 'secret'].join('/')
  const center = createHealthCenter({
    thresholds: { probeTimeoutMs: 30 },
    probes: {
      ...isolatedDataProbes,
      ready: async () => { throw new Error(secret) },
      storage: signal => {
        started.resolve(signal)
        return new Promise(() => {})
      },
      inventory: async () => ({ bytes: 10, files: 1, directories: 1, skipped: 0, truncated: false }),
      backup: async () => { throw new Error(secret) },
      retention: async () => ({ lastRetentionAt: null }),
      upstream: async () => { throw new Error(secret) },
      preview: async () => ({ configured: true, cached: 1, failed: 0 }),
    },
    alertRoutes: [{ type: 'webhook', url: 'https://hooks.invalid/' + 'opaque-route' }],
  })
  const pending = center.report()
  const signal = await started.promise
  t.mock.timers.tick(29)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  assert.equal(signal.aborted, true)
  const report = await pending
  assert.equal(report.status, 'fail')
  assert.equal(healthHttpStatus(report), 503)
  const checks = Object.fromEntries([...report.readiness.checks, ...report.dependencies.checks].map(item => [item.id, item]))
  assert.equal(checks['app-ready'].code, 'probe_error')
  assert.equal(checks['disk-space'].code, 'probe_timeout')
  assert.equal(checks['disk-space'].timedOut, true)
  assert.equal(checks['backup'].code, 'probe_error')
  assert.equal(checks['upstream'].code, 'probe_error')
  assert.equal(checks['retention'].code, 'retention_unrecorded')
  assert.deepEqual(report.alertRoutes, ['webhook'])
  const serialized = JSON.stringify(report)
  for (const value of ['TOKEN_NEVER_SHOWN', 'user@example.com', '/home/private', 'password=']) {
    assert.ok(!serialized.includes(value))
  }
})

test('健康中心 · 磁盘、备份、留存、上游与预览阈值边界', async () => {
  const now = Date.parse('2026-12-15T04:00:00.000Z')
  const run = async overrides => {
    const center = createHealthCenter({
      now: () => now,
      thresholds: { probeTimeoutMs: 1000, backupWarnAgeHours: 24, backupFailAgeHours: 48, retentionWarnAgeHours: 24, retentionFailAgeHours: 48, previewMinSample: 100 },
      ready: async () => true,
      probes: {
        ...healthyProbes(now),
        ...isolatedDataProbes,
        ...overrides,
      },
    })
    return center.report()
  }
  const item = (report, id) => report.dependencies.checks.find(check => check.id === id)
  const low = await run({ storage: async () => ({ freeBytes: 2 * GiB, totalBytes: 20 * GiB }) })
  assert.equal(item(low, 'disk-space').status, 'warn')
  assert.equal(item(low, 'disk-space').code, 'disk_low')
  assert.deepEqual(low.alerts.map(alert => alert.id), ['disk-space'])
  assert.equal(low.status, 'warn')
  assert.equal(healthHttpStatus(low), 200)
  assert.equal(healthHttpStatus(low, { failOnWarn: true }), 503)
  const truncated = await run({ inventory: async () => ({ bytes: 2 * MiB, files: 20, directories: 1, truncated: true }) })
  assert.equal(item(truncated, 'directory-size').code, 'inventory_truncated')
  assert.equal(item(truncated, 'directory-size').status, 'warn')
  const core = await run({ backup: async () => ({ present: true, valid: true, full: false, scope: 'core', createdAt: new Date(now - HOUR).toISOString(), files: 2 }) })
  assert.equal(item(core, 'backup').code, 'backup_core_only')
  const aging = await run({ backup: async () => ({ present: true, valid: true, full: true, scope: 'full', createdAt: new Date(now - 30 * HOUR).toISOString(), files: 4 }) })
  assert.equal(item(aging, 'backup').code, 'backup_aging')
  const missing = await run({ backup: async () => ({ present: false, configured: true }) })
  assert.equal(item(missing, 'backup').code, 'backup_missing')
  const invalid = await run({ backup: async () => ({ present: true, valid: false }) })
  assert.equal(item(invalid, 'backup').code, 'backup_invalid')
  const retention = await run({ retention: async () => ({ lastRetentionAt: new Date(now - 30 * HOUR).toISOString() }) })
  assert.equal(item(retention, 'retention').code, 'retention_aging')
  const staleUpstream = await run({ upstream: async () => ({ status: 'current', checkedAt: new Date(now - 72 * HOUR).toISOString() }) })
  assert.equal(item(staleUpstream, 'upstream').code, 'upstream_stale')
  const offline = await run({ upstream: async () => ({ status: 'offline', checkedAt: new Date(now).toISOString() }) })
  assert.equal(item(offline, 'upstream').code, 'upstream_unavailable')
  const disabled = await run({ upstream: async () => ({ status: 'disabled' }) })
  assert.equal(item(disabled, 'upstream').status, 'skip')
  const previewWarn = await run({ preview: async () => ({ configured: true, cached: 860, failed: 140, reasons: { blank: 140 } }) })
  assert.equal(item(previewWarn, 'preview-health').code, 'preview_fail_rate_warn')
})

test('健康中心 · 内置清单、预览目录和留存标记以文件事实为准', async t => {
  const folder = await workspace(t, 'swan-health-builtins-')
  const dataDir = join(folder, 'data')
  const backupRoot = join(folder, 'backups')
  const previewDir = join(folder, 'tiles')
  const stateFile = join(folder, 'state.json')
  await mkdir(dataDir)
  await mkdir(backupRoot)
  await mkdir(previewDir)
  for (const name of ['swan.db', 'ops.db']) await writeFile(join(dataDir, name), 'fixture')
  for (const name of ['a.webp', 'b.webp', 'c.webp']) await writeFile(join(previewDir, name), 'x')
  await writeFile(join(previewDir, 'status.json'), JSON.stringify({
    a: ['hash-a', 'compile'], b: ['hash-b', 'runtime'],
  }))
  const now = Date.parse('2026-12-15T04:00:00.000Z')
  await mkdir(join(backupRoot, 'batch'))
  await writeFile(join(backupRoot, 'batch/backup-manifest.json'), JSON.stringify({
    format: 'swan-full-v1',
    batch: randomUUID(),
    created: new Date(now - 3 * HOUR).toISOString(),
    pairedManifestSha256: 'a'.repeat(64),
    files: {
      'swan.db': { present: true, sha256: 'b'.repeat(64) },
      'ops.db': { present: true, sha256: 'c'.repeat(64) },
      'library.db': { present: false, path: null, sha256: null },
      'motion.db': { present: false, path: null, sha256: null },
    },
  }))
  await writeFile(stateFile, JSON.stringify({
    format: 'swan-maintenance-v1',
    lastRetentionAt: new Date(now - 2 * HOUR).toISOString(),
    removed: 3,
  }))
  const center = createHealthCenter({
    dataDir,
    backupRoot,
    previewDir,
    stateFile,
    now: () => now,
    ready: async () => true,
    thresholds: {
      previewMinSample: 3,
      previewWarnRate: 0.3,
      previewFailRate: 0.8,
      diskWarnFreeBytes: 1,
      diskFailFreeBytes: 1,
      directoryWarnBytes: 10 * GiB,
      directoryFailBytes: 20 * GiB,
    },
  })
  const report = await center.report()
  const item = id => report.dependencies.checks.find(check => check.id === id)
  assert.equal(item('backup').code, 'backup_fresh')
  assert.equal(item('backup').full, true)
  assert.equal(item('retention').code, 'retention_fresh')
  assert.equal(item('retention').removed, 3)
  assert.equal(item('preview-health').status, 'warn')
  assert.equal(item('preview-health').cached, 3)
  assert.equal(item('preview-health').failed, 2)
  assert.equal(item('preview-health').rate, 0.4)
  assert.equal(item('preview-health').reasons.compile, 1)
  assert.equal(item('preview-health').reasons.runtime, 1)
  assert.equal(item('data-files').importedPresent, 0)
  assert.ok(!JSON.stringify(report).includes(folder))
})

test('健康中心 · 损坏备份清单不会触发 probe_error，且与正常备份共存时结果符合预期', async t => {
  const folder = await workspace(t, 'swan-health-corrupt-backup-')
  const dataDir = join(folder, 'data')
  const backupRoot = join(folder, 'backups')
  const brokenDir = join(backupRoot, 'batch-broken')
  const validDir = join(backupRoot, 'batch-valid')
  await mkdir(dataDir, { recursive: true })
  await mkdir(brokenDir, { recursive: true })
  await mkdir(validDir, { recursive: true })
  await writeFile(join(brokenDir, 'backup-manifest.json'), '{not-valid-json')
  const now = Date.now()
  await writeFile(join(validDir, 'backup-manifest.json'), JSON.stringify({
    format: 'swan-full-v1',
    batch: '22222222-2222-4222-8222-222222222222',
    created: new Date(now + 60_000).toISOString(),
    pairedManifestSha256: 'a'.repeat(64),
    files: {
      'swan.db': { present: true, sha256: 'b'.repeat(64) },
      'ops.db': { present: true, sha256: 'c'.repeat(64) },
      'library.db': { present: false, path: null, sha256: null },
      'motion.db': { present: false, path: null, sha256: null },
    },
  }))
  const center = createHealthCenter({
    dataDir,
    backupRoot,
    now: () => now + 120_000,
    ready: async () => true,
  })
  const mixed = await center.report()
  const mixedBackup = mixed.dependencies.checks.find(check => check.id === 'backup')
  assert.notEqual(mixedBackup.code, 'probe_error')
  assert.equal(mixedBackup.code, 'backup_fresh')
  assert.equal(mixedBackup.full, true)

  // Only corrupt manifest present: degrades to backup_invalid instead of crashing.
  await writeFile(join(validDir, 'backup-manifest.json'), '{also-broken')
  const onlyBroken = await center.report()
  const brokenBackup = onlyBroken.dependencies.checks.find(check => check.id === 'backup')
  assert.notEqual(brokenBackup.code, 'probe_error')
  assert.equal(brokenBackup.code, 'backup_invalid')
})

async function backupFixture(t) {
  const folder = await workspace(t, 'swan-backup-center-')
  const data = await dataFixture(folder)
  const configRoot = join(folder, 'project')
  await mkdir(join(configRoot, 'deploy'), { recursive: true })
  await writeFile(join(configRoot, 'compose.yaml'), `services:\n  app:\n    environment:\n      SWAN_MAIL_KEY: \${SWAN_MAIL_KEY:-}\n`)
  await writeFile(join(configRoot, 'deploy/Caddyfile'), `{\$SWAN_DOMAIN} {\n  reverse_proxy app:4186\n}\n`)
  await writeFile(join(configRoot, '.env'), 'SWAN_MAIL_KEY=DO_NOT_COPY_THIS_SECRET\n')
  await writeFile(join(configRoot, 'smtp.key'), 'private-key-material')
  return { folder, dataDir: data.dataDir, swan: data.swan, opsFile: data.opsFile, configRoot }
}

test('全量备份 · SQLite 快照包含 WAL、校验通过、隔离恢复且不触碰运行库', async t => {
  const fixture = await backupFixture(t)
  const backups = join(fixture.folder, 'backups')
  await mkdir(backups)
  const dest = join(backups, 'batch-one')
  const writer = new DatabaseSync(join(fixture.dataDir, 'library.db'))
  writer.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0')
  writer.prepare('INSERT INTO items VALUES (?,?)').run('item-live-wal', '尚未检查点的 WAL 记录')
  try {
    const before = {
      swan: await fileDigest(fixture.swan),
      ops: await fileDigest(fixture.opsFile),
      library: await fileDigest(join(fixture.dataDir, 'library.db')),
      motion: await fileDigest(join(fixture.dataDir, 'motion.db')),
    }
    const result = await runBackupCenter([
      'backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot, '--dest', dest,
    ])
    assert.equal(result.ok, true)
    assert.equal(result.action, 'backup')
    assert.deepEqual(result.databases, ['swan.db', 'ops.db', 'library.db', 'motion.db'])
    assert.deepEqual(result.configs, ['compose.yaml', 'Caddyfile'])
    const manifest = JSON.parse(await readFile(join(dest, 'backup-manifest.json'), 'utf8'))
    assert.equal(manifest.format, 'swan-full-v1')
    assert.match(manifest.batch, /^[0-9a-f-]{36}$/)
    assert.ok(!JSON.stringify(manifest).includes(fixture.folder))
    const names = await readdir(dest, { recursive: true })
    assert.ok(!names.some(name => name.includes('.env') || name.endsWith('smtp.key')))
    const verified = await runBackupCenter(['verify', '--dir', dest])
    assert.equal(verified.valid, true)
    assert.equal(verified.batch, result.batch)

    const restored = join(fixture.folder, 'restored')
    const drill = await runBackupCenter(['restore-drill', '--dir', dest, '--target', restored])
    assert.equal(drill.ok, true)
    assert.equal(drill.isolated, true)
    assert.equal(drill.activeDataTouched, false)
    const lib = new DatabaseSync(join(restored, 'data/library.db'), { readOnly: true })
    try {
      assert.equal(lib.prepare('SELECT title FROM items WHERE id=?').get('item-live-wal')?.title, '尚未检查点的 WAL 记录')
      assert.equal(lib.prepare('SELECT title FROM items WHERE id=?').get('item-wal')?.title, '共享素材')
    } finally { lib.close() }
    const accounts = new DatabaseSync(join(restored, 'data/swan.db'), { readOnly: true })
    try {
      assert.equal(accounts.prepare('SELECT COUNT(*) n FROM accounts').get().n, 1)
      assert.equal(accounts.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0)
    } finally { accounts.close() }
    const motion = new DatabaseSync(join(restored, 'data/motion.db'), { readOnly: true })
    try {
      assert.equal(motion.prepare('SELECT title FROM cases WHERE id=?').get('case-1')?.title, '原生案例')
    } finally { motion.close() }
    assert.equal(await readFile(join(restored, 'config/compose.yaml'), 'utf8'), await readFile(join(fixture.configRoot, 'compose.yaml'), 'utf8'))
    assert.equal((await readdir(join(restored, 'config'))).some(name => name.includes('env')), false)
    const after = {
      swan: await fileDigest(fixture.swan),
      ops: await fileDigest(fixture.opsFile),
      library: await fileDigest(join(fixture.dataDir, 'library.db')),
      motion: await fileDigest(join(fixture.dataDir, 'motion.db')),
    }
    assert.deepEqual(after, before)
  } finally {
    writer.close()
  }
})

test('全量备份 · 损坏、篡改、秘密配置和已有目标都会失败且不破坏活动数据', async t => {
  const fixture = await backupFixture(t)
  const backups = join(fixture.folder, 'backups')
  await mkdir(backups)
  const source = join(backups, 'source')
  await runBackupCenter(['backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot, '--dest', source])
  const before = await fileDigest(fixture.swan)
  const tampered = join(backups, 'tampered')
  await cp(source, tampered, { recursive: true })
  const targetLibrary = join(tampered, 'data/library.db')
  const bytes = await readFile(targetLibrary)
  bytes[bytes.length - 1] ^= 0xff
  await writeFile(targetLibrary, bytes)
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', tampered]),
    error => error instanceof BackupCenterError && error.code === 'backup_corrupt',
  )
  const rejectedTarget = join(fixture.folder, 'rejected-restore')
  await assert.rejects(
    () => runBackupCenter(['restore-drill', '--dir', tampered, '--target', rejectedTarget]),
    error => error instanceof BackupCenterError && error.code === 'backup_corrupt',
  )
  await assert.rejects(() => readdir(rejectedTarget), /ENOENT/)
  assert.equal(await fileDigest(fixture.swan), before)

  const occupied = join(fixture.folder, 'occupied')
  await mkdir(occupied)
  await writeFile(join(occupied, 'keep.txt'), 'owner-data')
  await assert.rejects(
    () => runBackupCenter(['restore-drill', '--dir', source, '--target', occupied]),
    error => error instanceof BackupCenterError && error.code === 'destination_exists',
  )
  assert.equal(await readFile(join(occupied, 'keep.txt'), 'utf8'), 'owner-data')

  const secretRoot = join(fixture.folder, 'secret-project')
  await mkdir(secretRoot)
  await writeFile(join(secretRoot, 'compose.yaml'), 'services:\n  app:\n    environment:\n      SWAN_MAIL_KEY: hard-coded-secret-value\n')
  const secretDest = join(backups, 'secret-dest')
  await assert.rejects(
    () => runBackupCenter(['backup', '--data', fixture.dataDir, '--config-root', secretRoot, '--dest', secretDest]),
    error => error instanceof BackupCenterError && error.code === 'config_contains_secret',
  )
  await assert.rejects(() => readdir(secretDest), /ENOENT/)
  const entries = await readdir(backups)
  assert.equal(entries.some(name => name.includes('.staging-')), false)
})

test('全量备份 · 轮转默认 dry-run，只删除有完整清单且校验通过的旧批次', async t => {
  const fixture = await backupFixture(t)
  const backups = join(fixture.folder, 'backups')
  await mkdir(backups)
  for (let index = 0; index < 3; index++) {
    await new Promise(resolve => setTimeout(resolve, 8))
    const result = await runBackupCenter([
      'backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot,
      '--dest', join(backups, 'batch-' + index),
    ])
    assert.equal(result.ok, true)
  }
  await mkdir(join(backups, 'foreign'))
  await writeFile(join(backups, 'foreign', 'keep.txt'), 'not ours')
  const stateFile = join(fixture.folder, 'state.json')
  const dry = await runBackupCenter(['prune', '--root', backups, '--keep', '1'])
  assert.equal(dry.dryRun, true)
  assert.equal(dry.applied, false)
  assert.equal(dry.total, 3)
  assert.equal(dry.remove.length, 2)
  assert.equal(dry.ignored, 1)
  assert.equal((await readdir(backups)).filter(name => name.startsWith('batch-')).length, 3)

  const applied = await runBackupCenter(['prune', '--root', backups, '--keep', '1', '--apply', '--state-file', stateFile])
  assert.equal(applied.applied, true)
  assert.equal(applied.removed.length, 2)
  assert.ok(applied.retained >= 1)
  const remaining = (await readdir(backups)).filter(name => name.startsWith('batch-'))
  assert.deepEqual(remaining, ['batch-2'])
  assert.equal(await readFile(join(backups, 'foreign/keep.txt'), 'utf8'), 'not ours')
  assert.equal(JSON.parse(await readFile(stateFile, 'utf8')).format, 'swan-maintenance-v1')
  const verify = await runBackupCenter(['verify', '--dir', join(backups, 'batch-2')])
  assert.equal(verify.valid, true)
})

function isolateBackupSigningEnvironment(t) {
  const names = ['SWAN_BACKUP_HMAC_KEY', 'SWAN_BACKUP_HMAC_KEY_FILE']
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]))
  for (const name of names) delete process.env[name]
  t.after(() => {
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  })
}

function flipHex(value, index = 0) {
  assert.match(value[index], /^[0-9a-f]$/)
  const replacement = ((parseInt(value[index], 16) + 1) % 16).toString(16)
  return value.slice(0, index) + replacement + value.slice(index + 1)
}

test('全量备份签名 · 外部 HMAC 密钥、同长度篡改、跨批次搬运与密钥轮换', async t => {
  isolateBackupSigningEnvironment(t)
  const fixture = await backupFixture(t)
  const backups = join(fixture.folder, 'backups')
  const keyDir = join(fixture.folder, 'offline-keys')
  await mkdir(backups)
  await mkdir(keyDir, { mode: 0o700 })
  const keyFile = join(keyDir, 'backup-hmac.key')
  const generated = await runBackupCenter(['keygen', '--key-file', keyFile])
  assert.equal(generated.ok, true)
  assert.equal(generated.algorithm, 'HMAC-SHA256')
  assert.equal(generated.fileMode, '0600')
  assert.match(generated.keyId, /^[0-9a-f]{16}$/)
  const keyText = (await readFile(keyFile, 'utf8')).trim()
  assert.equal(keyText.length, 64)
  assert.ok(!JSON.stringify(generated).includes(keyText))
  if (process.platform !== 'win32') assert.equal((await stat(keyFile)).mode & 0o777, 0o600)
  await assert.rejects(
    () => runBackupCenter(['keygen', '--key-file', keyFile]),
    error => error instanceof BackupCenterError && error.code === 'backup_key_exists',
  )

  const dest = join(backups, 'signed-one')
  const created = await runBackupCenter([
    'backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot,
    '--dest', dest, '--key-file', keyFile, '--strict',
  ])
  assert.equal(created.ok, true)
  assert.equal(created.compatibilityOnly, false)
  assert.equal(created.warning, null)
  assert.equal(created.signature.mode, 'hmac_sha256')
  assert.equal(created.signature.authentic, true)
  assert.equal(created.signature.keyId, generated.keyId)
  assert.equal(created.signature.keySource, 'key_file')
  const manifestText = await readFile(join(dest, 'backup-manifest.json'), 'utf8')
  const coreManifestText = await readFile(join(dest, 'core/manifest.json'), 'utf8')
  assert.ok(!manifestText.includes(keyText))
  assert.ok(!coreManifestText.includes(keyText))
  assert.ok(!JSON.stringify(created).includes(keyText))
  assert.equal(JSON.parse(manifestText).signature.value.length, 64)

  const compatible = await runBackupCenter(['verify', '--dir', dest])
  assert.equal(compatible.valid, true)
  assert.equal(compatible.compatibilityOnly, true)
  assert.equal(compatible.signature.mode, 'compatibility_only')
  assert.equal(compatible.signature.warning, 'backup_signature_key_missing')
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', dest, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_key_required',
  )
  const verified = await runBackupCenter(['verify', '--dir', dest, '--key-file', keyFile, '--strict'])
  assert.equal(verified.signature.mode, 'hmac_sha256')
  assert.equal(verified.signature.authentic, true)
  assert.equal(verified.compatibilityOnly, false)
  process.env.SWAN_BACKUP_HMAC_KEY = keyText
  try {
    const envVerified = await runBackupCenter(['verify', '--dir', dest, '--strict'])
    assert.equal(envVerified.signature.keySource, 'environment')
    assert.equal(envVerified.signature.authentic, true)
  } finally {
    delete process.env.SWAN_BACKUP_HMAC_KEY
  }

  const rejectsSignature = dir => assert.rejects(
    () => runBackupCenter(['verify', '--dir', dir, '--key-file', keyFile]),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_invalid',
  )
  const manifestTamper = join(backups, 'manifest-tamper')
  await cp(dest, manifestTamper, { recursive: true })
  const badManifest = JSON.parse(await readFile(join(manifestTamper, 'backup-manifest.json'), 'utf8'))
  badManifest.batch = flipHex(badManifest.batch)
  await writeFile(join(manifestTamper, 'backup-manifest.json'), JSON.stringify(badManifest, null, 2) + '\n')
  await rejectsSignature(manifestTamper)

  const hashTamper = join(backups, 'hash-tamper')
  await cp(dest, hashTamper, { recursive: true })
  const hashManifest = JSON.parse(await readFile(join(hashTamper, 'backup-manifest.json'), 'utf8'))
  hashManifest.files['library.db'].sha256 = flipHex(hashManifest.files['library.db'].sha256)
  await writeFile(join(hashTamper, 'backup-manifest.json'), JSON.stringify(hashManifest, null, 2) + '\n')
  await rejectsSignature(hashTamper)

  const signatureTamper = join(backups, 'signature-tamper')
  await cp(dest, signatureTamper, { recursive: true })
  const badSignature = JSON.parse(await readFile(join(signatureTamper, 'backup-manifest.json'), 'utf8'))
  badSignature.signature.value = flipHex(badSignature.signature.value)
  await writeFile(join(signatureTamper, 'backup-manifest.json'), JSON.stringify(badSignature, null, 2) + '\n')
  await rejectsSignature(signatureTamper)
  const rejectedRestore = join(fixture.folder, 'signature-restore-rejected')
  await assert.rejects(
    () => runBackupCenter(['restore-drill', '--dir', signatureTamper, '--target', rejectedRestore, '--key-file', keyFile, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_invalid',
  )
  await assert.rejects(() => readdir(rejectedRestore), /ENOENT/)

  const rehashTamper = join(backups, 'rehash-tamper')
  await cp(dest, rehashTamper, { recursive: true })
  const tamperedLibrary = join(rehashTamper, 'data/library.db')
  const bytes = await readFile(tamperedLibrary)
  bytes[bytes.length - 1] ^= 0xff
  await writeFile(tamperedLibrary, bytes)
  const rehashedManifest = JSON.parse(await readFile(join(rehashTamper, 'backup-manifest.json'), 'utf8'))
  rehashedManifest.files['library.db'].sha256 = await fileDigest(tamperedLibrary)
  await writeFile(join(rehashTamper, 'backup-manifest.json'), JSON.stringify(rehashedManifest, null, 2) + '\n')
  await rejectsSignature(rehashTamper)

  const second = join(backups, 'signed-two')
  await runBackupCenter([
    'backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot,
    '--dest', second, '--key-file', keyFile, '--strict',
  ])
  const mixedManifest = join(backups, 'mixed-manifest')
  await cp(dest, mixedManifest, { recursive: true })
  await copyFile(join(second, 'backup-manifest.json'), join(mixedManifest, 'backup-manifest.json'))
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', mixedManifest, '--key-file', keyFile]),
    error => error instanceof BackupCenterError && error.code === 'paired_backup_mismatch',
  )
  const mixedCore = join(backups, 'mixed-core')
  await cp(dest, mixedCore, { recursive: true })
  await copyFile(join(second, 'core/manifest.json'), join(mixedCore, 'core/manifest.json'))
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', mixedCore, '--key-file', keyFile]),
    error => error instanceof BackupCenterError && error.code === 'paired_backup_mismatch',
  )

  const rotatedKeyFile = join(keyDir, 'rotated-hmac.key')
  const rotated = await runBackupCenter(['keygen', '--key-file', rotatedKeyFile])
  assert.notEqual(rotated.keyId, generated.keyId)
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', dest, '--key-file', rotatedKeyFile]),
    error => error instanceof BackupCenterError && error.code === 'backup_key_mismatch',
  )
})

test('全量备份签名 · 旧版无签名清单允许非严格兼容读取，严格模式阻断', async t => {
  isolateBackupSigningEnvironment(t)
  const fixture = await backupFixture(t)
  const backups = join(fixture.folder, 'backups')
  await mkdir(backups)
  const legacy = join(backups, 'legacy')
  const backup = await runBackupCenter([
    'backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot, '--dest', legacy,
  ])
  assert.equal(backup.valid, true)
  assert.equal(backup.compatibilityOnly, true)
  assert.equal(backup.warning, 'backup_signature_key_missing')
  const manifest = JSON.parse(await readFile(join(legacy, 'backup-manifest.json'), 'utf8'))
  assert.equal(Object.hasOwn(manifest, 'signature'), false)

  const noKey = await runBackupCenter(['verify', '--dir', legacy])
  assert.equal(noKey.valid, true)
  assert.equal(noKey.signature.mode, 'compatibility_only')
  assert.equal(noKey.signature.warning, 'backup_signature_key_missing')
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', legacy, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_key_required',
  )
  const keyDir = join(fixture.folder, 'keys')
  await mkdir(keyDir, { mode: 0o700 })
  const keyFile = join(keyDir, 'legacy.key')
  await runBackupCenter(['keygen', '--key-file', keyFile])
  const withKey = await runBackupCenter(['verify', '--dir', legacy, '--key-file', keyFile])
  assert.equal(withKey.compatibilityOnly, true)
  assert.equal(withKey.signature.warning, 'backup_manifest_unsigned')
  await assert.rejects(
    () => runBackupCenter(['verify', '--dir', legacy, '--key-file', keyFile, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_required',
  )

  const restored = join(fixture.folder, 'legacy-restored')
  const drill = await runBackupCenter(['restore-drill', '--dir', legacy, '--target', restored])
  assert.equal(drill.compatibilityOnly, true)
  assert.equal(drill.isolated, true)
  const blockedTarget = join(fixture.folder, 'legacy-strict-blocked')
  await assert.rejects(
    () => runBackupCenter(['restore-drill', '--dir', legacy, '--target', blockedTarget, '--key-file', keyFile, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_required',
  )
  await assert.rejects(() => readdir(blockedTarget), /ENOENT/)
  const strictBackup = join(backups, 'strict-missing-key')
  await assert.rejects(
    () => runBackupCenter(['backup', '--data', fixture.dataDir, '--config-root', fixture.configRoot, '--dest', strictBackup, '--strict']),
    error => error instanceof BackupCenterError && error.code === 'backup_signature_key_required',
  )
  await assert.rejects(() => readdir(strictBackup), /ENOENT/)
})

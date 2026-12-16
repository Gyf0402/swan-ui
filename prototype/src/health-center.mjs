import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdtemp, open, readFile, readdir, rmdir, stat, statfs, unlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { DatabaseSync } from 'node:sqlite'

const MiB = 1024 * 1024
const GiB = 1024 * MiB
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const formats = new Set(['swan-full-v1', 'swan-pair-v1'])
const reasons = ['compile', 'runtime', 'blank', 'empty', 'utility', 'values', 'other']
const statuses = new Set(['pass', 'warn', 'fail', 'unknown', 'skip'])

export const DEFAULT_THRESHOLDS = Object.freeze({
  probeTimeoutMs: 2_500,
  diskWarnFreeBytes: 5 * GiB,
  diskFailFreeBytes: 1 * GiB,
  directoryWarnBytes: 20 * GiB,
  directoryFailBytes: 40 * GiB,
  inventoryWarnFiles: 120_000,
  inventoryFailFiles: 300_000,
  inventoryMaxFiles: 50_000,
  inventoryMaxDepth: 6,
  backupWarnAgeHours: 26,
  backupFailAgeHours: 72,
  retentionWarnAgeHours: 36,
  retentionFailAgeHours: 96,
  upstreamStaleHours: 48,
  previewWarnRate: 0.12,
  previewFailRate: 0.25,
  previewMinSample: 100,
})

function finite(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : fallback
}

function thresholds(input = {}) {
  const output = { ...DEFAULT_THRESHOLDS }
  for (const key of Object.keys(output)) {
    if (Object.hasOwn(input, key)) output[key] = finite(input[key], output[key])
  }
  output.probeTimeoutMs = Math.max(20, Math.min(output.probeTimeoutMs, 30_000))
  output.inventoryMaxFiles = Math.max(1, Math.min(Math.floor(output.inventoryMaxFiles), 1_000_000))
  output.inventoryMaxDepth = Math.max(0, Math.min(Math.floor(output.inventoryMaxDepth), 32))
  output.previewMinSample = Math.max(1, Math.floor(output.previewMinSample))
  return output
}

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function iso(value) {
  const time = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

function combine(list) {
  if (list.some(item => item.status === 'fail')) return 'fail'
  if (list.some(item => item.status === 'warn')) return 'warn'
  if (list.some(item => item.status === 'unknown')) return 'warn'
  return 'pass'
}

function check(id, layer, status, code, observed = {}) {
  return { id, layer, status: statuses.has(status) ? status : 'unknown', code, ...observed }
}

class ProbeTimeout extends Error {}
class ProbeAborted extends Error {}

async function bounded(fn, timeoutMs, signal) {
  if (signal?.aborted) throw new ProbeAborted()
  const controller = new AbortController()
  let timer
  let abort
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new ProbeTimeout())
    }, timeoutMs)
    timer.unref?.()
  })
  const cancelled = new Promise((_, reject) => {
    abort = () => {
      controller.abort()
      reject(new ProbeAborted())
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([
      Promise.resolve().then(() => fn(controller.signal)),
      timeout,
      cancelled,
    ])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

async function regularFile(path, limit = 64 * 1024) {
  try {
    const entry = await lstat(path)
    if (!entry.isFile() || entry.isSymbolicLink() || entry.size > limit) return null
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function jsonFile(path, limit = 64 * 1024) {
  const source = await regularFile(path, limit)
  if (source === null) return null
  try { return JSON.parse(source) } catch { return null }
}

async function digest(path) {
  const hash = createHash('sha256')
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.allocUnsafe(512 * 1024)
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (!bytesRead) break
      hash.update(buffer.subarray(0, bytesRead))
    }
    return hash.digest('hex')
  } finally {
    await handle.close()
  }
}

async function probeSqlite(dataDir, signal) {
  let scratch = null
  let target = ':memory:'
  try {
    if (dataDir) {
      const info = await stat(resolve(dataDir))
      if (!info.isDirectory()) return { ok: false, code: 'sqlite_unwritable' }
      scratch = await mkdtemp(join(resolve(dataDir), '.swan-health-'))
      target = join(scratch, 'probe.sqlite')
    }
    if (signal?.aborted) throw new ProbeAborted()
    const db = new DatabaseSync(target)
    try {
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=500')
      db.exec('CREATE TABLE probe(value TEXT NOT NULL) STRICT')
      db.prepare('INSERT INTO probe(value) VALUES (?)').run('ok')
      const row = db.prepare('SELECT value FROM probe LIMIT 1').get()
      if (row?.value !== 'ok') throw new Error('probe')
      db.exec('DELETE FROM probe')
    } finally {
      db.close()
    }
    return { ok: true, mode: dataDir ? 'directory' : 'memory' }
  } catch {
    return { ok: false, code: 'sqlite_unwritable' }
  } finally {
    if (scratch) {
      for (const suffix of ['probe.sqlite', 'probe.sqlite-wal', 'probe.sqlite-shm', 'probe.sqlite-journal']) {
        await unlink(join(scratch, suffix)).catch(() => {})
      }
      await rmdir(scratch).catch(() => {})
    }
  }
}

async function walkInventory(root, maxFiles, maxDepth, timeoutMs, signal) {
  const started = performance.now()
  const stack = [{ path: resolve(root), depth: 0 }]
  let bytes = 0
  let files = 0
  let directories = 0
  let skipped = 0
  let truncated = false
  while (stack.length) {
    if (signal?.aborted || performance.now() - started > timeoutMs) {
      truncated = true
      break
    }
    const current = stack.pop()
    let entries
    try {
      entries = await readdir(current.path, { withFileTypes: true })
    } catch {
      skipped++
      continue
    }
    directories++
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        skipped++
        continue
      }
      const path = join(current.path, entry.name)
      if (entry.isDirectory()) {
        if (current.depth < maxDepth) stack.push({ path, depth: current.depth + 1 })
        else truncated = true
        continue
      }
      if (!entry.isFile()) {
        skipped++
        continue
      }
      if (files >= maxFiles) {
        truncated = true
        break
      }
      try {
        const info = await lstat(path)
        if (info.isSymbolicLink() || !info.isFile()) {
          skipped++
          continue
        }
        bytes += info.size
        files++
      } catch {
        skipped++
      }
      if (files % 256 === 0) await new Promise(resolveYield => setImmediate(resolveYield))
    }
    if (truncated && files >= maxFiles) break
  }
  return { bytes, files, directories, skipped, truncated }
}

function upstreamCheck(value, threshold, now) {
  if (!value || typeof value !== 'object') return check('upstream', 'dependencies', 'unknown', 'upstream_unknown', { alert: true })
  const status = typeof value.status === 'string' ? value.status : 'unknown'
  const pin = typeof value.pin === 'string' && /^[a-f0-9]{8,40}$/.test(value.pin) ? value.pin.slice(0, 8) : null
  const latest = typeof value.latest === 'string' && /^[a-f0-9]{8,40}$/.test(value.latest) ? value.latest.slice(0, 8) : null
  const checkedAt = iso(value.checkedAt)
  const ageHours = checkedAt ? Math.max(0, (now - Date.parse(checkedAt)) / HOUR) : null
  const observed = { pin, latest, checkedAt, ageHours: round(ageHours), updateAvailable: typeof value.updateAvailable === 'boolean' ? value.updateAvailable : null }
  if (status === 'disabled') return check('upstream', 'dependencies', 'skip', 'upstream_disabled', { ...observed, alert: false })
  if (status === 'current') {
    if (ageHours !== null && ageHours > threshold.upstreamStaleHours)
      return check('upstream', 'dependencies', 'warn', 'upstream_stale', observed)
    return check('upstream', 'dependencies', 'pass', 'upstream_current', observed)
  }
  if (status === 'update') return check('upstream', 'dependencies', 'warn', 'upstream_update', observed)
  if (status === 'offline' || status === 'unavailable')
    return check('upstream', 'dependencies', 'warn', 'upstream_unavailable', observed)
  return check('upstream', 'dependencies', 'unknown', 'upstream_unknown', observed)
}

function backupCheck(value, threshold, now) {
  if (value?.configured === false)
    return check('backup', 'dependencies', 'skip', 'backup_disabled', { alert: false })
  const createdAt = iso(value?.createdAt)
  const valid = value?.valid === true
  const full = value?.scope === 'full'
  const observed = {
    createdAt,
    valid,
    full,
    ageHours: createdAt ? round(Math.max(0, (now - Date.parse(createdAt)) / HOUR)) : null,
    files: Number.isFinite(value?.files) ? Math.max(0, Math.floor(value.files)) : null,
  }
  if (!value?.present) return check('backup', 'dependencies', 'fail', 'backup_missing', { ...observed, present: false })
  if (!valid) return check('backup', 'dependencies', 'fail', 'backup_invalid', { ...observed, present: true })
  if (!createdAt) return check('backup', 'dependencies', 'unknown', 'backup_time_unknown', { ...observed, present: true })
  if (observed.ageHours > threshold.backupFailAgeHours)
    return check('backup', 'dependencies', 'fail', 'backup_stale', { ...observed, present: true })
  if (observed.ageHours > threshold.backupWarnAgeHours)
    return check('backup', 'dependencies', 'warn', 'backup_aging', { ...observed, present: true })
  if (!full) return check('backup', 'dependencies', 'warn', 'backup_core_only', { ...observed, present: true })
  return check('backup', 'dependencies', 'pass', 'backup_fresh', { ...observed, present: true })
}

function retentionCheck(value, threshold, now) {
  if (value?.configured === false)
    return check('retention', 'dependencies', 'skip', 'retention_disabled', { alert: false })
  const last = iso(value?.lastRetentionAt)
  if (last === null) return check('retention', 'dependencies', 'unknown', 'retention_unrecorded', { lastRetentionAt: null })
  const ageHours = Math.max(0, (now - Date.parse(last)) / HOUR)
  const observed = { lastRetentionAt: last, ageHours: round(ageHours), removed: Number.isFinite(value?.removed) ? Math.max(0, Math.floor(value.removed)) : null }
  if (ageHours > threshold.retentionFailAgeHours)
    return check('retention', 'dependencies', 'fail', 'retention_overdue', observed)
  if (ageHours > threshold.retentionWarnAgeHours)
    return check('retention', 'dependencies', 'warn', 'retention_aging', observed)
  return check('retention', 'dependencies', 'pass', 'retention_fresh', observed)
}

function previewCheck(value, threshold) {
  if (value?.configured === false)
    return check('preview-health', 'dependencies', 'skip', 'preview_disabled', { alert: false })
  const cached = Number(value?.cached)
  const failed = Number(value?.failed)
  const total = cached + failed
  if (!Number.isFinite(cached) || !Number.isFinite(failed) || cached < 0 || failed < 0 || total === 0)
    return check('preview-health', 'dependencies', 'unknown', 'preview_unknown', { cached: null, failed: null, total: null, rate: null })
  const rate = failed / total
  const observed = {
    cached,
    failed,
    total,
    rate: round(rate, 4),
    reasons: Object.fromEntries(reasons.map(key => [key, Math.max(0, Math.floor(Number(value.reasons?.[key] || 0)))])),
    sampleSufficient: total >= threshold.previewMinSample,
  }
  if (total < threshold.previewMinSample)
    return check('preview-health', 'dependencies', 'unknown', 'preview_sample_small', observed)
  if (total >= threshold.previewMinSample) {
    if (rate >= threshold.previewFailRate)
      return check('preview-health', 'dependencies', 'fail', 'preview_fail_rate_fail', observed)
    if (rate >= threshold.previewWarnRate)
      return check('preview-health', 'dependencies', 'warn', 'preview_fail_rate_warn', observed)
  }
  return check('preview-health', 'dependencies', 'pass', 'preview_ok', observed)
}

async function latestBackup(root, now, signal) {
  if (!root) return { present: false, configured: false }
  let entries
  try {
    entries = await readdir(resolve(root), { withFileTypes: true })
  } catch {
    return { present: false, configured: true }
  }
  const candidates = []
  const ordered = entries.filter(entry => entry.isDirectory() && !entry.isSymbolicLink())
    .sort((a, b) => b.name.localeCompare(a.name)).slice(0, 2_000)
  for (const entry of ordered) {
    if (signal?.aborted) throw new ProbeAborted()
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const dir = join(resolve(root), entry.name)
    const fullMarker = await lstat(join(dir, 'backup-manifest.json')).catch(() => null)
    const pairMarker = fullMarker ? null : await lstat(join(dir, 'manifest.json')).catch(() => null)
    if (!fullMarker && !pairMarker) continue
    const full = fullMarker ? await jsonFile(join(dir, 'backup-manifest.json'), 128 * 1024) : null
    const pair = !fullMarker ? await jsonFile(join(dir, 'manifest.json'), 8 * 1024) : null
    const manifest = full || pair
    let createdAt = iso(manifest?.created)
    if (!createdAt) {
      const info = await stat(dir).catch(() => null)
      createdAt = info ? new Date(info.mtimeMs).toISOString() : null
    }
    const fullShape = manifest?.format === 'swan-full-v1'
      && /^[0-9a-f]{64}$/.test(manifest.pairedManifestSha256 || '')
      && ['swan.db', 'ops.db', 'library.db', 'motion.db'].every(name => manifest.files?.[name] && typeof manifest.files[name] === 'object')
      && ['swan.db', 'ops.db'].every(name => manifest.files[name].present === true && typeof manifest.files[name].sha256 === 'string')
    const pairShape = manifest?.format === 'swan-pair-v1'
      && ['accounts.snapshot', 'operations.snapshot'].every(name => typeof manifest.sha256?.[name] === 'string')
    candidates.push({
      createdAt,
      scope: fullShape ? 'full' : 'core',
      files: manifest?.files && typeof manifest.files === 'object' ? Object.keys(manifest.files).length : manifest?.sha256 && typeof manifest.sha256 === 'object' ? Object.keys(manifest.sha256).length : 0,
      valid: !!createdAt && (fullShape || pairShape)
        && typeof manifest?.batch === 'string' && /^[0-9a-f-]{36}$/.test(manifest.batch),
    })
  }
  if (!candidates.length) return { present: false, configured: true }
  candidates.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return { present: true, configured: true, ...candidates[0] }
}

async function previewInventory(dir, signal) {
  if (!dir) return { configured: false }
  let entries
  try {
    entries = await readdir(resolve(dir), { withFileTypes: true })
  } catch {
    return { configured: true, cached: 0, failed: 0, reasons: {} }
  }
  let cached = 0
  let failed = 0
  const counts = Object.fromEntries(reasons.map(key => [key, 0]))
  for (const entry of entries) {
    if (signal?.aborted) throw new ProbeAborted()
    if (entry.isFile() && /^(?!\.).+\.(webp|jpe?g|png)$/i.test(entry.name)) cached++
  }
  const status = await jsonFile(join(resolve(dir), 'status.json'), 8 * 1024 * 1024)
  if (status && typeof status === 'object' && !Array.isArray(status)) {
    for (const value of Object.values(status)) {
      if (!Array.isArray(value)) continue
      failed++
      const reason = reasons.includes(value[1]) ? value[1] : 'other'
      counts[reason]++
    }
  }
  return { configured: true, cached, failed, reasons: counts, hasStatus: !!status }
}

export function createHealthCenter({
  dataDir,
  databaseFiles,
  backupRoot,
  previewDir,
  stateFile,
  upstream,
  ready,
  probes = {},
  thresholds: inputThresholds = {},
  alertRoutes = [],
  now = Date.now,
} = {}) {
  const limits = thresholds(inputThresholds)
  const started = now()
  const clock = () => {
    const value = now()
    return Number.isFinite(value) ? value : Date.now()
  }
  const rawFiles = databaseFiles || ['swan.db', 'ops.db', 'library.db', 'motion.db']
  const files = rawFiles.map(item => {
    if (typeof item === 'string') {
      return {
        name: item,
        path: dataDir ? join(resolve(dataDir), item) : null,
        core: ['swan.db', 'ops.db'].includes(item),
      }
    }
    const path = item?.path ? resolve(item.path) : dataDir && item?.name ? join(resolve(dataDir), item.name) : null
    return {
      name: typeof item?.name === 'string' && item.name ? item.name : 'database',
      path,
      core: item?.core === true || item?.role === 'core' || ['swan.db', 'ops.db'].includes(item?.name),
    }
  })
  const coreExpected = Math.max(1, files.filter(file => file.core).length)
  const importedExpected = files.filter(file => !file.core).length

  function liveness() {
    const time = clock()
    return {
      layer: 'liveness',
      status: 'pass',
      code: 'process_live',
      checkedAt: new Date(time).toISOString(),
      uptimeMs: Math.max(0, time - started),
    }
  }

  async function runProbe(id, layer, fn, signal, mapper) {
    try {
      const value = await bounded(fn, limits.probeTimeoutMs, signal)
      return mapper(value)
    } catch (error) {
      if (error instanceof ProbeTimeout)
        return check(id, layer, 'fail', 'probe_timeout', { timedOut: true })
      if (error instanceof ProbeAborted)
        return check(id, layer, 'unknown', 'probe_aborted', { aborted: true })
      return check(id, layer, 'fail', 'probe_error', {})
    }
  }

  async function readinessChecks(signal) {
    const list = []
    if (typeof probes.ready === 'function' || typeof ready === 'function') {
      const callback = probes.ready || ready
      list.push(await runProbe('app-ready', 'readiness', callback, signal, value => {
        const ok = typeof value === 'boolean' ? value : value?.ok === true || value?.ready === true
        return check('app-ready', 'readiness', ok ? 'pass' : 'fail', ok ? 'app_ready' : 'app_not_ready', {})
      }))
    } else if (typeof probes.ready === 'object') {
      list.push(check('app-ready', 'readiness', 'skip', 'readiness_not_wired', { alert: false }))
    } else {
      list.push(check('app-ready', 'readiness', 'skip', 'readiness_not_wired', { alert: false }))
    }
    const writable = probes.sqliteWritable
      ? await runProbe('sqlite-writable', 'readiness', probes.sqliteWritable, signal, value => {
        const ok = value === true || value?.ok === true
        return check('sqlite-writable', 'readiness', ok ? 'pass' : 'fail', ok ? 'sqlite_writable' : 'sqlite_unwritable', { mode: value?.mode === 'memory' ? 'memory' : 'directory' })
      })
      : await runProbe('sqlite-writable', 'readiness', controller => probeSqlite(dataDir, controller), signal, value =>
        check('sqlite-writable', 'readiness', value.ok ? 'pass' : 'fail', value.ok ? 'sqlite_writable' : value.code || 'sqlite_unwritable', { mode: value.mode || null }))
    list.push(writable)
    return list
  }

  async function databaseFileCheck(signal) {
    if (!dataDir && !probes.dataFiles)
      return check('data-files', 'dependencies', 'skip', 'data_not_configured', { alert: false })
    return runProbe('data-files', 'dependencies', async () => {
      if (typeof probes.dataFiles === 'function') return probes.dataFiles(files.map(item => item.path))
      const result = { core: [], imported: [], missingCore: 0, invalidImported: 0 }
      for (const file of files) {
        let present = false
        let size = 0
        try {
          const info = await stat(file.path)
          present = info.isFile()
          size = info.size
        } catch {}
        if (file.core) {
          result.core.push(present && size > 0)
        } else {
          result.imported.push(present)
          if (present && size <= 0) result.invalidImported++
        }
      }
      result.missingCore = Math.max(0, coreExpected - result.core.filter(Boolean).length)
      return result
    }, signal, value => {
      const core = Array.isArray(value?.core) ? value.core.filter(Boolean).length : 0
      const imported = Array.isArray(value?.imported) ? value.imported.filter(Boolean).length : 0
      const missingCore = Number.isFinite(value?.missingCore) ? value.missingCore : Math.max(0, coreExpected - core)
      const invalidImported = Number.isFinite(value?.invalidImported) ? value.invalidImported : 0
      const observed = { corePresent: core, coreExpected, importedPresent: imported, importedExpected, importedInvalid: invalidImported }
      return missingCore > 0
        ? check('data-files', 'dependencies', 'fail', 'core_database_missing', observed)
        : invalidImported > 0
          ? check('data-files', 'dependencies', 'fail', 'imported_database_empty', observed)
          : check('data-files', 'dependencies', 'pass', imported < importedExpected ? 'data_files_optional_absent' : 'data_files_present', observed)
    })
  }

  async function storageChecks(signal) {
    const list = []
    if (typeof probes.storage === 'function') {
      list.push(await runProbe('disk-space', 'dependencies', probes.storage, signal, value => {
        const free = Number(value?.freeBytes)
        const total = Number(value?.totalBytes)
        const observed = {
          freeBytes: Number.isFinite(free) && free >= 0 ? Math.floor(free) : null,
          totalBytes: Number.isFinite(total) && total >= 0 ? Math.floor(total) : null,
        }
        if (observed.freeBytes === null || observed.totalBytes === null)
          return check('disk-space', 'dependencies', 'unknown', 'disk_unknown', observed)
        if (observed.freeBytes < limits.diskFailFreeBytes)
          return check('disk-space', 'dependencies', 'fail', 'disk_critical', observed)
        if (observed.freeBytes < limits.diskWarnFreeBytes)
          return check('disk-space', 'dependencies', 'warn', 'disk_low', observed)
        return check('disk-space', 'dependencies', 'pass', 'disk_ok', observed)
      }))
    } else if (dataDir) {
      list.push(await runProbe('disk-space', 'dependencies', async () => {
        const value = await statfs(resolve(dataDir))
        return { freeBytes: value.bavail * value.bsize, totalBytes: value.blocks * value.bsize }
      }, signal, value => {
        const observed = { freeBytes: Math.max(0, Math.floor(value.freeBytes)), totalBytes: Math.max(0, Math.floor(value.totalBytes)) }
        if (observed.freeBytes < limits.diskFailFreeBytes)
          return check('disk-space', 'dependencies', 'fail', 'disk_critical', observed)
        if (observed.freeBytes < limits.diskWarnFreeBytes)
          return check('disk-space', 'dependencies', 'warn', 'disk_low', observed)
        return check('disk-space', 'dependencies', 'pass', 'disk_ok', observed)
      }))
    } else {
      list.push(check('disk-space', 'dependencies', 'skip', 'disk_not_configured', { alert: false }))
    }

    if (typeof probes.inventory === 'function') {
      list.push(await runProbe('directory-size', 'dependencies', probes.inventory, signal, value => directoryCheck(value)))
    } else if (dataDir) {
      list.push(await runProbe('directory-size', 'dependencies', controller =>
        walkInventory(dataDir, limits.inventoryMaxFiles, limits.inventoryMaxDepth, limits.probeTimeoutMs, controller), signal, value => directoryCheck(value)))
    } else {
      list.push(check('directory-size', 'dependencies', 'skip', 'inventory_not_configured', { alert: false }))
    }
    return list
  }

  function directoryCheck(value) {
    const bytes = Number(value?.bytes)
    const fileCount = Number(value?.files)
    if (!Number.isFinite(bytes) || bytes < 0 || !Number.isFinite(fileCount) || fileCount < 0)
      return check('directory-size', 'dependencies', 'unknown', 'inventory_unknown', { bytes: null, files: null })
    const observed = {
      bytes: Math.floor(bytes),
      files: Math.floor(fileCount),
      directories: Number.isFinite(value?.directories) ? Math.floor(value.directories) : null,
      truncated: !!value?.truncated,
      skipped: Number.isFinite(value?.skipped) ? Math.floor(value.skipped) : null,
    }
    if (observed.bytes >= limits.directoryFailBytes || observed.files >= limits.inventoryFailFiles)
      return check('directory-size', 'dependencies', 'fail', 'directory_capacity_fail', observed)
    if (observed.bytes >= limits.directoryWarnBytes || observed.files >= limits.inventoryWarnFiles || observed.truncated)
      return check('directory-size', 'dependencies', 'warn', observed.truncated ? 'inventory_truncated' : 'directory_capacity_warn', observed)
    return check('directory-size', 'dependencies', 'pass', 'directory_capacity_ok', observed)
  }

  async function dependencyChecks(signal) {
    const list = []
    list.push(await databaseFileCheck(signal))
    list.push(...await storageChecks(signal))

    if (typeof probes.backup === 'function' || backupRoot) {
      list.push(await runProbe('backup', 'dependencies', async controller => {
        if (typeof probes.backup === 'function') return probes.backup({ signal: controller })
        return latestBackup(backupRoot, clock(), controller)
      }, signal, value => backupCheck(value, limits, clock())))
    } else list.push(check('backup', 'dependencies', 'skip', 'backup_not_configured', { alert: false }))

    if (typeof probes.retention === 'function' || stateFile) {
      list.push(await runProbe('retention', 'dependencies', async () => {
        if (typeof probes.retention === 'function') return probes.retention()
        const record = await jsonFile(resolve(stateFile), 64 * 1024)
        if (!record || record.format !== 'swan-maintenance-v1') return { lastRetentionAt: null }
        return record
      }, signal, value => retentionCheck(value, limits, clock())))
    } else list.push(check('retention', 'dependencies', 'skip', 'retention_not_configured', { alert: false }))

    if (typeof probes.upstream === 'function' || upstream) {
      list.push(await runProbe('upstream', 'dependencies', async () => {
        const source = probes.upstream || upstream
        return typeof source === 'function' ? source() : source
      }, signal, value => upstreamCheck(value, limits, clock())))
    } else list.push(check('upstream', 'dependencies', 'skip', 'upstream_not_configured', { alert: false }))

    if (typeof probes.preview === 'function' || previewDir) {
      list.push(await runProbe('preview-health', 'dependencies', async controller => {
        if (typeof probes.preview === 'function') return probes.preview()
        return previewInventory(previewDir, controller)
      }, signal, value => previewCheck(value, limits)))
    } else list.push(check('preview-health', 'dependencies', 'skip', 'preview_not_configured', { alert: false }))
    return list
  }

  async function report({ signal } = {}) {
    const startedAt = performance.now()
    const time = clock()
    const live = liveness()
    const readiness = await readinessChecks(signal)
    const dependencies = await dependencyChecks(signal)
    const checks = [...readiness, ...dependencies]
    const counts = { pass: 0, warn: 0, fail: 0, unknown: 0, skip: 0 }
    for (const item of checks) counts[item.status]++
    const readyStatus = combine(readiness)
    const dependencyStatus = combine(dependencies)
    let status = 'pass'
    if (readyStatus === 'fail' || dependencyStatus === 'fail') status = 'fail'
    else if (readyStatus === 'warn' || dependencyStatus === 'warn') status = 'warn'
    const alerts = checks
      .filter(item => item.status === 'fail' || item.status === 'warn' || item.status === 'unknown')
      .filter(item => item.alert !== false)
      .map(item => ({
        id: item.id,
        severity: item.status === 'fail' ? 'error' : 'warning',
        code: item.code,
        delivery: 'not-configured',
        createdAt: new Date(time).toISOString(),
      }))
    return {
      schema: 'swan-health-v1',
      checkedAt: new Date(time).toISOString(),
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
      status,
      liveness: live,
      readiness: { status: readyStatus, checks: readiness },
      dependencies: { status: dependencyStatus, checks: dependencies },
      summary: counts,
      alerts,
      alertRoutes: alertRoutes.map(route => {
        const type = typeof route === 'string' ? route : route?.type
        return ['log', 'webhook', 'email', 'none'].includes(type) ? type : 'configured'
      }),
      thresholds: limits,
    }
  }

  return { liveness, report }
}

export function healthHttpStatus(report, { failOnWarn = false } = {}) {
  if (!report || report.liveness?.status !== 'pass') return 503
  if (report.readiness?.status === 'fail' || report.status === 'fail') return 503
  if (failOnWarn && report.status !== 'pass') return 503
  return 200
}

export function verifyManifestShape(manifest) {
  return !!manifest && formats.has(manifest.format) && typeof manifest.batch === 'string'
    && /^[0-9a-f-]{36}$/.test(manifest.batch) && iso(manifest.created) !== null
}

export async function fileDigest(path) {
  return digest(path)
}

export async function boundedInventory(root, options = {}) {
  const limit = thresholds(options)
  return walkInventory(root, limit.inventoryMaxFiles, limit.inventoryMaxDepth, limit.probeTimeoutMs)
}

async function cli(args) {
  const option = (flag) => {
    const index = args.indexOf(flag)
    return index >= 0 ? args[index + 1] : undefined
  }
  const dataDir = option('--data')
  const backupRoot = option('--backup-root')
  const previewDir = option('--preview-dir')
  const stateFile = option('--state-file')
  const timeout = option('--timeout-ms')
  const upstreamFile = option('--upstream-file')
  const failOnWarn = args.includes('--fail-on-warn')
  if (!dataDir) throw new Error('missing-data-dir')
  const upstreamStatus = upstreamFile ? await jsonFile(resolve(upstreamFile), 16 * 1024) : undefined
  const center = createHealthCenter({
    dataDir,
    backupRoot,
    previewDir,
    stateFile,
    upstream: upstreamStatus,
    thresholds: timeout ? { probeTimeoutMs: Number(timeout) } : {},
    ready: async () => {
      for (const name of ['swan.db', 'ops.db']) {
        const db = new DatabaseSync(join(resolve(dataDir), name), { readOnly: true })
        try {
          db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
          db.prepare('SELECT 1').get()
        } finally { db.close() }
      }
      return true
    },
  })
  const result = await center.report()
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  if (result.status === 'fail' || (failOnWarn && result.status !== 'pass')) process.exitCode = 1
}

if (import.meta.main) {
  cli(process.argv.slice(2)).catch(() => {
    process.stdout.write(JSON.stringify({ schema: 'swan-health-v1', status: 'fail', code: 'health_command_failed' }) + '\n')
    process.exitCode = 1
  })
}

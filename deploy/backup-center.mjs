#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, readFile, readdir, rename, rmdir, stat, statfs, unlink } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pairedBackup } from '../prototype/src/paired-backup.mjs'
import {
  BackupSigningError, generateBackupKey, loadBackupKey,
  signManifest, verifyManifestSignature,
} from '../prototype/src/backup-signing.mjs'

const FORMAT = 'swan-full-v1'
const PAIR_FORMAT = 'swan-pair-v1'
const MANIFEST = 'backup-manifest.json'
const STATE_FORMAT = 'swan-maintenance-v1'
const CORE_REQUIRED = ['swan.db', 'ops.db']
const IMPORTED = ['library.db', 'motion.db']
const ALL_DATABASES = [...CORE_REQUIRED, ...IMPORTED]
const ROLE = {
  'swan.db': 'accounts',
  'ops.db': 'operations',
  'library.db': 'library',
  'motion.db': 'motion',
}
const CONFIG_FILES = [
  ['compose.yaml', 'compose.yaml'],
  ['deploy/Caddyfile', 'Caddyfile'],
  ['liquid-glass/upstream.json', 'upstream.json'],
]

export class BackupCenterError extends Error {
  constructor(code, detail = '') {
    super(detail || code)
    this.name = 'BackupCenterError'
    this.code = code
  }
}

function fail(code) {
  throw new BackupCenterError(code)
}

const SIGNING_ERROR_CODES = new Set([
  'backup_key_file_required', 'backup_key_file_unavailable', 'backup_key_file_invalid',
  'backup_key_permissions', 'backup_key_invalid', 'backup_key_exists',
  'backup_key_parent_missing', 'backup_signature_key_required',
  'backup_signature_required', 'backup_signature_invalid', 'backup_key_mismatch',
])

function resolveSigning(options = {}) {
  try {
    const key = Object.hasOwn(options, 'key')
      ? options.key
      : loadBackupKey({ keyFile: options.keyFile, env: process.env })
    const strict = !!options.strict
    if (strict && !key) fail('backup_signature_key_required')
    return { key, strict }
  } catch (error) {
    if (error instanceof BackupSigningError) fail(error.code)
    throw error
  }
}

function asSigningError(error) {
  if (error instanceof BackupSigningError) return error.code
  if (error?.code && SIGNING_ERROR_CODES.has(error.code)) return error.code
  return null
}

function iso(value) {
  if (typeof value !== 'string') return null
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString() === value ? value : null
}

function uuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function contained(root, file) {
  const rel = relative(resolve(root), resolve(file))
  return !!rel && rel !== '..' && !rel.startsWith('..' + sep) && !rel.startsWith(sep)
}

async function exists(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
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

async function syncFile(path, flags = 'r+') {
  const handle = await open(path, flags, 0o600)
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function syncDirectory(path) {
  if (process.platform === 'win32') return
  try {
    const handle = await open(path, 'r')
    try {
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch {
    // Some filesystems do not support directory fsync.
  }
}

async function writeJSON(path, value, mode = 0o600) {
  const handle = await open(path, 'wx', mode)
  try {
    await handle.writeFile(JSON.stringify(value, null, 2) + '\n', 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function readJSON(path, limit = 256 * 1024) {
  const entry = await exists(path)
  if (!entry?.isFile() || entry.isSymbolicLink() || entry.size > limit) fail('manifest_missing')
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    fail('manifest_invalid')
  }
}

function secretLike(source) {
  const marker = '-----' + 'BEGIN '
  return new RegExp(marker + '(?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----').test(source)
    || /(?:^|\n)\s*[A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|MAIL_KEY|HMAC_KEY|SIGNING_KEY)[A-Z0-9_]*\s*[:=]\s*(?!\$\{)[^\s#]+/i.test(source)
    || /(?:api[_-]?key|client[_-]?secret|password|authorization)\s*[:=]\s*["']?(?!\$\{|<|\[)[A-Za-z0-9_./+=-]{20,}/i.test(source)
    || /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i.test(source)
}

function requireFresh(path) {
  return exists(path).then(entry => {
    if (entry) fail('destination_exists')
  })
}

async function stagingSibling(target) {
  const parent = dirname(resolve(target))
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const staging = join(parent, `.${basename(target)}.staging-${randomUUID()}`)
  await mkdir(staging, { mode: 0o700 })
  return staging
}

async function removeOwnedStaging(staging, expectedParent) {
  if (!staging) return
  const path = resolve(staging)
  if (dirname(path) !== resolve(expectedParent) || !basename(path).includes('.staging-')) return
  async function clear(directory) {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {}
    for (const entry of entries || []) {
      const full = join(directory, entry.name)
      if (entry.isDirectory() && !entry.isSymbolicLink()) await clear(full)
      else {
        try { await unlink(full) } catch {}
      }
    }
    try { await rmdir(directory) } catch {}
  }
  await clear(path)
}

function databaseMetadata(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=5000')
    const check = db.prepare('PRAGMA quick_check(1)').get()
    const result = check && Object.values(check)[0]
    if (result !== 'ok') fail('database_integrity')
    const applicationId = db.prepare('PRAGMA application_id').get()?.application_id
    const userVersion = db.prepare('PRAGMA user_version').get()?.user_version
    const schema = db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' ORDER BY type,name").all()
    const tables = schema.filter(row => row.type === 'table').length
    const schemaFingerprint = createHash('sha256').update(JSON.stringify(schema)).digest('hex')
    return { applicationId, userVersion, tables, schemaFingerprint }
  } finally {
    db.close()
  }
}

async function snapshotDatabase(source, target) {
  await requireFresh(target)
  const before = databaseMetadata(source)
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000')
    db.prepare('VACUUM INTO ?').run(resolve(target))
  } finally {
    db.close()
  }
  const after = databaseMetadata(target)
  if (JSON.stringify(before) !== JSON.stringify(after)) fail('database_changed_during_snapshot')
  await chmod(target, 0o600)
  await syncFile(target)
  return { ...after, bytes: (await stat(target)).size }
}

async function restoreDatabase(snapshot, target, expected) {
  await requireFresh(target)
  const source = databaseMetadata(snapshot)
  assertMetadata(source, expected)
  await copyFile(snapshot, target, fsConstants.COPYFILE_EXCL)
  assertMetadata(databaseMetadata(target), expected)
  await chmod(target, 0o600)
  await syncFile(target)
}

function assertMetadata(actual, expected) {
  for (const key of ['applicationId', 'userVersion', 'tables', 'schemaFingerprint']) {
    if (actual[key] !== expected[key]) fail('database_metadata_mismatch')
  }
}

function safeConfig(name) {
  return /^[a-z0-9_.-]+$/i.test(name) && !/(^|\.)(?:env|key|pem|crt|cer|p12|pfx)$/i.test(name)
}

async function snapshotConfig(root, staging) {
  if (!root) return []
  let rootInfo
  try {
    rootInfo = await stat(root)
  } catch {
    fail('config_root_unavailable')
  }
  if (!rootInfo.isDirectory()) fail('config_root_unavailable')
  const configDir = join(staging, 'config')
  await mkdir(configDir, { mode: 0o700 })
  const result = []
  for (const [sourceRelative, outputName] of CONFIG_FILES) {
    const source = join(resolve(root), sourceRelative)
    const info = await exists(source)
    if (!info) continue
    if (!info.isFile() || info.isSymbolicLink() || info.size > 512 * 1024) fail('config_file_unsafe')
    if (!contained(root, source) || !safeConfig(outputName)) fail('config_file_unsafe')
    const content = await readFile(source, 'utf8')
    if (secretLike(content)) fail('config_contains_secret')
    const output = join(configDir, outputName)
    await copyFile(source, output, fsConstants.COPYFILE_EXCL)
    await chmod(output, 0o600)
    await syncFile(output)
    result.push({
      name: outputName,
      source: sourceRelative,
      path: 'config/' + outputName,
      sha256: await digest(output),
      bytes: info.size,
    })
  }
  return result
}

async function verifyConfigs(dir, configs) {
  if (!Array.isArray(configs)) fail('manifest_invalid')
  for (const item of configs) {
    if (!item || typeof item.name !== 'string' || !safeConfig(item.name)
      || item.path !== 'config/' + item.name || typeof item.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(item.sha256))
      fail('manifest_invalid')
    const file = join(dir, 'config', item.name)
    if (!contained(dir, file)) fail('manifest_invalid')
    const info = await exists(file)
    if (!info?.isFile() || info.isSymbolicLink()) fail('config_missing')
    if ((await digest(file)) !== item.sha256) fail('config_corrupt')
    if (secretLike(await readFile(file, 'utf8'))) fail('config_contains_secret')
  }
  return configs.map(item => item.name)
}

function validateManifest(manifest) {
  if (!manifest || manifest.format !== FORMAT || manifest.schemaVersion !== 1
    || !uuid(manifest.batch) || !iso(manifest.created) || !manifest.files || typeof manifest.files !== 'object'
    || !Array.isArray(manifest.config) || !/^[0-9a-f]{64}$/.test(manifest.pairedManifestSha256 || ''))
    fail('manifest_invalid')
  const expected = new Set(ALL_DATABASES)
  if (Object.keys(manifest.files).some(name => !expected.has(name))) fail('manifest_invalid')
  for (const name of CORE_REQUIRED) {
    const entry = manifest.files[name]
    if (!entry?.present || entry.role !== ROLE[name] || entry.format !== PAIR_FORMAT
      || typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256))
      fail('manifest_invalid')
  }
  for (const name of IMPORTED) {
    const entry = manifest.files[name]
    if (!entry || entry.role !== ROLE[name]) fail('manifest_invalid')
    if (entry.present && (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256)
      || !Number.isFinite(entry.metadata?.applicationId) || !Number.isFinite(entry.metadata?.userVersion)
      || !Number.isFinite(entry.metadata?.tables) || !/^[0-9a-f]{64}$/.test(entry.metadata?.schemaFingerprint || '')))
      fail('manifest_invalid')
    if (!entry.present && entry.path !== null) fail('manifest_invalid')
  }
  return manifest
}

async function verifyBackup(dir, options = {}) {
  const policy = resolveSigning(options)
  const root = resolve(dir)
  const rootInfo = await exists(root)
  if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink()) fail('backup_missing')
  const manifest = validateManifest(await readJSON(join(root, MANIFEST)))
  let verification
  try {
    verification = verifyManifestSignature(manifest, policy)
  } catch (error) {
    const code = asSigningError(error)
    if (code) fail(code)
    fail('manifest_invalid')
  }
  const coreDir = join(root, 'core')
  let core
  try {
    core = pairedBackup(['verify', coreDir], policy)
  } catch (error) {
    const code = asSigningError(error)
    if (code) fail(code)
    fail('paired_backup_invalid')
  }
  if (core.batch !== manifest.batch || core.created !== manifest.created || core.format !== PAIR_FORMAT)
    fail('paired_backup_mismatch')
  if (await digest(join(coreDir, 'manifest.json')) !== manifest.pairedManifestSha256)
    fail('paired_backup_mismatch')
  const pairFiles = {
    'swan.db': 'core/accounts.snapshot',
    'ops.db': 'core/operations.snapshot',
  }
  for (const [name, rel] of Object.entries(pairFiles)) {
    const entry = manifest.files[name]
    if (entry.path !== rel || core.sha256?.[basename(rel)] !== entry.sha256) fail('paired_backup_mismatch')
    const info = await exists(join(root, rel))
    if (!info?.isFile() || info.isSymbolicLink() || await digest(join(root, rel)) !== entry.sha256)
      fail('backup_corrupt')
  }
  const present = []
  for (const name of CORE_REQUIRED) present.push(name)
  for (const name of IMPORTED) {
    const entry = manifest.files[name]
    if (!entry.present) {
      if (entry.path !== null) fail('manifest_invalid')
      continue
    }
    const expectedPath = 'data/' + name
    if (entry.path !== expectedPath || !/^[0-9a-f]{64}$/.test(entry.sha256)) fail('manifest_invalid')
    const file = join(root, entry.path)
    if (!contained(root, file)) fail('manifest_invalid')
    const info = await exists(file)
    if (!info?.isFile() || info.isSymbolicLink() || info.size !== entry.bytes) fail('backup_corrupt')
    if (await digest(file) !== entry.sha256) fail('backup_corrupt')
    assertMetadata(databaseMetadata(file), entry.metadata)
    present.push(name)
  }
  const configs = await verifyConfigs(root, manifest.config)
  return {
    valid: true,
    format: manifest.format,
    batch: manifest.batch,
    created: manifest.created,
    appVersion: typeof manifest.appVersion === 'string' ? manifest.appVersion : null,
    databases: present,
    configs,
    signature: verification,
    compatibilityOnly: verification.mode === 'compatibility_only',
    warning: verification.warning,
  }
}

async function plan({ dataDir, configRoot, backupRoot, destination }) {
  if (!dataDir) fail('data_dir_required')
  const root = resolve(dataDir)
  const rootInfo = await exists(root)
  if (!rootInfo?.isDirectory()) fail('data_dir_unavailable')
  const databases = []
  for (const name of ALL_DATABASES) {
    const file = join(root, name)
    const info = await exists(file)
    const required = CORE_REQUIRED.includes(name)
    if (info && (!info.isFile() || info.isSymbolicLink())) fail('database_file_invalid')
    databases.push({ name, role: ROLE[name], required, present: !!info, bytes: info?.size || 0 })
  }
  if (databases.some(item => item.required && !item.present)) fail('core_database_missing')
  let freeBytes = null
  try {
    const volume = await statfs(root)
    freeBytes = volume.bavail * volume.bsize
  } catch {}
  const configs = []
  if (configRoot) {
    for (const [source, name] of CONFIG_FILES) {
      const info = await exists(join(resolve(configRoot), source))
      configs.push({ name, source, present: !!info })
    }
  }
  const destinationOccupied = destination ? !!(await exists(resolve(destination))) : null
  const backupRootExists = backupRoot ? !!(await exists(resolve(backupRoot))) : null
  return {
    schema: 'swan-backup-plan-v1',
    ok: true,
    action: 'plan',
    filesystem: { freeBytes, sufficientForCopy: freeBytes === null ? null : freeBytes > databases.reduce((sum, item) => sum + item.bytes, 0) * 2 + 64 * 1024 * 1024 },
    databases,
    configs,
    destinationOccupied,
    backupRootExists,
    secretPolicy: 'configuration secrets, SMTP keys and certificates are excluded from this archive',
  }
}

async function backup({ dataDir, configRoot, destination, keyFile, strict = false }) {
  if (!dataDir || !destination) fail('arguments_required')
  const policy = resolveSigning({ keyFile, strict })
  const sourceRoot = resolve(dataDir)
  const sourceInfo = await exists(sourceRoot)
  if (!sourceInfo?.isDirectory()) fail('data_dir_unavailable')
  const target = resolve(destination)
  if (target === sourceRoot || contained(sourceRoot, target)) fail('destination_unsafe')
  await requireFresh(target)
  const staging = await stagingSibling(target)
  try {
    let pair
    try {
      pair = pairedBackup(['backup', join(sourceRoot, 'swan.db'), join(sourceRoot, 'ops.db'), join(staging, 'core')], policy)
    } catch (error) {
      const code = asSigningError(error)
      if (code) fail(code)
      fail('paired_backup_failed')
    }
    const files = {
      'swan.db': {
        role: ROLE['swan.db'],
        present: true,
        format: PAIR_FORMAT,
        path: 'core/accounts.snapshot',
        sha256: (await digest(join(staging, 'core/accounts.snapshot'))),
        bytes: (await stat(join(staging, 'core/accounts.snapshot'))).size,
      },
      'ops.db': {
        role: ROLE['ops.db'],
        present: true,
        format: PAIR_FORMAT,
        path: 'core/operations.snapshot',
        sha256: (await digest(join(staging, 'core/operations.snapshot'))),
        bytes: (await stat(join(staging, 'core/operations.snapshot'))).size,
      },
    }
    await mkdir(join(staging, 'data'), { mode: 0o700 })
    for (const name of IMPORTED) {
      const source = join(sourceRoot, name)
      const info = await exists(source)
      if (!info) {
        files[name] = { role: ROLE[name], present: false, path: null, sha256: null, bytes: 0, metadata: null }
        continue
      }
      if (!info.isFile() || info.isSymbolicLink()) fail('database_file_invalid')
      const targetFile = join(staging, 'data', name)
      let metadata
      try {
        metadata = await snapshotDatabase(source, targetFile)
      } catch (error) {
        if (error instanceof BackupCenterError) throw error
        fail('database_snapshot_failed')
      }
      files[name] = {
        role: ROLE[name],
        present: true,
        path: 'data/' + name,
        sha256: await digest(targetFile),
        bytes: metadata.bytes,
        metadata: {
          applicationId: metadata.applicationId,
          userVersion: metadata.userVersion,
          tables: metadata.tables,
          schemaFingerprint: metadata.schemaFingerprint,
        },
      }
    }
    const configs = await snapshotConfig(configRoot, staging)
    let appVersion = null
    if (configRoot) {
      try {
        const packageFile = await readJSON(join(resolve(configRoot), 'prototype/package.json'), 64 * 1024)
        if (typeof packageFile.version === 'string' && /^[0-9A-Za-z.+_-]{1,48}$/.test(packageFile.version)) appVersion = packageFile.version
      } catch {}
    }
    const unsignedManifest = {
      schemaVersion: 1,
      format: FORMAT,
      batch: pair.batch,
      created: pair.created,
      appVersion,
      files,
      config: configs,
      pairedManifestSha256: await digest(join(staging, 'core/manifest.json')),
    }
    const manifest = policy.key ? signManifest(unsignedManifest, policy.key) : unsignedManifest
    validateManifest(manifest)
    try {
      verifyManifestSignature(manifest, policy)
    } catch (error) {
      const code = asSigningError(error)
      if (code) fail(code)
      fail('manifest_invalid')
    }
    await writeJSON(join(staging, MANIFEST), manifest)
    await syncDirectory(join(staging, 'core'))
    await syncDirectory(join(staging, 'data'))
    await syncDirectory(staging)
    await requireFresh(target)
    await rename(staging, target)
    await syncDirectory(dirname(target))
    const verified = await verifyBackup(target, policy)
    return { schema: 'swan-backup-result-v1', ok: true, action: 'backup', ...verified }
  } catch (error) {
    await removeOwnedStaging(staging, dirname(target))
    throw error
  }
}

async function restore({ backupDir, target, keyFile, strict = false }) {
  if (!backupDir || !target) fail('arguments_required')
  const policy = resolveSigning({ keyFile, strict })
  const source = resolve(backupDir)
  const destination = resolve(target)
  const verified = await verifyBackup(source, policy)
  if (destination === source || contained(source, destination)) fail('destination_unsafe')
  await requireFresh(destination)
  const staging = await stagingSibling(destination)
  try {
    const dataDir = join(staging, 'data')
    let restoredPair
    try {
      restoredPair = pairedBackup(['restore', join(source, 'core'), dataDir], policy)
    } catch (error) {
      const code = asSigningError(error)
      if (code) fail(code)
      fail('paired_restore_failed')
    }
    const manifest = validateManifest(await readJSON(join(source, MANIFEST)))
    if (restoredPair.batch !== manifest.batch) fail('paired_restore_failed')
    for (const name of IMPORTED) {
      const entry = manifest.files[name]
      if (!entry.present) continue
      try {
        await restoreDatabase(join(source, entry.path), join(dataDir, name), entry.metadata)
      } catch (error) {
        if (error instanceof BackupCenterError) throw error
        fail('imported_restore_failed')
      }
      if (await digest(join(dataDir, name)) !== entry.sha256) fail('restored_digest_mismatch')
    }
    const configDir = join(staging, 'config')
    await mkdir(configDir, { mode: 0o700 })
    for (const item of manifest.config) {
      const destinationFile = join(configDir, item.name)
      if (!contained(configDir, destinationFile)) fail('manifest_invalid')
      await copyFile(join(source, item.path), destinationFile, fsConstants.COPYFILE_EXCL)
      await syncFile(destinationFile)
      if (await digest(destinationFile) !== item.sha256) fail('restored_digest_mismatch')
    }
    const receipt = {
      schemaVersion: 1,
      format: 'swan-restore-v1',
      batch: manifest.batch,
      created: new Date().toISOString(),
      sourceCreated: manifest.created,
      databases: verified.databases,
      configs: verified.configs,
      signature: verified.signature,
      compatibilityOnly: verified.compatibilityOnly,
      isolated: true,
      activeDataTouched: false,
    }
    await writeJSON(join(staging, 'restore-manifest.json'), receipt)
    await syncDirectory(staging)
    await requireFresh(destination)
    await rename(staging, destination)
    await syncDirectory(dirname(destination))
    return {
      schema: 'swan-restore-result-v1',
      ok: true,
      action: 'restore-drill',
      batch: receipt.batch,
      sourceCreated: receipt.sourceCreated,
      databases: receipt.databases,
      configs: receipt.configs,
      signature: receipt.signature,
      compatibilityOnly: receipt.compatibilityOnly,
      isolated: true,
      activeDataTouched: false,
      rollback: 'The live data paths were not modified. Keep them active or remove only this isolated target.',
    }
  } catch (error) {
    await removeOwnedStaging(staging, dirname(destination))
    throw error
  }
}

async function treeFiles(dir) {
  const list = []
  async function visit(path, prefix = '') {
    const entries = await readdir(path, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isSymbolicLink()) fail('prune_unsafe_tree')
      const rel = prefix ? prefix + '/' + entry.name : entry.name
      const full = join(path, entry.name)
      if (entry.isDirectory()) {
        await visit(full, rel)
        list.push({ rel, full, directory: true })
      } else if (entry.isFile()) list.push({ rel, full, directory: false })
      else fail('prune_unsafe_tree')
    }
  }
  await visit(dir)
  return list
}

async function deleteVerifiedBackup(root, dir, policy) {
  if (dirname(resolve(dir)) !== root || !contained(root, dir)) fail('prune_unsafe_tree')
  const info = await lstat(dir)
  if (!info.isDirectory() || info.isSymbolicLink()) fail('prune_unsafe_tree')
  await verifyBackup(dir, policy)
  const entries = await treeFiles(dir)
  const allowed = new Set([
    MANIFEST,
    'core',
    'core/manifest.json',
    'core/accounts.snapshot',
    'core/operations.snapshot',
    'data',
    'data/library.db',
    'data/motion.db',
    'config',
    'config/compose.yaml',
    'config/Caddyfile',
    'config/upstream.json',
  ])
  for (const entry of entries) {
    if (!allowed.has(entry.rel)) fail('prune_unsafe_tree')
    if (entry.rel === 'config' && !entry.directory) fail('prune_unsafe_tree')
    if (entry.rel.startsWith('config/') && entry.directory) fail('prune_unsafe_tree')
  }
  for (const entry of entries.filter(item => !item.directory && !item.rel.startsWith('config/'))) {
    if (!allowed.has(entry.rel)) fail('prune_unsafe_tree')
  }
  const files = entries.filter(entry => !entry.directory)
  for (const entry of files) await unlink(entry.full)
  const directories = entries.filter(entry => entry.directory).sort((a, b) => b.rel.length - a.rel.length)
  for (const entry of directories) await rmdir(entry.full)
  await rmdir(dir)
}

async function prune({
  root, keep = 7, maxAgeDays = null, apply = false, stateFile = null,
  keyFile, strict = false,
}) {
  if (!root) fail('arguments_required')
  const policy = resolveSigning({ keyFile, strict })
  const retention = Number(keep)
  if (!Number.isInteger(retention) || retention < 1 || retention > 365) fail('retention_invalid')
  if (maxAgeDays !== null && maxAgeDays !== undefined) {
    const days = Number(maxAgeDays)
    if (!Number.isFinite(days) || days < 1 || days > 3650) fail('retention_invalid')
    maxAgeDays = days
  } else maxAgeDays = null
  const rootPath = resolve(root)
  const rootInfo = await exists(rootPath)
  if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink()) fail('backup_root_unavailable')
  const entries = await readdir(rootPath, { withFileTypes: true })
  const candidates = []
  let ignored = 0
  for (const entry of entries) {
    const dir = join(rootPath, entry.name)
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      ignored++
      continue
    }
    try {
      const manifest = validateManifest(await readJSON(join(dir, MANIFEST)))
      const sized = await treeFiles(dir)
      const bytes = await Promise.all(sized.filter(item => !item.directory).map(async item => (await lstat(item.full)).size))
      candidates.push({ dir, created: manifest.created, batch: manifest.batch, bytes: bytes.reduce((sum, n) => sum + n, 0) })
    } catch {
      ignored++
    }
  }
  candidates.sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.batch.localeCompare(a.batch))
  const cutoff = maxAgeDays === null ? null : Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
  const remove = []
  for (let index = 0; index < candidates.length; index++) {
    const item = candidates[index]
    if (index < retention) continue
    if (cutoff === null || Date.parse(item.created) < cutoff) remove.push(item)
  }
  const report = {
    schema: 'swan-prune-result-v1',
    ok: true,
    action: 'prune',
    dryRun: !apply,
    applied: false,
    keep: retention,
    maxAgeDays,
    total: candidates.length,
    retained: candidates.length - remove.length,
    remove: remove.map(item => ({ batch: item.batch, created: item.created, bytes: item.bytes })),
    ignored,
    removed: [],
    skipped: [],
    lastRetentionAt: null,
  }
  if (!apply) return report
  for (const item of remove) {
    try {
      await deleteVerifiedBackup(rootPath, item.dir, policy)
      report.removed.push({ batch: item.batch, created: item.created, bytes: item.bytes })
    } catch (error) {
      const signingCode = asSigningError(error)
      if (signingCode) throw error
      if (error instanceof BackupCenterError && ['backup_missing', 'paired_backup_invalid', 'backup_corrupt', 'paired_backup_mismatch'].includes(error.code)) {
        ignored++
        report.remove = report.remove.filter(entry => entry.batch !== item.batch)
        report.skipped.push({ batch: item.batch, created: item.created, code: error.code })
        continue
      }
      throw error
    }
  }
  report.applied = true
  report.retained = candidates.length - report.removed.length
  if (stateFile) {
    const statePath = resolve(stateFile)
    await mkdir(dirname(statePath), { recursive: true, mode: 0o700 })
    const state = {
      format: STATE_FORMAT,
      lastRetentionAt: new Date().toISOString(),
      removed: report.removed.length,
      kept: report.retained,
    }
    const handle = await open(statePath, 'w', 0o600)
    try {
      await handle.writeFile(JSON.stringify(state, null, 2) + '\n', 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    report.lastRetentionAt = state.lastRetentionAt
  }
  return report
}

function parse(argumentsList) {
  const [action, ...rest] = argumentsList
  const values = {}
  const flags = new Set()
  for (let index = 0; index < rest.length; index++) {
    const token = rest[index]
    if (!token.startsWith('--')) fail('arguments_invalid')
    const key = token.slice(2)
    if (key === 'apply' || key === 'strict') {
      flags.add(key)
      continue
    }
    const value = rest[index + 1]
    if (value === undefined || value.startsWith('--')) fail('arguments_invalid')
    values[key] = value
    index++
  }
  return { action, values, flags }
}

export async function runBackupCenter(argumentsList) {
  const { action, values, flags } = parse(argumentsList)
  if (action === 'plan')
    return plan({ dataDir: values.data, configRoot: values['config-root'], backupRoot: values['backup-root'], destination: values.dest })
  if (action === 'backup')
    return backup({
      dataDir: values.data, configRoot: values['config-root'], destination: values.dest,
      keyFile: values['key-file'], strict: flags.has('strict'),
    })
  if (action === 'verify')
    return {
      schema: 'swan-backup-verify-v1', ok: true, action: 'verify',
      ...(await verifyBackup(values.dir, { keyFile: values['key-file'], strict: flags.has('strict') })),
    }
  if (action === 'restore-drill' || action === 'restore')
    return restore({
      backupDir: values.dir, target: values.target,
      keyFile: values['key-file'], strict: flags.has('strict'),
    })
  if (action === 'prune')
    return prune({
      root: values.root, keep: values.keep ?? 7, maxAgeDays: values['max-age-days'],
      apply: flags.has('apply'), stateFile: values['state-file'],
      keyFile: values['key-file'], strict: flags.has('strict'),
    })
  if (action === 'keygen') {
    try {
      return {
        schema: 'swan-backup-key-v1', ok: true, action: 'keygen',
        ...generateBackupKey({ keyFile: values['key-file'] }),
      }
    } catch (error) {
      if (error instanceof BackupSigningError) fail(error.code)
      throw error
    }
  }
  fail('action_invalid')
}

if (import.meta.main) {
  runBackupCenter(process.argv.slice(2)).then(result => {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  }).catch(error => {
    const code = error instanceof BackupCenterError ? error.code : 'operation_failed'
    process.stdout.write(JSON.stringify({ schema: 'swan-backup-result-v1', ok: false, error: code }) + '\n')
    process.exitCode = 1
  })
}

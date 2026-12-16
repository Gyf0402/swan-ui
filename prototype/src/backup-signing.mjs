// Optional out-of-band authenticity for backup manifests. Storage integrity
// alone (SHA-256) cannot stop someone who can rewrite both a snapshot and its
// manifest. The HMAC key must remain outside every packaged or backup tree.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  chmodSync, closeSync, constants, fsyncSync, lstatSync, mkdirSync,
  openSync, readFileSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'

export const BACKUP_HMAC_ALGORITHM = 'HMAC-SHA256'
export const BACKUP_KEY_ENV = 'SWAN_BACKUP_HMAC_KEY'
export const BACKUP_KEY_FILE_ENV = 'SWAN_BACKUP_HMAC_KEY_FILE'

const SIGNATURE_VERSION = 1
const SIGNED_FORMATS = new Set(['swan-pair-v1', 'swan-full-v1'])
const KEY_MIN_BYTES = 32
const KEY_MAX_BYTES = 4096
const KEY_FILE_MAX_BYTES = 8192
const KEY_ID_PATTERN = /^[0-9a-f]{16}$/
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/
const SIGNATURE_KEYS = ['algorithm', 'keyId', 'value', 'version']

const messages = {
  backup_key_file_required: '必须通过 --key-file 指定全新的备份签名密钥路径。',
  backup_key_file_unavailable: '无法读取备份签名密钥文件，请检查路径与权限。',
  backup_key_file_invalid: '备份签名密钥文件必须是不超过 8 KiB 的普通文件，且不能是符号链接。',
  backup_key_permissions: '备份签名密钥文件权限过宽，请设为 0600 后再使用。',
  backup_key_invalid: '备份签名密钥格式无效，至少需要 32 字节且不能包含内部换行。',
  backup_key_exists: '密钥文件已存在，不会覆盖现有密钥。',
  backup_key_parent_missing: '密钥文件的上级目录不存在，请先创建受保护的离线目录。',
  backup_signature_key_required: '未配置备份签名密钥，严格模式已阻断操作。',
  backup_signature_required: '备份清单缺少独立 HMAC 签名，严格模式已拒绝旧格式备份。',
  backup_signature_invalid: '备份清单 HMAC 签名无效，清单可能被篡改或签名格式错误。',
  backup_key_mismatch: '备份清单的密钥标识与当前密钥不一致，请核对密钥轮换记录。',
  manifest_invalid: '不支持的备份清单。',
  canonical_value_invalid: '备份清单包含无法规范化的数据。',
}

export class BackupSigningError extends Error {
  constructor(code) {
    super(messages[code] || '备份签名校验失败。')
    this.name = 'BackupSigningError'
    this.code = code
  }
}

function fail(code) {
  throw new BackupSigningError(code)
}

function normalizeKeyText(text) {
  if (typeof text !== 'string') fail('backup_key_invalid')
  const normalized = text.trim()
  if (/[\r\n]/.test(normalized)) fail('backup_key_invalid')
  const bytes = Buffer.from(normalized, 'utf8')
  if (bytes.length < KEY_MIN_BYTES || bytes.length > KEY_MAX_BYTES) fail('backup_key_invalid')
  const keyId = createHash('sha256')
    .update('swan-backup-key-id-v1\n', 'utf8')
    .update(bytes)
    .digest('hex')
    .slice(0, 16)
  return { key: bytes, keyId }
}

export function loadBackupKey({ keyFile, env = process.env } = {}) {
  const fromEnvPath = typeof env?.[BACKUP_KEY_FILE_ENV] === 'string'
    ? env[BACKUP_KEY_FILE_ENV]
    : ''
  const filePath = typeof keyFile === 'string' && keyFile.length ? keyFile : fromEnvPath
  if (filePath) {
    let info
    try {
      info = lstatSync(resolve(filePath))
    } catch {
      fail('backup_key_file_unavailable')
    }
    if (!info.isFile() || info.isSymbolicLink() || info.size < 1 || info.size > KEY_FILE_MAX_BYTES)
      fail('backup_key_file_invalid')
    if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) fail('backup_key_permissions')
    let text
    try {
      text = readFileSync(resolve(filePath), 'utf8')
    } catch {
      fail('backup_key_file_unavailable')
    }
    return { ...normalizeKeyText(text), source: 'key_file' }
  }
  const fromEnv = env?.[BACKUP_KEY_ENV]
  if (typeof fromEnv === 'string' && fromEnv.length > 0)
    return { ...normalizeKeyText(fromEnv), source: 'environment' }
  return null
}

export function generateBackupKey({ keyFile, bytes = 32, now = () => new Date() } = {}) {
  if (typeof keyFile !== 'string' || !keyFile.trim()) fail('backup_key_file_required')
  if (!Number.isInteger(bytes) || bytes < 32 || bytes > 64) fail('backup_key_invalid')
  const target = resolve(keyFile)
  const parent = dirname(target)
  let parentInfo
  try {
    parentInfo = statSync(parent)
  } catch {
    fail('backup_key_parent_missing')
  }
  if (!parentInfo.isDirectory()) fail('backup_key_parent_missing')
  if (lstatSync(target, { throwIfNoEntry: false })) fail('backup_key_exists')

  const keyText = randomBytes(bytes).toString('hex') + '\n'
  let created = false
  let fd
  try {
    fd = openSync(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600)
    created = true
    writeFileSync(fd, keyText, { encoding: 'utf8' })
    fsyncSync(fd)
  } catch (error) {
    if (error?.code === 'EEXIST') fail('backup_key_exists')
    if (created) {
      try { unlinkSync(target) } catch {}
    }
    fail('backup_key_file_unavailable')
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch {}
    }
  }
  if (process.platform !== 'win32') chmodSync(target, 0o600)
  const loaded = loadBackupKey({ keyFile: target, env: {} })
  return {
    algorithm: BACKUP_HMAC_ALGORITHM,
    keyId: loaded.keyId,
    keyBytes: bytes,
    fileMode: '0600',
    created: now().toISOString(),
  }
}

function canonicalValue(value) {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('canonical_value_invalid')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalValue).join(',') + ']'
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter(key => value[key] !== undefined).sort()
    return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalValue(value[key])).join(',') + '}'
  }
  fail('canonical_value_invalid')
}

function signingPayload(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) || !SIGNED_FORMATS.has(manifest.format))
    fail('manifest_invalid')
  const unsigned = { ...manifest }
  delete unsigned.signature
  return Buffer.from('swan-backup-manifest-signature-v1\n' + canonicalValue(unsigned), 'utf8')
}

function validSignatureShape(signature) {
  return !!signature && typeof signature === 'object' && !Array.isArray(signature)
    && Object.keys(signature).sort().join(',') === SIGNATURE_KEYS.join(',')
    && signature.algorithm === BACKUP_HMAC_ALGORITHM
    && signature.version === SIGNATURE_VERSION
    && KEY_ID_PATTERN.test(signature.keyId || '')
    && SIGNATURE_PATTERN.test(signature.value || '')
}

export function signManifest(manifest, key) {
  if (!key?.key || !KEY_ID_PATTERN.test(key.keyId || '')) fail('backup_key_invalid')
  if (manifest && Object.hasOwn(manifest, 'signature')) fail('manifest_invalid')
  const payload = signingPayload(manifest)
  const value = createHmac('sha256', key.key).update(payload).digest('hex')
  return {
    ...manifest,
    signature: {
      algorithm: BACKUP_HMAC_ALGORITHM,
      version: SIGNATURE_VERSION,
      keyId: key.keyId,
      value,
    },
  }
}

export function verifyManifestSignature(manifest, { key = null, strict = false } = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) || !SIGNED_FORMATS.has(manifest.format))
    fail('manifest_invalid')
  const signed = Object.hasOwn(manifest, 'signature') && manifest.signature !== undefined
  if (signed && !validSignatureShape(manifest.signature)) fail('backup_signature_invalid')

  if (!key) {
    if (strict) fail('backup_signature_key_required')
    return {
      algorithm: BACKUP_HMAC_ALGORITHM,
      mode: 'compatibility_only',
      authentic: false,
      signed,
      signatureValid: null,
      keyId: signed ? manifest.signature.keyId : null,
      keySource: 'none',
      strict: false,
      warning: 'backup_signature_key_missing',
    }
  }

  if (!signed) {
    if (strict) fail('backup_signature_required')
    return {
      algorithm: BACKUP_HMAC_ALGORITHM,
      mode: 'compatibility_only',
      authentic: false,
      signed: false,
      signatureValid: null,
      keyId: null,
      keySource: key.source || 'configured',
      strict: false,
      warning: 'backup_manifest_unsigned',
    }
  }

  if (manifest.signature.keyId !== key.keyId) fail('backup_key_mismatch')
  const payload = signingPayload(manifest)
  const expected = createHmac('sha256', key.key).update(payload).digest()
  const actual = Buffer.from(manifest.signature.value, 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) fail('backup_signature_invalid')
  return {
    algorithm: BACKUP_HMAC_ALGORITHM,
    mode: 'hmac_sha256',
    authentic: true,
    signed: true,
    signatureValid: true,
    keyId: key.keyId,
    keySource: key.source || 'configured',
    strict: !!strict,
    warning: null,
  }
}

export function signingErrorCode(error) {
  return error instanceof BackupSigningError ? error.code : null
}


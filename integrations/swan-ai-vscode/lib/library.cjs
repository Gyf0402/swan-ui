'use strict'

const {
  LIBRARY_SCHEMA,
  LIBRARY_VERSION,
  LIBRARY_KEY,
  CANONICAL_LIBRARY_SCHEMA,
  CANONICAL_SOURCES,
  CANONICAL_PACKAGE_MANAGERS,
  SOURCE_VALUES,
  TARGETS,
  MAX_LIBRARY_ITEMS,
  MAX_IMPORT_BYTES,
  MAX_NOTE_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS,
} = require('./constants.cjs')
const {
  cleanId,
  normalizePreviewUrl,
  normalizeSafeUrl,
} = require('./api.cjs')
const { cleanLine, cleanText } = require('./prompt.cjs')

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const CONTROL = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/
const BIDI = /[\u202a-\u202e\u2066-\u2069]/g
const MULTI_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const TOKEN_KEY = /^(?:--)?[A-Za-z][A-Za-z0-9_-]{0,47}$/

const CANONICAL_ROOT_KEYS = new Set(['schema', 'items', 'settings'])
const CANONICAL_ITEM_KEYS = new Set([
  'id', 'title', 'source', 'author', 'originalAuthor', 'license', 'changes',
  'url', 'registryPath', 'dependencies', 'project', 'preview', 'path',
  'description', 'files', 'file', 'sourceAvailable', 'entryFile',
  'exportName', 'note', 'tags', 'target', 'pinned', 'addedAt',
])
const SETTINGS_KEYS = new Set(['target', 'packageManager', 'stack', 'styleTokens'])
const CANONICAL_SOURCE_SET = new Set(CANONICAL_SOURCES)
const TARGET_SET = new Set(TARGETS)
const PACKAGE_MANAGER_SET = new Set(CANONICAL_PACKAGE_MANAGERS)
const MAX_LIBRARY_FILES = 256
const MAX_LIBRARY_PATH_LENGTH = 240

class LibraryError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'LibraryError'
    this.code = code
  }
}

function timestamp(now) {
  const date = now instanceof Date ? now : new Date(now || Date.now())
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString()
}

function plain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function emptyLibrary(now) {
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: timestamp(now),
    items: [],
    settings: {},
  }
}

function cleanNote(value, strict = false) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    if (strict) throw new LibraryError('invalid-note', 'A note must be text')
    return ''
  }
  if (strict && value.length > MAX_NOTE_LENGTH) throw new LibraryError('note-too-long', 'A note is too long')
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .trim()
    .slice(0, MAX_NOTE_LENGTH)
}

function cleanTags(value, strict = false) {
  if (value === undefined || value === null) return []
  let raw
  if (typeof value === 'string') {
    raw = value.split(',')
  } else if (Array.isArray(value)) {
    raw = value
  } else {
    if (strict) throw new LibraryError('invalid-tags', 'Tags must be a list or comma-separated text')
    return []
  }
  if (strict && raw.length > MAX_TAGS) throw new LibraryError('too-many-tags', 'Too many tags')
  const tags = []
  const seen = new Set()
  for (const entry of raw.slice(0, MAX_TAGS)) {
    if (typeof entry !== 'string') {
      if (strict) throw new LibraryError('invalid-tag', 'A tag must be text')
      continue
    }
    if (strict && entry.trim().length > MAX_TAG_LENGTH) throw new LibraryError('tag-too-long', 'A tag is too long')
    const tag = cleanLine(entry, MAX_TAG_LENGTH).replace(/^#+/, '')
    const key = tag.toLocaleLowerCase()
    if (!tag || seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

function cleanLibraryFilePath(value, strict = false, field = 'file') {
  if (typeof value !== 'string') {
    if (strict) throw new LibraryError('invalid-file', 'A file name must be text')
    return ''
  }
  if (strict && (value.length > MAX_LIBRARY_PATH_LENGTH || CONTROL.test(value))) {
    throw new LibraryError('invalid-file', 'Invalid ' + field)
  }
  const clean = cleanLine(value, MAX_LIBRARY_PATH_LENGTH)
  if (!clean) return ''
  if (clean.length > MAX_LIBRARY_PATH_LENGTH || clean.includes('\\') || clean.startsWith('/')
      || /[`<>:"|?*\u0000]/.test(clean)) {
    if (strict) throw new LibraryError('invalid-file', 'Invalid ' + field)
    return ''
  }
  const parts = clean.normalize('NFC').split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))) {
    if (strict) throw new LibraryError('invalid-file', 'Invalid ' + field)
    return ''
  }
  return parts.join('/')
}

function cleanEntryFile(value, strict = false) {
  if (value === undefined || value === null || value === '') return ''
  return cleanLibraryFilePath(value, strict, 'entry file')
}

function cleanFileList(value, strict = false) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) {
    if (strict) throw new LibraryError('invalid-files', 'Files must be a list')
    return []
  }
  if (strict && value.length > MAX_LIBRARY_FILES) {
    throw new LibraryError('too-many-files', 'Too many file names')
  }
  const files = []
  const seen = new Set()
  for (const raw of value.slice(0, MAX_LIBRARY_FILES)) {
    if (typeof raw !== 'string') {
      if (strict) throw new LibraryError('invalid-file', 'A file name must be text')
      continue
    }
    const file = cleanLibraryFilePath(raw, strict)
    if (!file || seen.has(file)) continue
    seen.add(file)
    files.push(file)
  }
  return files
}

function safeStoredUrl(value, strict = false, kind = 'reference') {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string') {
    if (strict) throw new LibraryError('invalid-url', 'A URL must be text')
    return ''
  }
  let safe = kind === 'preview' ? normalizePreviewUrl(value) : normalizeSafeUrl(value)
  if (safe && kind !== 'preview') {
    const url = new URL(safe)
    url.search = ''
    url.hash = ''
    safe = url.href
  }
  if (strict && !safe) throw new LibraryError('invalid-url', 'A URL in the backup is invalid')
  return safe || ''
}

function canonicalSingleLine(value, field, max, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new LibraryError('invalid-field', field + ' is required')
    return undefined
  }
  if (typeof value !== 'string' || CONTROL.test(value)) {
    throw new LibraryError('invalid-field', 'Invalid ' + field)
  }
  const clean = value.replace(/\s+/g, ' ').trim()
  if (!clean) {
    if (required) throw new LibraryError('invalid-field', field + ' is required')
    return undefined
  }
  if (clean.length > max) throw new LibraryError('invalid-field', field + ' is too long')
  return clean
}

function canonicalMultiLine(value, field, max) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || MULTI_CONTROL.test(value) || /[\u202a-\u202e\u2066-\u2069]/.test(value)) {
    throw new LibraryError('invalid-field', 'Invalid ' + field)
  }
  const clean = value.replace(/\r\n?/g, '\n').trim()
  if (!clean) return undefined
  if (clean.length > max) throw new LibraryError('invalid-field', field + ' is too long')
  return clean
}

function canonicalFilePath(value, field = 'file path') {
  const clean = canonicalSingleLine(value, field, MAX_LIBRARY_PATH_LENGTH)
  if (!clean) return undefined
  if (clean.includes('\\') || clean.startsWith('/') || /[`<>:"|?*\u0000]/.test(clean)) {
    throw new LibraryError('invalid-file', 'Invalid ' + field)
  }
  const parts = clean.normalize('NFC').split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))) {
    throw new LibraryError('invalid-file', 'Invalid ' + field)
  }
  return parts.join('/')
}

function canonicalTimestamp(value, field, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new LibraryError('invalid-field', field + ' is required')
    return undefined
  }
  if (typeof value !== 'string' || value.length > 40 || CONTROL.test(value)) {
    throw new LibraryError('invalid-field', 'Invalid ' + field)
  }
  const time = Date.parse(value)
  if (!Number.isFinite(time)) throw new LibraryError('invalid-field', 'Invalid ' + field)
  return new Date(time).toISOString()
}

function canonicalUrl(value) {
  const clean = canonicalSingleLine(value, 'url', 600)
  if (!clean) return undefined
  let url
  try {
    url = new URL(clean)
  } catch {
    throw new LibraryError('invalid-url', 'Invalid url')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new LibraryError('invalid-url', 'Invalid url')
  }
  return (url.origin + url.pathname).slice(0, 600)
}

function canonicalPreviewUrl(value) {
  const clean = canonicalSingleLine(value, 'preview', 800)
  if (!clean) return undefined
  let url
  try {
    url = new URL(clean)
  } catch {
    throw new LibraryError('invalid-url', 'Invalid preview')
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
      || url.username || url.password) {
    throw new LibraryError('invalid-url', 'Invalid preview')
  }
  url.hash = ''
  return url.href.slice(0, 800)
}

function canonicalExportName(value) {
  if (value === undefined || value === null || value === '') return undefined
  const clean = canonicalSingleLine(value, 'exportName', 80)
  if (!clean || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(clean)) {
    throw new LibraryError('invalid-field', 'Invalid exportName')
  }
  return clean
}

function canonicalRegistryPath(value) {
  const clean = canonicalSingleLine(value, 'registryPath', 241)
  if (!clean) return undefined
  if (!clean.startsWith('/') || clean.includes('?') || clean.includes('#')
      || clean.includes('\\') || /[<>:"|?*`]/.test(clean)) {
    throw new LibraryError('invalid-field', 'Invalid registryPath')
  }
  const relative = canonicalFilePath(clean.slice(1), 'registryPath')
  return relative ? '/' + relative : undefined
}

function cleanDependencyTree(value, strict = false) {
  if (value === undefined || value === null) return undefined
  let budget = 0
  function node(raw, depth) {
    budget += 1
    if (budget > 420) {
      if (strict) throw new LibraryError('limit', 'dependency metadata is too large')
      throw new Error('dependency budget')
    }
    if (raw === null || typeof raw === 'boolean') return raw
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        if (strict) throw new LibraryError('invalid-field', 'Invalid dependency value')
        throw new Error('dependency number')
      }
      return raw
    }
    if (typeof raw === 'string') {
      if (raw.length > 340 || CONTROL.test(raw)) {
        if (strict) throw new LibraryError('invalid-field', 'Invalid dependency value')
        throw new Error('dependency string')
      }
      return raw
    }
    if (depth > 3 || (!Array.isArray(raw) && !plain(raw))) {
      if (strict) throw new LibraryError('invalid-field', 'Invalid dependency metadata')
      throw new Error('dependency shape')
    }
    if (Array.isArray(raw)) {
      if (raw.length > 300) {
        if (strict) throw new LibraryError('limit', 'Too many dependencies')
        throw new Error('dependency array')
      }
      return raw.map(entry => node(entry, depth + 1))
    }
    const keys = Object.keys(raw)
    if (keys.length > 120) {
      if (strict) throw new LibraryError('limit', 'Too many dependency keys')
      throw new Error('dependency keys')
    }
    const output = {}
    for (const key of keys) {
      if (FORBIDDEN_KEYS.has(key) || !key || key.length > 120 || CONTROL.test(key)) {
        if (strict) throw new LibraryError('invalid-field', 'Invalid dependency key')
        throw new Error('dependency key')
      }
      output[key] = node(raw[key], depth + 1)
    }
    return output
  }
  let cleaned
  try {
    cleaned = node(value, 0)
  } catch (error) {
    if (error instanceof LibraryError || strict) throw error
    return undefined
  }
  if (JSON.stringify(cleaned).length > 32 * 1024) {
    if (strict) throw new LibraryError('limit', 'dependency metadata is too large')
    return undefined
  }
  return cleaned
}

function emptyDependencyValue(value) {
  return value === null || value === undefined
    || (Array.isArray(value) && value.length === 0)
    || (plain(value) && Object.keys(value).length === 0)
}

function cleanStyleValue(value, strict = false) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      if (strict) throw new LibraryError('invalid-settings', 'Invalid style token value')
      return undefined
    }
    return value
  }
  if (typeof value !== 'string') {
    if (strict) throw new LibraryError('invalid-settings', 'Invalid style token value')
    return undefined
  }
  const clean = value.replace(BIDI, '').replace(/\s+/g, ' ').trim()
  if (!clean || clean.length > 180 || /[;{}<>\\"'$`]/.test(clean)
      || /url\s*\(|expression\s*\(|javascript\s*:|@import/i.test(clean)
      || !/^[#(),.%+\-*/_A-Za-z0-9\s]+$/.test(clean)) {
    if (strict) throw new LibraryError('invalid-settings', 'Invalid style token value')
    return undefined
  }
  return clean
}

function cleanSettings(value, strict = false) {
  if (value === undefined || value === null) return {}
  if (!plain(value)) {
    if (strict) throw new LibraryError('invalid-settings', 'Invalid settings')
    return {}
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key) || (strict && !SETTINGS_KEYS.has(key))) {
      if (strict) throw new LibraryError('invalid-settings', 'Unknown or unsafe settings field')
    }
  }
  const output = {}
  if (value.target !== undefined && value.target !== null) {
    if (typeof value.target !== 'string' || !TARGET_SET.has(value.target)) {
      if (strict) throw new LibraryError('invalid-settings', 'Invalid settings target')
    } else {
      output.target = value.target
    }
  }
  if (value.packageManager !== undefined && value.packageManager !== null) {
    if (typeof value.packageManager !== 'string' || !PACKAGE_MANAGER_SET.has(value.packageManager)) {
      if (strict) throw new LibraryError('invalid-settings', 'Invalid package manager')
    } else {
      output.packageManager = value.packageManager
    }
  }
  if (value.stack !== undefined && value.stack !== null) {
    if (!Array.isArray(value.stack)) {
      if (strict) throw new LibraryError('invalid-settings', 'Invalid stack')
    } else {
      if (strict && value.stack.length > 24) throw new LibraryError('invalid-settings', 'Too many stack entries')
      const stack = []
      const seen = new Set()
      for (const raw of value.stack.slice(0, 24)) {
        if (typeof raw !== 'string') {
          if (strict) throw new LibraryError('invalid-settings', 'Invalid stack entry')
          continue
        }
        let entry
        try {
          entry = canonicalSingleLine(raw, 'stack entry', 80, true)
        } catch (error) {
          if (strict) throw error
          continue
        }
        if (entry && !seen.has(entry)) {
          seen.add(entry)
          stack.push(entry)
        }
      }
      if (stack.length) output.stack = stack
    }
  }
  if (value.styleTokens !== undefined && value.styleTokens !== null) {
    if (!plain(value.styleTokens)) {
      if (strict) throw new LibraryError('invalid-settings', 'Invalid styleTokens')
    } else {
      const keys = Object.keys(value.styleTokens)
      if (strict && keys.length > 60) throw new LibraryError('invalid-settings', 'Too many style tokens')
      const tokens = {}
      for (const key of keys.slice(0, 60)) {
        if (FORBIDDEN_KEYS.has(key) || !TOKEN_KEY.test(key)) {
          if (strict) throw new LibraryError('invalid-settings', 'Invalid style token key')
          continue
        }
        const token = cleanStyleValue(value.styleTokens[key], strict)
        if (token !== undefined) tokens[key] = token
      }
      if (Object.keys(tokens).length) output.styleTokens = tokens
    }
  }
  return output
}

function canonicalTags(value) {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > MAX_TAGS) {
    throw new LibraryError('invalid-tags', 'Invalid tags')
  }
  const tags = []
  const seen = new Set()
  for (const raw of value) {
    const tag = canonicalSingleLine(raw, 'tag', MAX_TAG_LENGTH, true)
    if (!seen.has(tag)) {
      seen.add(tag)
      tags.push(tag)
    }
  }
  return tags.length ? tags : undefined
}

function canonicalFiles(value) {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > MAX_LIBRARY_FILES) {
    throw new LibraryError('invalid-files', 'Invalid files')
  }
  const files = []
  for (const raw of value) {
    const file = canonicalFilePath(raw, 'file path')
    if (!file) throw new LibraryError('invalid-file', 'Invalid file path')
    if (!files.includes(file)) files.push(file)
  }
  return files.length ? files : undefined
}

function canonicalTarget(value) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || !TARGET_SET.has(value)) {
    throw new LibraryError('invalid-field', 'Invalid target')
  }
  return value
}

function normalizeLibraryItem(raw, { strict = false, now } = {}) {
  const value = plain(raw) ? raw : null
  if (!value) {
    if (strict) throw new LibraryError('invalid-item', 'Each library item must be an object')
    return null
  }
  let id = ''
  try {
    id = cleanId(value.id)
  } catch {
    id = ''
  }
  if (!id || (strict && value.id !== id)) {
    if (strict) throw new LibraryError('invalid-id', 'An item ID is invalid')
    return null
  }
  const source = SOURCE_VALUES.includes(value.source) ? value.source : 'unknown'
  if (strict && !SOURCE_VALUES.includes(value.source)) {
    throw new LibraryError('invalid-source', 'An item source is invalid')
  }
  const title = cleanLine(value.title, 160)
  if (strict && !title) throw new LibraryError('missing-title', 'An item title is missing')
  const addedAt = typeof value.addedAt === 'string' && !Number.isNaN(Date.parse(value.addedAt))
    ? new Date(value.addedAt).toISOString()
    : timestamp(now)
  const path = cleanLine(value.path, MAX_LIBRARY_PATH_LENGTH)
  if (strict && value.path !== undefined && value.path !== null && typeof value.path !== 'string') {
    throw new LibraryError('invalid-field', 'Invalid path')
  }
  let preview = safeStoredUrl(value.preview, strict, 'preview')
  if (!preview && path) {
    const derived = normalizePreviewUrl(path)
    if (derived) preview = derived
  }
  let registryPath = ''
  if (value.registryPath !== undefined && value.registryPath !== null && value.registryPath !== '') {
    registryPath = canonicalRegistryPath(value.registryPath) || ''
  }
  let dependencies = {}
  if (value.dependencies !== undefined && value.dependencies !== null) {
    const cleanedDependencies = cleanDependencyTree(value.dependencies, strict)
    if (cleanedDependencies !== undefined) dependencies = cleanedDependencies
  }
  return {
    id,
    title: title || id,
    source,
    description: cleanText(value.description, 1600),
    author: cleanLine(value.author, 140),
    license: cleanLine(value.license, 80),
    originalAuthor: cleanLine(value.originalAuthor, 140),
    changes: cleanText(value.changes, 800),
    project: cleanLine(value.project, 160),
    url: safeStoredUrl(value.url, strict, 'reference'),
    preview,
    path,
    registryPath,
    files: cleanFileList(value.files, strict),
    file: cleanText(value.file, 1024),
    sourceAvailable: value.sourceAvailable !== false,
    entryFile: cleanEntryFile(value.entryFile, strict),
    exportName: cleanLine(value.exportName, 80),
    dependencies,
    note: cleanNote(value.note, strict),
    tags: cleanTags(value.tags, strict),
    target: TARGET_SET.has(value.target) ? value.target : '',
    pinned: value.pinned === true,
    addedAt,
  }
}

function normalizeLibrary(raw, { strict = false, now } = {}) {
  const value = plain(raw) ? raw : null
  if (!value) {
    if (strict) throw new LibraryError('invalid-backup', 'The backup must be a JSON object')
    return emptyLibrary(now)
  }
  if (value.schema !== LIBRARY_SCHEMA || value.version !== LIBRARY_VERSION) {
    if (strict) throw new LibraryError('unsupported-backup', 'Unsupported library schema or version')
    return emptyLibrary(now)
  }
  if (!Array.isArray(value.items)) {
    if (strict) throw new LibraryError('invalid-items', 'The library items field must be a list')
    return emptyLibrary(now)
  }
  if (value.items.length > MAX_LIBRARY_ITEMS) {
    if (strict) throw new LibraryError('too-many-items', 'The library contains too many items')
    return emptyLibrary(now)
  }
  const items = []
  const seen = new Set()
  for (const rawItem of value.items) {
    const item = normalizeLibraryItem(rawItem, { strict, now })
    if (!item) continue
    if (seen.has(item.id)) {
      if (strict) throw new LibraryError('duplicate-id', 'The backup contains a duplicate item ID')
      continue
    }
    seen.add(item.id)
    items.push(item)
  }
  const settings = cleanSettings(value.settings, strict)
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: timestamp(now),
    items,
    settings,
  }
}

function assertCanonicalKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new LibraryError('invalid-backup', 'Unsafe key in ' + label)
    if (!allowed.has(key)) throw new LibraryError('invalid-backup', 'Unknown field in ' + label)
  }
}

function canonicalItemToInternal(raw, { now } = {}) {
  if (!plain(raw)) throw new LibraryError('invalid-item', 'Invalid library item')
  assertCanonicalKeys(raw, CANONICAL_ITEM_KEYS, 'item')
  if (typeof raw.id !== 'string' || raw.id.length > 150 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(raw.id)) {
    throw new LibraryError('invalid-id', 'Invalid item id')
  }
  const title = canonicalSingleLine(raw.title, 'title', 160, true)
  if (typeof raw.source !== 'string' || !CANONICAL_SOURCE_SET.has(raw.source)) {
    throw new LibraryError('invalid-source', 'Invalid source')
  }
  const author = canonicalSingleLine(raw.author, 'author', 140)
  const originalAuthor = canonicalSingleLine(raw.originalAuthor, 'originalAuthor', 140)
  const license = canonicalSingleLine(raw.license, 'license', 80)
  const changes = canonicalMultiLine(raw.changes, 'changes', 800)
  const project = canonicalSingleLine(raw.project, 'project', 160)
  const path = canonicalSingleLine(raw.path, 'path', 240)
  const description = canonicalMultiLine(raw.description, 'description', 1600)
  const note = canonicalMultiLine(raw.note, 'note', MAX_NOTE_LENGTH)
  const url = canonicalUrl(raw.url)
  const previewUrl = raw.preview === null ? undefined : canonicalPreviewUrl(raw.preview)
  const registryPath = canonicalRegistryPath(raw.registryPath)
  const dependencies = raw.dependencies === null ? undefined : cleanDependencyTree(raw.dependencies, true)
  const files = canonicalFiles(raw.files)
  let file
  if (raw.file !== undefined && raw.file !== null && raw.file !== '') {
    file = canonicalFilePath(raw.file, 'file')
  }
  let entryFile
  if (raw.entryFile !== undefined && raw.entryFile !== null && raw.entryFile !== '') {
    entryFile = canonicalFilePath(raw.entryFile, 'entry file')
    if (!files || !files.includes(entryFile)) {
      throw new LibraryError('invalid-file', 'Entry file must be listed in files')
    }
  }
  let sourceAvailable
  if (raw.sourceAvailable !== undefined && raw.sourceAvailable !== null) {
    if (typeof raw.sourceAvailable !== 'boolean') {
      throw new LibraryError('invalid-field', 'sourceAvailable must be a boolean')
    }
    sourceAvailable = raw.sourceAvailable
  }
  const exportName = canonicalExportName(raw.exportName)
  const tags = canonicalTags(raw.tags)
  const target = canonicalTarget(raw.target)
  let pinned = false
  if (raw.pinned !== undefined && raw.pinned !== null) {
    if (typeof raw.pinned !== 'boolean') throw new LibraryError('invalid-field', 'Invalid pinned flag')
    pinned = raw.pinned
  }
  const addedAt = canonicalTimestamp(raw.addedAt, 'addedAt', true)
  return normalizeLibraryItem({
    id: raw.id,
    title,
    source: raw.source,
    author: author || '',
    originalAuthor: originalAuthor || '',
    license: license || '',
    changes: changes || '',
    project: project || '',
    url: url || '',
    preview: previewUrl || '',
    path: path || '',
    description: description || '',
    note: note || '',
    tags: tags || [],
    files: files || [],
    file: file || '',
    sourceAvailable: sourceAvailable === false ? false : true,
    entryFile: entryFile || '',
    exportName: exportName || '',
    dependencies: dependencies === undefined ? {} : dependencies,
    target: target || '',
    pinned,
    addedAt,
    registryPath: registryPath || '',
  }, { strict: true, now })
}

function normalizeCanonicalObject(raw, { now } = {}) {
  if (!plain(raw)) throw new LibraryError('invalid-backup', 'Library must be an object')
  if (raw.schema !== CANONICAL_LIBRARY_SCHEMA) {
    throw new LibraryError('unsupported-backup', 'Unsupported canonical library schema')
  }
  assertCanonicalKeys(raw, CANONICAL_ROOT_KEYS, 'library')
  if (!Array.isArray(raw.items)) throw new LibraryError('invalid-items', 'The library items field must be a list')
  if (raw.items.length > MAX_LIBRARY_ITEMS) {
    throw new LibraryError('too-many-items', 'The library contains too many items')
  }
  if (!Object.prototype.hasOwnProperty.call(raw, 'settings')) {
    throw new LibraryError('invalid-settings', 'Canonical settings are required')
  }
  if (!plain(raw.settings)) throw new LibraryError('invalid-settings', 'Invalid settings')
  assertCanonicalKeys(raw.settings, SETTINGS_KEYS, 'settings')
  const settings = cleanSettings(raw.settings, true)
  const items = []
  const seen = new Set()
  for (const entry of raw.items) {
    const item = canonicalItemToInternal(entry, { now })
    if (seen.has(item.id)) throw new LibraryError('duplicate-id', 'Duplicate item id')
    seen.add(item.id)
    items.push(item)
  }
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: timestamp(now),
    items,
    settings,
  }
}

function itemFromAsset(assetInput, { note = '', tags = [], now } = {}) {
  const item = normalizeLibraryItem({
    ...assetInput,
    note,
    tags,
    addedAt: timestamp(now),
  })
  if (!item) throw new LibraryError('invalid-item', 'Cannot add an item without a valid ID')
  return item
}

function addItem(library, assetInput, { now } = {}) {
  const current = normalizeLibrary(library, { now })
  const incoming = assetInput && assetInput.id && assetInput.addedAt && assetInput.note !== undefined
    ? normalizeLibraryItem(assetInput, { now })
    : itemFromAsset(assetInput, { now })
  if (!incoming) throw new LibraryError('invalid-item', 'Cannot add an item without a valid ID')
  const index = current.items.findIndex(item => item.id === incoming.id)
  if (index >= 0) {
    const previous = current.items[index]
    const merged = {
      ...incoming,
      note: previous.note || incoming.note,
      tags: previous.tags.length ? previous.tags : incoming.tags,
      pinned: previous.pinned || incoming.pinned,
      target: incoming.target || previous.target,
      addedAt: previous.addedAt,
    }
    const items = current.items.slice()
    items[index] = merged
    return { added: false, library: { ...current, updatedAt: timestamp(now), items } }
  }
  if (current.items.length >= MAX_LIBRARY_ITEMS) {
    throw new LibraryError('too-many-items', 'The personal AI library is full')
  }
  return {
    added: true,
    library: { ...current, updatedAt: timestamp(now), items: [...current.items, incoming] },
  }
}

function updateItem(library, id, patch = {}, { now } = {}) {
  const current = normalizeLibrary(library, { now })
  const index = current.items.findIndex(item => item.id === id)
  if (index < 0) throw new LibraryError('not-found', 'Item was not found')
  const updated = normalizeLibraryItem({
    ...current.items[index],
    note: Object.prototype.hasOwnProperty.call(patch, 'note') ? patch.note : current.items[index].note,
    tags: Object.prototype.hasOwnProperty.call(patch, 'tags') ? patch.tags : current.items[index].tags,
  })
  const items = current.items.slice()
  items[index] = updated
  return { ...current, updatedAt: timestamp(now), items }
}

function removeItem(library, id, { now } = {}) {
  const current = normalizeLibrary(library, { now })
  const items = current.items.filter(item => item.id !== id)
  if (items.length === current.items.length) throw new LibraryError('not-found', 'Item was not found')
  return { ...current, updatedAt: timestamp(now), items }
}

function clearItems({ now } = {}) {
  return emptyLibrary(now)
}

function moveItem(library, id, targetIndex, { now } = {}) {
  const current = normalizeLibrary(library, { now })
  const from = current.items.findIndex(item => item.id === id)
  if (from < 0) throw new LibraryError('not-found', 'Item was not found')
  if (!Number.isInteger(targetIndex)) throw new LibraryError('invalid-position', 'Target position must be an integer')
  const to = Math.max(0, Math.min(current.items.length - 1, targetIndex))
  if (to === from) return current
  const items = current.items.slice()
  const [item] = items.splice(from, 1)
  items.splice(to, 0, item)
  return { ...current, updatedAt: timestamp(now), items }
}

function mergeLibraries(currentInput, incomingInput, { now } = {}) {
  const current = normalizeLibrary(currentInput, { strict: true, now })
  const incoming = normalizeLibrary(incomingInput, { strict: true, now })
  const ids = new Set(current.items.map(item => item.id))
  const additions = incoming.items.filter(item => !ids.has(item.id))
  if (current.items.length + additions.length > MAX_LIBRARY_ITEMS) {
    throw new LibraryError('too-many-items', 'Merged library would exceed the item limit')
  }
  return ensureExportable({
    ...current,
    updatedAt: timestamp(now),
    items: [...current.items, ...additions],
    settings: { ...incoming.settings, ...current.settings },
  })
}

function replaceLibrary(incomingInput, { now } = {}) {
  return ensureExportable(normalizeLibrary(incomingInput, { strict: true, now }))
}

function canonicalItemFromInternal(item) {
  if (!CANONICAL_SOURCE_SET.has(item.source)) {
    throw new LibraryError('unsupported-source', 'An item has an unsupported source')
  }
  const files = canonicalFiles(cleanFileList(item.files, true)) || undefined
  const entryFile = files && item.entryFile ? (files.includes(item.entryFile) ? item.entryFile : undefined) : undefined
  const description = cleanText(item.description, 1600)
  const project = cleanLine(item.project, 160)
  let path
  if (item.path) path = canonicalSingleLine(item.path, 'path', MAX_LIBRARY_PATH_LENGTH)
  if (!path && item.preview && item.preview.length <= MAX_LIBRARY_PATH_LENGTH) {
    try {
      path = canonicalSingleLine(item.preview, 'path', MAX_LIBRARY_PATH_LENGTH)
    } catch {
      path = undefined
    }
  }
  let url
  if (item.url) {
    try {
      url = canonicalUrl(item.url)
    } catch {
      url = undefined
    }
  }
  let preview
  if (item.preview) {
    try {
      preview = canonicalPreviewUrl(item.preview)
    } catch {
      preview = undefined
    }
  }
  let file
  if (item.file) {
    try {
      file = canonicalFilePath(item.file, 'file')
    } catch {
      file = undefined
    }
  }
  let exportName
  if (item.exportName) {
    try {
      exportName = canonicalExportName(item.exportName)
    } catch {
      exportName = undefined
    }
  }
  let registryPath
  if (item.registryPath) {
    try {
      registryPath = canonicalRegistryPath(item.registryPath)
    } catch {
      registryPath = undefined
    }
  }
  const dependencies = emptyDependencyValue(item.dependencies)
    ? undefined
    : cleanDependencyTree(item.dependencies, true)
  const tags = canonicalTags(item.tags)
  const output = {
    id: item.id,
    title: cleanLine(item.title, 160) || item.id,
    source: item.source,
    pinned: item.pinned === true,
    addedAt: canonicalTimestamp(item.addedAt, 'addedAt', true),
  }
  const author = cleanLine(item.author, 140)
  const originalAuthor = cleanLine(item.originalAuthor, 140)
  const license = cleanLine(item.license, 80)
  const changes = cleanText(item.changes, 800)
  const note = cleanNote(item.note, false)
  if (author) output.author = author
  if (originalAuthor) output.originalAuthor = originalAuthor
  if (license) output.license = license
  if (changes) output.changes = changes
  if (project) output.project = project
  if (url) output.url = url
  if (registryPath) output.registryPath = registryPath
  if (dependencies !== undefined) output.dependencies = dependencies
  if (preview) output.preview = preview
  if (path) output.path = path
  if (description) output.description = description
  if (files) output.files = files
  if (file) output.file = file
  if (item.sourceAvailable === false) output.sourceAvailable = false
  if (entryFile) output.entryFile = entryFile
  if (exportName) output.exportName = exportName
  if (note) output.note = note
  if (tags) output.tags = tags
  if (TARGET_SET.has(item.target)) output.target = item.target
  return output
}

function canonicalFromNormalized(current, settings = current.settings) {
  return {
    schema: CANONICAL_LIBRARY_SCHEMA,
    items: current.items.map(canonicalItemFromInternal),
    settings,
  }
}

function toCanonicalLibrary(library, { now, settings } = {}) {
  const current = normalizeLibrary(library, { strict: true, now })
  const merged = cleanSettings({
    ...current.settings,
    ...(settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {}),
  }, true)
  return canonicalFromNormalized(current, merged)
}

function serializeBackup(canonical, indent) {
  const text = JSON.stringify(canonical, null, indent) + '\n'
  return Buffer.byteLength(text, 'utf8') <= MAX_IMPORT_BYTES ? text : null
}

function compactBackup(canonical) {
  const text = serializeBackup(canonical)
  if (!text) throw new LibraryError('too-large', 'Backup exceeds 2 MB')
  return text
}

function ensureExportable(normalized) {
  // Measure the portable backup since globalState includes extra internal fields.
  compactBackup(canonicalFromNormalized(normalized))
  return normalized
}

function exportLibrary(library, options = {}) {
  const canonical = toCanonicalLibrary(library, options)
  if (!canonical.settings.target && TARGET_SET.has(options.fallbackTarget)) {
    // Only the runtime default is optional. Never drop a saved setting to fit.
    const preferred = { ...canonical, settings: { ...canonical.settings, target: options.fallbackTarget } }
    return serializeBackup(preferred, 2) || serializeBackup(preferred) || compactBackup(canonical)
  }
  return serializeBackup(canonical, 2) || compactBackup(canonical)
}

function parseText(text) {
  if (typeof text !== 'string') throw new LibraryError('invalid-backup', 'Backup must be text')
  if (Buffer.byteLength(text, 'utf8') > MAX_IMPORT_BYTES) {
    throw new LibraryError('too-large', 'Backup exceeds 2 MB')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new LibraryError('invalid-json', 'Backup is not valid JSON')
  }
}

function parseLibraryBackup(text, { now } = {}) {
  const raw = parseText(text)
  if (plain(raw) && raw.schema === CANONICAL_LIBRARY_SCHEMA) {
    return normalizeCanonicalObject(raw, { now })
  }
  if (plain(raw) && raw.schema === LIBRARY_SCHEMA) {
    return normalizeLibrary(raw, { strict: true, now })
  }
  throw new LibraryError('unsupported-backup', 'Unsupported library schema')
}

function parseCanonicalLibrary(text, { now } = {}) {
  const raw = parseText(text)
  return normalizeCanonicalObject(raw, { now })
}

function summary(library) {
  const current = normalizeLibrary(library)
  const counts = {}
  for (const item of current.items) counts[item.source] = (counts[item.source] || 0) + 1
  return { count: current.items.length, counts, updatedAt: current.updatedAt }
}

async function readStoredLibrary(storage, { key = LIBRARY_KEY, now } = {}) {
  let raw
  try {
    raw = await storage.get(key)
  } catch {
    return { library: emptyLibrary(now), corrupt: false, storageError: true }
  }
  if (!raw) return { library: emptyLibrary(now), corrupt: false, storageError: false }
  try {
    return { library: normalizeLibrary(raw, { strict: true, now }), corrupt: false, storageError: false }
  } catch {
    return { library: emptyLibrary(now), corrupt: true, storageError: false }
  }
}

async function writeStoredLibrary(storage, library, { key = LIBRARY_KEY, now } = {}) {
  const normalized = ensureExportable(normalizeLibrary(library, { strict: true, now }))
  try {
    await storage.update(key, normalized)
  } catch {
    throw new LibraryError('storage-failed', 'Could not save the personal AI library')
  }
  return normalized
}

module.exports = {
  LibraryError,
  emptyLibrary,
  cleanNote,
  cleanTags,
  normalizeLibraryItem,
  normalizeLibrary,
  normalizeCanonicalObject,
  itemFromAsset,
  addItem,
  updateItem,
  removeItem,
  clearItems,
  moveItem,
  mergeLibraries,
  replaceLibrary,
  toCanonicalLibrary,
  exportLibrary,
  parseLibraryBackup,
  parseCanonicalLibrary,
  summary,
  readStoredLibrary,
  writeStoredLibrary,
}

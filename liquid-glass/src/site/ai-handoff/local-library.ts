import type { PackageManager } from '../i18n.ts'
import type { DeliveryTarget } from './delivery.ts'

export const LOCAL_LIBRARY_KEY = 'swan-ai-library:1' as const
export const LOCAL_LIBRARY_SCHEMA = 'swan-ai-library:1' as const
export const VSCODE_LIBRARY_SCHEMA = 'swan-ui.ai-library' as const
export const MAX_LIBRARY_ITEMS = 200
export const MAX_LIBRARY_IMPORT_BYTES = 2 * 1024 * 1024
export const LIBRARY_TARGETS = ['claude', 'codex', 'cursor', 'replit', 'lovable', 'bolt', 'v0'] as const
export const LIBRARY_PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn', 'bun'] as const
export const LIBRARY_SOURCES = ['glass', 'inspiration', 'community', 'project', '21st', 'motionsites', 'showcase', 'unknown'] as const

export type LibraryStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type LibraryDependencyValue =
  | string
  | number
  | boolean
  | null
  | readonly LibraryDependencyValue[]
  | { readonly [key: string]: LibraryDependencyValue }

export type LibraryErrorCode = 'invalid' | 'corrupt' | 'limit' | 'storage' | 'quota' | 'unsupported'

export class LibraryError extends Error {
  readonly code: LibraryErrorCode
  constructor(code: LibraryErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'LibraryError'
    this.code = code
  }
}

export type LibraryItem = {
  id: string
  title: string
  source: string
  author?: string
  originalAuthor?: string
  license?: string
  changes?: string
  url?: string
  registryPath?: string
  dependencies?: LibraryDependencyValue
  project?: string
  preview?: string
  path?: string
  description?: string
  files?: string[]
  file?: string
  sourceAvailable?: boolean
  entryFile?: string
  exportName?: string
  note?: string
  tags?: string[]
  target?: DeliveryTarget
  pinned?: boolean
  addedAt: string
}

export type LibraryItemInput = Omit<LibraryItem, 'addedAt'> & { addedAt?: string }

export type LibrarySettings = {
  target?: DeliveryTarget
  packageManager?: PackageManager
  stack?: string[]
  styleTokens?: Record<string, string | number>
}

export type LibraryState = {
  schema: typeof LOCAL_LIBRARY_SCHEMA
  items: LibraryItem[]
  settings: LibrarySettings
}

export type LibraryListener = (state: LibraryState) => void

export type LibraryStore = {
  state(): LibraryState
  subscribe(listener: LibraryListener): () => void
  add(input: LibraryItemInput): LibraryState
  remove(id: string): LibraryState
  move(id: string, direction: 'up' | 'down'): LibraryState
  reorder(ids: readonly string[]): LibraryState
  pin(id: string, pinned: boolean): LibraryState
  updateSettings(partial: Partial<LibrarySettings>): LibraryState
  setNote(id: string, note: string): LibraryState
  setTags(id: string, tags: readonly string[]): LibraryState
  exportJSON(): string
  importJSON(raw: string): LibraryState
  clear(): LibraryState
}

export type LibraryOptions = {
  now?: () => string
}

const ROOT_KEYS = new Set(['schema', 'items', 'settings'])
const ITEM_KEYS = new Set([
  'id', 'title', 'source', 'author', 'originalAuthor', 'license', 'changes',
  'url', 'registryPath', 'dependencies', 'project', 'preview', 'path', 'description',
  'files', 'file', 'sourceAvailable', 'entryFile', 'exportName', 'note', 'tags', 'target', 'pinned', 'addedAt',
])
const SETTINGS_KEYS = new Set(['target', 'packageManager', 'stack', 'styleTokens'])
const EXTERNAL_ROOT_KEYS = new Set(['schema', 'version', 'updatedAt', 'items'])
const EXTERNAL_ITEM_KEYS = new Set([
  'id', 'title', 'source', 'description', 'author', 'license', 'originalAuthor', 'changes',
  'project', 'url', 'preview', 'files', 'file', 'sourceAvailable', 'entryFile',
  'exportName', 'dependencies', 'note', 'tags', 'addedAt',
])
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const CONTROL = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/
const BIDI = /[\u202a-\u202e\u2066-\u2069]/g
const SOURCE_SET = new Set<string>(LIBRARY_SOURCES)
const TARGET_SET = new Set<string>(LIBRARY_TARGETS)
const PM_SET = new Set<string>(LIBRARY_PACKAGE_MANAGERS)
const TOKEN_KEY = /^(?:--)?[A-Za-z][A-Za-z0-9_-]{0,47}$/

function invalid(message: string): never {
  throw new LibraryError('invalid', message)
}

function plain(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function assertKeys(value: Record<string, unknown>, allowed: Set<string>, strict: boolean, label: string) {
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) invalid('unsafe key in ' + label)
    if (strict && !allowed.has(key)) invalid('unknown field in ' + label + ': ' + key.slice(0, 40))
  }
}

function singleLine(value: unknown, field: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) invalid(field + ' is required')
    return undefined
  }
  if (typeof value !== 'string' || CONTROL.test(value)) invalid('invalid ' + field)
  const clean = value.replace(/\s+/g, ' ').trim()
  if (!clean) {
    if (required) invalid(field + ' is required')
    return undefined
  }
  if (clean.length > max) invalid(field + ' is too long')
  return clean
}

function multiLine(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || /[\u202a-\u202e\u2066-\u2069]/.test(value)) invalid('invalid ' + field)
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) invalid('invalid ' + field)
  const clean = value.replace(/\r\n?/g, '\n').trim()
  if (!clean) return undefined
  if (clean.length > max) invalid(field + ' is too long')
  return clean
}

function filePath(value: unknown, field: string): string | undefined {
  const clean = singleLine(value, field, 240)
  if (!clean) return undefined
  if (clean.includes('\\') || clean.startsWith('/') || /[`<>:"|?*\u0000]/.test(clean)) invalid('invalid ' + field)
  const parts = clean.normalize('NFC').split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))) invalid('invalid ' + field)
  return parts.join('/')
}

function validateId(value: unknown): string {
  if (typeof value !== 'string' || value.length > 150 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)) {
    invalid('invalid item id')
  }
  return value
}

function validateSource(value: unknown): string {
  if (typeof value !== 'string' || !SOURCE_SET.has(value)) invalid('invalid source')
  return value
}

function validateTarget(value: unknown): DeliveryTarget | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || !TARGET_SET.has(value)) invalid('invalid target')
  return value as DeliveryTarget
}

function validatePackageManager(value: unknown): PackageManager | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || !PM_SET.has(value)) invalid('invalid package manager')
  return value as PackageManager
}

function validateTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > 20) invalid('invalid tags')
  const seen = new Set<string>()
  const tags: string[] = []
  for (const entry of value) {
    const tag = singleLine(entry, 'tag', 40, true)!
    if (!seen.has(tag)) {
      seen.add(tag)
      tags.push(tag)
    }
  }
  return tags.length ? tags : undefined
}

function validateFiles(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > 256) invalid('invalid files')
  const files: string[] = []
  for (const entry of value) {
    const path = filePath(entry, 'file path')
    if (!path) invalid('invalid file path')
    if (!files.includes(path)) files.push(path)
  }
  return files.length ? files : undefined
}

function validateTimestamp(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length > 40 || CONTROL.test(value)) invalid('invalid ' + field)
  const time = Date.parse(value)
  if (!Number.isFinite(time)) invalid('invalid ' + field)
  return new Date(time).toISOString()
}

function validateLibraryUrl(value: unknown): string | undefined {
  const clean = singleLine(value, 'url', 600)
  if (!clean) return undefined
  try {
    const url = new URL(clean)
    if (url.protocol !== 'https:' || url.username || url.password) invalid('invalid url')
    return (url.origin + url.pathname).slice(0, 600)
  } catch (error) {
    if (error instanceof LibraryError) throw error
    invalid('invalid url')
  }
}

function validatePreviewUrl(value: unknown): string | undefined {
  const clean = singleLine(value, 'preview', 800)
  if (!clean) return undefined
  try {
    const url = new URL(clean)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) {
      invalid('invalid preview')
    }
    url.hash = ''
    return url.href.slice(0, 800)
  } catch (error) {
    if (error instanceof LibraryError) throw error
    invalid('invalid preview')
  }
}

function validateRegistryPath(value: unknown): string | undefined {
  const clean = singleLine(value, 'registryPath', 241)
  if (!clean) return undefined
  if (!clean.startsWith('/') || clean.includes('?') || clean.includes('#')
    || clean.includes('\\') || /[<>:"|?*`]/.test(clean)) invalid('invalid registryPath')
  const relative = filePath(clean.slice(1), 'registryPath')
  return relative ? '/' + relative : undefined
}

let dependencyBudget = 0
function dependencyNode(value: unknown, depth: number): LibraryDependencyValue {
  if (++dependencyBudget > 420) throw new LibraryError('limit', 'dependency metadata is too large')
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalid('invalid dependency value')
    return value
  }
  if (typeof value === 'string') {
    if (value.length > 340 || CONTROL.test(value)) invalid('invalid dependency value')
    return value
  }
  if (depth > 3) invalid('dependency metadata is too deep')
  if (Array.isArray(value)) {
    if (value.length > 300) throw new LibraryError('limit', 'too many dependencies')
    return value.map(entry => dependencyNode(entry, depth + 1))
  }
  if (!plain(value)) invalid('invalid dependency object')
  const keys = Object.keys(value)
  if (keys.length > 120) throw new LibraryError('limit', 'too many dependency keys')
  const output: Record<string, LibraryDependencyValue> = {}
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key) || !key || key.length > 120 || CONTROL.test(key)
      || /[\u202a-\u202e\u2066-\u2069]/.test(key)) invalid('invalid dependency key')
    output[key] = dependencyNode(value[key], depth + 1)
  }
  return output
}

function validateDependencies(value: unknown): LibraryDependencyValue | undefined {
  if (value === undefined || value === null) return undefined
  dependencyBudget = 0
  const clean = dependencyNode(value, 0)
  if (JSON.stringify(clean).length > 32 * 1024) throw new LibraryError('limit', 'dependency metadata is too large')
  return clean
}

function canonicalItem(raw: Record<string, unknown>, options: {
  existing?: LibraryItem
  strict: boolean
  requireTimestamp: boolean
}): LibraryItem {
  const { existing, strict, requireTimestamp } = options
  assertKeys(raw, ITEM_KEYS, strict, 'item')
  const has = (key: string) => Object.hasOwn(raw, key)
  const rawId = has('id') ? raw.id : existing?.id
  const id = validateId(rawId)
  if (existing && id !== existing.id) invalid('item id cannot change')
  const rawTitle = has('title') ? raw.title : existing?.title
  const title = singleLine(rawTitle, 'title', 160, true)!
  const rawSource = has('source') ? raw.source : existing?.source
  const source = validateSource(rawSource)

  const mergeOptional = (key: string, max: number, multiline = false): string | undefined => {
    if (!has(key) || raw[key] === undefined) return existing?.[key as keyof LibraryItem] as string | undefined
    if (raw[key] === null || raw[key] === '') return undefined
    return multiline ? multiLine(raw[key], key, max) : singleLine(raw[key], key, max)
  }
  const author = mergeOptional('author', 140)
  const originalAuthor = mergeOptional('originalAuthor', 140)
  const license = mergeOptional('license', 80)
  const changes = mergeOptional('changes', 800, true)
  const project = mergeOptional('project', 160)
  const path = mergeOptional('path', 240)
  const description = mergeOptional('description', 1600, true)
  const note = mergeOptional('note', 4000, true)

  let url: string | undefined
  if (has('url') && raw.url !== undefined) {
    if (raw.url === null || raw.url === '') url = undefined
    else url = validateLibraryUrl(raw.url)
  } else url = existing?.url

  let registryPath: string | undefined
  if (has('registryPath') && raw.registryPath !== undefined) {
    if (raw.registryPath === null || raw.registryPath === '') registryPath = undefined
    else registryPath = validateRegistryPath(raw.registryPath)
  } else registryPath = existing?.registryPath

  let preview: string | undefined
  if (has('preview') && raw.preview !== undefined) {
    if (raw.preview === null || raw.preview === '') preview = undefined
    else preview = validatePreviewUrl(raw.preview)
  } else preview = existing?.preview

  let dependencies: LibraryDependencyValue | undefined
  if (has('dependencies') && raw.dependencies !== undefined) {
    dependencies = validateDependencies(raw.dependencies)
  } else dependencies = existing?.dependencies === undefined ? undefined : validateDependencies(existing.dependencies)

  let files: string[] | undefined
  if (has('files') && raw.files !== undefined) files = validateFiles(raw.files)
  else files = existing?.files ? [...existing.files] : undefined

  let entryFile: string | undefined
  if (has('entryFile') && raw.entryFile !== undefined) {
    if (raw.entryFile === null || raw.entryFile === '') entryFile = undefined
    else entryFile = filePath(raw.entryFile, 'entry file')
  } else {
    entryFile = existing?.entryFile
  }
  if (entryFile && files && !files.includes(entryFile)) {
    if (has('entryFile') && raw.entryFile !== undefined) invalid('entry file must be listed in files')
    entryFile = undefined
  }
  if (entryFile && !files) {
    if (has('entryFile') && raw.entryFile !== undefined) invalid('entry file requires files')
    entryFile = undefined
  }

  let file: string | undefined
  if (has('file') && raw.file !== undefined) {
    if (raw.file === null || raw.file === '') file = undefined
    else file = filePath(raw.file, 'file')
  } else file = existing?.file

  let sourceAvailable = existing?.sourceAvailable
  if (has('sourceAvailable') && raw.sourceAvailable !== undefined && raw.sourceAvailable !== null) {
    if (typeof raw.sourceAvailable !== 'boolean') invalid('sourceAvailable must be a boolean')
    sourceAvailable = raw.sourceAvailable
  }

  let exportName: string | undefined
  const rawExport = has('exportName') ? raw.exportName : existing?.exportName
  if (rawExport === undefined || rawExport === null || rawExport === '') exportName = undefined
  else {
    const cleanExport = singleLine(rawExport, 'exportName', 80)
    if (!cleanExport || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(cleanExport)) invalid('invalid exportName')
    exportName = cleanExport
  }

  let tags: string[] | undefined
  if (has('tags') && raw.tags !== undefined) tags = validateTags(raw.tags)
  else tags = existing?.tags ? [...existing.tags] : undefined

  let target: DeliveryTarget | undefined
  if (has('target') && raw.target !== undefined) target = validateTarget(raw.target)
  else target = existing?.target

  let pinned = existing?.pinned ?? false
  if (has('pinned') && raw.pinned !== undefined && raw.pinned !== null) {
    if (typeof raw.pinned !== 'boolean') invalid('pinned must be a boolean')
    pinned = raw.pinned
  }

  let addedAt: string
  if (existing) addedAt = existing.addedAt
  else if (has('addedAt') && raw.addedAt !== undefined) addedAt = validateTimestamp(raw.addedAt, 'addedAt')
  else if (requireTimestamp) invalid('addedAt is required')
  else addedAt = new Date().toISOString()

  const item: LibraryItem = { id, title, source, pinned, addedAt }
  if (author) item.author = author
  if (originalAuthor) item.originalAuthor = originalAuthor
  if (license) item.license = license
  if (changes) item.changes = changes
  if (url) item.url = url
  if (registryPath) item.registryPath = registryPath
  if (dependencies !== undefined) item.dependencies = dependencies
  if (project) item.project = project
  if (preview) item.preview = preview
  if (path) item.path = path
  if (description) item.description = description
  if (files) item.files = files
  if (file) item.file = file
  if (sourceAvailable !== undefined) item.sourceAvailable = sourceAvailable
  if (entryFile) item.entryFile = entryFile
  if (exportName) item.exportName = exportName
  if (note) item.note = note
  if (tags) item.tags = tags
  if (target) item.target = target
  return item
}

function styleValue(value: unknown): string | undefined {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalid('invalid style token value')
    return String(value)
  }
  if (typeof value !== 'string') invalid('invalid style token value')
  const clean = value.replace(BIDI, '').replace(/\s+/g, ' ').trim()
  if (!clean || clean.length > 180 || /[;{}<>\\"'$`]/.test(clean)) invalid('invalid style token value')
  if (/url\s*\(|expression\s*\(|javascript\s*:|@import/i.test(clean)) invalid('invalid style token value')
  if (!/^[#(),.%+\-*/_A-Za-z0-9\s]+$/.test(clean)) invalid('invalid style token value')
  return clean
}

function validateStyleTokens(value: unknown): Record<string, string | number> | undefined {
  if (value === undefined || value === null) return undefined
  if (!plain(value)) invalid('invalid styleTokens')
  const keys = Object.keys(value)
  if (keys.length > 60) invalid('too many style tokens')
  const output: Record<string, string | number> = {}
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key) || !TOKEN_KEY.test(key)) invalid('invalid style token key')
    const clean = styleValue(value[key])
    if (clean === undefined) invalid('invalid style token value')
    output[key] = typeof value[key] === 'number' ? value[key] as number : clean
  }
  return keys.length ? output : undefined
}

function validateStack(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > 24) invalid('invalid stack')
  const seen = new Set<string>()
  const output: string[] = []
  for (const entry of value) {
    const name = singleLine(entry, 'stack entry', 80, true)!
    if (!seen.has(name)) {
      seen.add(name)
      output.push(name)
    }
  }
  return output.length ? output : undefined
}

function validateSettings(raw: unknown, strict: boolean): LibrarySettings {
  if (!plain(raw)) invalid('invalid settings')
  assertKeys(raw, SETTINGS_KEYS, strict, 'settings')
  const output: LibrarySettings = {}
  if (Object.hasOwn(raw, 'target')) {
    const target = validateTarget(raw.target)
    if (target) output.target = target
  }
  if (Object.hasOwn(raw, 'packageManager')) {
    const packageManager = validatePackageManager(raw.packageManager)
    if (packageManager) output.packageManager = packageManager
  }
  if (Object.hasOwn(raw, 'stack')) {
    const stack = validateStack(raw.stack)
    if (stack) output.stack = stack
  }
  if (Object.hasOwn(raw, 'styleTokens')) {
    const styleTokens = validateStyleTokens(raw.styleTokens)
    if (styleTokens) output.styleTokens = styleTokens
  }
  return output
}

function mergeSettings(current: LibrarySettings, partial: unknown): LibrarySettings {
  if (!plain(partial)) invalid('invalid settings update')
  assertKeys(partial, SETTINGS_KEYS, true, 'settings')
  const next: LibrarySettings = { ...cloneSettings(current) }
  for (const key of Object.keys(partial)) {
    const value = partial[key]
    if (value === undefined || value === null) {
      delete next[key as keyof LibrarySettings]
      continue
    }
    if (key === 'target') {
      const target = validateTarget(value)
      if (target) next.target = target
    } else if (key === 'packageManager') {
      const packageManager = validatePackageManager(value)
      if (packageManager) next.packageManager = packageManager
    } else if (key === 'stack') {
      const stack = validateStack(value)
      if (stack) next.stack = stack
      else delete next.stack
    } else if (key === 'styleTokens') {
      const styleTokens = validateStyleTokens(value)
      if (styleTokens) next.styleTokens = styleTokens
      else delete next.styleTokens
    }
  }
  return validateSettings(next, true)
}

function cloneSettings(settings: LibrarySettings): LibrarySettings {
  const copy: LibrarySettings = {}
  if (settings.target) copy.target = settings.target
  if (settings.packageManager) copy.packageManager = settings.packageManager
  if (settings.stack) copy.stack = [...settings.stack]
  if (settings.styleTokens) copy.styleTokens = { ...settings.styleTokens }
  return copy
}

function cloneItem(item: LibraryItem): LibraryItem {
  return {
    ...item,
    ...(item.files ? { files: [...item.files] } : {}),
    ...(item.tags ? { tags: [...item.tags] } : {}),
    ...(item.dependencies === undefined ? {} : { dependencies: cloneDependency(item.dependencies) }),
  }
}

function cloneDependency(value: LibraryDependencyValue): LibraryDependencyValue {
  if (Array.isArray(value)) return value.map(cloneDependency)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, cloneDependency(entry)]))
  }
  return value
}

function cloneState(state: LibraryState): LibraryState {
  return {
    schema: LOCAL_LIBRARY_SCHEMA,
    items: state.items.map(cloneItem),
    settings: cloneSettings(state.settings),
  }
}

function emptyState(): LibraryState {
  return { schema: LOCAL_LIBRARY_SCHEMA, items: [], settings: {} }
}

function parseVscodeState(value: Record<string, unknown>): LibraryState {
  assertKeys(value, EXTERNAL_ROOT_KEYS, true, 'VS Code library')
  if (value.version !== 1) throw new LibraryError('unsupported', 'unsupported VS Code library version')
  if (Object.hasOwn(value, 'updatedAt')) validateTimestamp(value.updatedAt, 'updatedAt')
  if (!Array.isArray(value.items)) invalid('items must be an array')
  if (value.items.length > MAX_LIBRARY_ITEMS) throw new LibraryError('limit', 'library item limit exceeded')
  const items: LibraryItem[] = []
  const ids = new Set<string>()
  for (const entry of value.items) {
    if (!plain(entry)) invalid('invalid library item')
    assertKeys(entry, EXTERNAL_ITEM_KEYS, true, 'VS Code library item')
    const item = canonicalItem(entry, { strict: true, requireTimestamp: true })
    if (ids.has(item.id)) invalid('duplicate library item')
    ids.add(item.id)
    items.push(item)
  }
  return { schema: LOCAL_LIBRARY_SCHEMA, items, settings: {} }
}

function parseState(value: unknown): LibraryState {
  if (!plain(value)) invalid('library must be a JSON object')
  if (!Object.hasOwn(value, 'schema')) invalid('missing schema')
  if (value.schema === VSCODE_LIBRARY_SCHEMA) return parseVscodeState(value)
  if (value.schema !== LOCAL_LIBRARY_SCHEMA) throw new LibraryError('unsupported', 'unsupported library schema')
  assertKeys(value, ROOT_KEYS, true, 'library')
  if (!Array.isArray(value.items)) invalid('items must be an array')
  if (value.items.length > MAX_LIBRARY_ITEMS) throw new LibraryError('limit', 'library item limit exceeded')
  const items: LibraryItem[] = []
  const ids = new Set<string>()
  for (const entry of value.items) {
    if (!plain(entry)) invalid('invalid library item')
    const item = canonicalItem(entry, { strict: true, requireTimestamp: true })
    if (ids.has(item.id)) invalid('duplicate library item')
    ids.add(item.id)
    items.push(item)
  }
  const settings = validateSettings(value.settings, true)
  return { schema: LOCAL_LIBRARY_SCHEMA, items, settings }
}

export function parseLibraryJSON(raw: string): LibraryState {
  if (typeof raw !== 'string') invalid('library import must be a string')
  if (raw.length > MAX_LIBRARY_IMPORT_BYTES || new TextEncoder().encode(raw).byteLength > MAX_LIBRARY_IMPORT_BYTES) {
    throw new LibraryError('limit', 'library import exceeds size limit')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (cause) {
    throw new LibraryError('corrupt', 'library JSON is corrupted', { cause })
  }
  return parseState(parsed)
}

export const validateImport = parseLibraryJSON

function quotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { name?: unknown; code?: unknown }
  return candidate.name === 'QuotaExceededError' || candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || candidate.code === 22 || candidate.code === 1014
}

function readStorage(storage: LibraryStorage): string | null {
  try {
    return storage.getItem(LOCAL_LIBRARY_KEY)
  } catch (cause) {
    throw new LibraryError('storage', 'local storage is unavailable', { cause })
  }
}

function serializeLibraryState(state: LibraryState, limitMessage: string): string {
  const encoder = new TextEncoder()
  const pretty = JSON.stringify(state, null, 2) + '\n'
  if (encoder.encode(pretty).byteLength <= MAX_LIBRARY_IMPORT_BYTES) return pretty
  const compact = JSON.stringify(state) + '\n'
  if (encoder.encode(compact).byteLength <= MAX_LIBRARY_IMPORT_BYTES) return compact
  throw new LibraryError('limit', limitMessage)
}

function writeStorage(storage: LibraryStorage, state: LibraryState) {
  const serialized = serializeLibraryState(state, 'library data exceeds storage limit')
  try {
    storage.setItem(LOCAL_LIBRARY_KEY, serialized)
  } catch (cause) {
    throw new LibraryError(quotaError(cause) ? 'quota' : 'storage',
      quotaError(cause) ? 'local storage quota exceeded' : 'cannot write local storage', { cause })
  }
}

export function loadLibrary(storage: LibraryStorage): LibraryState {
  const raw = readStorage(storage)
  if (raw === null || raw === '') return emptyState()
  return parseLibraryJSON(raw)
}

export function clearLibrary(storage: LibraryStorage): LibraryState {
  try {
    storage.removeItem(LOCAL_LIBRARY_KEY)
  } catch (cause) {
    throw new LibraryError('storage', 'cannot clear local storage', { cause })
  }
  return emptyState()
}

export function createMemoryStorage(initial?: Record<string, string>): LibraryStorage {
  const data = new Map<string, string>(Object.entries(initial ?? {}))
  return {
    getItem(key) { return data.has(key) ? data.get(key)! : null },
    setItem(key, value) { data.set(key, String(value)) },
    removeItem(key) { data.delete(key) },
  }
}

export function createLibrary(storage?: LibraryStorage, options: LibraryOptions = {}): LibraryStore {
  const targetStorage = storage ?? createMemoryStorage()
  const now = options.now ?? (() => new Date().toISOString())
  if (typeof now !== 'function') invalid('now must be a function')
  let current = loadLibrary(targetStorage)
  const listeners = new Set<LibraryListener>()

  const publish = (state: LibraryState) => {
    for (const listener of [...listeners]) {
      try {
        listener(cloneState(state))
      } catch {
        // One listener cannot prevent other subscribers from seeing the update.
      }
    }
  }
  const commit = (next: LibraryState): LibraryState => {
    const clean = cloneState(next)
    writeStorage(targetStorage, clean)
    current = clean
    publish(current)
    return cloneState(current)
  }
  const snapshot = () => cloneState(current)
  const find = (id: string): { index: number; item: LibraryItem } => {
    if (typeof id !== 'string') invalid('invalid item id')
    const index = current.items.findIndex(item => item.id === id)
    if (index < 0) invalid('item not found')
    return { index, item: current.items[index] }
  }

  return {
    state: snapshot,
    subscribe(listener) {
      if (typeof listener !== 'function') invalid('listener must be a function')
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    add(input) {
      if (!plain(input)) invalid('invalid library item')
      const existingIndex = current.items.findIndex(item => item.id === input.id)
      const existing = existingIndex >= 0 ? current.items[existingIndex] : undefined
      if (!existing && current.items.length >= MAX_LIBRARY_ITEMS) throw new LibraryError('limit', 'library item limit exceeded')
      const timestamp = existing ? undefined : (input.addedAt === undefined ? now() : input.addedAt)
      const raw = {
        ...input,
        ...(existing ? { id: existing.id } : {}),
        ...(timestamp === undefined ? {} : { addedAt: timestamp }),
      }
      const item = canonicalItem(raw, { existing, strict: false, requireTimestamp: !existing })
      const items = current.items.map(cloneItem)
      if (existing) {
        if (item.pinned && !existing.pinned) {
          items.splice(existingIndex, 1)
          items.unshift(item)
        } else {
          items[existingIndex] = item
        }
      } else {
        const firstUnpinned = items.findIndex(candidate => !candidate.pinned)
        const insertAt = item.pinned ? 0 : firstUnpinned < 0 ? items.length : firstUnpinned
        items.splice(insertAt, 0, item)
      }
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    remove(id) {
      if (typeof id !== 'string') invalid('invalid item id')
      if (!current.items.some(item => item.id === id)) return snapshot()
      return commit({
        schema: LOCAL_LIBRARY_SCHEMA,
        items: current.items.filter(item => item.id !== id).map(cloneItem),
        settings: cloneSettings(current.settings),
      })
    },
    move(id, direction) {
      if (direction !== 'up' && direction !== 'down') invalid('invalid direction')
      const { index } = find(id)
      const nextIndex = direction === 'up' ? index - 1 : index + 1
      if (nextIndex < 0 || nextIndex >= current.items.length) return snapshot()
      const items = current.items.map(cloneItem)
      ;[items[index], items[nextIndex]] = [items[nextIndex], items[index]]
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    reorder(ids) {
      if (!Array.isArray(ids) || ids.length !== current.items.length) invalid('invalid item order')
      const byId = new Map(current.items.map(item => [item.id, item]))
      const seen = new Set<string>()
      const items: LibraryItem[] = []
      for (const id of ids) {
        if (typeof id !== 'string' || seen.has(id) || !byId.has(id)) invalid('invalid item order')
        seen.add(id)
        items.push(cloneItem(byId.get(id)!))
      }
      if (items.length !== current.items.length) invalid('invalid item order')
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    pin(id, pinned) {
      if (typeof pinned !== 'boolean') invalid('pinned must be a boolean')
      const { index } = find(id)
      const items = current.items.map(cloneItem)
      const [item] = items.splice(index, 1)
      item.pinned = pinned
      if (pinned) items.unshift(item)
      else items.splice(index, 0, item)
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    updateSettings(partial) {
      const settings = mergeSettings(current.settings, partial)
      return commit({
        schema: LOCAL_LIBRARY_SCHEMA,
        items: current.items.map(cloneItem),
        settings,
      })
    },
    setNote(id, note) {
      const { index } = find(id)
      const clean = multiLine(note, 'note', 4000)
      const items = current.items.map(cloneItem)
      if (clean) items[index].note = clean
      else delete items[index].note
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    setTags(id, tags) {
      const { index } = find(id)
      const clean = validateTags(tags)
      const items = current.items.map(cloneItem)
      if (clean) items[index].tags = clean
      else delete items[index].tags
      return commit({ schema: LOCAL_LIBRARY_SCHEMA, items, settings: cloneSettings(current.settings) })
    },
    exportJSON() {
      return serializeLibraryState(current, 'library export exceeds size limit')
    },
    importJSON(raw) {
      const next = parseLibraryJSON(raw)
      return commit(next)
    },
    clear() {
      const clean = clearLibrary(targetStorage)
      current = clean
      publish(current)
      return snapshot()
    },
  }
}

/** Build a delivery request fragment from a local library snapshot. */
export function libraryDeliveryDefaults(state: LibraryState) {
  return {
    ...(state.settings.target ? { target: state.settings.target } : {}),
    ...(state.settings.packageManager ? { packageManager: state.settings.packageManager } : {}),
    ...(state.settings.stack ? { stack: [...state.settings.stack] } : {}),
    ...(state.settings.styleTokens ? { styleTokens: { ...state.settings.styleTokens } } : {}),
  }
}

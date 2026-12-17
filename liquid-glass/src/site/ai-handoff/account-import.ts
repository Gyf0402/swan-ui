import { MAX_LIBRARY_ITEMS, LIBRARY_SOURCES, type LibraryItemInput } from './local-library.ts'
import { siteWrite } from '../write-policy.ts'

export type AccountBatchKind = 'saved' | 'folder' | 'board'

export type AccountBatch = {
  id: string
  kind: AccountBatchKind
  title: string
  count: number
  boardId?: string
}

export type AccountCatalog = {
  signedIn: boolean
  userId?: string
  batches: AccountBatch[]
  boardsUnavailable?: boolean
}

export type AccountBatchCandidate = {
  item: LibraryItemInput
  note?: string
  tags?: string[]
}

export type AccountBatchData = {
  candidates: AccountBatchCandidate[]
  total: number
  omitted: number
}

export type AccountImportErrorCode =
  | 'network'
  | 'signed-out'
  | 'session'
  | 'forbidden'
  | 'response'
  | 'invalid'

export class AccountImportError extends Error {
  readonly code: AccountImportErrorCode
  constructor(code: AccountImportErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'AccountImportError'
    this.code = code
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>
type JsonObject = Record<string, unknown>

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,149}$/
const SOURCE_SET = new Set<string>(LIBRARY_SOURCES)
const MAX_RESPONSE_CHARS = 2 * 1024 * 1024
const MAX_REMOTE_ITEMS = 500

function object(value: unknown): JsonObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null ? value as JsonObject : null
}

function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text ? text.slice(0, max) : undefined
}

function safeId(value: unknown): string | undefined {
  const text = clean(value, 150)
  return text && SAFE_ID.test(text) ? text : undefined
}

function safePath(value: unknown): string | undefined {
  const text = clean(value, 240)
  if (!text || !text.startsWith('/') || text.startsWith('//') || text.includes('\\')) return undefined
  return text
}

function remoteSource(value: unknown): string {
  const source = clean(value, 40)?.toLowerCase()
  if (!source) return 'unknown'
  if (SOURCE_SET.has(source)) return source
  if (source === 'creator' || source === 'work') return 'community'
  if (source === 'motion' || source === 'motion-sites' || source === 'sites') return 'motionsites'
  if (source === 'original') return 'showcase'
  return 'unknown'
}

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const ids: string[] = []
  const seen = new Set<string>()
  for (const raw of value.slice(0, MAX_REMOTE_ITEMS)) {
    const id = safeId(raw)
    if (id && !seen.has(id)) {
      seen.add(id)
      ids.push(id)
    }
  }
  return ids
}

async function jsonRequest(
  url: string,
  options: {
    fetcher: FetchLike
    signal: AbortSignal
    method?: 'GET' | 'POST'
    userId?: string
    body?: JsonObject
  },
): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body) headers['Content-Type'] = 'application/json'
  if (options.userId) headers['X-Swan-Account'] = options.userId
  let response: Response
  try {
    response = await options.fetcher(url, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      ...(options.method === 'POST' ? siteWrite : {
        mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer',
      }),
      headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: options.signal,
    })
  } catch (error) {
    if (options.signal.aborted) throw error
    throw new AccountImportError('network', 'account request failed', { cause: error })
  }
  if (response.status === 401 || response.status === 409) {
    throw new AccountImportError('session', 'account session changed')
  }
  if (response.status === 403) {
    throw new AccountImportError('forbidden', 'account request was not permitted')
  }
  if (!response.ok) {
    throw new AccountImportError('network', 'account request returned ' + response.status)
  }
  if (!response.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    throw new AccountImportError('response', 'account response was not JSON')
  }
  let text: string
  try {
    text = await response.text()
  } catch (error) {
    if (options.signal.aborted) throw error
    throw new AccountImportError('network', 'account response could not be read', { cause: error })
  }
  if (text.length > MAX_RESPONSE_CHARS) {
    throw new AccountImportError('response', 'account response was too large')
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new AccountImportError('response', 'account response was invalid JSON', { cause: error })
  }
}

export async function loadAccountCatalog(options: {
  signal: AbortSignal
  fetcher?: FetchLike
}): Promise<AccountCatalog> {
  const fetcher: FetchLike = options.fetcher ?? ((input, init) => fetch(input, init))
  const desk = object(await jsonRequest('/api/desk?optional=1', { fetcher, signal: options.signal }))
  if (!desk) throw new AccountImportError('response', 'desk response was invalid')
  if (desk.user === null || desk.user === undefined) {
    return { signedIn: false, batches: [] }
  }
  const user = object(desk.user)
  const userId = safeId(user?.id)
  if (!userId) throw new AccountImportError('response', 'account identity was invalid')

  const saved = idList(desk.saved)
  const savedSet = new Set(saved)
  const batches: AccountBatch[] = []
  if (saved.length) {
    batches.push({ id: 'saved', kind: 'saved', title: '', count: saved.length })
  }
  const folders = Array.isArray(desk.folders) ? desk.folders.slice(0, 24) : []
  for (const raw of folders) {
    const folder = object(raw)
    const id = safeId(folder?.id)
    if (!id) continue
    const items = idList(folder?.items).filter(value => savedSet.has(value))
    if (!items.length) continue
    batches.push({
      id: 'folder:' + id,
      kind: 'folder',
      title: clean(folder?.name, 42) ?? id,
      count: items.length,
    })
  }

  let boardsUnavailable = false
  try {
    const boardList = object(await jsonRequest('/api/boards', { fetcher, signal: options.signal }))
    const boards = Array.isArray(boardList?.boards) ? boardList.boards.slice(0, 24) : []
    for (const raw of boards) {
      const board = object(raw)
      const boardId = safeId(board?.id)
      const title = clean(board?.title, 80) ?? boardId
      if (!boardId || !title) continue
      const counts = object(board?.counts)
      const ready = typeof counts?.ready === 'number' && Number.isFinite(counts.ready)
        ? Math.max(0, Math.min(MAX_REMOTE_ITEMS, Math.floor(counts.ready)))
        : 0
      if (!ready) continue
      batches.push({ id: 'board:' + boardId, kind: 'board', title, count: ready, boardId })
    }
  } catch (error) {
    if (options.signal.aborted) throw error
    if (!batches.length) throw error
    boardsUnavailable = true
  }

  return { signedIn: true, userId, batches, ...(boardsUnavailable ? { boardsUnavailable } : {}) }
}

function recordCandidates(records: unknown, ids: string[]): AccountBatchCandidate[] {
  const byId = new Map<string, JsonObject>()
  if (Array.isArray(records)) {
    for (const raw of records.slice(0, MAX_REMOTE_ITEMS)) {
      const record = object(raw)
      const id = record ? safeId(record.id) : undefined
      if (record && id) byId.set(id, record)
    }
  }
  return ids.map(id => {
    const record = byId.get(id)
    const item: LibraryItemInput = {
      id,
      title: clean(record?.title, 160) ?? id,
      source: remoteSource(record?.source),
    }
    const path = safePath(record?.path)
    if (path) item.path = path
    return { item }
  })
}

function boardCandidates(manifest: unknown): { candidates: AccountBatchCandidate[]; skipped: number } {
  const root = object(manifest)
  const resources = Array.isArray(root?.resources) ? root.resources.slice(0, MAX_REMOTE_ITEMS) : []
  const candidates: AccountBatchCandidate[] = []
  const seen = new Set<string>()
  for (const raw of resources) {
    const resource = object(raw)
    const id = resource ? safeId(resource.id) : undefined
    if (!resource || !id || seen.has(id)) continue
    seen.add(id)
    const item: LibraryItemInput = {
      id,
      title: clean(resource.title, 160) ?? id,
      source: remoteSource(resource.source),
    }
    for (const [key, max] of [
      ['author', 140],
      ['originalAuthor', 140],
      ['license', 80],
      ['changes', 800],
      ['path', 240],
      ['description', 1600],
    ] as const) {
      const value = clean(resource[key], max)
      if (value) Object.assign(item, { [key]: value })
    }
    if (item.path && !safePath(item.path)) delete item.path
    const note = clean(resource.note, 1600)
    const section = clean(resource.sectionTitle, 40)
    const tags = section ? [section] : undefined
    candidates.push({ item, ...(note ? { note } : {}), ...(tags ? { tags } : {}) })
  }
  const skippedObj = object(root?.skipped)
  let skipped = 0
  if (skippedObj) {
    for (const raw of Object.values(skippedObj)) {
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        skipped += Math.min(MAX_REMOTE_ITEMS, Math.floor(raw))
      }
    }
  }
  return { candidates, skipped }
}

export async function loadAccountBatch(
  catalog: AccountCatalog,
  batch: AccountBatch,
  options: {
    locale: string
    origin: string
    signal: AbortSignal
    fetcher?: FetchLike
  },
): Promise<AccountBatchData> {
  if (!catalog.signedIn || !catalog.userId) throw new AccountImportError('signed-out', 'account is not signed in')
  if (!catalog.batches.some(value => value.id === batch.id && value.kind === batch.kind)) {
    throw new AccountImportError('invalid', 'batch is not available')
  }
  const fetcher: FetchLike = options.fetcher ?? ((input, init) => fetch(input, init))
  let candidates: AccountBatchCandidate[] = []
  let total = batch.count

  if (batch.kind === 'saved' || batch.kind === 'folder') {
    const desk = object(await jsonRequest('/api/desk?optional=1', { fetcher, signal: options.signal }))
    const user = object(desk?.user)
    if (!user || safeId(user.id) !== catalog.userId) {
      throw new AccountImportError('session', 'account session changed')
    }
    const saved = idList(desk?.saved)
    const savedSet = new Set(saved)
    let ids = saved
    let folderTag: string | undefined
    if (batch.kind === 'folder') {
      const folderId = batch.id.startsWith('folder:') ? safeId(batch.id.slice(7)) : undefined
      const folders = Array.isArray(desk?.folders) ? desk.folders : []
      const folder = folders.map(object).find(value => value && safeId(value.id) === folderId)
      ids = idList(folder?.items).filter(id => savedSet.has(id))
      folderTag = clean(folder?.name, 40)
    }
    total = ids.length
    const selected = ids.slice(0, MAX_LIBRARY_ITEMS)
    candidates = recordCandidates(desk?.records, selected)
    if (folderTag) candidates = candidates.map(candidate => ({ ...candidate, tags: [folderTag!] }))
    return { candidates, total, omitted: Math.max(0, total - selected.length) }
  }

  const boardId = batch.boardId && SAFE_ID.test(batch.boardId) ? batch.boardId : undefined
  if (!boardId) throw new AccountImportError('invalid', 'board is not available')
  const locale = ['zh', 'en', 'ko', 'ja', 'tr'].includes(options.locale) ? options.locale : 'zh'
  const origin = safeOrigin(options.origin)
  const exported = object(await jsonRequest('/api/boards', {
    fetcher,
    signal: options.signal,
    method: 'POST',
    userId: catalog.userId,
    body: { action: 'export', id: boardId, locale, ...(origin ? { origin } : {}) },
  }))
  const manifest = object(exported?.manifest)
  if (!manifest) throw new AccountImportError('response', 'board export was invalid')
  const result = boardCandidates(manifest)
  total = result.candidates.length + result.skipped
  const selected = result.candidates.slice(0, MAX_LIBRARY_ITEMS)
  return {
    candidates: selected,
    total,
    omitted: Math.max(0, result.candidates.length - selected.length) + result.skipped,
  }
}

function safeOrigin(value: string): string {
  try {
    const url = new URL(value)
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return ''
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return ''
    return url.origin
  } catch {
    return ''
  }
}

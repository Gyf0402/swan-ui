import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { segmentKeys } from '../controls/segment-keys'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { SwanSelect } from '@/site/controls/choice'
import { PACKAGE_MANAGERS, localizedPath, type Locale } from '../i18n'
import {
  AccountImportError,
  loadAccountBatch,
  loadAccountCatalog,
  type AccountBatch,
  type AccountBatchCandidate,
  type AccountCatalog,
} from './account-import'
import {
  MAX_DELIVERY_ITEMS,
  createDelivery,
  deliveryJSON,
  deliveryMarkdown,
  deliveryPrompt,
  type DeliveryAsset,
  type DeliveryDocument,
  type DeliveryItemInput,
  type DeliveryRequest,
  type DeliveryWarning,
} from './delivery'
import { targets, type Target } from './handoff'
import { describe, source as readSource } from './load'
import {
  MAX_LIBRARY_ITEMS,
  LOCAL_LIBRARY_KEY,
  LIBRARY_SOURCES,
  MAX_LIBRARY_IMPORT_BYTES,
  createLibrary,
  createMemoryStorage,
  libraryDeliveryDefaults,
  type LibraryItem,
  type LibraryItemInput,
  type LibrarySettings,
  type LibraryState,
  type LibraryStorage,
  type LibraryStore,
} from './local-library'
import { StudioIcon, type StudioIconName } from './studio-icons'
import {
  studioExtras,
  studioAccountLabels,
  studioLabels,
  studioWarningLabel,
  type StudioLabels,
} from './studio-labels'
import { deliveryZipBlob } from './zip-bundle'
import './studio.css'

const TARGET_SET = new Set<string>(targets)
const PM_SET = new Set<string>(PACKAGE_MANAGERS)
const SOURCE_SET = new Set<string>(LIBRARY_SOURCES)
const outputFormats = { prompt: deliveryPrompt, markdown: deliveryMarkdown, json: deliveryJSON }
const fieldOptics = { shadow: .45, shadowOffset: .65, shadowSoftness: 2 }
const SOURCE_MAX_FILES = 32
const SOURCE_MAX_FILE_BYTES = 64 * 1024
const SOURCE_MAX_TOTAL_BYTES = 320 * 1024
const SOURCE_CONCURRENCY = 4
const TOKEN_NAME = /^--[A-Za-z][A-Za-z0-9_-]{0,47}$/
const TOP_LEVEL_TARGETS = targets as readonly Target[]

type NoticeTone = 'ok' | 'error' | 'info'
type Notice = { tone: NoticeTone; text: string }
type StoreMode = 'loading' | 'local' | 'memory' | 'corrupt'
type OutputTab = keyof typeof outputFormats
type SourceEntry = { contents: Record<string, string>; failures: string[] }
type SourceCache = Record<string, SourceEntry>
type FetchProgress = { done: number; total: number }
type ManualCopy = { title: string; text: string }
type BuildState = { document: DeliveryDocument | null; error?: string }
type AddDetail = Record<string, unknown> & { requestId?: unknown }
type SourceJob = { itemId: string; path: string }
type ClipboardKey = 'copy' | 'markdown' | 'json' | 'cli' | 'vscode' | 'build'
type AccountPhase = 'idle' | 'loading' | 'ready' | 'importing' | 'done' | 'error'
type AccountResult = { imported: number; skipped: number; omitted: number }

function codeOf(error: unknown, fallback = 'unknown'): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const value = (error as { code?: unknown }).code
    if (typeof value === 'string' && value) return value.slice(0, 60)
  }
  return fallback
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole)
}

function errorText(t: StudioLabels, code: string): string {
  switch (code) {
    case 'invalid':
    case 'invalid-item':
    case 'invalid-option':
      return t.errorInvalid
    case 'corrupt':
      return t.errorCorrupt
    case 'limit':
      return t.errorLimit
    case 'storage':
      return t.errorStorage
    case 'quota':
      return t.errorQuota
    case 'unsupported':
      return t.errorUnsupported
    case 'empty-items':
      return t.deliveryEmpty
    default:
      return t.errorUnknown
  }
}

function oneLine(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const clean = value
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return undefined
  return clean.slice(0, max)
}

function multiLine(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const clean = value
    .replace(/[\u202a-\u202e]/g, '')
    .replace(/[\u2066-\u2069]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (!clean) return undefined
  return clean.slice(0, max)
}

function safeFilePath(value: unknown): string | undefined {
  const clean = oneLine(value, 240)
  if (!clean || clean.includes('\\') || clean.startsWith('/') || /[`<>:"|?*]/.test(clean)) return undefined
  const parts = clean.normalize('NFC').split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))) return undefined
  return parts.join('/')
}

function safeFileList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const files: string[] = []
  for (const raw of value.slice(0, 256)) {
    const path = safeFilePath(raw)
    if (path && !files.includes(path)) files.push(path)
  }
  return files.length ? files : undefined
}

function safeHttpsUrl(value: unknown): string | undefined {
  const raw = oneLine(value, 600)
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return undefined
    return (url.origin + url.pathname).slice(0, 600)
  } catch {
    return undefined
  }
}

function safePreviewUrl(value: unknown): string | undefined {
  const raw = oneLine(value, 800)
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) return undefined
    url.hash = ''
    return url.href.slice(0, 800)
  } catch {
    return undefined
  }
}

function safeRegistryPath(value: unknown): string | undefined {
  const raw = oneLine(value, 241)
  if (!raw || !raw.startsWith('/') || raw.includes('?') || raw.includes('#') || raw.includes('\\')) return undefined
  const relative = safeFilePath(raw.slice(1))
  return relative ? '/' + relative : undefined
}

function cleanTokenValue(value: unknown): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null
  const clean = oneLine(value, 180)
  if (!clean || /[;{}<>\\"'$`]/.test(clean)) return null
  if (/url\s*\(|expression\s*\(|javascript\s*:|@import/i.test(clean)) return null
  if (!/^[#(),.%+\-*/_A-Za-z0-9\s]+$/.test(clean)) return null
  return clean
}

function formatTokens(tokens: Record<string, string | number> | undefined): string {
  return Object.entries(tokens ?? {})
    .map(([name, value]) => (name.startsWith('--') ? name : '--' + name) + ': ' + String(value))
    .join('\n')
}

function parseTokensDraft(text: string): {
  tokens: Record<string, string>
  invalid: boolean
  tooMany: boolean
} {
  const tokens: Record<string, string> = {}
  const seen = new Set<string>()
  let invalid = false
  let tooMany = false
  const lines = text.split(/\r?\n/).slice(0, 180)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const split = line.search(/[:=]/)
    if (split < 1) {
      invalid = true
      continue
    }
    const rawName = line.slice(0, split).trim()
    const name = rawName.startsWith('--') ? rawName : '--' + rawName
    const value = cleanTokenValue(line.slice(split + 1).trim())
    if (!TOKEN_NAME.test(name) || seen.has(name) || value === null) {
      invalid = true
      continue
    }
    if (Object.keys(tokens).length >= 60) {
      tooMany = true
      break
    }
    seen.add(name)
    tokens[name] = value
  }
  return { tokens, invalid, tooMany }
}

function parseStackDraft(text: string): { values: string[]; invalid: boolean } {
  const parts = text.split(/[,\n，]/).map(oneLinePart).filter((part): part is string => !!part)
  const values: string[] = []
  let invalid = parts.length > 24
  for (const part of parts) {
    if (part.length > 80) {
      invalid = true
      continue
    }
    if (!values.includes(part)) values.push(part)
  }
  if (values.length > 24) invalid = true
  return { values: values.slice(0, 24), invalid }
}

function oneLinePart(value: string): string | undefined {
  return oneLine(value, 200)
}

function detailItem(detail: unknown): LibraryItemInput | null {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null
  const raw = detail as Record<string, unknown>
  const id = oneLine(raw.id, 150)
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id)) return null
  const title = oneLine(raw.title, 160)
  const source = oneLine(raw.source, 40)
  if (!title || !source || !SOURCE_SET.has(source)) return null
  const item: LibraryItemInput = { id, title, source }
  const author = oneLine(raw.author, 140)
  const originalAuthor = oneLine(raw.originalAuthor, 140)
  const license = oneLine(raw.license, 80)
  const changes = multiLine(raw.changes, 800)
  const path = oneLine(raw.path, 240)
  const description = multiLine(raw.description, 1600)
  const project = oneLine(raw.project, 160)
  const url = safeHttpsUrl(raw.url)
  const preview = safePreviewUrl(raw.preview)
  const registryPath = safeRegistryPath(raw.registryPath)
  const sourceAvailable = typeof raw.sourceAvailable === 'boolean' ? raw.sourceAvailable : undefined
  const files = sourceAvailable === false ? undefined : safeFileList(raw.files)
  const requestedEntry = safeFilePath(raw.entryFile) ?? safeFilePath(raw.file)
  const entryFile = requestedEntry && files?.includes(requestedEntry) ? requestedEntry : files?.[0]
  const file = sourceAvailable === false ? undefined : (safeFilePath(raw.file) ?? entryFile)
  const rawExportName = oneLine(raw.exportName, 80)
  const exportName = rawExportName && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rawExportName) ? rawExportName : undefined
  const dependencies = raw.dependencies
  if (author) item.author = author
  if (originalAuthor) item.originalAuthor = originalAuthor
  if (license) item.license = license
  if (changes) item.changes = changes
  if (path) item.path = path
  if (description) item.description = description
  if (project) item.project = project
  if (url) item.url = url
  if (preview) item.preview = preview
  if (registryPath) item.registryPath = registryPath
  if (sourceAvailable === false) {
    item.files = []
    item.file = ''
    item.entryFile = ''
  } else {
    if (files) item.files = files
    if (file) item.file = file
    if (entryFile) item.entryFile = entryFile
  }
  if (sourceAvailable !== undefined) item.sourceAvailable = sourceAvailable
  if (exportName) item.exportName = exportName
  if (dependencies !== undefined && dependencies !== null
    && (typeof dependencies === 'string' || typeof dependencies === 'number' || typeof dependencies === 'boolean'
      || typeof dependencies === 'object')) {
    item.dependencies = dependencies as LibraryItemInput['dependencies']
  }
  return item
}

function mergeAsset(item: LibraryItem, asset: Awaited<ReturnType<typeof describe>>): LibraryItemInput {
  const assetPreview = (asset as typeof asset & { preview?: unknown }).preview
  const next: LibraryItemInput = {
    ...item,
    title: oneLine(asset.title, 160) ?? item.title,
    source: SOURCE_SET.has(asset.source) ? asset.source : item.source,
  }
  const sourceAvailable = typeof asset.sourceAvailable === 'boolean' ? asset.sourceAvailable : undefined
  if (sourceAvailable !== undefined) next.sourceAvailable = sourceAvailable
  const files = sourceAvailable === false ? undefined : safeFileList(asset.files)
  if (sourceAvailable === false) {
    next.files = []
    next.file = ''
    next.entryFile = ''
  } else {
    if (files) next.files = files
    const entryFile = safeFilePath(asset.entryFile) ?? safeFilePath(asset.file)
    if (entryFile && (files ?? item.files)?.includes(entryFile)) next.entryFile = entryFile
    const file = safeFilePath(asset.file) ?? entryFile
    if (file) next.file = file
  }
  const fields: Array<[keyof LibraryItemInput, string | undefined]> = [
    ['author', oneLine(asset.author, 140)],
    ['originalAuthor', oneLine(asset.originalAuthor, 140)],
    ['license', oneLine(asset.license, 80)],
    ['changes', multiLine(asset.changes, 800)],
    ['project', oneLine(asset.project, 160)],
    ['path', oneLine(asset.path, 240)],
    ['description', multiLine(asset.description, 1600)],
    ['url', safeHttpsUrl(asset.url)],
    ['preview', safePreviewUrl(assetPreview)],
    ['registryPath', safeRegistryPath(asset.registryPath)],
    ['exportName', typeof asset.exportName === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,79}$/.test(asset.exportName) ? asset.exportName : undefined],
  ]
  for (const [key, value] of fields) {
    if (value !== undefined) {
      Object.assign(next, { [key]: value })
    }
  }
  if (asset.dependencies !== undefined) next.dependencies = asset.dependencies as LibraryItemInput['dependencies']
  return next
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function itemSignature(items: readonly LibraryItem[]): string {
  return items.map(item => item.id + '|' + (item.files ?? []).join(',')).join(';')
}

function iconForTool(tool: 'cli' | 'vscode'): StudioIconName {
  return tool === 'cli' ? 'terminal' : 'code'
}

function targetLabel(target: Target): string {
  switch (target) {
    case 'claude': return 'Claude Code'
    case 'codex': return 'Codex'
    case 'cursor': return 'Cursor'
    case 'replit': return 'Replit'
    case 'lovable': return 'Lovable'
    case 'bolt': return 'Bolt.new'
    case 'v0': return 'v0 by Vercel'
  }
}

function OutputCode({ text }: { text: string }) {
  // Keep large source bundles in a single text node. For shorter documents the
  // gutter is generated in CSS, so selecting the preview copies just its text.
  const content = useMemo(() => {
    if (text.length > 80_000) return text
    const lines = text.split('\n')
    if (lines.length > 1000) return text
    return lines.map((line, index) =>
      <span key={index} data-line={index + 1} data-heading={/^#{1,3} /.test(line) || undefined}>
        {line}{index < lines.length - 1 ? '\n' : ''}
      </span>)
  }, [text])
  return <pre data-numbered={typeof content !== 'string'}><code>{content}</code></pre>
}

function ImportActions({ label, children }: { label: string; children: ReactNode }) {
  return <GlassButtonGroup size="sm" aria-label={label}
    className="ais-import-actions bg-surface text-foreground dark:bg-neutral-800">
    {children}
  </GlassButtonGroup>
}

type EntryEditorProps = {
  item: LibraryItem
  index: number
  total: number
  t: StudioLabels
  source?: SourceEntry
  onMove: (id: string, direction: 'up' | 'down') => void
  onPin: (id: string, pinned: boolean) => void
  onRemove: (id: string) => void
  onSaveDetails: (id: string, note: string, tags: string[]) => boolean
}

const EntryEditor = memo(function EntryEditor({ item, index, total, t, source, onMove, onPin, onRemove, onSaveDetails }: EntryEditorProps) {
  const savedTags = (item.tags ?? []).join(', ')
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState(item.note ?? '')
  const [tagText, setTagText] = useState(savedTags)
  useEffect(() => {
    setNote(item.note ?? '')
    setTagText(savedTags)
  }, [item.id, item.note, savedTags])

  const contentCount = Object.keys(source?.contents ?? {}).length
  const failureCount = source?.failures.length ?? 0
  const fileCount = item.files?.length ?? 0
  const incompleteMeta = !item.author || !item.license
  const regionId = 'ais-entry-extra-' + index

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const tags = tagText.split(/[,，\n]/).map(value => value.trim()).filter(Boolean).slice(0, 20)
    onSaveDetails(item.id, note, tags)
  }

  const actions: Array<{
    label: string
    icon: StudioIconName
    disabled?: boolean
    pressed?: boolean
    danger?: boolean
    run: () => void
  }> = [
    {
      label: item.pinned ? t.unpin : t.pin,
      icon: 'pin',
      pressed: item.pinned === true,
      run: () => onPin(item.id, !item.pinned),
    },
    {
      label: t.moveUp,
      icon: 'up',
      disabled: index === 0,
      run: () => onMove(item.id, 'up'),
    },
    {
      label: t.moveDown,
      icon: 'down',
      disabled: index === total - 1,
      run: () => onMove(item.id, 'down'),
    },
    {
      label: t.remove,
      icon: 'trash',
      danger: true,
      run: () => onRemove(item.id),
    },
  ]

  return <article className="ais-entry" data-pinned={item.pinned === true} data-open={open} data-testid="ai-library-entry">
    <div className="ais-entry-main">
      <button className="ais-entry-copy" type="button" aria-expanded={open} aria-controls={open ? regionId : undefined}
        onClick={() => setOpen(value => !value)}>
        <StudioIcon name="file"/>
        <span className="ais-entry-title"><strong>{item.title}</strong></span>
        <StudioIcon name="chevron" size={15}/>
      </button>
      <div className="ais-entry-actions">
        {actions.map(action => <button
          key={action.icon}
          type="button"
          className="ais-icon-button"
          data-danger={action.danger || undefined}
          aria-label={action.label + ' · ' + item.title}
          title={action.label}
          aria-pressed={action.pressed === undefined ? undefined : action.pressed}
          disabled={action.disabled}
          onClick={action.run}
        ><StudioIcon name={action.icon} size={16}/></button>)}
      </div>
      <small className="ais-entry-info">
        <span>{item.source}</span>
        {item.author && <span>{item.author}</span>}
        {item.license && <span>{item.license}</span>}
        {item.project && <span>{item.project}</span>}
        {item.sourceAvailable === false
          ? <span>{t.noSourceLabel}</span>
          : fileCount > 0 && <span>{fileCount} {t.filesUnit}</span>}
        {contentCount > 0 && <span>{t.sourcesIncludedLabel} · {contentCount}</span>}
        {failureCount > 0 && <span>{t.noSourceLabel} · {failureCount}</span>}
        {incompleteMeta && <span className="ais-danger">{t.metaUnknown}</span>}
      </small>
    </div>
    {open && <form id={regionId} className="ais-entry-extra" onSubmit={save}>
      <label className="ais-field" htmlFor={'ais-note-' + index}>
        <span>{t.noteLabel}</span>
        <textarea id={'ais-note-' + index} className="ais-control sn-field" rows={2} maxLength={4000}
          value={note} placeholder={t.notePlaceholder} onChange={event => setNote(event.currentTarget.value)} />
      </label>
      <label className="ais-field" htmlFor={'ais-tags-' + index}>
        <span>{t.tagsLabel}</span>
        <input id={'ais-tags-' + index} className="ais-control sn-field" type="text" maxLength={600}
          value={tagText} placeholder={t.tagsPlaceholder} onChange={event => setTagText(event.currentTarget.value)} />
      </label>
      <div className="ais-entry-extra-foot">
        <div className="ais-entry-meta">
          {item.originalAuthor && <span>{item.originalAuthor}</span>}
          {item.changes && <span>{item.changes.slice(0, 120)}</span>}
          {item.files && item.files.length > 0 && <span>{item.entryFile ?? item.files[0]}</span>}
          {item.exportName && <span>{item.exportName}</span>}
        </div>
        <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" type="submit">
          <StudioIcon name="check" size={15}/>{t.saveDetails}
        </GlassButton>
      </div>
    </form>}
  </article>
})

export function AiStudio({ locale }: { locale: Locale }) {
  const t = studioLabels(locale)
  const extras = studioExtras(locale)
  const accountT = studioAccountLabels(locale)
  const localeRef = useRef(locale)
  localeRef.current = locale
  const labelsRef = useRef(t)
  labelsRef.current = t
  const extrasRef = useRef(extras)
  extrasRef.current = extras
  const accountLabelsRef = useRef(accountT)
  accountLabelsRef.current = accountT

  const [mode, setMode] = useState<StoreMode>('loading')
  const [initError, setInitError] = useState('')
  const [corruptRaw, setCorruptRaw] = useState('')
  const [library, setLibrary] = useState<LibraryState | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [manual, setManual] = useState<ManualCopy | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountPhase, setAccountPhase] = useState<AccountPhase>('idle')
  const [accountCatalog, setAccountCatalog] = useState<AccountCatalog | null>(null)
  const [accountBatchId, setAccountBatchId] = useState('')
  const [accountError, setAccountError] = useState('')
  const [accountProgress, setAccountProgress] = useState<FetchProgress | null>(null)
  const progressLabel = accountProgress && fill(accountT.importing, {
    done: accountProgress.done,
    total: accountProgress.total,
  })
  const [accountResult, setAccountResult] = useState<AccountResult | null>(null)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [stackDraft, setStackDraft] = useState('')
  const [tokensDraft, setTokensDraft] = useState('')
  const [projectTitle, setProjectTitle] = useState('')
  const [projectNotes, setProjectNotes] = useState('')
  const [outputTab, setOutputTab] = useState<OutputTab>('prompt')
  const [sourceCache, setSourceCache] = useState<SourceCache>({})
  const [fetching, setFetching] = useState<FetchProgress | null>(null)
  const [siteOrigin, setSiteOrigin] = useState('https://your-domain.example')
  const [lastCopied, setLastCopied] = useState<ClipboardKey | null>(null)
  const storeRef = useRef<LibraryStore | null>(null)
  const mountedRef = useRef(false)
  const manualRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const fetchAbortRef = useRef<AbortController | null>(null)
  const fetchTokenRef = useRef<symbol | null>(null)
  const accountAbortRef = useRef<AbortController | null>(null)

  const libraryItems = library?.items ?? []
  const itemsSig = useMemo(() => itemSignature(libraryItems), [libraryItems])
  const stackSpec = useMemo(() => parseStackDraft(stackDraft), [stackDraft])
  const tokenSpec = useMemo(() => parseTokensDraft(tokensDraft), [tokensDraft])
  const stackSignature = JSON.stringify(library?.settings.stack ?? [])
  const tokenSignature = JSON.stringify(library?.settings.styleTokens ?? {})

  useEffect(() => {
    if (!lastCopied) return
    const timer = window.setTimeout(() => setLastCopied(null), 2200)
    return () => window.clearTimeout(timer)
  }, [lastCopied])

  useEffect(() => {
    setSiteOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const controllers = new Set<AbortController>()
    let live = true
    let activeStore: LibraryStore | null = null
    let activeUnsubscribe: (() => void) | null = null
    const fallbackStorage = createMemoryStorage()

    function publishState(next: LibraryState) {
      if (live) setLibrary(next)
    }

    function bind(storage: LibraryStorage, nextMode: 'local' | 'memory') {
      activeUnsubscribe?.()
      activeUnsubscribe = null
      activeStore = null
      storeRef.current = null
      const next = createLibrary(storage)
      activeStore = next
      storeRef.current = next
      if (live) {
        setMode(nextMode)
        setInitError('')
        if (nextMode === 'local') setCorruptRaw('')
        setLibrary(next.state())
      }
      activeUnsubscribe = next.subscribe(publishState)
    }

    function attach() {
      let local: LibraryStorage | null = null
      try {
        local = window.localStorage
      } catch {
        local = null
      }
      if (local) {
        try {
          bind(local, 'local')
          return
        } catch (error) {
          const code = codeOf(error)
          if (code === 'corrupt' || code === 'limit') {
            activeUnsubscribe?.()
            activeUnsubscribe = null
            activeStore = null
            storeRef.current = null
            if (live) {
              let raw = ''
              try { raw = local.getItem(LOCAL_LIBRARY_KEY) ?? '' } catch { raw = '' }
              setCorruptRaw(raw)
              setInitError('corrupt')
              setMode('corrupt')
              setLibrary(null)
            }
            return
          }
        }
      }
      try {
        bind(fallbackStorage, 'memory')
      } catch (error) {
        if (live) {
          setInitError(codeOf(error))
          setMode('corrupt')
          setLibrary(null)
        }
      }
    }

    async function enrich(targetStore: LibraryStore, id: string) {
      const controller = new AbortController()
      controllers.add(controller)
      const timer = window.setTimeout(() => controller.abort(), 6500)
      try {
        const asset = await describe(id, localeRef.current, controller.signal)
        if (!live || activeStore !== targetStore) return
        const current = targetStore.state().items.find(item => item.id === id)
        if (!current) return
        const merged = mergeAsset(current, asset)
        try {
          targetStore.add(merged)
        } catch {
          const { dependencies: _dependencies, ...withoutDependencies } = merged
          try { targetStore.add(withoutDependencies) } catch { /* Keep the base entry. */ }
        }
      } catch {
        /* Metadata enrichment is best effort. The base resource remains usable offline. */
      } finally {
        window.clearTimeout(timer)
        controllers.delete(controller)
      }
    }

    function onAdd(event: Event) {
      const detail = (event as CustomEvent<AddDetail>).detail
      const requestId = detail && typeof detail === 'object' ? detail.requestId : undefined
      const reply = (ok: boolean, code?: string) => {
        window.dispatchEvent(new CustomEvent('swan-ai:library-add-result', {
          detail: { requestId, ok, ...(code ? { code } : {}) },
        }))
      }
      const store = activeStore
      if (!store) {
        reply(false, 'storage')
        return
      }
      const input = detailItem(detail)
      if (!input) {
        reply(false, 'invalid')
        if (live) setNotice({ tone: 'error', text: labelsRef.current.addMissing })
        return
      }
      try {
        store.add(input)
        reply(true)
        if (live) setNotice({ tone: 'ok', text: labelsRef.current.addResultOk })
        void enrich(store, input.id)
      } catch (error) {
        const code = codeOf(error)
        reply(false, code)
        if (live) setNotice({ tone: 'error', text: errorText(labelsRef.current, code) })
      }
    }

    function onChanged() {
      attach()
    }

    function onStorage(event: StorageEvent) {
      if (event.key === LOCAL_LIBRARY_KEY || event.key === null) attach()
    }

    attach()
    window.addEventListener('swan-ai:library-add', onAdd)
    window.addEventListener('swan-ai:library-changed', onChanged)
    window.addEventListener('storage', onStorage)
    window.dispatchEvent(new Event('swan-ai:studio-ready'))
    return () => {
      live = false
      mountedRef.current = false
      fetchAbortRef.current?.abort()
      fetchTokenRef.current = null
      for (const controller of controllers) controller.abort()
      controllers.clear()
      activeUnsubscribe?.()
      window.removeEventListener('swan-ai:library-add', onAdd)
      window.removeEventListener('swan-ai:library-changed', onChanged)
      window.removeEventListener('storage', onStorage)
      if (storeRef.current === activeStore) storeRef.current = null
      activeStore = null
    }
  }, [reloadToken])

  useEffect(() => {
    setStackDraft((library?.settings.stack ?? []).join(', '))
  }, [stackSignature])

  useEffect(() => {
    setTokensDraft(formatTokens(library?.settings.styleTokens))
  }, [tokenSignature])

  useEffect(() => {
    setSourceCache(previous => Object.keys(previous).length ? {} : previous)
  }, [itemsSig])

  useEffect(() => {
    setClearConfirm(false)
  }, [libraryItems.length])

  useEffect(() => {
    if (!manual) return
    manualRef.current?.focus()
    manualRef.current?.select()
    manualRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    })
  }, [manual])

  useEffect(() => () => {
    fetchAbortRef.current?.abort()
    fetchTokenRef.current = null
    accountAbortRef.current?.abort()
    accountAbortRef.current = null
  }, [])

  const deliveryBuild: BuildState = useMemo(() => {
    if (!library || library.items.length === 0) return { document: null }
    const selected = library.items.slice(0, MAX_DELIVERY_ITEMS)
    const stack = stackSpec.invalid ? (library.settings.stack ?? []) : stackSpec.values
    const tokens = tokenSpec.tooMany ? (library.settings.styleTokens ?? {}) : tokenSpec.tokens
    const items: DeliveryItemInput[] = selected.map((item, index) => {
      const cached = sourceCache[item.id]
      const contents = cached && Object.keys(cached.contents).length ? cached.contents : undefined
      const asset: DeliveryAsset = {
        id: item.id,
        title: item.title,
        source: item.source,
        ...(item.author ? { author: item.author } : {}),
        ...(item.originalAuthor ? { originalAuthor: item.originalAuthor } : {}),
        ...(item.license ? { license: item.license } : {}),
        ...(item.changes ? { changes: item.changes } : {}),
        ...(item.project ? { project: item.project } : {}),
        ...(item.path ? { path: item.path } : {}),
        ...(item.description ? { description: item.description } : {}),
        ...(item.url ? { url: item.url } : {}),
        ...(item.registryPath ? { registryPath: item.registryPath } : {}),
        ...(item.dependencies !== undefined ? { dependencies: item.dependencies } : {}),
        ...(item.files?.length ? { files: item.files } : {}),
        ...(item.file ? { file: item.file } : {}),
        ...(item.sourceAvailable !== undefined ? { sourceAvailable: item.sourceAvailable } : {}),
        ...(item.entryFile ? { entryFile: item.entryFile } : {}),
        ...(item.exportName ? { exportName: item.exportName } : {}),
        ...(contents ? { contents } : {}),
      }
      return {
        asset,
        ...(item.note ? { note: item.note } : {}),
        ...(item.tags?.length ? { tags: item.tags } : {}),
        includeSource: Boolean(contents),
        order: index,
      }
    })
    const defaults = libraryDeliveryDefaults(library)
    const request: DeliveryRequest = {
      ...defaults,
      items,
      order: selected.map(item => item.id),
      locale,
      target: defaults.target ?? 'codex',
      packageManager: defaults.packageManager ?? 'npm',
      stack,
      styleTokens: tokens,
      ...(projectTitle.trim() ? { title: projectTitle.trim().slice(0, 120) } : {}),
      ...(projectNotes.trim() ? { notes: projectNotes.trim().slice(0, 4000) } : {}),
    }
    try {
      return { document: createDelivery(request) }
    } catch (error) {
      return { document: null, error: codeOf(error) }
    }
  }, [library, sourceCache, stackSpec, tokenSpec, locale, projectTitle, projectNotes])

  const document = deliveryBuild.document
  // Only format the visible output during edits. A download can request a
  // different format directly from the same current document.
  const visibleText = useMemo(() => document ? outputFormats[outputTab](document) : '', [document, outputTab])

  const notify = useCallback((tone: NoticeTone, text: string) => {
    setNotice({ tone, text })
  }, [])

  const fail = useCallback((error: unknown) => {
    notify('error', errorText(labelsRef.current, codeOf(error)))
  }, [notify])

  async function putText(text: string, title: string, mark?: ClipboardKey) {
    const activeLabels = labelsRef.current
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) throw Error('clipboard')
      await navigator.clipboard.writeText(text)
      if (mark) setLastCopied(mark)
      notify('ok', activeLabels.copied)
      return true
    } catch {
      setManual({ title, text })
      notify('error', activeLabels.copyBlocked)
      return false
    }
  }

  function updateSettings(partial: Partial<LibrarySettings>): boolean {
    const store = storeRef.current
    if (!store) {
      notify('error', errorText(labelsRef.current, initError || 'storage'))
      return false
    }
    try {
      store.updateSettings(partial)
      return true
    } catch (error) {
      fail(error)
      return false
    }
  }

  function chooseTarget(value: string) {
    if (!TARGET_SET.has(value)) return
    updateSettings({ target: value as Target })
  }

  function choosePackageManager(value: string) {
    if (!PM_SET.has(value)) return
    updateSettings({ packageManager: value as LibrarySettings['packageManager'] })
  }

  function commitStack() {
    const parsed = stackSpec
    if (parsed.invalid) {
      notify('error', t.errorInvalid)
      return
    }
    updateSettings({ stack: parsed.values.length ? parsed.values : undefined })
  }

  function commitTokens() {
    const parsed = tokenSpec
    if (parsed.tooMany) {
      notify('error', t.errorInvalid)
      return
    }
    if (parsed.invalid && tokensDraft.trim() && Object.keys(parsed.tokens).length === 0) {
      notify('info', t.styleTokensInvalid)
      return
    }
    if (!updateSettings({ styleTokens: Object.keys(parsed.tokens).length ? parsed.tokens : undefined })) return
    if (parsed.invalid) notify('info', t.styleTokensInvalid)
  }

  const moveItem = useCallback((id: string, direction: 'up' | 'down') => {
    try { storeRef.current?.move(id, direction) } catch (error) { fail(error) }
  }, [fail])

  const pinItem = useCallback((id: string, pinned: boolean) => {
    try { storeRef.current?.pin(id, pinned) } catch (error) { fail(error) }
  }, [fail])

  const removeItem = useCallback((id: string) => {
    try {
      storeRef.current?.remove(id)
      setSourceCache(previous => {
        if (!(id in previous)) return previous
        const next = { ...previous }
        delete next[id]
        return next
      })
      notify('ok', t.removed)
    } catch (error) {
      fail(error)
    }
  }, [fail, notify, t])

  const saveDetails = useCallback((id: string, note: string, tags: string[]): boolean => {
    const store = storeRef.current
    if (!store) return false
    try {
      store.setNote(id, note)
      store.setTags(id, tags)
      notify('ok', t.detailsSaved)
      return true
    } catch (error) {
      fail(error)
      return false
    }
  }, [fail, notify, t])

  function accountFailure(error: unknown): string {
    if (error instanceof AccountImportError && (error.code === 'session' || error.code === 'signed-out')) {
      return accountLabelsRef.current.session
    }
    return accountLabelsRef.current.error
  }

  function closeAccount() {
    accountAbortRef.current?.abort()
    accountAbortRef.current = null
    setAccountOpen(false)
    setAccountPhase('idle')
    setAccountCatalog(null)
    setAccountBatchId('')
    setAccountError('')
    setAccountProgress(null)
    setAccountResult(null)
  }

  async function openAccount() {
    const labels = accountLabelsRef.current
    accountAbortRef.current?.abort()
    const controller = new AbortController()
    accountAbortRef.current = controller
    setAccountOpen(true)
    setImportOpen(false)
    setImportError('')
    setClearConfirm(false)
    setAccountPhase('loading')
    setAccountCatalog(null)
    setAccountBatchId('')
    setAccountError('')
    setAccountProgress(null)
    setAccountResult(null)
    try {
      const catalog = await loadAccountCatalog({ signal: controller.signal })
      if (controller.signal.aborted || !mountedRef.current || accountAbortRef.current !== controller) return
      setAccountCatalog(catalog)
      setAccountBatchId(catalog.batches[0]?.id ?? '')
      setAccountPhase('ready')
    } catch (error) {
      if (controller.signal.aborted || !mountedRef.current || accountAbortRef.current !== controller) return
      setAccountPhase('error')
      setAccountError(error instanceof AccountImportError ? accountFailure(error) : labels.error)
    } finally {
      if (accountAbortRef.current === controller) accountAbortRef.current = null
    }
  }

  function cancelAccountImport() {
    const controller = accountAbortRef.current
    if (!controller) return
    accountAbortRef.current = null
    controller.abort()
    setAccountProgress(null)
    setAccountPhase(accountCatalog ? 'ready' : 'idle')
  }

  async function startAccountImport() {
    const store = storeRef.current
    const catalog = accountCatalog
    const batch = catalog?.batches.find(value => value.id === accountBatchId)
    if (!store || !catalog || !batch || accountPhase === 'importing') return
    const labels = accountLabelsRef.current
    const controller = new AbortController()
    accountAbortRef.current?.abort()
    accountAbortRef.current = controller
    setAccountPhase('importing')
    setAccountError('')
    setAccountResult(null)
    setAccountProgress({ done: 0, total: batch.count })
    try {
      const data = await loadAccountBatch(catalog, batch, {
        locale: localeRef.current,
        origin: siteOrigin,
        signal: controller.signal,
      })
      if (controller.signal.aborted || !mountedRef.current || accountAbortRef.current !== controller) return
      const candidates = data.candidates
      const total = candidates.length
      setAccountProgress({ done: 0, total })
      let cursor = 0
      let done = 0
      let imported = 0
      let skipped = data.omitted
      const prepared: Array<Awaited<ReturnType<typeof describe>> | null> = Array.from({ length: total }, () => null)

      const prepareCandidate = async (candidate: AccountBatchCandidate, index: number): Promise<void> => {
        if (controller.signal.aborted) return
        const itemController = new AbortController()
        const cancelItem = () => itemController.abort()
        controller.signal.addEventListener('abort', cancelItem, { once: true })
        const timer = window.setTimeout(() => itemController.abort(), 7000)
        try {
          prepared[index] = await describe(candidate.item.id, localeRef.current, itemController.signal)
        } catch {
          prepared[index] = null
        } finally {
          window.clearTimeout(timer)
          controller.signal.removeEventListener('abort', cancelItem)
        }
      }

      const worker = async () => {
        while (!controller.signal.aborted) {
          const index = cursor++
          if (index >= candidates.length) return
          try {
            await prepareCandidate(candidates[index], index)
          } finally {
            if (!controller.signal.aborted) {
              done++
              if (mountedRef.current && accountAbortRef.current === controller) {
                setAccountProgress({ done, total })
              }
            }
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(SOURCE_CONCURRENCY, candidates.length) }, () => worker()))
      if (controller.signal.aborted || !mountedRef.current || accountAbortRef.current !== controller) return
      // Fetch metadata concurrently, then commit in the board's own order so imports
      // do not reorder a designer's sections according to network timing.
      const initialOrder = store.state().items.map(item => item.id)
      const newlyAdded: string[] = []
      for (let index = 0; index < candidates.length; index++) {
        const candidate = candidates[index]
        const asset = prepared[index]
        if (!asset) {
          skipped++
          continue
        }
        const currentBefore = store.state().items.find(item => item.id === candidate.item.id)
        if (!currentBefore && store.state().items.length >= MAX_LIBRARY_ITEMS) {
          skipped++
          continue
        }
        const merged = detailItem({ ...candidate.item, ...asset })
        if (!merged) {
          skipped++
          continue
        }
        const current = store.state().items.find(item => item.id === merged.id)
        if (candidate.note && !current?.note) merged.note = multiLine(candidate.note, 1600)
        if (candidate.tags?.length && !current?.tags?.length) {
          const tags = candidate.tags.map(value => oneLine(value, 40)).filter((value): value is string => Boolean(value))
          if (tags.length) merged.tags = [...new Set(tags)].slice(0, 20)
        }
        try {
          store.add(merged)
          if (!currentBefore) newlyAdded.push(merged.id)
          imported++
        } catch (error) {
          if (codeOf(error) === 'limit') skipped++
          else throw error
        }
      }
      if (newlyAdded.length > 1) {
        const state = store.state()
        const byId = new Map(state.items.map(item => [item.id, item]))
        const fresh = new Set(newlyAdded)
        const pinned = state.items.filter(item => item.pinned).map(item => item.id)
        const pinnedSet = new Set(pinned)
        const prior = initialOrder.filter(id => byId.has(id) && !fresh.has(id) && !pinnedSet.has(id))
        const listed = new Set([...pinned, ...newlyAdded, ...prior])
        const rest = state.items.map(item => item.id).filter(id => !listed.has(id))
        store.reorder([...pinned, ...newlyAdded.filter(id => byId.has(id)), ...prior, ...rest])
      }
      setAccountResult({ imported, skipped, omitted: data.omitted })
      setAccountPhase('done')
      if (imported > 0) notify('ok', fill(labels.complete, { imported, skipped }))
      else notify('error', labels.none)
    } catch (error) {
      if (controller.signal.aborted && accountAbortRef.current !== controller) return
      if (controller.signal.aborted || !mountedRef.current || accountAbortRef.current !== controller) return
      controller.abort()
      setAccountProgress(null)
      const message = error instanceof AccountImportError ? accountFailure(error) : errorText(labelsRef.current, codeOf(error))
      setAccountError(message)
      setAccountPhase('error')
      notify('error', message)
    } finally {
      if (accountAbortRef.current === controller) accountAbortRef.current = null
    }
  }

  function openImport() {
    closeAccount()
    setImportOpen(!importOpen)
    setImportError('')
    setClearConfirm(false)
  }

  async function chooseImportFile(file: File | undefined) {
    if (!file) return
    if (file.size > MAX_LIBRARY_IMPORT_BYTES) {
      setImportError(t.importLarge)
      notify('error', t.importLarge)
      return
    }
    try {
      const content = await file.text()
      setImportText(content)
      setImportError('')
    } catch {
      setImportError(t.errorUnknown)
    }
  }

  function applyImport() {
    const store = storeRef.current
    if (!store) {
      notify('error', errorText(t, initError || 'storage'))
      return
    }
    const raw = importText.trim()
    if (!raw) {
      setImportError(t.errorInvalid)
      notify('error', t.errorInvalid)
      return
    }
    if (new TextEncoder().encode(raw).byteLength > MAX_LIBRARY_IMPORT_BYTES) {
      setImportError(t.importLarge)
      notify('error', t.importLarge)
      return
    }
    try {
      const next = store.importJSON(raw)
      setStackDraft((next.settings.stack ?? []).join(', '))
      setTokensDraft(formatTokens(next.settings.styleTokens))
      setImportOpen(false)
      setImportText('')
      setImportError('')
      setSourceCache({})
      notify('ok', t.importSuccess)
    } catch (error) {
      const code = codeOf(error)
      const message = errorText(t, code)
      setImportError(message)
      notify('error', message)
    }
  }

  function exportLibrary() {
    const store = storeRef.current
    if (!store) return
    try {
      const raw = store.exportJSON()
      saveBlob(new Blob([raw], { type: 'application/json;charset=utf-8' }), 'swan-ai-library.json')
      notify('ok', extras.downloaded)
    } catch (error) {
      fail(error)
    }
  }

  function clearLibrary() {
    const store = storeRef.current
    if (!store) return
    try {
      store.clear()
      setStackDraft('')
      setTokensDraft('')
      setSourceCache({})
      setClearConfirm(false)
      notify('ok', t.clearSuccess)
    } catch (error) {
      fail(error)
    }
  }

  function recoverCorrupt() {
    try {
      window.localStorage.removeItem(LOCAL_LIBRARY_KEY)
    } catch {
      notify('error', t.errorStorage)
      return
    }
    setCorruptRaw('')
    setInitError('')
    setReloadToken(value => value + 1)
    notify('ok', t.clearSuccess)
  }

  function downloadCorruptRaw() {
    if (!corruptRaw) return
    saveBlob(new Blob([corruptRaw], { type: 'application/json;charset=utf-8' }), 'swan-ai-library-raw-backup.json')
    notify('ok', extras.downloaded)
  }

  function resetFetch() {
    fetchAbortRef.current?.abort()
    fetchAbortRef.current = null
    fetchTokenRef.current = null
    setFetching(null)
  }

  function cancelSourceFetch() {
    resetFetch()
    setSourceCache({})
    notify('info', t.cancelFetch)
  }

  async function readPublicSources() {
    if (fetching) return
    const store = storeRef.current
    const current = store?.state() ?? library
    if (!current || current.items.length === 0) return
    const selected = current.items.slice(0, MAX_DELIVERY_ITEMS)
    const jobs: SourceJob[] = []
    for (const item of selected) {
      if (item.sourceAvailable === false) continue
      const unique = [...new Set(item.files ?? [])]
      if (item.entryFile && unique.includes(item.entryFile)) {
        unique.sort((a, b) => Number(b === item.entryFile) - Number(a === item.entryFile))
      }
      for (const path of unique) jobs.push({ itemId: item.id, path })
    }
    if (!jobs.length) {
      setSourceCache({})
      notify('info', t.sourcesUnavailable)
      return
    }
    const runJobs = jobs.slice(0, SOURCE_MAX_FILES)
    const skipped = jobs.slice(SOURCE_MAX_FILES)
    const signatureAtStart = itemSignature(selected)
    const contentsByItem = new Map<string, Record<string, string>>()
    const failuresByItem = new Map<string, string[]>()
    const addContent = (job: SourceJob, text: string) => {
      const currentMap = contentsByItem.get(job.itemId) ?? {}
      currentMap[job.path] = text
      contentsByItem.set(job.itemId, currentMap)
    }
    const addFailure = (job: SourceJob, reason: string) => {
      const currentList = failuresByItem.get(job.itemId) ?? []
      currentList.push(job.path + ':' + reason)
      failuresByItem.set(job.itemId, currentList)
    }
    for (const job of skipped) addFailure(job, 'skipped')
    const token = Symbol('source-fetch')
    fetchTokenRef.current = token
    const controller = new AbortController()
    fetchAbortRef.current = controller
    setSourceCache({})
    setFetching({ done: skipped.length, total: jobs.length })
    let cursor = 0
    let completed = skipped.length
    let totalBytes = 0
    const worker = async () => {
      while (!controller.signal.aborted) {
        const index = cursor++
        if (index >= runJobs.length) return
        const job = runJobs[index]
        try {
          const text = await readSource(job.itemId, localeRef.current, job.path, controller.signal)
          if (controller.signal.aborted) return
          const size = new TextEncoder().encode(text).byteLength
          if (size > SOURCE_MAX_FILE_BYTES) {
            addFailure(job, 'too-large')
          } else if (totalBytes + size > SOURCE_MAX_TOTAL_BYTES) {
            addFailure(job, 'total-limit')
          } else {
            totalBytes += size
            addContent(job, text)
          }
        } catch {
          if (!controller.signal.aborted) addFailure(job, 'unavailable')
        } finally {
          if (!controller.signal.aborted) {
            completed++
            if (mountedRef.current && fetchTokenRef.current === token) {
              setFetching({ done: completed, total: jobs.length })
            }
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(SOURCE_CONCURRENCY, runJobs.length) }, () => worker()))
    if (fetchTokenRef.current !== token || controller.signal.aborted || !mountedRef.current) return
    fetchTokenRef.current = null
    fetchAbortRef.current = null
    setFetching(null)
    const latest = storeRef.current?.state() ?? current
    if (itemSignature(latest.items.slice(0, MAX_DELIVERY_ITEMS)) !== signatureAtStart) {
      setSourceCache({})
      notify('error', t.errorUnknown)
      return
    }
    const nextCache: SourceCache = {}
    const validIds = new Set(latest.items.map(item => item.id))
    for (const item of selected) {
      if (!validIds.has(item.id)) continue
      const contents = contentsByItem.get(item.id) ?? {}
      const failures = failuresByItem.get(item.id) ?? []
      if (Object.keys(contents).length || failures.length) nextCache[item.id] = { contents, failures }
    }
    setSourceCache(nextCache)
    const fileCount = [...contentsByItem.values()].reduce((sum, map) => sum + Object.keys(map).length, 0)
    const failedCount = [...failuresByItem.values()].reduce((sum, list) => sum + list.length, 0)
    const itemCount = contentsByItem.size
    if (failedCount > 0 && fileCount === 0) {
      notify('error', t.sourcesUnavailable)
    } else if (failedCount > 0) {
      notify('info', fill(t.sourcesPartial, { files: fileCount, failed: failedCount }))
    } else {
      notify('ok', fill(t.sourcesDone, { files: fileCount, items: itemCount }))
    }
  }

  function downloadMarkdown() {
    if (!document) return
    const markdown = outputTab === 'markdown' ? visibleText : deliveryMarkdown(document)
    saveBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), 'swan-ai-delivery.md')
    notify('ok', extras.downloaded)
  }

  function downloadJson() {
    if (!document) return
    const json = outputTab === 'json' ? visibleText : deliveryJSON(document)
    saveBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), 'swan-ai-delivery.json')
    notify('ok', extras.downloaded)
  }

  function downloadZip() {
    if (!document) return
    try {
      saveBlob(deliveryZipBlob(document), 'swan-ai-delivery.zip')
      notify('ok', extras.downloaded)
    } catch (error) {
      fail(error)
    }
  }

  const selectedAccountBatch = accountCatalog?.batches.find(batch => batch.id === accountBatchId) ?? null
  const accountBatchLabel = (batch: AccountBatch): string => {
    if (batch.kind === 'saved') return accountT.allSaved
    if (batch.kind === 'folder') return accountT.folderPrefix + ' · ' + batch.title
    return accountT.boardPrefix + ' · ' + batch.title
  }

  const selectedTarget = library?.settings.target ?? 'codex'
  const selectedPm = library?.settings.packageManager ?? 'npm'
  const origin = siteOrigin
  const toolCommands = {
    cli: [
      'npm pack ./integrations/swan-ai-cli --pack-destination ./integrations/swan-ai-cli',
      'npm install -g ./integrations/swan-ai-cli/swan-ui-ai-cli-0.1.0.tgz',
      'swan-ai --help',
      'swan-ai doctor --api ' + origin,
    ].join('\n'),
    vscode: [
      'python integrations/swan-ai-vscode/build-vsix.py',
      'code --install-extension ./integrations/swan-ai-vscode/dist/swan-ui-ai-1.0.0.vsix',
      'code --list-extensions',
    ].join('\n'),
    build: [
      'npm --prefix integrations/swan-ai-cli test',
      'npm pack ./integrations/swan-ai-cli --pack-destination ./integrations/swan-ai-cli',
      'python integrations/swan-ai-vscode/build-vsix.py',
    ].join('\n'),
  }

  async function copyToolCommand(key: 'cli' | 'vscode' | 'build') {
    await putText(toolCommands[key], t.copyCommand, key)
  }

  const warnings: DeliveryWarning[] = document?.warnings ?? []
  const sourceFiles = document?.sources.length ?? 0
  const missingMeta = libraryItems.some(item => !item.author || !item.license)

  const copyKey = outputTab === 'prompt' ? 'copy' : outputTab
  const outputLabels = { prompt: t.promptTab, markdown: t.markdownTab, json: t.jsonTab }
  const copyLabel = outputTab === 'prompt' ? t.copyPrompt : outputTab === 'markdown' ? t.copyMarkdown : t.copyJson
  const editable = mode !== 'loading' && mode !== 'corrupt' && !!library

  return <section className="ais" aria-labelledby="ais-heading" data-testid="ai-delivery-studio">
    <div className="ais-head">
      <div>
        <h2 id="ais-heading">{t.heading}</h2>
        <p>{t.intro}</p>
      </div>
      {notice && <div className="ais-notice" role={notice.tone === 'error' ? 'alert' : 'status'}
        data-tone={notice.tone} data-testid="ai-studio-notice">
        <StudioIcon name={notice.tone === 'ok' ? 'check' : 'alert'}/>
        <span>{notice.text}</span>
      </div>}
    </div>

    {mode === 'memory' && <div className="ais-notice" role="status" data-testid="ai-storage-warning">
      <StudioIcon name="alert"/><span>{t.storageFallback}</span>
    </div>}
    {manual && <div className="ais-manual" data-testid="ai-manual-copy">
      <div className="ais-manual-head">
        <strong>{t.manualTitle} · {manual.title}</strong>
        <button className="ais-icon-button" type="button" aria-label={t.close}
          onClick={() => setManual(null)}><StudioIcon name="close"/></button>
      </div>
      <p>{t.manualHint}</p>
      <textarea ref={manualRef} className="ais-control sn-field" readOnly value={manual.text} rows={6}
        aria-label={manual.title} onFocus={event => event.currentTarget.select()} />
    </div>}

    <div className="ais-grid sn-panel">
      <article className="ais-library" aria-labelledby="ais-library-heading">
        <div className="ais-bar ais-library-head">
          <h3 id="ais-library-heading" title={t.emptyHint}>
            <StudioIcon name="folder" size={18}/>
            {t.libraryTitle}
            <span className="ais-count" data-testid="ai-library-count"
              aria-label={libraryItems.length + ' ' + t.entries}>{libraryItems.length}</span>
          </h3>
          {editable && <GlassButtonGroup size="sm" className="ais-library-actions bg-surface text-foreground dark:bg-neutral-800" aria-label={t.libraryTitle}>
            <GlassButtonGroupItem className="ais-icon-button" title={t.import} aria-label={t.import}
              aria-controls={importOpen ? 'ais-library-import' : undefined} aria-expanded={importOpen} onClick={openImport}>
              <StudioIcon name="upload"/>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem className="ais-icon-button" title={t.export} aria-label={t.export} onClick={exportLibrary}>
              <StudioIcon name="download"/>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
            <GlassButtonGroupItem className="ais-icon-button" title={t.clear} aria-label={t.clear} data-danger
              aria-controls={clearConfirm ? 'ais-library-clear' : undefined}
              disabled={!libraryItems.length} aria-expanded={clearConfirm} onClick={() => setClearConfirm(!clearConfirm)}>
              <StudioIcon name="trash"/>
            </GlassButtonGroupItem>
          </GlassButtonGroup>}
        </div>

        {mode === 'loading' && <div className="ais-loading" aria-busy="true">{t.loading}</div>}

        {mode === 'corrupt' && <div className="ais-corrupt" role="alert" data-testid="ai-library-corrupt">
          <strong>{t.corruptTitle}</strong>
          <p>{t.corruptDesc}</p>
          <div className="sn-actions">
            {corruptRaw && <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" onClick={downloadCorruptRaw}>
              <StudioIcon name="download"/>{extras.rawBackup}
            </GlassButton>}
            <GlassButton size="sm" material="tinted" className="ais-btn ais-danger bg-surface dark:bg-neutral-800" onClick={recoverCorrupt}>
              <StudioIcon name="refresh"/>{t.recoverStorage}
            </GlassButton>
          </div>
          {initError && initError !== 'corrupt' && <p role="status">{errorText(t, initError)}</p>}
        </div>}

        {editable && <>
          {clearConfirm && <div className="ais-confirm" id="ais-library-clear">
            <GlassButtonGroup size="sm" className="ais-import-actions bg-surface text-foreground dark:bg-neutral-800" aria-label={t.clear}>
              <GlassButtonGroupItem className="ais-danger" onClick={clearLibrary}>
                <StudioIcon name="trash"/>{fill(t.clearConfirm, { n: libraryItems.length })}
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator/>
              <GlassButtonGroupItem onClick={() => setClearConfirm(false)}>{t.cancel}</GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>}

          {importOpen && <div className="ais-import" data-testid="ai-import-panel" id="ais-library-import">
            <div className="ais-import-head">
              <div>
                <h3>{t.importTitle}</h3>
                <p>{t.importHint}</p>
              </div>
              <button className="ais-icon-button" type="button" aria-label={t.close}
                onClick={() => { setImportOpen(false); setImportError('') }}><StudioIcon name="close" size={16}/></button>
            </div>
            <input ref={fileRef} className="ais-visually-hidden" type="file" accept=".json,application/json,text/plain"
              tabIndex={-1} onChange={event => {
                void chooseImportFile(event.currentTarget.files?.[0])
                event.currentTarget.value = ''
              }} />
            <textarea className="ais-control sn-field" aria-label={t.importPaste} value={importText}
              placeholder={t.importPlaceholder} onChange={event => { setImportText(event.currentTarget.value); setImportError('') }} />
            {importError && <p role="alert">{importError}</p>}
            <ImportActions label={t.importTitle}>
              <GlassButtonGroupItem onClick={() => fileRef.current?.click()}>
                <StudioIcon name="upload" size={16}/>{t.importFile}
              </GlassButtonGroupItem>
              <GlassButtonGroupItem className="text-kind-improved" disabled={!importText.trim()} onClick={applyImport}>
                <StudioIcon name="check" size={16}/>{t.importConfirm}
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator/>
              <GlassButtonGroupItem onClick={() => { setImportOpen(false); setImportText(''); setImportError('') }}>{t.cancel}</GlassButtonGroupItem>
            </ImportActions>
          </div>}

          {libraryItems.length === 0 ? <div className="ais-empty" data-testid="ai-library-empty">
            <strong>{t.emptyTitle}</strong>
            <p>{t.emptyDesc}</p>
          </div> : <div className="ais-library-list" data-testid="ai-library-list">
            {libraryItems.map((item, index) => <EntryEditor
              key={item.id}
              item={item}
              index={index}
              total={libraryItems.length}
              t={t}
              source={sourceCache[item.id]}
              onMove={moveItem}
              onPin={pinItem}
              onRemove={removeItem}
              onSaveDetails={saveDetails}
            />)}
          </div>}
          <div className="ais-library-foot">
            <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" data-testid="ai-account-import-toggle"
              aria-controls={accountOpen ? 'ais-account-import' : undefined} aria-expanded={accountOpen} disabled={accountPhase === 'importing'}
              onClick={() => { if (accountOpen) closeAccount(); else void openAccount() }}>
              <StudioIcon name="folder"/>{accountT.toggle}
            </GlassButton>
            <span className="ais-local" title={t.libraryDesc}>
              <StudioIcon name="shield" size={14}/>{t.localOnly}
            </span>
          </div>

          {accountOpen && <div className="ais-import ais-account" data-testid="ai-account-import-panel" id="ais-account-import">
            <div className="ais-import-head">
              <div>
                <h3>{accountT.title}</h3>
                <p>{accountT.desc}</p>
              </div>
              <button className="ais-icon-button" type="button" aria-label={accountT.close}
                onClick={closeAccount}><StudioIcon name="close" size={16}/></button>
            </div>
            <p className="ais-account-privacy"><StudioIcon name="shield" size={15}/>{accountT.privacy}</p>

            {accountPhase === 'loading' && <p className="ais-account-status" role="status" data-testid="ai-account-status">
              {accountT.checking}
            </p>}

            {accountPhase === 'error' && <div className="ais-account-state">
              <p role="alert" data-testid="ai-account-error">{accountError || accountT.error}</p>
              <ImportActions label={accountT.title}>
                <GlassButtonGroupItem onClick={() => void openAccount()}>
                  <StudioIcon name="refresh" size={16}/>{accountT.retry}
                </GlassButtonGroupItem>
                <GlassButtonGroupSeparator/>
                <GlassButtonGroupItem onClick={closeAccount}>{accountT.close}</GlassButtonGroupItem>
              </ImportActions>
            </div>}

            {accountPhase === 'ready' && accountCatalog && (
              !accountCatalog.signedIn
                ? <div className="ais-account-state" data-testid="ai-account-signed-out">
                    <p role="status">{accountT.signedOut}</p>
                    <ImportActions label={accountT.title}>
                      <GlassButtonGroupItem asChild>
                        <a className="text-kind-improved" href={localizedPath('/dashboard', locale)}>{accountT.signIn}</a>
                      </GlassButtonGroupItem>
                      <GlassButtonGroupSeparator/>
                      <GlassButtonGroupItem onClick={() => void openAccount()}>
                        <StudioIcon name="refresh" size={16}/>{accountT.retry}
                      </GlassButtonGroupItem>
                    </ImportActions>
                  </div>
                : <>
                    {accountCatalog.boardsUnavailable && <p className="ais-account-warning" role="status">
                      <StudioIcon name="alert" size={15}/>{accountT.boardsUnavailable}
                    </p>}
                    {accountCatalog.batches.length === 0
                      ? <p className="ais-account-status" role="status" data-testid="ai-account-empty">
                          {accountT.empty}
                        </p>
                      : <div className="ais-account-picker">
                          <div className="ais-field" id="ais-account-batch" data-testid="ai-account-batch">
                            <span>{accountT.select}</span>
                            <SwanSelect aria-label={accountT.select} value={accountBatchId} onValueChange={setAccountBatchId}>
                              {accountCatalog.batches.map(batch => <option key={batch.id} value={batch.id}>
                                {accountBatchLabel(batch)} ({batch.count})
                              </option>)}
                            </SwanSelect>
                          </div>
                          <ImportActions label={accountT.title}>
                            <GlassButtonGroupItem className="text-kind-improved" disabled={!selectedAccountBatch}
                              data-testid="ai-account-start" onClick={() => void startAccountImport()}>
                              <StudioIcon name="download" size={16}/>{accountT.start}
                            </GlassButtonGroupItem>
                            <GlassButtonGroupSeparator/>
                            <GlassButtonGroupItem onClick={closeAccount}>{accountT.close}</GlassButtonGroupItem>
                          </ImportActions>
                        </div>}
                  </>
            )}

            {accountPhase === 'importing' && accountProgress && <div className="ais-account-progress"
              data-testid="ai-account-progress">
              <p role="status">{progressLabel}</p>
              <div className="ais-progress" role="progressbar" aria-label={progressLabel ?? undefined}
                aria-valuemin={0} aria-valuemax={Math.max(1, accountProgress.total)}
                aria-valuenow={Math.min(accountProgress.done, accountProgress.total)}>
                <span style={{ width: (accountProgress.total
                  ? Math.min(100, accountProgress.done / accountProgress.total * 100)
                  : 0) + '%' }} />
              </div>
              <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" onClick={cancelAccountImport}>
                {accountT.cancel}
              </GlassButton>
            </div>}

            {accountPhase === 'done' && accountResult && <div className="ais-account-state"
              data-testid="ai-account-result">
              <p role="status">{fill(accountT.complete, {
                imported: accountResult.imported,
                skipped: accountResult.skipped,
              })}</p>
              {accountResult.omitted > 0 && <p className="ais-account-note">
                {fill(accountT.omitted, { omitted: accountResult.omitted })}
              </p>}
              <ImportActions label={accountT.title}>
                <GlassButtonGroupItem onClick={() => void openAccount()}>
                  <StudioIcon name="refresh" size={16}/>{accountT.retry}
                </GlassButtonGroupItem>
                <GlassButtonGroupSeparator/>
                <GlassButtonGroupItem onClick={closeAccount}>{accountT.close}</GlassButtonGroupItem>
              </ImportActions>
            </div>}
          </div>}

          <section className="ais-settings" aria-labelledby="ais-settings-heading">
            <h3 id="ais-settings-heading">{t.settingsTitle}</h3>
            <div className="ais-settings-grid">
              <div className="ais-field" id="ais-target">
                <span>{t.projectTarget}</span>
                <SwanSelect aria-label={t.projectTarget} value={selectedTarget} onValueChange={chooseTarget}>
                  {TOP_LEVEL_TARGETS.map(target =>
                    <option key={target} value={target}>{targetLabel(target)}</option>)}
                </SwanSelect>
              </div>
              <div className="ais-field" id="ais-pm">
                <span>{t.packageManager}</span>
                <SwanSelect aria-label={t.packageManager} value={selectedPm} onValueChange={choosePackageManager}>
                  {PACKAGE_MANAGERS.map(pm => <option key={pm} value={pm}>{pm}</option>)}
                </SwanSelect>
              </div>
              {libraryItems.length > 0 && <>
                <label className="ais-field" htmlFor="ais-project-title">
                  <span>{t.workspaceTitle}</span>
                  <GlassInput id="ais-project-title" className="ais-control w-full bg-surface text-foreground dark:bg-neutral-800"
                    material="tinted" optics={fieldOptics} clearable={false} type="text" maxLength={120}
                    value={projectTitle} placeholder={t.workspaceTitlePlaceholder}
                    onValueChange={setProjectTitle} />
                </label>
                <label className="ais-field" htmlFor="ais-project-notes">
                  <span>{t.workspaceNotes}</span>
                  <textarea id="ais-project-notes" className="ais-control sn-field" rows={2} maxLength={4000}
                    value={projectNotes} placeholder={t.workspaceNotesPlaceholder}
                    onChange={event => setProjectNotes(event.currentTarget.value)} />
                </label>
              </>}
              <label className="ais-field" htmlFor="ais-stack">
                <span>{t.stack} <small>{t.stackHint}</small></span>
                <GlassInput id="ais-stack" className="ais-control w-full bg-surface text-foreground dark:bg-neutral-800"
                  material="tinted" optics={fieldOptics} clearable={false} type="text" autoComplete="off"
                  value={stackDraft} placeholder="React 19, Next.js, Tailwind CSS"
                  onValueChange={setStackDraft}
                  onBlur={commitStack}
                  onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }} />
              </label>
              <label className="ais-field" htmlFor="ais-tokens">
                <span>{t.styleTokens} <small>{t.styleTokensHint}</small></span>
                <textarea id="ais-tokens" className="ais-control sn-field" rows={2} spellCheck={false}
                  value={tokensDraft} placeholder={'--brand: #285efa\n--radius: 18px'}
                  onChange={event => setTokensDraft(event.currentTarget.value)}
                  onBlur={commitTokens} />
              </label>
            </div>
          </section>
        </>}
      </article>

      <article className="ais-delivery" aria-labelledby="ais-output-heading">
        <div className="ais-bar ais-output-head" onKeyDown={segmentKeys}>
          <h3 id="ais-output-heading">{t.output}</h3>
          {document && <>
            <GlassTabs className="ais-tabs" size="sm" aria-label={t.output} value={outputTab} onValueChange={setOutputTab}
              options={(Object.keys(outputFormats) as OutputTab[]).map(value => ({ value, label: outputLabels[value] }))} />
            <GlassButton size="sm" material="tinted" className="ais-btn ais-copy bg-foreground text-background"
              data-testid={'ai-copy-' + outputTab} title={copyLabel} aria-label={copyLabel}
              onClick={() => putText(visibleText, copyLabel, copyKey)}>
              <StudioIcon name={lastCopied === copyKey ? 'check' : 'copy'}/>
              <span className="ais-copy-label">{copyLabel}</span>
            </GlassButton>
          </>}
        </div>

        {!document && !deliveryBuild.error && <div className="ais-empty" data-testid="ai-delivery-empty">
          <StudioIcon name="file" size={32}/>
          <strong>{t.deliveryEmpty}</strong>
          <p>{t.sourcePrivacy}</p>
        </div>}

        {deliveryBuild.error && <div className="ais-corrupt" role="alert">
          <strong>{t.deliveryTitle}</strong>
          <p>{errorText(t, deliveryBuild.error)}</p>
        </div>}

        {document && <>
          {libraryItems.length > MAX_DELIVERY_ITEMS && <div className="ais-notice" data-testid="ai-delivery-limit">
            <StudioIcon name="alert"/><span>{extras.deliveryLimit}</span>
          </div>}
          {missingMeta && <div className="ais-notice" data-testid="ai-meta-warning">
            <StudioIcon name="alert"/><span>{t.missingMetaWarning}</span>
          </div>}
          <div key={outputTab} className="ais-code" role="region" id={'ais-output-' + outputTab}
            aria-label={t.output + ' · ' + outputLabels[outputTab]} tabIndex={0} data-testid="ai-output-code">
            <OutputCode text={visibleText}/>
          </div>
          <div className="ais-output-actions">
            <GlassButtonGroup size="sm" aria-label={t.output} className="ais-downloads bg-surface text-foreground dark:bg-neutral-800">
              <GlassButtonGroupItem onClick={downloadMarkdown} aria-label={t.downloadMd} title={t.downloadMd}>
                <StudioIcon name="download"/><span>{t.downloadMd}</span><span aria-hidden="true" className="ais-format">MD</span>
              </GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={downloadJson} aria-label={t.downloadJson} title={t.downloadJson}>
                <StudioIcon name="download"/><span>{t.downloadJson}</span><span aria-hidden="true" className="ais-format">JSON</span>
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator/>
              <GlassButtonGroupItem data-testid="ai-download-zip" onClick={downloadZip} aria-label={t.downloadZip} title={t.downloadZip}>
                <StudioIcon name="download"/><span>{t.downloadZip}</span><span aria-hidden="true" className="ais-format">ZIP</span>
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>

          <section className="ais-plan" data-testid="ai-delivery-plan" aria-labelledby="ais-plan-heading">
            <h3 id="ais-plan-heading">
              {t.deliveryTitle}
              <span className="ais-count" data-testid="ai-delivery-count">{document.summary.items}</span>
            </h3>
            <dl className="ais-plan-summary">
              <dt>{t.dependencyOrder}</dt>
              <dd>{document.items.map(item => item.title).join(' → ')}</dd>
              <dt>{t.dependencies}</dt>
              <dd>
                {document.dependencies.order.join(', ') || t.noDeps}
                {document.dependencies.missing.length > 0 && <span className="ais-danger"> {t.missingDeps}</span>}
              </dd>
            </dl>
            <details className="ais-plan-details">
              <summary>{t.installCommand}</summary>
              <div className="ais-plan-details-body">
                {document.dependencies.installCommand
                  ? <pre>{document.dependencies.installCommand}</pre>
                  : <p>{document.dependencies.notes.join(' ') || t.noDeps}</p>}
                {document.dependencies.install.length > 0 && <ul>
                  {document.dependencies.install.map(dep => <li key={dep.name}>
                    <strong>{dep.name}</strong>{dep.ranges.length ? ' · ' + dep.ranges.join(' / ') : ''}
                    {dep.requiredBy.length ? ' · ' + dep.requiredBy.join(', ') : ''}
                  </li>)}
                </ul>}
                {document.styleTokens.length > 0 && <>
                  <p>{t.styleTokens}</p>
                  <pre>{document.styleTokens.map(token =>
                    token.name + ': ' + token.value + ';' + (token.itemId ? ' /* ' + token.itemId + ' */' : '')).join('\n')}</pre>
                </>}
              </div>
            </details>
            <details className="ais-plan-details">
              <summary>{t.tasks} · {t.checklist}</summary>
              <div className="ais-plan-details-body">
                <ol>
                  {document.tasks.map(task => <li key={task.itemId}>
                    <strong>{task.title}</strong> · {task.instruction}
                    {task.acceptance.length > 0 && <ul>{task.acceptance.map(line => <li key={line}>{line}</li>)}</ul>}
                  </li>)}
                </ol>
                <p>{t.checklist}</p>
                <ul>{document.checklist.map(item => <li key={item.id}>{item.label}</li>)}</ul>
              </div>
            </details>
            <details className="ais-plan-details">
              <summary>{t.fileTree} · {document.files.length}</summary>
              <div className="ais-plan-details-body">
                {document.files.length ? <ul>
                  {document.files.map(file => <li key={file.path}>
                    <code>{file.path}</code>{file.items.length ? ' · ' + file.items.join(', ') : ''}
                  </li>)}
                </ul> : <p>{t.noSourceLabel}</p>}
                <p>{t.attribution}</p>
                <pre>{document.attribution.project + ' · ' + document.attribution.author + ' · '
                  + document.attribution.license + '\n' + document.attribution.url + '\n' + t.upstreamNote}</pre>
              </div>
            </details>
          </section>

          {warnings.length > 0 && <section className="ais-warnings" data-testid="ai-delivery-warnings">
            <h4>{t.warnings} <span className="ais-count">{warnings.length}</span></h4>
            <ul className="ais-warning-list">
              {warnings.slice(0, 12).map((warning, index) => <li key={warning.code + ':' + (warning.itemId ?? '') + ':' + index}>
                <StudioIcon name="alert" size={15}/>
                <span>{studioWarningLabel(warning.code, locale)}
                  {warning.itemId ? ' · ' + warning.itemId : ''}
                  {warning.detail ? ' · ' + warning.detail : ''}</span>
              </li>)}
            </ul>
          </section>}

          <div className="ais-source-box">
            <p>{t.sourcePrivacy}</p>
            <div className="ais-source-actions sn-actions">
              {!fetching ? <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" data-testid="ai-read-sources"
                disabled={libraryItems.length === 0} onClick={() => void readPublicSources()}>
                <StudioIcon name="refresh"/>{t.fetchSources}
              </GlassButton> : <>
                <GlassButton size="sm" material="tinted" className="ais-btn bg-surface ais-danger dark:bg-neutral-800" onClick={cancelSourceFetch}>
                  <StudioIcon name="close"/>{t.cancelFetch}
                </GlassButton>
                <span role="status">{fill(t.fetchingSources, { done: fetching.done, total: fetching.total })}</span>
              </>}
              {sourceFiles > 0 && <span className="ais-source-count">
                {t.sourcesIncludedLabel} · {sourceFiles}
              </span>}
            </div>
          </div>
        </>}
      </article>
    </div>

    <section className="ais-tools" aria-labelledby="ais-tools-heading">
      <div className="ais-tools-head">
        <h2 id="ais-tools-heading">{t.toolsTitle}</h2>
        <GlassButton size="sm" material="tinted" className="ais-btn bg-surface text-foreground dark:bg-neutral-800" onClick={() => copyToolCommand('build')}>
          <StudioIcon name={lastCopied === 'build' ? 'check' : 'copy'}/>
          {t.buildPackages}
        </GlassButton>
      </div>
      <p className="ais-tools-desc">{t.toolsDesc}</p>
      {(['cli', 'vscode'] as const).map(tool => {
        const isCli = tool === 'cli'
        const name = isCli ? t.cliName : t.vscodeName
        return <article className="ais-tool" key={tool} data-testid={'ai-tool-' + tool}>
          <div className="ais-tool-info">
            <h3><StudioIcon name={iconForTool(tool)} size={18}/>{name}</h3>
            <p>{isCli ? t.cliDesc : t.vscodeDesc}</p>
            <small>{isCli ? t.cliFeatures : t.vscodeFeatures}</small>
          </div>
          <div className="ais-tool-command">
            <div className="ais-tool-command-head">
              <span>{isCli ? t.installCli : t.installExtension}</span>
              <button className="ais-icon-button" type="button" data-testid={'ai-copy-' + tool}
                aria-label={t.copyCommand + ' · ' + name} title={t.copyCommand}
                onClick={() => void copyToolCommand(tool)}>
                <StudioIcon name={lastCopied === tool ? 'check' : 'copy'}/>
              </button>
            </div>
            <pre><code>{toolCommands[tool]}</code></pre>
          </div>
        </article>
      })}
      <div className="ais-tool ais-config">
        <div className="ais-tool-info">
          <h3>{t.configTitle}</h3>
          <p>{t.configHint}</p>
        </div>
        <dl className="ais-config-examples">
          <dt>{t.cliConfig}</dt>
          <dd><code>swan-ai doctor --api {origin}</code></dd>
          <dt>{t.vscodeConfig}</dt>
          <dd><code>"swanUi.apiUrl": "{origin}"</code></dd>
        </dl>
      </div>
      <div className="ais-tools-foot">
        <span><StudioIcon name="shield" size={14}/>{t.noUpload}</span>
        <span data-testid="ai-attribution-note">{t.upstreamNote}</span>
      </div>
    </section>
  </section>
}

'use strict'

const {
  LOCALES,
  SOURCE_VALUES_WITH_ALL,
  MAX_QUERY_LENGTH,
  MAX_ID_LENGTH,
  MAX_FILE_LENGTH,
  MAX_RESPONSE_BYTES,
  MAX_SOURCE_BYTES,
} = require('./constants.cjs')

class ApiError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = details.status
    this.detail = details.detail || ''
  }
}

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

function normalizeApiBase(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new ApiError('not-configured', 'No API URL configured')
  const input = raw.trim()
  if (input.length > 2048 || /[\u0000-\u0020\u007f]/.test(input)) {
    throw new ApiError('invalid-url', 'API URL contains invalid characters')
  }
  if (input.includes('\\') || /%(?:0[0-9a-f]|1[0-9a-f]|7f|2e|2f|5c)/i.test(input)) {
    throw new ApiError('invalid-url', 'API URL contains an encoded path separator')
  }
  const rawPath = input.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '').split(/[?#]/, 1)[0]
  if (/(?:^|\/)\.{1,2}(?:\/|$)/.test(rawPath)) {
    throw new ApiError('invalid-url', 'API URL contains a dot segment')
  }
  let parsed
  try {
    parsed = new URL(input)
  } catch {
    throw new ApiError('invalid-url', 'API URL cannot be parsed')
  }
  if (parsed.username || parsed.password) throw new ApiError('invalid-url', 'API URL must not contain credentials')
  if (parsed.search || parsed.hash || /[?#]/.test(input)) throw new ApiError('invalid-url', 'API URL must not contain a query or fragment')
  if (parsed.pathname.startsWith('//')) throw new ApiError('invalid-url', 'API URL must not start with a double slash')
  const loopback = isLoopbackHost(parsed.hostname)
  if (parsed.protocol === 'http:') {
    if (!loopback) throw new ApiError('invalid-url', 'HTTP is allowed only for loopback development addresses')
  } else if (parsed.protocol !== 'https:') {
    throw new ApiError('invalid-url', 'API URL must use HTTPS')
  }
  if (!parsed.hostname || parsed.hostname.length > 253) throw new ApiError('invalid-url', 'API host is invalid')
  const pathname = parsed.pathname.replace(/\/+$/, '')
  return {
    origin: parsed.origin,
    pathname: pathname === '' ? '' : pathname,
    href: parsed.origin + (pathname === '' ? '' : pathname),
    loopback,
    secure: parsed.protocol === 'https:',
  }
}

function endpointUrl(base, endpoint, params = {}) {
  const safeEndpoint = String(endpoint || '')
  if (!/^\/api\/ai\/(?:overview|search|item)$/.test(safeEndpoint)) {
    throw new ApiError('invalid-endpoint', 'Unsupported API endpoint')
  }
  const url = new URL(base.origin)
  url.pathname = (base.pathname || '') + safeEndpoint
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    url.searchParams.set(key, String(value))
  }
  return url
}

function boundedNumber(value, fallback, min, max, label) {
  if (value === undefined || value === null) return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError('invalid-parameter', `Invalid ${label}`)
  }
  return parsed
}

function validateLocale(locale) {
  if (!LOCALES.includes(locale)) throw new ApiError('invalid-parameter', 'Unsupported locale')
  return locale
}

function cleanQuery(value) {
  if (typeof value !== 'string') throw new ApiError('invalid-parameter', 'Search query must be text')
  const trimmed = value.trim()
  if (trimmed.length > MAX_QUERY_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed)) {
    throw new ApiError('invalid-parameter', 'Search query is too long or contains control characters')
  }
  return trimmed
}

function cleanId(value) {
  if (typeof value !== 'string' || !value.length || value.length > MAX_ID_LENGTH ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(value)) {
    throw new ApiError('invalid-parameter', 'Invalid resource id')
  }
  return value
}

function cleanFile(value) {
  if (typeof value !== 'string' || !value.length || value.length > MAX_FILE_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(value)) {
    throw new ApiError('invalid-parameter', 'Invalid source file name')
  }
  return value
}

function cleanSource(value) {
  if (!SOURCE_VALUES_WITH_ALL.includes(value)) throw new ApiError('invalid-parameter', 'Unsupported source filter')
  return value
}

function cleanDetail(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

function errorDetailFromBody(bytes) {
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: false }).decode(bytes))
    if (value && typeof value === 'object') {
      for (const key of ['error', 'message', 'detail']) {
        if (typeof value[key] === 'string') return cleanDetail(value[key])
      }
    }
  } catch {
    return cleanDetail(new TextDecoder('utf-8', { fatal: false }).decode(bytes))
  }
  return ''
}

async function readLimitedBytes(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    try {
      await response.body?.cancel?.()
    } catch {
      // The response can already be closed or locked; the size error still stands.
    }
    throw new ApiError('too-large', 'Response exceeds size limit')
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader()
    const chunks = []
    let total = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value || typeof value.byteLength !== 'number') continue
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => {})
          throw new ApiError('too-large', 'Response exceeds size limit')
        }
        chunks.push(Buffer.from(value))
      }
    } finally {
      reader.releaseLock?.()
    }
    return Buffer.concat(chunks, total)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.byteLength > maxBytes) throw new ApiError('too-large', 'Response exceeds size limit')
  return buffer
}

async function fetchJson(base, endpoint, params, options = {}) {
  const timeoutMs = boundedNumber(options.timeoutMs, 8000, 500, 30000, 'timeout')
  const maxBytes = boundedNumber(options.maxBytes, MAX_RESPONSE_BYTES, 1024, MAX_RESPONSE_BYTES, 'response size')
  const url = endpointUrl(base, endpoint, params)
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  let response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timer)
    if (timedOut || error?.name === 'AbortError') throw new ApiError('timeout', 'Request timed out')
    throw new ApiError('network', 'Network request failed')
  }
  try {
    if (response.status >= 300 && response.status < 400) {
      response.body?.cancel?.().catch?.(() => {})
      throw new ApiError('redirect', 'Redirects are not allowed', { status: response.status })
    }
    if (!response.ok) {
      let detail = ''
      try {
        const bytes = await readLimitedBytes(response, 8192)
        detail = errorDetailFromBody(bytes)
      } catch {
        detail = ''
      }
      throw new ApiError('http', `HTTP ${response.status}`, { status: response.status, detail })
    }
    const type = String(response.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase()
    if (type !== 'application/json') {
      response.body?.cancel?.().catch?.(() => {})
      throw new ApiError('invalid-json', 'Response is not JSON')
    }
    const bytes = await readLimitedBytes(response, maxBytes)
    let value
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      throw new ApiError('invalid-json', 'Response JSON is invalid')
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError('invalid-json', 'Response JSON has an unexpected shape')
    }
    return value
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (timedOut || error?.name === 'AbortError') throw new ApiError('timeout', 'Request timed out')
    throw new ApiError('network', 'Network response failed')
  } finally {
    clearTimeout(timer)
  }
}

function createClient(rawApiUrl, settings = {}) {
  let base
  function getBase() {
    if (!base) base = normalizeApiBase(rawApiUrl)
    return base
  }
  const options = () => ({
    timeoutMs: boundedNumber(settings.timeoutMs, 8000, 500, 30000, 'timeout'),
    maxBytes: MAX_RESPONSE_BYTES,
  })
  return {
    base: () => ({ ...getBase() }),
    async overview() {
      const raw = await fetchJson(getBase(), '/api/ai/overview', {}, options())
      const total = Number(raw.total)
      return {
        total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : 0,
        counts: raw.counts && typeof raw.counts === 'object' && !Array.isArray(raw.counts) ? { ...raw.counts } : {},
        mcp: typeof raw.mcp === 'string' ? raw.mcp : null,
        publicMcp: typeof raw.publicMcp === 'string' ? raw.publicMcp : null,
        index: typeof raw.index === 'string' ? raw.index : null,
      }
    },
    async search(params = {}) {
      const locale = validateLocale(params.locale || 'zh')
      const q = cleanQuery(params.q ?? '')
      const source = cleanSource(params.source || 'all')
      const offset = boundedNumber(params.offset, 0, 0, 1000000, 'offset')
      const limit = boundedNumber(params.limit, 12, 1, 30, 'limit')
      const raw = await fetchJson(getBase(), '/api/ai/search', { q, source, locale, offset, limit }, options())
      if (!Array.isArray(raw.items)) throw new ApiError('invalid-json', 'Search response is missing items')
      const total = Number(raw.total)
      return {
        total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : raw.items.length,
        items: raw.items,
      }
    },
    async item(params = {}) {
      const id = cleanId(params.id)
      const locale = validateLocale(params.locale || 'zh')
      const offset = boundedNumber(params.offset, 0, 0, 20000000, 'offset')
      const limit = boundedNumber(params.limit, 40000, 1, 40000, 'limit')
      const query = { id, locale, offset, limit }
      if (params.file !== undefined) query.file = cleanFile(params.file)
      return fetchJson(getBase(), '/api/ai/item', query, options())
    },
    async source(params = {}) {
      const id = cleanId(params.id)
      const locale = validateLocale(params.locale || 'zh')
      let file = params.file === undefined ? undefined : cleanFile(params.file)
      let total = 0
      let content = ''
      let first = null
      let offset = 0
      for (let page = 0; page < 11; page += 1) {
        const data = await fetchJson(getBase(), '/api/ai/item', {
          id, locale, ...(file ? { file } : {}), offset, limit: 40000,
        }, options())
        if (!first) first = data
        if (!file && typeof data.file === 'string') file = cleanFile(data.file)
        const chunk = typeof data.content === 'string' ? data.content : ''
        const declaredTotal = Number(data.total)
        total = Number.isFinite(declaredTotal) && declaredTotal >= 0 ? Math.floor(declaredTotal) : chunk.length
        if (total > MAX_SOURCE_BYTES) throw new ApiError('source-too-large', 'Source exceeds size limit')
        if (typeof data.offset === 'number' && data.offset !== offset) {
          throw new ApiError('invalid-json', 'Source response offset mismatch')
        }
        content += chunk
        offset += chunk.length
        if (offset >= total) return { meta: first, file, content, total }
        if (!chunk.length) throw new ApiError('invalid-json', 'Source response made no progress')
      }
      throw new ApiError('source-too-large', 'Source requires too many pages')
    },
  }
}

function normalizeSafeUrl(raw, { allowLoopbackHttp = true } = {}) {
  if (typeof raw !== 'string' || !raw || raw.length > 2048) return null
  try {
    const url = new URL(raw)
    if (url.username || url.password) return null
    if (url.protocol === 'https:') return url.href
    if (url.protocol === 'http:' && allowLoopbackHttp && isLoopbackHost(url.hostname)) return url.href
    return null
  } catch {
    return null
  }
}

function normalizePreviewUrl(raw, { allowLoopbackHttp = true } = {}) {
  const safe = normalizeSafeUrl(raw, { allowLoopbackHttp })
  if (!safe) return null
  const url = new URL(safe)
  const allowed = new URLSearchParams()
  const item = url.searchParams.get('item')
  const project = url.searchParams.get('project')
  if (item && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,149}$/.test(item)) allowed.set('item', item)
  if (project && /^[a-z0-9][a-z0-9-]{0,79}$/.test(project)) allowed.set('project', project)
  url.search = allowed.toString()
  url.hash = ''
  return url.href
}

module.exports = {
  ApiError,
  isLoopbackHost,
  normalizeApiBase,
  endpointUrl,
  fetchJson,
  createClient,
  normalizeSafeUrl,
  normalizePreviewUrl,
  validateLocale,
  cleanId,
  cleanFile,
  cleanQuery,
  cleanSource,
}

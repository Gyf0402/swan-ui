import { createHash } from 'node:crypto'

const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi
const MODES = new Set(['compatibility', 'strict', 'report-only'])

function attribute(attributes, name) {
  const expression = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\\x60]+))`,
    'i',
  )
  const match = expression.exec(attributes)
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null
}

function executableType(value) {
  if (value == null || value.trim() === '') return true
  return /^(?:module|(?:text|application)\/(?:javascript|ecmascript))$/i.test(value.trim())
}

// Browsers normalize the HTML input stream before CSP hashes the script text:
// CRLF/CR becomes LF, and U+0000 becomes U+FFFD. Generated stream payloads can
// legitimately contain escaped binary text that materializes as a raw NUL.
function parserText(value) {
  return value.replace(/\r\n?/g, '\n').replace(/\0/g, '\uFFFD')
}

// Returns complete CSP source expressions such as "'sha256-...'". The browser
// hashes the exact script body, including whitespace, before matching them.
export function inlineScriptHashes(html) {
  if (typeof html !== 'string') throw new TypeError('HTML 内容无效。')
  const hashes = new Set()
  for (const match of html.matchAll(SCRIPT_RE)) {
    const attributes = match[1]
    if (attribute(attributes, 'src') != null) continue
    if (!executableType(attribute(attributes, 'type'))) continue
    const digest = createHash('sha256').update(parserText(match[2]), 'utf8').digest('base64')
    hashes.add(`'sha256-${digest}'`)
  }
  return [...hashes]
}

function cspToken(value, label) {
  if (typeof value !== 'string' || !value || value.length > 256 ||
      /[\r\n;]/.test(value)) {
    throw new TypeError(`${label} 无效。`)
  }
  return value
}

function scriptSourceHashes(values) {
  if (!Array.isArray(values)) throw new TypeError('scriptHashes 必须是数组。')
  const output = new Set()
  for (const item of values) {
    if (typeof item !== 'string') throw new TypeError('脚本哈希无效。')
    const raw = item.trim().replace(/^'|'$/g, '')
    if (!/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
      throw new TypeError('脚本哈希格式无效。')
    }
    output.add(`'${raw}'`)
  }
  if (output.size > 4096) throw new RangeError('脚本哈希数量超出限制。')
  return output
}

// compatibility keeps dynamically generated srcdoc previews working because
// they inherit this document's policy. strict removes all inline execution and
// is intended for a future managed preview origin. report-only emits the
// strict policy under Content-Security-Policy-Report-Only.
export function contentSecurityPolicy({
  html = '',
  mode = 'compatibility',
  scriptHashes = [],
  secure = false,
  reportUri = '',
} = {}) {
  if (!MODES.has(mode)) throw new RangeError('CSP 模式无效。')
  if (typeof html !== 'string') throw new TypeError('HTML 内容无效。')
  const effectiveMode = mode === 'report-only' ? 'strict' : mode
  const tokens = new Set([...scriptSourceHashes(scriptHashes), ...inlineScriptHashes(html)])
  if (effectiveMode === 'compatibility') {
    tokens.clear()
    tokens.add("'unsafe-inline'")
  }
  const script = ["'self'", ...tokens]
  const directives = [
    ["default-src", ["'self'"]],
    ["base-uri", ["'none'"]],
    ["object-src", ["'none'"]],
    ["frame-ancestors", ["'none'"]],
    ["form-action", ["'self'"]],
    ["script-src", script],
    ["script-src-elem", script],
    ["script-src-attr", effectiveMode === 'compatibility' ? ["'unsafe-inline'"] : ["'none'"]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", 'data:', 'blob:']],
    ["font-src", ["'self'", 'data:']],
    ["media-src", ["'self'", 'data:', 'blob:']],
    ["connect-src", ["'self'"]],
    ["worker-src", ["'self'", 'blob:']],
    ["frame-src", ["'self'", 'blob:', 'data:']],
    ["manifest-src", ["'self'"]],
  ]
  if (secure) directives.push(['upgrade-insecure-requests', []])
  if (reportUri) directives.push(['report-uri', [cspToken(reportUri, 'reportUri')]])
  return directives.map(([name, values]) => values.length ? `${name} ${values.join(' ')}` : name).join('; ')
}

export const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=(self)',
  'bluetooth=()',
  'browsing-topics=()',
  'camera=()',
  'clipboard-read=()',
  'clipboard-write=(self)',
  'display-capture=()',
  'fullscreen=(self)',
  'geolocation=()',
  'gyroscope=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'picture-in-picture=(self)',
  'publickey-credentials-get=(self)',
  'serial=()',
  'usb=()',
].join(', ')

export function securityHeaders({
  html = undefined,
  mode = 'compatibility',
  secure = false,
  production = false,
  csp = true,
  reportUri = '',
  hsts = true,
  hstsMaxAge = 31_536_000,
  includeSubDomains = true,
  preload = false,
  extraScriptHashes = [],
} = {}) {
  if (!MODES.has(mode)) throw new RangeError('CSP 模式无效。')
  if (!Number.isSafeInteger(hstsMaxAge) || hstsMaxAge < 0) throw new RangeError('HSTS 时长无效。')
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': PERMISSIONS_POLICY,
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Origin-Agent-Cluster': '?1',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'X-XSS-Protection': '0',
  }
  if (csp && html !== undefined) {
    const policy = contentSecurityPolicy({
      html,
      mode,
      scriptHashes: extraScriptHashes,
      secure: secure && production,
      reportUri,
    })
    headers[mode === 'report-only'
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy'] = policy
  }
  if (hsts && secure && production && hstsMaxAge > 0) {
    headers['Strict-Transport-Security'] = [
      `max-age=${hstsMaxAge}`,
      ...(includeSubDomains ? ['includeSubDomains'] : []),
      ...(preload ? ['preload'] : []),
    ].join('; ')
  }
  return headers
}

export function applySecurityHeaders(response, options = {}, {overwrite = false} = {}) {
  if (!response || typeof response.setHeader !== 'function') {
    throw new TypeError('响应对象无效。')
  }
  const headers = securityHeaders(options)
  for (const [name, value] of Object.entries(headers)) {
    if (!overwrite && response.getHeader?.(name) != null) continue
    response.setHeader(name, value)
  }
  return headers
}

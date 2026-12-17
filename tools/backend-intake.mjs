import { isUtf8 } from 'node:buffer'

export const backendRoot = /^backend(?:\/|$)/i
export const backendMaxBytes = 1024 * 1024
export const sqlFile = /\.(?:p?sql|pgsql)(?:[._-]|$)/i

const migration = /^backend\/apps\/api\/migrations\/(\d{6})_[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/
const query = /^backend\/apps\/api\/internal\/([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\/queries\/[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/
const manifest = /^backend\/(?:services\/compiler|tools\/fixture)\/package(?:-lock)?\.json$/
const source = [
  /^backend\/(?:(?:apps\/api|services\/compiler|tools\/fixture)\/)?README(?:\.en)?\.md$/,
  /^backend\/apps\/api\/go\.(?:mod|sum)$/,
  /^backend\/apps\/api\/(?:[a-z][a-z0-9_-]*\/)*[a-z][a-z0-9_]*\.go$/,
  /^backend\/(?:services\/compiler|tools\/fixture)\/(?:[a-z][a-z0-9_-]*\/)*[a-z][a-z0-9_-]*(?:\.test)?\.mjs$/,
  /^backend\/tools\/(?:check|contracts)(?:\.test)?\.mjs$/,
  manifest,
]
const restricted = [
  /(?:^|\/)(?:private|data|uploads?|storage|backups?|snapshots?|dumps?|exports?|logs?|secrets?|credentials?|ssh|aws|gnupg|kube|docker)(?:[._/-]|$)/i,
  /(?:^|\/)(?:node_modules|vendor|dist|build|target|out|bin|obj|coverage|tmp|temp|env|prod|production|local|runtime)(?:[._/-]|$)/i,
  /(?:^|\/)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|\/|$)/i,
  /(?:[._/-])(?:backup|bak|dump|export|private_key|id_rsa|id_ed25519|secret|credentials|prod|production|local)(?:[._/-]|$)/i,
]

function checkManifest(path, text) {
  let doc
  try { doc = JSON.parse(text) } catch { return 'invalid Node manifest' }
  if (path.endsWith('/package.json')) {
    if (doc?.private !== true || doc.type !== 'module') return 'expected a private Node module'
    if (Object.keys(doc.scripts ?? {}).some(key => !['test', 'start'].includes(key))) return 'unexpected package script'
    for (const key of ['dependencies', 'optionalDependencies', 'devDependencies', 'peerDependencies']) {
      for (const version of Object.values(doc[key] ?? {})) {
        if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(-[a-z0-9.]+)?$/.test(version)) return 'unlocked dependency'
      }
    }
    return
  }
  if (doc?.lockfileVersion !== 3 || !doc.packages?.['']) return 'invalid package lock'
  for (const [name, row] of Object.entries(doc.packages)) {
    if (!name) continue
    if (!name.startsWith('node_modules/') || name.split('/').includes('..') ||
        !/^https:\/\/registry\.npmjs\.org\/[A-Za-z0-9@._/-]+\.tgz$/.test(row?.resolved) ||
        !/^sha512-[A-Za-z0-9+/=]+$/.test(row?.integrity)) return 'non-registry dependency or missing checksum'
  }
}

const sensitiveText = [
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bsk-[\w-]{20,}/,
  /\b(?:postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/[^\s/]+@/i,
  /\b(?:postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/(?!(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#\s"']|$))(?:[a-z\d]|\[)/i,
  /\b(?:[\w-]{1,64}[_-])?(?:(?:pg)?password|passwd|api[_-]?key|access[_-]?token|auth[_-]?token|secret(?:[_-]?key)?|private[_-]?key|database_url)["']?[ \t]*[:=][ \t]*["']?[^\s"'$<>]{4,}/i,
  /\b(?:[\w-]{1,64}[_-])?token["']?[ \t]*[:=][ \t]*(?:["'][^"'\s$<>]+["']|[\w.-]{8,})/i,
  /\bbearer\s+[\w./+=-]{8,}/i,
  /^[ \t]*--[ \t]*(?:PostgreSQL database dump|MySQL dump|Dumped (?:from|by)|Data for Name:|SQLite dump)/im,
  /(?:^|;)[ \t]*\\?copy\b[^;]{0,8192}\b(?:from|to)\s+(?:stdin\b|stdout\b|program\b|['"])/im,
  /(?:^|;)[ \t]*insert\s+into\s+[^;]{0,8192}\bvalues\s*\(\s*['"\d]/im,
  /^[ \t]*\\(?:connect|restrict|unrestrict|\.)(?:\s|$)/im,
  /^(?:PGDMP|SQLite format 3)/,
]

// Parse a deliberately small SQL subset. Ignore comments and mask literals and
// quoted identifiers before examining statement boundaries and $1 parameters.
function sections(text, functionBody = false) {
  const result = [{ body: '' }]
  const token = /--[^\n]*|\/\*|'|"|\$(?:[a-z_]\w*)?\$/gi
  let end = 0, block = false
  for (let match; (match = token.exec(text)); ) {
    const current = result.at(-1)
    current.body += text.slice(end, match.index)
    const [start] = match
    if (start.startsWith('--')) {
      if (/^--\s*(?:\+goose\b|name\s*:)/i.test(start)) {
        const prefix = text.slice(text.lastIndexOf('\n', match.index) + 1, match.index)
        if (functionBody || prefix.trim()) return
        const header = start.trimEnd()
        if (header === '-- +goose StatementBegin' || header === '-- +goose StatementEnd') {
          if (!current.header?.startsWith('-- +goose ') || block === header.endsWith('Begin')) return
          block = !block
        } else {
          if (block) return
          result.push({ header, body: '' })
        }
      }
    } else if (start === '/*') {
      const delimiter = /\/\*|\*\//g
      delimiter.lastIndex = token.lastIndex
      let depth = 1
      while (depth) {
        const next = delimiter.exec(text)
        if (!next) return
        depth += next[0] === '/*' ? 1 : -1
      }
      token.lastIndex = delimiter.lastIndex
      current.body += ' '
    } else {
      const close = text.indexOf(start, token.lastIndex)
      if (close < 0) return
      token.lastIndex = close + start.length
      if (block && start.startsWith('$')) {
        // Keep a function's internal semicolons out of its CREATE statement,
        // but inspect the body separately for data writes and dynamic SQL.
        const parsed = sections(text.slice(match.index + start.length, close), true)
        if (!parsed || /\b(?:insert|update|delete|merge|truncate|copy|execute|call|perform)\b/i.test(parsed[0].body)) return
        current.body += ' \0 ' // A marker that cannot occur in accepted UTF-8 source.
      } else {
        current.body += start === '"' ? ' identifier ' : ' ? '
      }
    }
    end = token.lastIndex
  }
  if (block) return
  result.at(-1).body += text.slice(end)
  return result
}

const schemaChange = /^(?:(?:create(?: or replace)?|drop|alter)\s+(?:schema|table|(?:unique\s+)?index|view|type|sequence|function|trigger|domain|policy)|revoke\s+[a-z]+(?:[ ,]+[a-z]+)*\s+on)\s+\S/i
const queryStart = /^(?:select|insert\s+into|update|delete\s+from)\s+\S/i

function parameterized(statement) {
  if (!queryStart.test(statement) || /\b(?:copy|into\s+(?:out|dump)file)\b/i.test(statement)) return false
  const params = new Set()
  for (const [, id] of statement.matchAll(/(?<![\p{L}\p{N}_$])\$(\d+)(?![\p{L}\p{N}_$])/gu)) {
    if (id.startsWith('0')) return false
    params.add(Number(id))
  }
  if (!params.size || [...params].some(id => id > params.size)) return false
  if (/^select\b/i.test(statement)) return !/\binto\b/i.test(statement)
  // Keep string and numeric literals and multi-row inserts out of write queries.
  return !statement.includes('?') && !/(?<![\w$])\d+(?!\w)|\)\s*,\s*\(/.test(statement)
}

function checkSql(text, area, names) {
  const [preamble, ...parts] = sections(text) ?? []
  if (!preamble || preamble.body.trim() || !parts.length) return 'expected standalone SQL directives'
  if (!area && (parts.length !== 2 || parts[0].header !== '-- +goose Up' || parts[1].header !== '-- +goose Down')) {
    return 'expected one Goose Up followed by one Down'
  }
  for (const { header, body } of parts) {
    const statements = body.split(';').map(s => s.trim())
    if (statements.pop() || !statements.length || statements.some(s => !s)) return 'expected complete SQL statements'
    if (!area) {
      for (const statement of statements) {
        if (!schemaChange.test(statement) ||
            (/^create(?: or replace)?\s+function\b/i.test(statement) && !/\bas\s+\0/i.test(statement)) ||
            /\b(?:insert\s+into|delete\s+from|truncate|copy|values|merge\s+into)\b/i.test(statement) ||
            (!/^create(?: or replace)?\s+view\b/i.test(statement) && /\b(?:select|as\s+(?:table|execute))\b/i.test(statement))) {
          return 'expected schema changes only'
        }
      }
      continue
    }
    const name = /^-- name: ([A-Z][A-Za-z0-9]*) :(?:one|many|exec|execrows)$/.exec(header)?.[1]
    const key = area + '/' + name
    if (!name || names.has(key) || statements.length !== 1) return 'invalid or duplicate sqlc query'
    if (!parameterized(statements[0])) return 'expected a parameterized sqlc query'
    names.add(key)
  }
}

// State is local to one Git index. The caller handles Git modes, ignored paths,
// portable names and object reads. Never return filenames, snippets or parser errors.
export function createBackendIntake() {
  const paths = new Set(), names = new Set()
  let lastVersion = 0
  return {
    pathIssue(path) {
      const key = path.toLowerCase()
      if (paths.has(key)) return 'duplicate backend path'
      paths.add(key)
      if (restricted.some(rule => rule.test(path))) return 'remove private or generated backend files'
      if (!sqlFile.test(path)) {
        if (!source.some(rule => rule.test(path))) return 'unexpected backend file'
        return
      }
      const version = migration.exec(path)?.[1]
      if (version) {
        if (Number(version) <= lastVersion) return 'out-of-order or repeated migration number'
        lastVersion = Number(version)
      } else if (!query.test(path)) return 'SQL files are prohibited outside the approved backend paths'
    },
    contentIssue(path, data) {
      if (!data || data.length > backendMaxBytes) return 'backend file exceeds 1 MiB'
      if (!isUtf8(data) || data.includes(0)) return 'binary or non-UTF-8 backend content'
      const text = data.toString().replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')
      if (/[^\P{Cc}\t\n]/u.test(text)) return 'binary control characters in backend content'
      if (text.trimStart().startsWith('version https://git-lfs.github.com/spec/')) return 'external binary pointer'
      if (sensitiveText.some(rule => rule.test(text))) return 'possible credential or data export'
      if (manifest.test(path)) return checkManifest(path, text)
      if (sqlFile.test(path)) return checkSql(text, query.exec(path)?.[1], names)
    },
  }
}

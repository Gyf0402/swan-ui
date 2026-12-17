import { spawnSync } from 'node:child_process'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const maxBytes = 10 * 1024 * 1024
const privateDirectory = /(?:^|\/)(?:\.data|\.tmp[^/]*|\.local|\.ssh|\.aws|\.gnupg|backups?|snapshots?|imports|uploads|node_modules|secrets?)(?:\/|$)/i
const privateFile = /^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.gitcredentials|\.git-credentials|\.gitmodules|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:key|pem|cer|crt|p12|pfx|ovpn|log|tmp|local|swan\.json|zip|7z|rar|tgz|tar(?:\.gz)?))$/i
// Keep database sources and artifacts out of the public index, including compound extensions.
const sqlFile = /\.sql(?:\.|$)/i
const databaseFile = /\.(?:db(?:-.*)?|sqlite.*|dump|bak|backup|snapshot)(?:\.|$)/i
const credentialFile = /(?:^|[._-])(?:credentials?|secrets?|service[-_]?account|private[-_]?key)(?:[._-]config)?\.(?:jsonc?|ya?ml|toml|ini|conf|env)$/i
const runtimeConfig = /(?:^|[._-])(?:local|production|runtime|operations|ops)(?:[._-]config)?\.(?:jsonc?|ya?ml|toml|ini|conf|env)$/i
const personalPath = /(?:\b[a-z]:[\\/]+(?:users|[^\\/\r\n]+[\\/]+(?:桌面|desktop))[\\/]+|(?:^|[\s"'=(])(?:file:\/\/)?\/(?:Users|home)\/[\w.-]+\/)/im
const handbook = /^(?:(?:README|CONTRIBUTING)(?:\.en)?|(?:docs|components|content)\/.+)\.md$/i

function pathIssue({ path, mode, stage }, ignored) {
  if (stage !== '0') return 'resolve the Git conflict'
  if (!['100644', '100755'].includes(mode)) return 'symlinks and submodules are prohibited'
  if (/[<>:"|?*\\\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(path) ||
      path.split('/').some(part => !part || /[. ]$/.test(part))) return 'use a portable repository-relative path'
  const name = posix.basename(path)
  if (sqlFile.test(name)) return 'SQL files are prohibited in this public repository'
  if (databaseFile.test(name)) return 'remove databases, dumps and backups'
  if (ignored.has(path)) return 'remove ignored file from the index'
  const workflow = /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)
  if (privateDirectory.test(path) || credentialFile.test(name) || (!workflow && runtimeConfig.test(name)) ||
      (privateFile.test(name) && path !== 'deploy/.env.example')) {
    return 'remove private data, credentials, local configuration or generated files'
  }
}

// Inline links and images, including <paths with spaces>, escaped punctuation and titles.
const inlineLink = /\]\(\s*(?:<([^<>\n]+)>|((?:\\.|[^\\\s()]|\((?:\\.|[^\\()])*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g
const htmlTag = /<(a|img|source)(?=\s|\/?>)(?:[^<>"']|"[^"]*"|'[^']*')*>/gi
const htmlAttribute = /\s([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/g
const linkAttribute = { a: 'href', img: 'src', source: 'srcset' }

function proseLines(text) {
  let fence
  const mask = match => match.replace(/[^\n]/g, ' ')
  const lines = text.replace(/<!--[\s\S]*?-->/g, mask)
    .replace(/<(pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, mask)
    .split(/\r?\n/)
  return lines.map(line => {
    const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = undefined
      return ''
    }
    if (marker) { fence = marker; return '' }
    return line.replace(/(\x60+).*?\1/g, ' ')
  })
}

function checkLinks(path, text, paths, report) {
  function check(line, url, kind) {
    const target = url.trim().split(/[?#]/, 1)[0]
    if (!target || /^(?:[a-z][\w+.-]*:|\/)/i.test(target)) return
    let relative
    try { relative = decodeURIComponent(target) }
    catch { report(line, 'invalid URL encoding in ' + kind + ' link'); return }
    const resolved = posix.join(posix.dirname(path), relative).replace(/\/$/, '')
    if (!paths.has(resolved)) report(line, 'relative ' + kind + ' link has no tracked target')
  }

  const lines = proseLines(text)
  for (const [i, prose] of lines.entries()) {
    for (const [, angle, plain] of prose.matchAll(inlineLink)) {
      check(i + 1, (angle ?? plain).replace(/\\(.)/g, '$1'), 'Markdown')
    }
  }

  // Tags may span lines. Track the attribute's location without logging its value.
  const prose = lines.join('\n')
  let offset = 0, line = 1
  for (const tag of prose.matchAll(htmlTag)) {
    const name = linkAttribute[tag[1].toLowerCase()]
    for (const attr of tag[0].matchAll(htmlAttribute)) {
      if (attr[1].toLowerCase() !== name) continue
      let url = (attr[2] ?? attr[3] ?? attr[4]).trim().replaceAll('&amp;', '&')
      if (name === 'srcset') {
        if (url.includes(',')) continue // Only single-candidate picture sources.
        url = url.replace(/\s+(?:\d+w|\d+(?:\.\d+)?x)$/i, '')
      }
      const position = tag.index + attr.index + 1
      line += prose.slice(offset, position).split('\n').length - 1
      offset = position
      check(line, url, 'HTML ' + name)
    }
  }
}

// Keep all content access behind the path and mode checks, even for forced additions.
export function checkRepository(entries, ignored, readBlobs) {
  const errors = []
  const allowed = []
  const paths = new Set(['.'])
  for (const [i, entry] of entries.entries()) {
    const issue = pathIssue(entry, ignored)
    // A rejected path can itself contain private data. Use its one-based Git index position.
    if (issue) { errors.push('Index entry ' + (i + 1) + ' - ' + issue); continue }
    allowed.push(entry)
    paths.add(entry.path)
    for (let dir = posix.dirname(entry.path); dir !== '.'; dir = posix.dirname(dir)) paths.add(dir)
  }
  for (const { path, data } of readBlobs(allowed)) {
    const report = (line, message) => errors.push(JSON.stringify(path) + (line ? ':' + line : '') + ' ' + message)
    if (!data) { report(0, 'file exceeds 10 MiB'); continue }
    if (data.includes(0)) continue
    const text = data.toString('utf8')
    const match = personalPath.exec(text)
    if (match) report(text.slice(0, match.index).split('\n').length, 'replace personal path with a relative path')
    if (handbook.test(path)) checkLinks(path, text, paths, report)
  }
  return errors
}

function git(args, input) {
  const result = spawnSync('git', args, {
    cwd: fileURLToPath(new URL('..', import.meta.url)), input,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
    maxBuffer: 32 * 1024 * 1024,
  })
  if (result.status !== 0) throw new Error('Git read failed')
  return result.stdout
}

// Use object IDs from the index. Never follow working-tree paths or read unstaged edits.
function* readIndexBlobs(entries) {
  if (!entries.length) return
  const ids = rows => rows.map(row => row.oid + '\n').join('')
  const sizes = git(['cat-file', '--batch-check=%(objectsize)'], ids(entries)).toString().trim().split('\n')
  let batch = [], bytes = 0
  function* flush() {
    const output = git(['cat-file', '--batch'], ids(batch))
    let offset = 0
    for (const { path, oid, size } of batch) {
      const start = output.indexOf(10, offset) + 1
      if (!start || output.toString('ascii', offset, start - 1) !== oid + ' blob ' + size) throw new Error('Bad blob')
      yield { path, data: output.subarray(start, start + size) }
      offset = start + size + 1
    }
    batch = []
    bytes = 0
  }
  for (const [i, entry] of entries.entries()) {
    const size = Number(sizes[i])
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('Bad blob size')
    if (size > maxBytes) { yield { path: entry.path }; continue }
    if (bytes + size > maxBytes || batch.length >= 1000) yield* flush()
    batch.push({ ...entry, size })
    bytes += size
  }
  if (batch.length) yield* flush()
}

if (import.meta.main) {
  try {
    const list = args => git(['ls-files', '-z', ...args]).toString().split('\0').filter(Boolean)
    const entries = list(['--stage']).map(record => {
      const [, mode, oid, stage, path] = /^(\d+) ([a-f0-9]+) (\d)\t(.+)$/s.exec(record)
      return { mode, oid, stage, path }
    })
    const ignored = new Set(list(['--cached', '--ignored', '--exclude-standard']))
    const errors = checkRepository(entries, ignored, readIndexBlobs)
    if (!entries.length) errors.push('No tracked files. Stage the source files before checking.')
    for (const error of errors) console.error(error)
    if (errors.length) process.exitCode = 1
    else console.log('Repository check passed for ' + entries.length + ' tracked files.')
  } catch {
    console.error('Cannot check Git index. Verify Git is installed and all staged objects are available locally.')
    process.exitCode = 1
  }
}

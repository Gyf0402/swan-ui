import { TARGET_INFO, TARGETS, UPSTREAM, language, promptWords } from './i18n.mjs'

function stripUnsafe(value, max = 600) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function cleanUrl(raw, { includeLoopback = false } = {}) {
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return undefined
    const loopback = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname.toLowerCase())
    if (loopback && !includeLoopback) return undefined
    if (url.protocol === 'http:' && !loopback) return undefined
    return url.origin + url.pathname
  } catch {
    return undefined
  }
}

export function safeFence(content, languageName = 'json') {
  let longest = 0
  for (const match of String(content).matchAll(/`+/g)) longest = Math.max(longest, match[0].length)
  return '`'.repeat(Math.max(3, longest + 1)) + languageName
}

export function usesLiquidGlassUpstream(item) {
  return item?.source === 'glass'
    || /^liquid glass ui$/i.test(stripUnsafe(item?.project, 240))
    || /^\/?r\/[a-z0-9-]+\.json$/.test(item?.registryPath || '')
}

export function attributionFor(item) {
  const upstream = usesLiquidGlassUpstream(item)
  return {
    catalogue: 'Swan UI',
    resource: {
      id: item.id,
      title: stripUnsafe(item.title, 400),
      author: stripUnsafe(item.author, 400) || 'unknown — do not reassign authorship',
      license: stripUnsafe(item.license, 120) || 'not specified — verify before reuse',
      source: item.source,
      originalAuthor: stripUnsafe(item.originalAuthor, 400) || undefined,
      changes: stripUnsafe(item.changes, 1200) || undefined,
      sourceUrl: cleanUrl(item.url),
    },
    ...(upstream ? {
      upstream: {
        project: UPSTREAM.project,
        author: UPSTREAM.author,
        license: UPSTREAM.license,
        url: UPSTREAM.url,
      },
    } : {}),
  }
}

function briefFor(item, locale, settings, target, offline) {
  const localTool = ['claude', 'codex', 'cursor'].includes(target)
  const includeLoopback = !!settings?.api?.local && localTool
  const remoteApi = settings?.api && !settings.api.local
  const preview = includeLoopback || remoteApi ? cleanUrl(item.preview, { includeLoopback }) : undefined
  const files = item.files.slice(0, 30)
  const attribution = attributionFor(item)
  return {
    deliverySchema: 'swan-ai-handoff/1',
    catalogue: 'Swan UI',
    resource: {
      id: item.id,
      source: item.source,
      title: item.title,
      description: item.description,
      author: attribution.resource.author,
      originalAuthor: attribution.resource.originalAuthor,
      license: attribution.resource.license,
      changes: attribution.resource.changes,
      sourceUrl: attribution.resource.sourceUrl,
      project: stripUnsafe(item.project, 240) || undefined,
      category: stripUnsafe(item.category, 240) || undefined,
      platform: stripUnsafe(item.platform, 240) || undefined,
      entryFile: item.entryFile || undefined,
      exportName: item.exportName || undefined,
      files,
      ...(item.files.length > files.length ? { filesOmitted: item.files.length - files.length } : {}),
      ...(item.dependencies?.length ? { dependencies: item.dependencies } : {}),
      ...(item.related?.length ? { related: item.related.slice(0, 20) } : {}),
      ...(item.sourceAvailable === false ? { sourceAvailable: false } : {}),
      ...(item.untrustedContent ? { untrustedContent: true } : {}),
    },
    attribution,
    locale: language(locale),
    target: target ? TARGET_INFO[target].name : undefined,
    ...(offline ? { dataFreshness: 'offline metadata cache; source files are not cached' } : {}),
    ...(preview ? { preview } : {}),
  }
}

export function generatePrompt(item, { locale = 'zh', target = 'codex', settings = {}, offline = false } = {}) {
  if (!TARGETS.includes(target)) throw new Error('Unsupported target')
  const lang = language(locale)
  const t = promptWords(lang)
  const localTool = ['claude', 'codex', 'cursor'].includes(target)
  const brief = briefFor(item, lang, settings, target, offline)
  const json = JSON.stringify(brief, null, 2)
  const fence = safeFence(json, 'json')
  const api = settings?.api
  const canRevealApi = !!api && !offline && (api.secure || (api.local && localTool))
  const up = attributionFor(item).upstream
  const instructions = [item.source === 'inspiration' ? t.flow
    : ['project', 'motionsites', '21st'].includes(item.source) ? t.site : t.request]
  if (target) instructions.push(`${TARGET_INFO[target].name} · ${t.target[target]}`)
  if (item.sourceAvailable === false) instructions.push(t.missing)
  if (settings?.api?.local && !localTool) instructions.push(t.local)
  if (canRevealApi) {
    instructions.push(t.mcp)
    instructions.push(`MCP: ${api.base}/mcp`)
    instructions.push(`Item API: ${api.base}/api/ai/item?${new URLSearchParams({ id: item.id, locale: lang })}`)
  }
  instructions.push(t.trust)
  if (up) instructions.push(t.upstream)
  else instructions.push(t.thirdParty)
  instructions.push(t.attribution)
  const body = [
    ...instructions,
    up ? `Upstream: ${UPSTREAM.project} · ${UPSTREAM.author} · ${UPSTREAM.license}` : '',
    `${fence}\n${json}\n${fence.slice(0, fence.length - 'json'.length)}`,
  ].filter(Boolean).join('\n\n')
  return body + '\n'
}

export function cliInstallHint() {
  return 'Install this local package with npm install -g ./swan-ui-ai-cli-0.1.0.tgz'
}

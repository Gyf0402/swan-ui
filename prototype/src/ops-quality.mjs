import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { assertStaffRequest, opsRoles } from './ops-roles.mjs'

const DAY = 86_400_000
const CASE_ID = /^q-[a-f0-9]{20}$/
const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,128}$/
const TITLE_GENERIC = new Set([
  'button', 'buttons', 'card', 'cards', 'modal', 'modals', 'dialog', 'input', 'inputs',
  'table', 'tables', 'form', 'forms', '组件', '按钮', '卡片', '弹窗', '输入框', '表格', '表单',
])
const TITLE_SUFFIX = new Set([
  'demo', 'preview', 'pro', 'copy', 'clone', 'variant', 'final', 'component', 'ui',
  '示例', '预览', '组件', '设计', '复刻', '变体',
])
const TITLE_STOP = new Set([
  'glass', 'liquid', 'ui', 'modern', 'minimal', 'simple', 'animated', 'animation', 'glassmorphism',
  '玻璃', '毛玻璃', '液态', '动效', '组件', '设计',
])
const ISSUE_LABELS = Object.freeze({
  compile:'编译失败', runtime:'运行失败', blank:'画面空白', empty:'缺少示例',
  utility:'无独立界面', values:'缺少有效数据', other:'其他预览异常',
})
const ISSUE_SEVERITY = Object.freeze({
  compile:'high', runtime:'high', blank:'medium', empty:'medium', utility:'info', values:'medium', other:'medium',
})
const KIND_LABELS = Object.freeze({
  duplicate:'重复候选', metadata:'信息缺口', preview:'预览异常', accessibility:'可访问性', report:'举报聚合',
})
const STATUS_LABELS = Object.freeze({
  open:'待处理', assigned:'已指派', deferred:'已暂缓', resolved:'已解决',
})
const SEVERITY_LABELS = Object.freeze({high:'高', medium:'中', low:'低', info:'提示'})
const ACTION_LABELS = Object.freeze({
  assign:'指派质量事项', unassign:'取消指派', note:'补充质量备注', defer:'暂缓质量事项',
  resolve:'解决质量事项', reopen:'重新打开质量事项', scan:'扫描质量信号',
})
const FIELD_LABELS = Object.freeze({source:'来源链接', author:'作者署名', license:'许可信息'})
const SOURCE_LABELS = Object.freeze({
  glass:'Liquid Glass UI', '21st':'21st', motionsites:'MotionSites', creator:'社区作品',
  project:'天鹅 UI 原创案例', inspiration:'设计流程', community:'社区',
})

class QualityError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'QualityError'
    this.status = status
    this.expose = true
  }
}
const fallbackCheck = (ok, message, status = 400) => {
  if (!ok) throw new QualityError(message, status)
}
const object = value => !!value && typeof value === 'object' && !Array.isArray(value)
const plain = value => object(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const str = value => typeof value === 'string' ? value : ''
const first = (...values) => values.find(value => typeof value === 'string' && value.trim()) || ''
const chars = value => [...value].length
const finiteTime = value => Number.isFinite(value) ? value : Date.parse(value || '') || 0
const stableJson = value => {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']'
  if (object(value)) return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}'
  return JSON.stringify(value ?? null)
}

function text(value, max, label, check, required = false) {
  check(typeof value === 'string', `${label}必须是文本。`, 400)
  // Notes and resolution copy are shown back to operators verbatim. Keep
  // Chinese punctuation intact while still removing directional/control chars.
  const clean = value.trim()
  const length = chars(clean)
  check((!required || length > 0) && length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(clean),
    `${label}不能为空且最多 ${max} 个字符。`, 400)
  return clean
}

function plainText(value, max = 240) {
  return String(value ?? '').normalize('NFKC').trim().slice(0, max)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
}

function allowedKeys(value, required, optional, check) {
  check(plain(value), '请输入有效的质量操作。', 400)
  const keys = Object.keys(value)
  check(required.every(key => Object.hasOwn(value, key)) &&
    keys.every(key => required.includes(key) || optional.includes(key)), '请求包含缺失或未知的字段。', 400)
}

function allowedParams(params, allowed, check) {
  for (const key of params.keys()) check(allowed.includes(key), '请求包含未知的筛选参数。', 400)
}

export function canonicalQualityUrl(input) {
  const raw = plainText(input, 800)
  if (!raw) return ''
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    try {
      const local = new URL(raw, 'https://swan.invalid')
      return (local.pathname.replace(/\/+$/, '') || '/') + local.search
    } catch { return '' }
  }
  let url
  try { url = new URL(raw) } catch { return '' }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const ignored = /^(?:utm_.+|ref|referrer|fbclid|gclid|mc_cid|mc_eid)$/i
  const query = [...url.searchParams.entries()].filter(([key]) => !ignored.test(key))
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv))
  if (path === '/' && !query.length) return ''
  const search = query.length ? '?' + new URLSearchParams(query).toString() : ''
  return host + path + search
}

export function qualityTitleKeys(title) {
  const raw = plainText(title, 240).toLowerCase()
  const rawTokens = raw.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const exact = rawTokens.join('')
  const tokens = rawTokens.filter(token => token.length >= 2)
  while (tokens.length > 1 && (TITLE_SUFFIX.has(tokens.at(-1)) || /^v?\d+(?:\.\d+)*$/.test(tokens.at(-1)))) tokens.pop()
  const stem = tokens.join('')
  const sorted = tokens.slice().sort().join(' ')
  const distinctive = [...new Set(tokens.filter(token => !TITLE_STOP.has(token)))].sort()
  const generic = !exact || exact.length < 2 || tokens.length === 0 || TITLE_GENERIC.has(exact) ||
    TITLE_GENERIC.has(stem) || TITLE_GENERIC.has(sorted.replace(/\s+/g, ''))
  return {exact, stem, sorted, distinctive, generic, tokens:[...new Set(tokens)]}
}

export function accessibilityAudit(resource) {
  const raw = object(resource?.a11y) ? resource.a11y : object(resource?.accessibility) ? resource.accessibility : {}
  const flag = (value, field) => {
    if (value && typeof value === 'object' && Object.hasOwn(value, field)) value = value[field]
    if (value === true || value === 'pass' || value === 'passed') return 'pass'
    if (value === false || value === 'fail' || value === 'failed') return 'fail'
    return 'not_tested'
  }
  const keyboard = flag(raw, 'keyboard')
  const contrast = flag(raw, 'contrast')
  const screenReader = flag(raw, 'screenReader')
  const title = resource.title ? 'pass' : 'fail'
  const preview = resource.previewIssue ? 'fail' : resource.tile ? 'pass' : 'unknown'
  const failures = []
  if (title === 'fail') failures.push({id:'title', label:'缺少可读名称', status:'fail'})
  if (keyboard === 'fail') failures.push({id:'keyboard', label:'键盘检查未通过', status:'fail'})
  if (contrast === 'fail') failures.push({id:'contrast', label:'对比度检查未通过', status:'fail'})
  if (screenReader === 'fail') failures.push({id:'screenReader', label:'读屏标签检查未通过', status:'fail'})
  const manual = {keyboard, contrast, screenReader}
  const manualComplete = keyboard === 'pass' && contrast === 'pass' && screenReader === 'pass'
  return {
    checks: [
      {id:'title', label:'可读名称', status:title, automated:true},
      {id:'preview', label:'存在可进入的预览', status:preview, automated:true},
      {id:'keyboard', label:'键盘操作', status:keyboard, automated:false},
      {id:'contrast', label:'颜色对比度', status:contrast, automated:false},
      {id:'screenReader', label:'读屏与标签', status:screenReader, automated:false},
    ],
    manual, manualComplete, failures,
    verdict:failures.length ? 'issue' : manualComplete ? 'manual_passed' : 'manual_required',
    wcagCertified:false,
    note:'自动项只核对公开元数据，不等同于 WCAG 认证。',
  }
}

function resourceRef(resource) {
  return {
    id:resource.id, title:resource.title || resource.id, author:resource.author || '',
    source:resource.sourceType, kind:resource.kind || '', path:resource.path || '',
  }
}

export function normalizeQualityResource(input) {
  const source = object(input) ? input : {}
  const snapshot = object(source.snapshot) ? source.snapshot : {}
  const site = object(source.site) ? source.site : {}
  const work = object(source.work) ? source.work : {}
  const project = object(source.project) ? source.project : {}
  const details = object(source.details) ? source.details : object(source.metadata) ? source.metadata : {}
  const id = plainText(first(source.id, snapshot.id, work.id, site.id, project.id), 192)
  const localized = value => object(value) ? first(value.zh, value.en) : str(value)
  const title = plainText(first(source.title, localized(source.title), snapshot.title, work.title,
    site.title, localized(project.title)), 240)
  const sourceType = plainText(first(source.source, source.sourceType), 40).toLowerCase() || 'other'
  let author = plainText(first(source.author, work.credit, work.author, snapshot.author, site.author,
    project.author, details.author), 120)
  let license = plainText(first(source.license, source.declaredLicense, work.license, work.originalLicense,
    snapshot.license, site.license, project.license, details.license), 120)
  let sourceUrl = plainText(first(source.sourceUrl, source.canonical, source.url, work.source,
    snapshot.url, site.url, project.url, details.url), 800)
  let fingerprint = plainText(first(source.sourceFingerprint, source.fingerprint, snapshot.fingerprint,
    source.codeHash, work.codeHash, source.hash, details.fingerprint), 192).toLowerCase()
    .replace(/^(?:sha256:|source:|fp:)/, '')
  const path = plainText(first(source.path, site.path, project.path), 320)
  const origin = plainText(first(work.origin, source.origin), 32).toLowerCase()
  const tileValue = source.tile ?? snapshot.tile ?? details.tile
  const tile = (tileValue === true || (typeof tileValue === 'string' && !!tileValue.trim())) && !source.tileDisabled
  let previewIssue = plainText(first(source.previewIssue, source.issue, snapshot.issue, site.issue,
    work.previewIssue, details.issue), 40).toLowerCase()
  if (previewIssue && !Object.hasOwn(ISSUE_LABELS, previewIssue)) previewIssue = 'other'
  const a11y = object(source.accessibility) ? source.accessibility : object(source.a11y) ? source.a11y : null
  if (sourceType === 'glass') {
    author ||= 'Bilal Abdullah Gürşen'
    license ||= 'MIT'
    sourceUrl ||= 'https://github.com/bilalgursen/liquid-glass'
  }
  if (sourceType === 'project' && !author) author = '天鹅 UI'
  if (sourceType === 'inspiration' && !author) author = '天鹅 UI'
  if (['project', 'inspiration', 'community'].includes(sourceType) && !sourceUrl && path) sourceUrl = path
  if (sourceType === 'creator' && origin === 'original' && !sourceUrl && path) sourceUrl = path
  const resource = {
    id, title, author, license, sourceUrl, fingerprint, path, origin, sourceType,
    kind: plainText(first(source.kind, work.kind, site.kind), 32),
    category: plainText(first(source.category, work.category), 80),
    description: plainText(first(source.description, work.description, snapshot.description), 320),
    tile, previewIssue, a11y,
  }
  resource.titleKeys = qualityTitleKeys(title)
  resource.canonicalUrl = canonicalQualityUrl(sourceUrl)
  resource.sourcePresent = !!sourceUrl || ['project', 'inspiration', 'community'].includes(sourceType) ||
    (sourceType === 'creator' && !!path)
  resource.requiredAccessibilityReview = ['glass', 'creator', 'project', 'inspiration', 'community'].includes(sourceType) ||
    !!a11y
  return resource
}

export function generateQualitySignals(resources, options = {}) {
  const maxPairs = Number.isSafeInteger(options.maxDuplicatePairs) ? options.maxDuplicatePairs : 200
  const reports = Array.isArray(options.reports) ? options.reports : []
  const reportsComplete = options.reportsComplete !== false
  const unique = new Map()
  for (const raw of Array.isArray(resources) ? resources : []) {
    const resource = normalizeQualityResource(raw)
    if (resource.id && !unique.has(resource.id)) unique.set(resource.id, resource)
  }
  const list = [...unique.values()].sort((a, b) => a.id.localeCompare(b.id))
  const live = new Map(list.map(resource => [resource.id, resource]))
  const pairSignals = new Map()
  let truncated = false
  function pair(a, b, signal) {
    if (a === b) return
    const key = a < b ? a + '\u0000' + b : b + '\u0000' + a
    if (!pairSignals.has(key) && pairSignals.size >= maxPairs) {
      truncated = true
      return
    }
    let signals = pairSignals.get(key)
    if (!signals) pairSignals.set(key, signals = new Set())
    signals.add(signal)
  }
  function groups(map, signal, filter = () => true) {
    for (const key of [...map.keys()].sort()) {
      const ids = map.get(key).filter(filter).sort((a, b) => a.localeCompare(b))
      if (ids.length < 2 || truncated) continue
      outer: for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          pair(ids[i], ids[j], signal)
          if (truncated) break outer
        }
      }
    }
  }
  const exact = new Map(), stems = new Map(), orderless = new Map(), urls = new Map(), hashes = new Map()
  const push = (map, key, id) => {
    if (!key) return
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(id)
  }
  for (const resource of list) {
    const keys = resource.titleKeys
    if (!keys.generic) {
      push(exact, keys.exact, resource.id)
      push(stems, keys.stem, resource.id)
      if (keys.tokens.length >= 2) push(orderless, keys.sorted, resource.id)
    }
    push(urls, resource.canonicalUrl, resource.id)
    if (/^[a-z0-9:_-]{8,160}$/i.test(resource.fingerprint)) push(hashes, resource.fingerprint, resource.id)
  }
  groups(exact, 'title_exact')
  groups(stems, 'title_exact')
  groups(orderless, 'title_similar')
  groups(urls, 'url')
  groups(hashes, 'source_fingerprint')
  // Catch extra suffix words without comparing every pair in a large catalog.
  const blocks = new Map()
  for (const resource of list) {
    const tokens = resource.titleKeys.distinctive.slice(0, 4)
    if (tokens.length < 2 || resource.titleKeys.generic) continue
    for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < tokens.length; j++) {
      const key = tokens[i] + '\u0001' + tokens[j]
      if (!blocks.has(key)) blocks.set(key, [])
      blocks.get(key).push(resource)
    }
  }
  const checkedPairs = new Set()
  for (const members of blocks.values()) {
    if (members.length < 2 || members.length > 30 || truncated) continue
    const sorted = members.sort((a, b) => a.id.localeCompare(b.id))
    for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j]
      const key = a.id + '\u0000' + b.id
      if (checkedPairs.has(key)) continue
      checkedPairs.add(key)
      const left = new Set(a.titleKeys.tokens), right = new Set(b.titleKeys.tokens)
      const overlap = [...left].filter(token => right.has(token)).length
      const union = new Set([...left, ...right]).size
      if (union && overlap / union >= 0.75) pair(a.id, b.id, 'title_similar')
    }
  }
  const descriptors = []
  const add = (kind, subtype, key, severity, title, summary, targets, evidence) => {
    const id = 'q-' + createHash('sha256').update(`${kind}:${key}`).digest('hex').slice(0, 20)
    descriptors.push({id, kind, subtype, severity, title, summary, targets, evidence})
  }
  const signalOrder = ['source_fingerprint', 'url', 'title_exact', 'title_similar']
  const signalLabels = {
    source_fingerprint:'源码指纹一致', url:'标准化来源地址一致', title_exact:'标题标准化后一致', title_similar:'标题词语高度重合',
  }
  for (const [key, set] of [...pairSignals.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const ids = key.split('\u0000')
    if (!ids.every(id => live.has(id))) continue
    const signals = signalOrder.filter(signal => set.has(signal))
    const refs = ids.map(id => resourceRef(live.get(id)))
    const high = signals.includes('source_fingerprint')
    add('duplicate', signals[0], 'pair:' + ids.join(':'), high ? 'high' : signals.includes('url') ? 'medium' : 'low',
      `${high ? '高置信' : ''}重复候选 · ${refs[0].title} / ${refs[1].title}`.trim(),
      '仅列为人工核对候选。系统不会自动合并、隐藏或下架作品。',
      ids,
      {signals, signalLabels:signals.map(item => signalLabels[item]), targets:refs, truncated})
  }
  const metadataGroups = new Map()
  const metadataCounts = {source:0, author:0, license:0}
  for (const resource of list) {
    const gaps = []
    if (!resource.sourcePresent) gaps.push('source')
    if (!resource.author) gaps.push('author')
    if (!resource.license) gaps.push('license')
    for (const field of gaps) {
      metadataCounts[field]++
      const key = field + '\u0000' + resource.sourceType
      if (!metadataGroups.has(key)) metadataGroups.set(key, {field, sourceType:resource.sourceType, resources:[]})
      metadataGroups.get(key).resources.push(resource)
    }
  }
  for (const {field, sourceType, resources:affected} of [...metadataGroups.values()]
    .sort((a, b) => (a.field + a.sourceType).localeCompare(b.field + b.sourceType))) {
    const sourceLabel = SOURCE_LABELS[sourceType] || sourceType
    const sample = affected.slice(0, 8).map(resourceRef)
    add('metadata', 'missing_' + field, 'metadata:' + field + ':' + sourceType,
      field === 'license' ? 'medium' : 'high', `缺少${FIELD_LABELS[field]} · ${sourceLabel}`,
      `共 ${affected.length} 条记录缺少${FIELD_LABELS[field]}。补全元数据或确认来源授权后再解决此项。`,
      affected.slice(0, 8).map(resource => resource.id),
      {field, source:sourceType, total:affected.length, sample,
        note:'聚合信号，仅展示有界样例，不自动修改资源元数据。'})
  }
  const previewCounts = {}
  for (const resource of list) {
    if (!resource.previewIssue) continue
    const issue = resource.previewIssue
    previewCounts[issue] = (previewCounts[issue] || 0) + 1
    const label = ISSUE_LABELS[issue] || ISSUE_LABELS.other
    add('preview', issue, 'preview:' + issue + ':' + resource.id, ISSUE_SEVERITY[issue] || 'medium',
      `${label} · ${resource.title || resource.id}`,
      '预览诊断来自本机离线检查，可在详情页重新尝试或回到创作编辑器排查；不影响作品上架状态。',
      [resource.id], {issue, label, resource:resourceRef(resource),
        note:'检测结果属于运行证据，不会替代人工判断。'})
  }
  const a11ySummary = {
    automatedChecks:list.length, failed:0, manualRequired:0, manualDeclared:0,
    manualReviewed:null, wcagCertified:null,
  }
  const unreviewed = new Map()
  for (const resource of list) {
    const audit = accessibilityAudit(resource)
    if (audit.failures.length) a11ySummary.failed++
    if (resource.requiredAccessibilityReview) a11ySummary.manualRequired++
    if (audit.manualComplete) a11ySummary.manualDeclared++
    if (!resource.requiredAccessibilityReview) {
      const group = unreviewed.get(resource.sourceType) || []
      group.push(resource)
      unreviewed.set(resource.sourceType, group)
      continue
    }
    if (!audit.failures.length && audit.manualComplete) continue
    add('accessibility', audit.failures.length ? audit.failures[0].id : 'manual_review',
      'accessibility:' + resource.id, audit.failures.some(item => item.id !== 'title') ? 'high' :
        audit.failures.length ? 'medium' : 'low',
      `${audit.failures.length ? '可访问性问题' : '待人工复核'} · ${resource.title || resource.id}`,
      audit.failures.length ? audit.failures.map(item => item.label).join('、') :
        '自动元数据检查不判定 WCAG 通过，请人工复核键盘、对比度与读屏标签。',
      [resource.id], {scope:'resource', checks:audit.checks, failures:audit.failures,
        manualComplete:audit.manualComplete, wcagCertified:false, resource:resourceRef(resource)})
  }
  for (const sourceType of [...unreviewed.keys()].sort()) {
    const affected = unreviewed.get(sourceType)
    const label = SOURCE_LABELS[sourceType] || sourceType
    add('accessibility', 'unreviewed:' + sourceType, 'accessibility:unreviewed:' + sourceType, 'info',
      `可访问性待复核 · ${label}`,
      `${affected.length} 条资源尚无人工键盘、对比度与读屏记录。自动检查不构成 WCAG 认证。`,
      affected.slice(0, 8).map(resource => resource.id),
      {scope:'aggregate', source:sourceType, total:affected.length,
        sample:affected.slice(0, 8).map(resourceRef), manualReviewed:null, wcagCertified:null})
  }
  const reportMap = new Map()
  let unmatchedReports = 0
  for (const report of reports) {
    if (!object(report)) continue
    const id = plainText(report.resource, 192)
    const count = Number.isSafeInteger(report.count) && report.count > 0 ? report.count : 1
    if (!live.has(id)) {
      unmatchedReports += count
      continue
    }
    const key = id
    if (!reportMap.has(key)) reportMap.set(key, {resource:live.get(id), total:0, breakdown:[], latest:0})
    const group = reportMap.get(key)
    group.total += count
    group.latest = Math.max(group.latest, finiteTime(report.latest))
    group.breakdown.push({
      source:['report', 'feedback', 'rights'].includes(report.source) ? report.source : 'other',
      reason:plainText(report.reason, 40).replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'other',
      count,
    })
  }
  let reportTotal = unmatchedReports
  for (const id of [...reportMap.keys()].sort()) {
    const item = reportMap.get(id)
    reportTotal += item.total
    const breakdown = item.breakdown.sort((a, b) => (a.source + a.reason).localeCompare(b.source + b.reason))
    const high = breakdown.some(row => ['copyright', 'unsafe', 'rights', 'privacy', 'resale'].includes(row.reason))
    add('report', high ? 'rights' : 'mixed', 'report:' + id, high ? 'high' : 'medium',
      `收到 ${item.total} 条待核对反馈 · ${item.resource.title || id}`,
      '举报与申诉已按作品聚合。原始举报人身份与正文不进入质量队列，也不会触发自动下架。',
      [id], {total:item.total, breakdown, latest:item.latest || null, noReporterIdentifiers:true})
  }
  if (unmatchedReports > 0) {
    add('report', 'unmatched', 'report:unmatched', 'medium', `待核对的不可见资源反馈 · ${unmatchedReports} 条`,
      '存在指向当前未公开或不可见资源的反馈。此处只汇总数量，不展示目标名称或标识。',
      [], {total:unmatchedReports, unmatched:true, noReporterIdentifiers:true})
  }
  const byKind = {}
  const previewByIssue = {}
  for (const descriptor of descriptors) byKind[descriptor.kind] = (byKind[descriptor.kind] || 0) + 1
  for (const [issue, count] of Object.entries(previewCounts).sort(([a], [b]) => a.localeCompare(b))) previewByIssue[issue] = count
  const duplicatePairs = descriptors.filter(item => item.kind === 'duplicate').length
  return {
    cases:descriptors,
    stats:{
      resources:list.length,
      duplicates:{candidates:duplicatePairs, truncated, signals:[...pairSignals.values()].reduce((sum, set) => sum + set.size, 0)},
      metadataGaps:metadataCounts,
      previews:{checked:list.length, failed:Object.values(previewCounts).reduce((sum, count) => sum + count, 0),
        byIssue:previewByIssue},
      accessibility:a11ySummary,
      reports:{
        complete:reportsComplete,
        open:reportsComplete ? reportTotal : null,
        matched:reportsComplete ? reportTotal - unmatchedReports : null,
        unmatched:reportsComplete ? unmatchedReports : null,
      },
      byKind,
    },
  }
}

function readLibraryMetadata(file) {
  const rows = new Map()
  if (!file || file === ':memory:' || !existsSync(file)) return rows
  let db
  try {
    db = new DatabaseSync(file, {readOnly:true})
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000')
    const statement = db.prepare(`SELECT id,summary,json_extract(payload,'$.url') AS url,
      json_extract(payload,'$.license') AS license FROM components WHERE active=1`)
    for (const row of statement.iterate()) {
      try {
        const summary = JSON.parse(row.summary)
        rows.set(row.id, {...summary, url:row.url || summary.url || '', license:row.license || '', fingerprint:summary.fingerprint || ''})
      } catch { /* an invalid row remains absent from metadata enrichment */ }
    }
  } catch { /* metadata enrichment is optional and must never change the library */ }
  finally { db?.close() }
  return rows
}

function readMotionMetadata(file) {
  const rows = new Map()
  if (!file || file === ':memory:' || !existsSync(file)) return rows
  let db
  try {
    db = new DatabaseSync(file, {readOnly:true})
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000')
    const statement = db.prepare('SELECT id,summary,url FROM motion WHERE active=1')
    for (const row of statement.iterate()) {
      try {
        const summary = JSON.parse(row.summary)
        rows.set(row.id, {...summary, url:row.url || summary.url || '', license:summary.license || '',
          fingerprint:summary.fingerprint || ''})
      } catch { /* ignore unreadable metadata */ }
    }
  } catch { /* metadata enrichment is optional */ }
  finally { db?.close() }
  return rows
}

const reportsFromDatabase = (db, check) => {
  const reports = []
  let complete = true
  const table = name => !!db.prepare("SELECT 1 FROM ops.sqlite_schema WHERE type='table' AND name=?").get(name)
  const add = value => {
    if (!plainText(value?.resource, 192)) return
    const count = Number(value.count)
    if (!Number.isSafeInteger(count) || count <= 0) return
    reports.push({resource:plainText(value.resource, 192), source:value.source,
      reason:plainText(value.reason, 40) || 'other', count, latest:finiteTime(value.latest)})
  }
  try {
    if (table('reports')) {
      for (const row of db.prepare(`SELECT work AS resource,reason,COUNT(*) AS count,MAX(sent) AS latest
        FROM ops.reports WHERE closed IS NULL GROUP BY work,reason`).all()) add({...row, source:'report'})
    } else complete = false
  } catch { complete = false }
  try {
    if (table('feedback')) {
      for (const row of db.prepare(`SELECT resource,kind AS reason,COUNT(*) AS count,MAX(updated) AS latest
        FROM ops.feedback WHERE status<>'closed' AND resource<>'' AND kind IN ('preview','link','content','other')
        GROUP BY resource,kind`).all()) add({...row, source:'feedback'})
    } else complete = false
  } catch { complete = false }
  try {
    if (table('cases')) {
      for (const row of db.prepare(`SELECT work AS resource,kind AS reason,COUNT(*) AS count,MAX(sent) AS latest
        FROM ops.cases WHERE closed IS NULL AND work<>'' GROUP BY work,kind`).all()) add({...row, source:'rights'})
    } else complete = false
  } catch { complete = false }
  return {reports, complete}
}

export function opsQuality(ctx, options = {}) {
  const {db, check = fallbackCheck, tx, audit, publishing} = ctx
  const now = options.now || Date.now
  const roles = options.roles || opsRoles(ctx, {onAuthChanged:options.onAuthChanged, now})
  const limits = {change:{count:100, ms:60_000}, scan:{count:6, ms:60_000}, ...(options.limits || {})}
  const buckets = new Map()
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.quality_cases (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('duplicate','metadata','preview','accessibility','report')),
      subtype TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('high','medium','low','info')),
      status TEXT NOT NULL CHECK(status IN ('open','assigned','deferred','resolved')),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      assignee TEXT,
      targets TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      evidence TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      version INTEGER NOT NULL CHECK(version>=1),
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      deferred_until INTEGER,
      resolution TEXT NOT NULL DEFAULT '',
      resolved_by TEXT,
      resolved_at INTEGER,
      review_again INTEGER NOT NULL DEFAULT 0 CHECK(review_again IN (0,1))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.quality_queue ON quality_cases(status,active,updated DESC,id);
    CREATE INDEX IF NOT EXISTS ops.quality_kind ON quality_cases(kind,severity,updated DESC);
    CREATE TABLE IF NOT EXISTS ops.quality_notes (
      id INTEGER PRIMARY KEY,
      case_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('note','event')),
      message TEXT NOT NULL,
      at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.quality_notes_case ON quality_notes(case_id,id);
    CREATE TABLE IF NOT EXISTS ops.quality_runs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      at INTEGER NOT NULL,
      resources INTEGER NOT NULL,
      added INTEGER NOT NULL,
      updated INTEGER NOT NULL,
      deactivated INTEGER NOT NULL,
      summary TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.quality_runs_at ON quality_runs(at DESC,id DESC);
  `)
  const accountNameStatement = db.prepare('SELECT name FROM main.accounts WHERE id=?')
  const accountName = id => id ? accountNameStatement.get(id)?.name || null : null
  const getCase = id => db.prepare('SELECT * FROM ops.quality_cases WHERE id=?').get(id)
  const allCases = () => db.prepare('SELECT * FROM ops.quality_cases').all()
  const insertCase = db.prepare(`INSERT INTO ops.quality_cases(
    id,kind,subtype,severity,status,active,assignee,targets,title,summary,evidence,fingerprint,
    version,created,updated,last_seen,deferred_until,resolution,resolved_by,resolved_at,review_again)
    VALUES(?,?,?,?,'open',1,NULL,?,?,?,?,?,1,?,?,?,NULL,'',NULL,NULL,0)`)
  const updateCaseContent = db.prepare(`UPDATE ops.quality_cases SET subtype=?,severity=?,active=1,
    targets=?,title=?,summary=?,evidence=?,fingerprint=?,version=version+1,updated=?,last_seen=?,
    review_again=CASE WHEN status='resolved' THEN 1 ELSE review_again END WHERE id=?`)
  const reactivateCase = db.prepare(`UPDATE ops.quality_cases SET active=1,last_seen=?,version=version+1,
    updated=?,review_again=CASE WHEN status='resolved' THEN 1 ELSE review_again END WHERE id=?`)
  const touchCase = db.prepare('UPDATE ops.quality_cases SET last_seen=? WHERE id=?')
  const deactivateCase = db.prepare('UPDATE ops.quality_cases SET active=0 WHERE id=?')
  const insertNote = db.prepare(`INSERT INTO ops.quality_notes(case_id,actor,actor_name,kind,message,at)
    VALUES(?,?,?,?,?,?)`)
  const insertRun = db.prepare(`INSERT INTO ops.quality_runs(id,actor,actor_name,at,resources,added,updated,deactivated,summary)
    VALUES(?,?,?,?,?,?,?,?,?)`)
  const bumpRevision = db.prepare('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
  const day = DAY
  function spend(actor, task) {
    const policy = limits[task]
    if (!policy) return
    const time = now()
    if (buckets.size > 512) for (const [key, bucket] of buckets) if (bucket.until <= time) buckets.delete(key)
    const key = task + '|' + actor
    let bucket = buckets.get(key)
    if (!bucket || bucket.until <= time) {
      check(buckets.size <= 20_000, '请求繁忙，请稍后再试。', 429)
      bucket = {left:policy.count, until:time + policy.ms}
      buckets.set(key, bucket)
    }
    check(bucket.left > 0, '操作过于频繁，请稍后再试。', 429)
    bucket.left--
  }

  function metadataFiles() {
    const opsPath = options.opsFile || ctx.opsFile
    const base = opsPath && opsPath !== ':memory:' ? dirname(resolve(opsPath)) : ''
    return {
      library:options.libraryFile || (base ? resolve(base, 'library.db') : ''),
      motion:options.motionFile || (base ? resolve(base, 'motion.db') : ''),
    }
  }

  function collectResources() {
    const provided = typeof options.resources === 'function' ? options.resources() : options.resources
    let list
    if (Array.isArray(provided)) list = provided.map(item => ({...item}))
    else {
      check(typeof publishing?.liveCatalog === 'function', '当前运行未连接公开资源目录，无法扫描质量信号。', 503)
      const files = metadataFiles()
      const lib = options.metadata || readLibraryMetadata(files.library)
      const motion = options.metadata || readMotionMetadata(files.motion)
      if (publishing.library?.scanTiles) {
        try { publishing.library.scanTiles() } catch { /* tile metadata remains optional */ }
      }
      list = publishing.liveCatalog().map(item => {
        const id = item.id
        const detail = item.source === '21st' ? lib.get(id) : item.source === 'motionsites' ? motion.get(id) : null
        const merged = detail ? {...item, details:detail} : {...item}
        if (!merged.snapshot && detail) merged.snapshot = {...detail}
        if (merged.source === '21st' && publishing.library?.scanTiles) {
          const fingerprint = merged.snapshot?.fingerprint
          if (!merged.previewIssue && !merged.issue) {
            const issue = publishing.library.tileIssue?.(id, fingerprint)
            if (issue) merged.previewIssue = issue
          }
          if (merged.tile === undefined) merged.tile = !!publishing.library.tileTag?.(id, fingerprint)
        }
        return merged
      })
    }
    return list
  }

  function collectReports() {
    if (Array.isArray(options.reports)) return {reports:options.reports, complete:true}
    return reportsFromDatabase(db, check)
  }

  function scan(actor) {
    const principal = roles.require(actor, 'quality.manage')
    spend(principal.id, 'scan')
    const time = now()
    const resources = collectResources()
    const reportSet = collectReports()
    const generated = generateQualitySignals(resources, {
      reports:reportSet.reports, reportsComplete:reportSet.complete,
      maxDuplicatePairs:options.maxDuplicatePairs,
    })
    const result = tx(() => {
      const activeBefore = new Set(db.prepare('SELECT id FROM ops.quality_cases WHERE active=1').all().map(row => row.id))
      let added = 0, updated = 0
      const seen = new Set()
      for (const descriptor of generated.cases) {
        seen.add(descriptor.id)
        const targets = JSON.stringify(descriptor.targets)
        const evidence = JSON.stringify(descriptor.evidence)
        const fingerprint = createHash('sha256').update(stableJson(descriptor.evidence)).digest('hex')
        const existing = getCase(descriptor.id)
        if (!existing) {
          insertCase.run(descriptor.id, descriptor.kind, descriptor.subtype, descriptor.severity,
            targets, descriptor.title, descriptor.summary, evidence, fingerprint, time, time, time)
          added++
        } else {
          const changed = existing.fingerprint !== fingerprint || existing.targets !== targets ||
            existing.title !== descriptor.title || existing.summary !== descriptor.summary ||
            existing.subtype !== descriptor.subtype || existing.severity !== descriptor.severity
          if (changed) {
            updateCaseContent.run(descriptor.subtype, descriptor.severity, targets, descriptor.title,
              descriptor.summary, evidence, fingerprint, time, time, descriptor.id)
            updated++
          } else if (!existing.active) {
            reactivateCase.run(time, time, descriptor.id)
          } else touchCase.run(time, descriptor.id)
        }
      }
      let deactivated = 0
      for (const id of activeBefore) {
        if (seen.has(id)) continue
        if (deactivateCase.run(id).changes) deactivated++
      }
      const summary = {...generated.stats, at:time}
      const id = randomUUID().replaceAll('-', '').slice(0, 20)
      insertRun.run(id, principal.id, principal.name, time, resources.length, added, updated, deactivated, JSON.stringify(summary))
      db.prepare('DELETE FROM ops.quality_runs WHERE id IN (SELECT id FROM ops.quality_runs ORDER BY at DESC,id DESC LIMIT -1 OFFSET 100)').run()
      audit(principal, '扫描质量信号', '质量队列',
        `资源 ${resources.length} · 新增 ${added} · 更新 ${updated} · 信号消失 ${deactivated}`)
      bumpRevision.run()
      return {id, at:time, resources:resources.length, added, updated, deactivated, summary}
    })
    return {ok:true, run:result}
  }

  function liveCatalogMap() {
    const provided = typeof options.resources === 'function' ? options.resources() : options.resources
    const source = Array.isArray(provided) ? provided :
      typeof publishing?.liveCatalog === 'function' ? publishing.liveCatalog() : []
    const map = new Map()
    for (const item of source) {
      const resource = normalizeQualityResource(item)
      if (resource.id) map.set(resource.id, resourceRef(resource))
    }
    return map
  }

  function sanitizeEvidence(value, live) {
    if (Array.isArray(value)) return value.map(item => sanitizeEvidence(item, live)).filter(item => item !== undefined)
    if (!object(value)) return value
    if (typeof value.id === 'string' && Object.hasOwn(value, 'title') &&
      Object.hasOwn(value, 'source') && Object.keys(value).every(key =>
        ['id', 'title', 'author', 'source', 'kind', 'path'].includes(key))) {
      return live.get(value.id) || undefined
    }
    const next = {}
    for (const [key, item] of Object.entries(value)) {
      const clean = sanitizeEvidence(item, live)
      if (clean !== undefined) next[key] = clean
    }
    return next
  }

  function safeRow(row, live) {
    let ids = []
    try {
      const parsed = JSON.parse(row.targets)
      if (Array.isArray(parsed)) ids = parsed.filter(id => typeof id === 'string')
    } catch { ids = [] }
    const targets = ids.filter(id => live.has(id)).map(id => live.get(id))
    const hadTargets = ids.length > 0
    if (hadTargets && targets.length === 0) return {row, unavailable:true}
    const hiddenTargets = ids.length - targets.length
    const visibleTitle = hiddenTargets > 0 && row.kind === 'duplicate' ?
      `重复候选 · ${hiddenTargets} 项目标已不可见` : row.title
    let evidence
    try { evidence = sanitizeEvidence(JSON.parse(row.evidence), live) } catch { evidence = {} }
    const assignee = row.assignee ? {id:row.assignee, name:accountName(row.assignee), available:!!accountName(row.assignee)} : null
    return {
      row, unavailable:false,
      view:{
        id:row.id, kind:row.kind, kindLabel:KIND_LABELS[row.kind] || row.kind,
        subtype:row.subtype, severity:row.severity, severityLabel:SEVERITY_LABELS[row.severity] || row.severity,
        status:row.status, statusLabel:STATUS_LABELS[row.status] || row.status,
        active:!!row.active, targets, assignee,
        title:visibleTitle,
        summary:hiddenTargets > 0 && row.kind === 'duplicate' ?
          '部分目标已隐藏或撤下，仅展示当前公开目标以便人工核对。' : row.summary,
        evidence,
        version:row.version, created:row.created, updated:row.updated, lastSeen:row.last_seen,
        deferredUntil:row.deferred_until, resolution:row.resolution, resolvedBy:row.resolved_by,
        resolvedAt:row.resolved_at, reviewAgain:!!row.review_again,
      },
    }
  }

  function summarizeRows(live) {
    const byStatus = {open:0, assigned:0, deferred:0, resolved:0}
    const byKind = {duplicate:0, metadata:0, preview:0, accessibility:0, report:0}
    const bySeverity = {high:0, medium:0, low:0, info:0}
    let active = 0, unavailable = 0, reviewAgain = 0
    const all = allCases()
    for (const row of all) {
      const safe = safeRow(row, live)
      if (safe.unavailable) { unavailable++; continue }
      const view = safe.view
      byStatus[view.status] = (byStatus[view.status] || 0) + 1
      byKind[view.kind] = (byKind[view.kind] || 0) + 1
      bySeverity[view.severity] = (bySeverity[view.severity] || 0) + 1
      if (view.active) active++
      if (view.reviewAgain) reviewAgain++
    }
    const total = Object.values(byStatus).reduce((sum, count) => sum + count, 0)
    return {rowCount:all.length, total, active, unavailable, reviewAgain, byStatus, byKind, bySeverity}
  }

  function notesFor(id) {
    const rows = db.prepare(`SELECT id,actor,actor_name,kind,message,at FROM ops.quality_notes
      WHERE case_id=? ORDER BY id DESC LIMIT 80`).all(id).reverse()
    const count = db.prepare("SELECT COUNT(*) AS n FROM ops.quality_notes WHERE case_id=? AND kind='note'").get(id).n
    return {count, items:rows.map(row => ({id:row.id, actorId:row.actor, actorName:row.actor_name,
      kind:row.kind, message:row.message, at:row.at}))}
  }

  function detailView(selected, live) {
    if (!selected) return null
    const notes = notesFor(selected.view.id)
    return {...selected.view, noteCount:notes.count, notes:notes.items}
  }

  function read(actor, params = new URLSearchParams()) {
    const principal = roles.require(actor, 'quality.read')
    const view = params.get('view') || 'queue'
    check(['queue', 'summary'].includes(view), '未知的质量队列视图。', 400)
    allowedParams(params, ['view', 'id', 'status', 'kind', 'severity', 'assignee', 'q', 'page', 'size'], check)
    const status = params.get('status') || 'all'
    const kind = params.get('kind') || 'all'
    const severity = params.get('severity') || 'all'
    const assignee = params.get('assignee') || 'all'
    const q = plainText(params.get('q'), 120).toLowerCase()
    const page = Number(params.get('page') || 1)
    const size = Number(params.get('size') || 12)
    const id = params.get('id') || ''
    check(['all', 'open', 'assigned', 'deferred', 'resolved'].includes(status), '未知的质量状态。', 400)
    check(['all', ...Object.keys(KIND_LABELS)].includes(kind), '未知的质量类型。', 400)
    check(['all', ...Object.keys(SEVERITY_LABELS)].includes(severity), '未知的严重程度。', 400)
    check(assignee === 'all' || assignee === 'me' || assignee === 'unassigned' || ACCOUNT_ID.test(assignee),
      '未知的指派人筛选。', 400)
    check(chars(q) <= 100 && Number.isSafeInteger(page) && page >= 1 && [12, 24, 50].includes(size),
      '搜索或分页参数无效。', 400)
    check(!id || CASE_ID.test(id), '质量事项标识无效。', 400)
    const live = liveCatalogMap()
    const counts = summarizeRows(live)
    const latestRun = db.prepare('SELECT * FROM ops.quality_runs ORDER BY at DESC,id DESC LIMIT 1').get()
    const canManage = roles.can(principal, 'quality.manage')
    const base = {
      counts,
      capabilities:{read:true, note:roles.can(principal, 'quality.note'), manage:canManage, scan:canManage},
      self:roles.summary(principal),
      scan:latestRun ? {
        id:latestRun.id, at:latestRun.at, actor:latestRun.actor_name, resources:latestRun.resources,
        added:latestRun.added, updated:latestRun.updated, deactivated:latestRun.deactivated,
        summary:JSON.parse(latestRun.summary),
      } : null,
      coverage:latestRun ? JSON.parse(latestRun.summary) : {
        resources:null, duplicates:{candidates:null, truncated:null, signals:null},
        metadataGaps:{source:null, author:null, license:null},
        previews:{checked:null, failed:null, byIssue:null},
        accessibility:{automatedChecks:null, failed:null, manualRequired:null, manualDeclared:null,
          manualReviewed:null, wcagCertified:null},
        reports:{complete:null, open:null, matched:null, unmatched:null},
      },
      staleScan:latestRun ? (now() - latestRun.at > 7 * day) : null,
    }
    if (view === 'summary') return base
    const current = new Map(live)
    const all = []
    for (const row of allCases()) {
      const safe = safeRow(row, current)
      if (safe.unavailable) continue
      all.push(safe)
    }
    const filtered = all.filter(({view:item}) => {
      if (status !== 'all' && item.status !== status) return false
      if (kind !== 'all' && item.kind !== kind) return false
      if (severity !== 'all' && item.severity !== severity) return false
      if (assignee === 'unassigned' && item.assignee) return false
      if (assignee === 'me' && item.assignee?.id !== principal.id) return false
      if (assignee !== 'all' && assignee !== 'me' && assignee !== 'unassigned' && item.assignee?.id !== assignee) return false
      if (q) {
        const haystack = [item.id, item.title, item.summary, item.subtype, item.kindLabel, item.statusLabel,
          item.severityLabel, item.assignee?.name,
          ...item.targets.map(target => target.title + ' ' + target.author + ' ' + target.id)].join(' ').toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    }).sort((a, b) =>
      Number(b.view.active) - Number(a.view.active) ||
      ({open:0, assigned:1, deferred:2, resolved:3}[a.view.status] - {open:0, assigned:1, deferred:2, resolved:3}[b.view.status]) ||
      ({high:0, medium:1, low:2, info:3}[a.view.severity] - {high:0, medium:1, low:2, info:3}[b.view.severity]) ||
      b.view.updated - a.view.updated || a.view.id.localeCompare(b.view.id))
    const total = filtered.length
    const pages = Math.max(1, Math.ceil(total / size))
    const currentPage = Math.max(1, Math.min(page, pages))
    const items = filtered.slice((currentPage - 1) * size, currentPage * size).map(item => item.view)
    let selected = null
    if (id) {
      const found = all.find(item => item.view.id === id)
      check(found, '质量事项不存在或目标当前不可见。', 404)
      selected = detailView(found, current)
    } else if (items.length) {
      selected = detailView(all.find(item => item.view.id === items[0].id), current)
    }
    return {...base, view, items, selected, total, page:currentPage, pages, size,
      assignees:roles.staffWith('quality.manage'),
      labels:{kinds:KIND_LABELS, statuses:STATUS_LABELS, severities:SEVERITY_LABELS, issues:ISSUE_LABELS}}
  }

  function parseAction(body) {
    check(plain(body) && typeof body.action === 'string', '请输入有效的质量操作。', 400)
    const action = body.action
    check(['scan', 'assign', 'note', 'defer', 'resolve', 'reopen', 'batch'].includes(action), '未知的质量操作。', 400)
    if (action === 'scan') allowedKeys(body, ['action'], [], check)
    else if (action === 'assign') allowedKeys(body, ['action', 'id', 'version', 'assignee'], [], check)
    else if (action === 'note') allowedKeys(body, ['action', 'id', 'version', 'message'], [], check)
    else if (action === 'defer') allowedKeys(body, ['action', 'id', 'version'], ['until'], check)
    else if (action === 'resolve') allowedKeys(body, ['action', 'id', 'version'], ['resolution'], check)
    else if (action === 'reopen') allowedKeys(body, ['action', 'id', 'version'], [], check)
    else {
      check(typeof body.op === 'string' && ['assign', 'note', 'defer', 'resolve', 'reopen'].includes(body.op),
        '未知的批量操作。', 400)
      const required = ['action', 'op', 'items']
      const optional = []
      if (body.op === 'assign') required.push('assignee')
      if (body.op === 'note') required.push('message')
      if (body.op === 'defer') optional.push('until')
      if (body.op === 'resolve') optional.push('resolution')
      allowedKeys(body, required, optional, check)
      check(Array.isArray(body.items) && body.items.length >= 1 && body.items.length <= 40,
        '批量操作需选择 1 至 40 项。', 400)
      const ids = new Set()
      for (const item of body.items) {
        allowedKeys(item, ['id', 'version'], [], check)
        check(typeof item.id === 'string' && CASE_ID.test(item.id), '包含无效的质量事项标识。', 400)
        check(Number.isSafeInteger(item.version) && item.version >= 1, '质量事项版本无效。', 400)
        check(!ids.has(item.id), '批量列表中不能包含重复事项。', 400)
        ids.add(item.id)
      }
    }
    return action
  }

  function cleanActionInput(body, action, checkFn) {
    if (action === 'scan') return {}
    const op = action === 'batch' ? body.op : action
    const items = action === 'batch' ? body.items : [{id:body.id, version:body.version}]
    if (action !== 'batch') {
      check(typeof body.id === 'string' && CASE_ID.test(body.id), '质量事项标识无效。', 400)
      check(Number.isSafeInteger(body.version) && body.version >= 1, '质量事项版本无效。', 400)
    }
    const result = {op, items}
    if (op === 'assign') {
      check(body.assignee === null || (typeof body.assignee === 'string' && ACCOUNT_ID.test(body.assignee)),
        '请选择有效的处理人。', 400)
      if (body.assignee !== null) {
        check(roles.effective(body.assignee)?.staff, '处理人不存在、已停用或没有运营权限。', 409)
        check(roles.can(body.assignee, 'quality.manage'), '只能指派给具有质量处置权限的成员。', 400)
      }
      result.assignee = body.assignee
    } else if (op === 'note') {
      result.message = text(body.message, 600, '备注', checkFn, true)
    } else if (op === 'defer') {
      const until = body.until === undefined || body.until === null ? null : body.until
      const time = now()
      check(until === null || (Number.isSafeInteger(until) && until > time && until <= time + 90 * day),
        '暂缓截止时间需在未来 90 天内。', 400)
      result.until = until
    } else if (op === 'resolve') {
      result.resolution = body.resolution === undefined ? '人工确认已处理' :
        text(body.resolution, 600, '处理结论', checkFn, true)
    }
    return result
  }

  function transitionAllowed(row, op, checkFn) {
    if (op === 'assign') {
      checkFn(row.active === 1, '信号已经消失，请重新扫描或重新打开事项后再指派。', 409)
      checkFn(row.status !== 'resolved', '已解决的事项请先重新打开。', 409)
    } else if (op === 'defer') {
      checkFn(row.active === 1 && ['open', 'assigned'].includes(row.status), '只有待处理或已指派事项可以暂缓。', 409)
    } else if (op === 'resolve') {
      checkFn(['open', 'assigned', 'deferred'].includes(row.status), '该事项已经解决。', 409)
    } else if (op === 'reopen') {
      checkFn(row.status === 'resolved', '只有已解决事项可以重新打开。', 409)
    }
  }

  function applyCase(row, input, principal, time) {
    const op = input.op
    const label = op === 'assign' && input.assignee === null ? ACTION_LABELS.unassign : ACTION_LABELS[op]
    let event = ''
    if (op === 'assign') {
      if (input.assignee === null) {
        db.prepare(`UPDATE ops.quality_cases SET status='open',assignee=NULL,deferred_until=NULL,version=version+1,updated=?,
          review_again=0 WHERE id=?`).run(time, row.id)
        event = '取消指派'
      } else {
        db.prepare(`UPDATE ops.quality_cases SET status='assigned',assignee=?,deferred_until=NULL,
          version=version+1,updated=?,review_again=0 WHERE id=?`).run(input.assignee, time, row.id)
        event = '指派给 ' + (roles.effective(input.assignee)?.name || input.assignee)
      }
    } else if (op === 'note') {
      db.prepare('UPDATE ops.quality_cases SET version=version+1,updated=? WHERE id=?').run(time, row.id)
      insertNote.run(row.id, principal.id, principal.name, 'note', input.message, time)
    } else if (op === 'defer') {
      db.prepare(`UPDATE ops.quality_cases SET status='deferred',deferred_until=?,version=version+1,
        updated=?,review_again=0 WHERE id=?`).run(input.until, time, row.id)
      event = input.until ? `暂缓至 ${new Date(input.until).toISOString()}` : '暂缓处理'
    } else if (op === 'resolve') {
      db.prepare(`UPDATE ops.quality_cases SET status='resolved',resolution=?,resolved_by=?,resolved_at=?,
        deferred_until=NULL,version=version+1,updated=?,review_again=0 WHERE id=?`)
        .run(input.resolution, principal.id, time, time, row.id)
      event = '已解决 · ' + input.resolution
    } else if (op === 'reopen') {
      const keep = row.assignee && roles.can(row.assignee, 'quality.manage')
      db.prepare(`UPDATE ops.quality_cases SET status=?,assignee=?,resolution='',resolved_by=NULL,
        resolved_at=NULL,deferred_until=NULL,version=version+1,updated=?,review_again=0 WHERE id=?`)
        .run(keep ? 'assigned' : 'open', keep ? row.assignee : null, time, row.id)
      event = '重新打开事项'
    }
    if (event) insertNote.run(row.id, principal.id, principal.name, 'event', event, time)
    const detail = op === 'note' ? input.message.slice(0, 140) : event.slice(0, 180)
    audit(principal, label, row.id, detail)
  }

  function mutate(actor, body, action) {
    const principal = roles.require(actor, 'authenticated')
    const required = action === 'note' || (action === 'batch' && body.op === 'note') ? 'quality.note' : 'quality.manage'
    roles.require(principal, required)
    if (action === 'scan') return scan(principal)
    spend(principal.id, 'change')
    const input = cleanActionInput(body, action, check)
    const result = tx(() => {
      const rows = []
      for (const item of input.items) {
        const row = getCase(item.id)
        check(row, '质量事项不存在。', 404)
        check(row.version === item.version, '质量事项已更新，请刷新后再操作。', 409)
        transitionAllowed(row, input.op, check)
        rows.push(row)
      }
      const time = now()
      for (const row of rows) applyCase(row, input, principal, time)
      if (rows.length) bumpRevision.run()
      return db.prepare('SELECT * FROM ops.quality_cases WHERE id=?').get(rows[0].id)
    })
    return {ok:true, item:{id:result.id, version:result.version, status:result.status},
      updated:input.items.length}
  }

  function handle(actor, body, params = new URLSearchParams(), request) {
    if (!body) return read(actor, params)
    const principal = roles.require(actor, 'authenticated')
    if (request) assertStaffRequest(request, principal, request.expectedOrigin || options.expectedOrigin)
    const action = parseAction(body)
    return mutate(principal, body, action)
  }

  return {read, scan, handle, refresh:scan}
}

export const qualityIssueLabels = ISSUE_LABELS
export const qualityKindLabels = KIND_LABELS

import type { L } from '../i18n.ts'
import type { Work } from '../space/model.ts'
import type { CommunityItem } from './community.ts'
import { categories } from './classify.ts'
import { createSearchDocument, createSearchQuery } from './search.ts'
import { words } from './site-words.ts'

export type Site = {
  id: string
  title: string
  category: string
  type: string
  image: string
  localImage?: string
  backup?: string
  importedAt?: number
  html: boolean
  slug: string
}
export type SiteProject = {
  id: string
  title: L
  category: L
  topic: Topic
  summary?: L
  tags?: readonly string[]
  author?: string
  html?: boolean
  group?: 'web' | 'app' | 'motion'
}

export const sources = ['allSources', 'project', 'creator', 'motionsites', 'sample'] as const
export const groups = ['allSites', 'web', 'app', 'hero', 'blocks', 'motion'] as const
export const topics = ['allTopics', 'commerce', 'ai', 'business', 'creative', 'life', 'food', 'property', 'misc'] as const
export const modes = ['all', 'html', 'code', 'link', 'promptOnly'] as const
export const pageSize = 24
export const validId = /^ms-[a-f0-9]{20}$/

type Group = Exclude<typeof groups[number], 'allSites'>
type Topic = Exclude<typeof topics[number], 'allTopics'>
type Mode = Exclude<typeof modes[number], 'all'>
type Entry =
  | { source: 'project'; project: SiteProject }
  | { source: 'sample'; sample: CommunityItem }
  | { source: 'creator'; work: Work }
  | { source: 'motionsites'; item: Site }
type Facets = { id: string; group: Group; topics: Topic[]; mode: Mode }
export type SiteRow = Entry & Facets & { document: ReturnType<typeof createSearchDocument> }

export function groupOf({ type, category }: Pick<Site, 'type' | 'category'>): Group {
  if (/^hero\b|首屏|ヒーロー|히어로/i.test(category)) return 'hero'
  if (/3d|three\.?js|motion|interactive|animation|webgl|effects|动效|交互动[画效]|モーション|모션/i.test(category)) return 'motion'
  if (/section|features?|footer|\bcta\b|about|benefits|services|component|slider|pricing|404|testimonial|navigation|navbar|accordion|faq|header|forms?\b|menu|区块|表单|菜单|页脚/i.test(category)) return 'blocks'
  if (/^app$/i.test(type) || /\bapp\b|dashboard|看板|仪表盘|应用|アプリ|대시보드/i.test(category)) return 'app'
  return 'web'
}

function topicOf(text: string): Topic {
  if (/e.?commerce|\bcommerce\b|shop|fashion|retail|beauty|luxury|clothing|jewelry|电商|商店|购物|时尚|通販|ショッピング|쇼핑/i.test(text)) return 'commerce'
  if (/\bai\b|tech|saas|security|software|developer|\bdata\b|analytics|cloud|robot|crypto|computing|科技|人工智能|软件|인공지능/i.test(text)) return 'ai'
  if (/business|financ|fintech|bank|logistic|transport|professional|corporate|marketing|consult|auto|商业|金融|企业|银行|비즈니스/i.test(text)) return 'business'
  if (/food|beverage|restaurant|coffee|bakery|餐饮|餐厅|美食|咖啡|飲食|음식/i.test(text)) return 'food'
  if (/real estate|architect|interior|property|建筑|地产|建築|건축/i.test(text)) return 'property'
  if (/travel|health|wellness|sport|education|life|fitness|community|nature|hotel|旅行|旅游|生活|健康|酒店|教育|여행/i.test(text)) return 'life'
  if (/portfolio|creative|agency|\bart\b|design|studio|music|photograph|storytelling|gaming|entertainment|branding|作品集|设计|创意|艺术|デザイン|디자인/i.test(text)) return 'creative'
  return 'misc'
}

// Missing or malformed records must not turn a broken response into an empty
// library. Do not feed unchecked URLs, IDs or metadata into preview components.
export function isSite(value: unknown): value is Site {
  const row = value as Partial<Site> | null
  return !!row && typeof row.id === 'string' && validId.test(row.id) &&
    typeof row.title === 'string' && !!row.title.trim() && typeof row.html === 'boolean' &&
    typeof row.category === 'string' && typeof row.type === 'string' && typeof row.slug === 'string' &&
    typeof row.image === 'string' && (row.localImage == null || typeof row.localImage === 'string') &&
    (row.backup == null || typeof row.backup === 'string')
}

export function parseSites(data: unknown): Site[] {
  if (!Array.isArray(data) || !data.every(isSite)) throw new Error('site index')
  return data
}

export function parseCreators(data: unknown): Work[] {
  if (!Array.isArray(data)) throw new Error('creator index')
  const rows: Work[] = []
  for (const row of data) {
    if (!row || typeof row.kind !== 'string') throw new Error('creator record')
    if (row.kind !== 'site' || row.hidden) continue
    if (typeof row.id !== 'string' || !/^sw-[a-f0-9]{20}$/.test(row.id) ||
      typeof row.title !== 'string' || !row.title.trim() || typeof row.credit !== 'string' ||
      !['html', 'code', 'link'].includes(row.format) || !['original', 'remix', 'find'].includes(row.origin)) {
      throw new Error('creator site')
    }
    rows.push(row)
  }
  return rows
}

function indexRow(entry: Entry & Facets, fields: Parameters<typeof createSearchDocument>[0]): SiteRow {
  const keywords = [
    ...words[entry.source], ...words[entry.group], ...words[entry.mode],
    ...entry.topics.flatMap(topic => words[topic]),
    ...(typeof fields.keywords === 'string' ? [fields.keywords] : fields.keywords ?? []),
  ]
  return { ...entry, document: createSearchDocument({ ...fields, keywords }) }
}

export function indexProject(project: SiteProject): SiteRow {
  const tags = project.tags ?? []
  const extra = topicOf(tags.join(' '))
  const topics = extra !== 'misc' && extra !== project.topic ? [project.topic, extra] : [project.topic]
  return indexRow({
    source: 'project', project, id: project.id, topics, group: project.group ?? 'web', mode: project.html ? 'html' : 'code',
  }, {
    title: Object.values(project.title), author: project.author, slug: project.id,
    keywords: [...tags, ...Object.values(project.category), 'Swan UI', '天鹅 UI', '原创', 'original'],
    description: Object.values(project.summary ?? {}),
  })
}

export function indexCreator(work: Work): SiteRow {
  const terms = [work.category, work.tags, work.title].join(' ')
  const category = Object.values(categories[work.category] ?? {})
  return indexRow({
    source: 'creator', work, id: work.id, mode: work.format,
    group: groupOf({ type: 'site', category: terms }), topics: [topicOf(terms)],
  }, {
    title: work.title, author: [work.credit, work.author].filter(Boolean).join(' '), slug: work.id,
    keywords: [work.tags, work.category, work.origin, work.license, ...category].filter(Boolean),
    description: [work.description, work.source].filter(Boolean),
  })
}

export function indexImported(item: Site): SiteRow {
  return indexRow({
    source: 'motionsites', item, id: item.id, group: groupOf(item), topics: [topicOf(item.category)],
    mode: item.html ? 'html' : 'promptOnly',
  }, {
    title: item.title, slug: item.slug, author: 'MotionSites',
    keywords: [item.type, item.category, ...words.promptTitle],
  })
}

export function indexSample(sample: CommunityItem): SiteRow {
  const group = sample.category === 'effects' ? 'motion' : 'blocks'
  return indexRow({
    source: 'sample', sample, group, id: 'sample-' + sample.slug, mode: 'code',
    topics: [topicOf([sample.scene, sample.category, sample.keywords].join(' '))],
  }, {
    title: Object.values(sample.title), author: sample.author, slug: sample.slug, description: Object.values(sample.summary),
    keywords: ['React', sample.reference ?? 'Vitrine', sample.keywords, sample.scene, sample.license, ...sample.related],
  })
}

export function visibleSites(rows: readonly SiteRow[], hidden: ReadonlySet<string>) {
  const seen = new Set<string>()
  return rows.filter(row => {
    if (hidden.has(row.id) || seen.has(row.id) || row.source === 'creator' && (row.work.hidden || row.work.kind !== 'site')) return false
    seen.add(row.id)
    return true
  })
}

export function siteFilters(search: Record<string, unknown>) {
  const source = sources.find(k => k === search.source) ?? 'allSources'
  const group = groups.find(k => k === search.group) ?? 'allSites'
  const topic = topics.find(k => k === search.topic) ?? 'allTopics'
  const mode = modes.find(k => k === search.mode) ?? 'all'
  const page = typeof search.page === 'number' || typeof search.page === 'string' && /^\d+$/.test(search.page)
    ? Number(search.page) : 1
  return { source, group, topic, mode, page: Number.isSafeInteger(page) && page > 0 ? page : 1 }
}

export function matchSites(rows: SiteRow[], query: string) {
  if (!query.trim()) return rows
  const score = createSearchQuery(query)
  return rows.map(row => ({ row, score: score(row.document) })).filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score).map(hit => hit.row)
}

function zeroes<K extends string>(keys: readonly K[]) {
  return Object.fromEntries(keys.map(key => [key, 0])) as Record<K, number>
}

// Counts for one control include the active values of all other controls.
// A page can have multiple topics but is counted once in totals and pagination.
export function filterSites(rows: SiteRow[], { source, group, topic, mode }: Omit<ReturnType<typeof siteFilters>, 'page'>) {
  const bySource = zeroes(sources)
  const byGroup = zeroes(groups)
  const byTopic = zeroes(topics)
  const byMode = zeroes(modes)
  const hits = rows.filter(row => {
    const inSource = source === 'allSources' || source === row.source
    const inGroup = group === 'allSites' || group === row.group
    const inTopic = topic === 'allTopics' || row.topics.includes(topic)
    const inMode = mode === 'all' || mode === row.mode
    if (inGroup && inTopic && inMode) {
      bySource.allSources++
      bySource[row.source]++
    }
    if (inSource && inTopic && inMode) {
      byGroup.allSites++
      byGroup[row.group]++
    }
    if (inSource && inGroup && inMode) {
      byTopic.allTopics++
      for (const key of row.topics) byTopic[key]++
    }
    if (inSource && inGroup && inTopic) {
      byMode.all++
      byMode[row.mode]++
    }
    return inSource && inGroup && inTopic && inMode
  })
  return { hits, bySource, byGroup, byTopic, byMode }
}

export function sitePage(rows: SiteRow[], requested: number) {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const page = Math.min(requested, pages)
  return { page, pages, cards: rows.slice((page - 1) * pageSize, page * pageSize) }
}

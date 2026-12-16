import { searchTerms } from './search-terms.ts'

type Text = string | readonly string[]
type SearchFields = {
  title: Text
  slug?: string
  author?: string
  keywords?: Text
  description?: Text
}

// Normalize Latin accents without decomposing Korean syllables or stripping
// Japanese voicing marks. CamelCase, sign-in and full-width input work alike.
function normalize(text: string) {
  return text.normalize('NFKC')
    .replace(/([a-z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z]{2,})/g, '$1 $2')
    .toLowerCase().replace(/ı/g, 'i')
    .replace(/[\u00c0-\u024f]/g, letter => letter.normalize('NFD').replace(/\p{M}/gu, ''))
    .replace(/([a-z0-9])(?=[^\x00-\x7f])|([^\x00-\x7f])(?=[a-z0-9])/g, '$1$2 ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

const values = (field: Text) => typeof field === 'string' ? [field] : field
const combine = (field: Text = '') => normalize(typeof field === 'string' ? field : field.join(' '))

// Compute once at catalog ingestion. A query only scans short normalized text,
// never source code, URLs from the page, or live preview markup.
export function createSearchDocument(fields: SearchFields) {
  const titles = [...new Set(values(fields.title).map(normalize).filter(Boolean))]
  const title = titles.join(' ')
  const slug = normalize(fields.slug ?? '')
  const author = normalize(fields.author ?? '')
  const keywords = combine(fields.keywords)
  const description = combine(fields.description)
  const all = [title, slug, author, keywords, description].join(' ')
  const names = title.match(/[a-z]{4,}/g)
  return { titles, title, slug, author, keywords, all, names }
}
export type SearchDocument = ReturnType<typeof createSearchDocument>

// Alternations are built solely from normalized letters, digits and spaces.
// Match complete Latin aliases: "ai" cannot match "email", nor "tab" a table.
function pattern(words: readonly string[], strict = true) {
  const latin: string[] = [], free: string[] = []
  for (const word of words) {
    if ((strict || word.length <= 2) && /^[a-z0-9 ]+$/.test(word)) latin.push(word)
    else free.push(word)
  }
  if (latin.length) free.push('(?:^| )(?:' + latin.join('|') + ')(?= |$)')
  return new RegExp(free.join('|'))
}

type Concept = { aliases: Set<string>; match: RegExp }
const dictionary = new Map<string, Concept>()
const prefixes = new Map<string, string[]>()
const spellings = new Map<number, string[]>()
const maxPhrase = 4
for (const line of searchTerms) {
  const aliases = new Set(line.split('|').map(normalize))
  const concept = { aliases, match: pattern([...aliases]) }
  for (const name of aliases) {
    dictionary.set(name, concept)
    if (/^[a-z]{4,22}$/.test(name)) {
      const sameSize = spellings.get(name.length) ?? []
      sameSize.push(name)
      spellings.set(name.length, sameSize)
    }
    if (name.length >= 2 && !name.includes(' ')) {
      const list = prefixes.get(name[0]) ?? []
      list.push(name)
      prefixes.set(name[0], list)
    }
  }
}
for (const list of prefixes.values()) list.sort((a,b) => b.length - a.length)

// One insertion, deletion, substitution or transposition. No quadratic edit
// matrix and no fuzzy matching for short acronyms, numbers or Han characters.
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && b[i] === a[i+1] && a.slice(i+2) === b.slice(i+2))
  return a.length > b.length ? a.slice(i+1) === b.slice(i) : a.slice(i) === b.slice(i+1)
}

function near(word: string) {
  for (const size of [word.length, word.length + 1, word.length - 1]) {
    for (const known of spellings.get(size) ?? []) if (oneEdit(word,known)) return dictionary.get(known)
  }
}

const fillers = new Set(['ui','组件','控件','页面','页','页面设计','界面','设计稿','例子','示例','模板','样式','效果','流程','方案','风格','质感','的',
  'component','components','page','pages','screen','template','example','examples','flow','ui kit','画面','ページ','화면','페이지','sayfası'])

// Split a joined query only when the whole word can be explained. Unknown
// titles and creator names remain searchable as written.
function segments(word: string) {
  if (dictionary.has(word) || fillers.has(word)) return [word]
  const parts: string[] = []
  let rest = word
  while (rest && parts.length < 10) {
    const name = prefixes.get(rest[0])?.find(s => rest.startsWith(s)) ??
      [...fillers].find(s => rest.startsWith(s))
    if (!name) return [word]
    parts.push(name)
    rest = rest.slice(name.length)
  }
  return rest ? [word] : parts
}

function splitQuery(input: string) {
  const text = input
    .replace(/^(?:请帮我|请|帮我|我想要|我想|我要|想要|给我)?(?:搜一下|找一个|找个|找一下|找|搜一搜|推荐一下|推荐)?(?:一个|一些)?\s*/, '')
    .replace(/^(?:好看的|好看|漂亮的|漂亮|炫酷的|炫酷|酷炫的|酷炫|高级的|高级|有创意的|创意)\s*/,'')
  const words = (text || input).split(' ')
  const parts: string[] = []
  for (let i = 0; i < words.length;) {
    let count = Math.min(maxPhrase,words.length - i)
    while (count > 1 && !dictionary.has(words.slice(i,i+count).join(' '))) count--
    if (count > 1) parts.push(words.slice(i,i+count).join(' '))
    else parts.push(...segments(words[i]))
    i += count
  }
  const relevant = parts.filter(word => !fillers.has(word))
  return [...new Set(relevant.length ? relevant : parts)]
}

function compile(word: string) {
  const known = dictionary.get(word)
  const literal = pattern([word], !!known)
  const fuzzy = !known && /^[a-z]{4,22}$/.test(word)
  const correction = fuzzy ? near(word) : undefined
  return { word, literal, known, correction, fuzzy }
}

function evidence(doc: SearchDocument, term: ReturnType<typeof compile>) {
  const { word, literal, known, correction, fuzzy } = term
  const match = known?.match ?? literal
  if (match.test(doc.all)) {
    if (doc.titles.includes(word)) return 900
    if (known && doc.titles.some(s => known.aliases.has(s))) return 860
    if (literal.test(doc.title)) return 810
    if (match.test(doc.title)) return 760
    if (doc.author === word) return 690
    if (match.test(doc.slug)) return 620
    if (match.test(doc.author)) return 570
    if (match.test(doc.keywords)) return 460
    return 280
  }
  if (correction?.match.test(doc.all)) {
    if (doc.titles.some(s => correction.aliases.has(s))) return 240
    if (correction.match.test(doc.title)) return 210
    return 100
  }
  if (fuzzy && doc.names?.some(name => oneEdit(word, name))) return 170
  return 0
}

/** Compile once per input. Zero excludes a row, higher scores rank first.
 * An empty query leaves the caller's original order completely intact. */
export function createSearchQuery(input: string): (doc: SearchDocument) => number {
  const raw = input.trim().slice(0, 160)
  if (!raw) return () => 1
  const query = normalize(raw)
  if (!query) return () => 0
  const parts = splitQuery(query)
  const terms = parts.map(compile)
  const literal = pattern([query], dictionary.has(query))
  return doc => {
    if (doc.titles.includes(query)) return 10000
    if (literal.test(doc.title)) return doc.titles.some(s => s.startsWith(query)) ? 9500 : 9200
    let total = 0, weakest = 900
    for (const term of terms) {
      const score = evidence(doc,term)
      if (!score) return 0
      weakest = Math.min(weakest, score)
      total += score
    }
    return weakest * 8 + Math.floor(total / terms.length)
  }
}

import type { L } from '../site/i18n'
import type { DocPage, Release } from './content'
import zhStart from './zh/start.ts'
import zhControls from './zh/controls.ts'
import zhMotion from './zh/motion.ts'
import zhReleases from './zh/releases.ts'
import jaStart from './ja/start.ts'
import jaControls from './ja/controls.ts'
import jaMotion from './ja/motion.ts'
import jaReleases from './ja/releases.ts'
import koStart from './ko/start.ts'
import koControls from './ko/controls.ts'
import koMotion from './ko/motion.ts'
import koReleases from './ko/releases.ts'

type Language = 'zh' | 'ja' | 'ko'
type Entries = Record<string, string[]>
const translations: Record<Language, { docs: Entries; releases: Entries }> = {
  zh: { docs: { ...zhStart, ...zhControls, ...zhMotion }, releases: zhReleases },
  ja: { docs: { ...jaStart, ...jaControls, ...jaMotion }, releases: jaReleases },
  ko: { docs: { ...koStart, ...koControls, ...koMotion }, releases: koReleases },
}

// The source remains the authority for code, block order, props and live demos.
// Only the bilingual strings receive new locale keys.
function strings(node: unknown, result: L[] = []): L[] {
  if (!node || typeof node !== 'object') return result
  if ('en' in node && 'tr' in node && typeof node.en === 'string' && typeof node.tr === 'string') {
    result.push(node as L)
  } else {
    for (const item of Object.values(node)) strings(item, result)
  }
  return result
}

function fill(key: string, target: L[], values: string[], locale: Language) {
  if (!values || target.length !== values.length || values.some((v) => !v.trim())) {
    throw new Error(`Incomplete ${locale} translation of ${key}: ${values?.length ?? 0} of ${target.length}`)
  }
  target.forEach((item, index) => { item[locale] = values[index] })
}

export function localize(pages: DocPage[], releases: Release[]) {
  for (const locale of Object.keys(translations) as Language[]) {
    const catalog = translations[locale]
    for (const page of pages) fill(page.slug, strings(page), catalog.docs[page.slug], locale)
    for (const r of releases) fill(r.version, [r.title, ...r.changes.map(c => c.text)], catalog.releases[r.version], locale)
  }
}

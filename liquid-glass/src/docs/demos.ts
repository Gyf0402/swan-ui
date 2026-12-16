import type { ComponentType } from 'react'
import type { Locale } from '../site/i18n'

// Live demos and their exact source. The code shown under a preview IS the demo file.
const modules = import.meta.glob<ComponentType>('./demos/*.tsx', { eager: true, import: 'default' })
const zh = import.meta.glob<ComponentType>('./demos/*.tsx', { eager: true, query: '?demo=zh', import: 'default' })
const ko = import.meta.glob<ComponentType>('./demos/*.tsx', { eager: true, query: '?demo=ko', import: 'default' })
const ja = import.meta.glob<ComponentType>('./demos/*.tsx', { eager: true, query: '?demo=ja', import: 'default' })
const sources = import.meta.glob<string>('./demos/*.tsx', { eager: true, query: '?raw', import: 'default' })

const id = (path: string) => path.slice('./demos/'.length, -'.tsx'.length)

export const DEMOS: Record<string, { components: Record<Locale, ComponentType>; source: string }> = Object.fromEntries(
  Object.keys(modules).map((p) => [id(p), { components: { en: modules[p], tr: modules[p], zh: zh[p], ko: ko[p], ja: ja[p] }, source: sources[p].trimEnd() }]),
)

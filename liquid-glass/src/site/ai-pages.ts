import { localizedPath, type Locale } from './i18n.ts'

export const readerPages = ['guide','llms','llms-full'] as const
export type ReaderPage = typeof readerPages[number]
export const rawFile = (key: ReaderPage, locale:Locale) => key === 'guide' ? localizedPath('/docs/ai.md',locale) : '/' + key + '.txt'
export const readingFile = (key: ReaderPage, locale:Locale) => key === 'guide'
  ? rawFile(key,locale) : '/ai-text/' + locale + (key === 'llms' ? '/index.md' : '/full.md')
export function isReaderPage(key: string): key is ReaderPage {
  return readerPages.some(value=>value===key)
}

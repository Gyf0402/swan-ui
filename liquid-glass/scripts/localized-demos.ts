import { readFileSync } from 'node:fs'
import { parseSync, type Plugin } from 'vite'
import { labels } from '../src/docs/example-labels.ts'

const index = { zh: 0, ko: 1, ja: 2 }
type Language = keyof typeof index
const distances = {
  zh: ['今日里程', '本周里程', '本月里程', '今年里程'],
  ko: ['오늘 거리', '이번 주 거리', '이번 달 거리', '올해 거리'],
  ja: ['今日の距離', '今週の距離', '今月の距離', '今年の距離'],
}

// Build the interactive demo in the reader's language. Raw TSX imports bypass
// this plugin, so a copied example remains a standalone, unmodified source file.
export function localizedDemos(): Plugin {
  return {
    name: 'localized-demo-labels', enforce: 'pre',
    load(id) {
      // A card needs just one demo. Group its translations into a single
      // lazy module without importing the docs registry or its raw sources.
      const card = /\/docs\/demos\/([\w-]+\.tsx)\?card-preview$/.exec(id)
      if (card) {
        const file = './' + card[1]
        return [
          `export { default as en, default as tr } from '${file}'`,
          ...Object.keys(index).map(key => `export { default as ${key} } from '${file}?demo=${key}'`),
        ].join('\n')
      }
      const match = /\/docs\/demos\/[^?]+\.tsx\?demo=(zh|ko|ja)$/.exec(id)
      if (!match) return
      const locale = match[1] as Language
      const filename = id.split('?')[0]
      let source = readFileSync(filename, 'utf8')
      if (filename.endsWith('glass-tabs-basic.tsx')) {
        const [day, week, month, year] = distances[locale]
        source = source.replace('Distance this {range}', '{' + JSON.stringify({ day, week, month, year }) + '[range]}')
      }
      if (filename.endsWith('glass-badge-basic.tsx')) {
        source = source.replace("'tr-TR'", JSON.stringify(locale)).replace("'Kasım'", "''")
      }
      source = source.replace('toLocaleDateString(undefined,', 'toLocaleDateString(' + JSON.stringify(locale) + ',')
      const { program } = parseSync(filename, source)
      const edits: { start: number; end: number; value: string }[] = []
      function visit(node: unknown) {
        if (!node || typeof node !== 'object') return
        if ('type' in node && (node.type === 'JSXText' || node.type === 'Literal')) {
          const { value, start, end } = node as { type: string; value: unknown; start: number; end: number }
          if (typeof value !== 'string' || !Object.hasOwn(labels, value.trim())) return
          const label = labels[value.trim()][index[locale]]
          const replaced = value.replace(value.trim(), () => label)
          edits.push({ start, end, value: node.type === 'JSXText' ? replaced : JSON.stringify(replaced) })
          return
        }
        for (const child of Object.values(node)) visit(child)
      }
      visit(program)
      for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
        source = source.slice(0, start) + value + source.slice(end)
      }
      return source
    },
  }
}

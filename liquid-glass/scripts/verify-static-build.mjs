// Fail the build when a prerendered page shipped a failed server render.
//
// React marks a boundary that threw during SSR with an `<!--$!-->` comment
// (a clean render emits `<!--$-->`). TanStack Start recovers from such a
// throw by client-rendering the page, so `vite build` still exits 0 and the
// prerender step writes a content-less HTML file — the deployed page would
// look fine in a browser but be empty to search engines. This site exists as
// SEO-friendly static output, so treat that as a build failure and say
// exactly which pages are affected.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const outDir = join(import.meta.dirname, '..', '.output', 'public')

let pages
try {
  pages = htmlFilesUnder(outDir)
} catch {
  console.error(`[verify-static-build] No static output at ${outDir} — the prerender step did not run.`)
  process.exit(1)
}
if (pages.length === 0) {
  console.error('[verify-static-build] No prerendered .html pages found — the published site would be empty.')
  process.exit(1)
}

// A successful render can still reference stale chunks from another build.
const assets = new Map()
const broken = pages.filter((abs) => {
  const html = readFileSync(abs, 'utf8')
  for (const [, url] of html.matchAll(/\b(?:href|src)="(\/assets\/[\w.-]+)(?:[?#][^"]*)?"/g)) {
    if (!assets.has(url)) assets.set(url, relative(outDir, abs))
  }
  return html.includes('<!--$!-->')
})
const missing = [...assets].filter(([url]) => !existsSync(join(outDir, url)))
if (missing.length) {
  console.error('[verify-static-build] Missing assets:\n' +
    missing.map(([url, page]) => `  - ${url} referenced by /${page}`).join('\n'))
  process.exit(1)
}
if (broken.length > 0) {
  console.error(
    '[verify-static-build] Server render failed for:\n' +
      broken.map((abs) => `  - /${relative(outDir, abs)}`).join('\n') +
      '\nA component on these routes threw while rendering at build time' +
      ' (see the "Error in renderToReadableStream" message above — usually' +
      ' `window`/`document` accessed during render). Move browser-only work' +
      ' into `useEffect`, or set `ssr: false` on that route. See AGENTS.md' +
      ' ("Pages").',
  )
  process.exit(1)
}

// Localized 404 documents are also static fallback targets for unknown URLs.
// Their rendered language and title must match the locale chosen by the client
// boundary, otherwise direct visits recover with a hydration mismatch.
const locale404 = [
  ['404.html', 'zh', '找不到页面'],
  ['en/404.html', 'en', 'Page not found'],
  ['ko/404.html', 'ko', '페이지를 찾을 수 없습니다'],
  ['ja/404.html', 'ja', 'ページが見つかりません'],
  ['tr/404.html', 'tr', 'Sayfa bulunamadı'],
]
const wrong404 = locale404.flatMap(([file, locale, title]) => {
  const abs = join(outDir, file)
  if (!existsSync(abs)) return [`/${file} is missing`]
  const html = readFileSync(abs, 'utf8')
  if (!html.includes(`<html lang="${locale}"`)) return [`/${file} does not declare lang=${locale}`]
  if (!new RegExp(`<main[^>]*data-not-found[^>]*>[^]*?<h1[^>]*>${title}</h1>`).test(html))
    return [`/${file} does not contain the ${locale} not-found message`]
  return []
})
if (wrong404.length) {
  console.error('[verify-static-build] Localized 404 output is incomplete:\n' +
    wrong404.map((problem) => `  - ${problem}`).join('\n'))
  process.exit(1)
}
console.log(`[verify-static-build] ${pages.length} static page(s), ${assets.size} asset(s), 5 localized 404 page(s) OK.`)

function htmlFilesUnder(dir) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...htmlFilesUnder(abs))
    else if (entry.name.endsWith('.html')) found.push(abs)
  }
  return found
}

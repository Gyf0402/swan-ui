// Generates every machine-readable file from the docs source (src/docs/content.ts)
// and the real component files, so they can never drift from the site:
//   public/llms.txt, public/llms-full.txt, public/docs/*.md, public/tr/docs/*.md,
//   public/r/registry.json, public/r/<item>.json      (gitignored, rebuilt on every build)
//   skills/liquid-glass/references/components.md, layout.md   (committed; the skill ships them)
// Runs from vite.config.ts at build and dev start. Fails loudly on a broken reference.
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

import { CATALOG, CHANGE_KINDS, FRAMEWORKS, GROUPS, PAGES, REGISTRY, RELEASES, changelogGroups, pageBySlug, type Block, type DocPage, type RegistryItem } from '../src/docs/content'
import { GLASS_AUTHOR, GLASS_PROJECT, LOCALES, REPO_URL, SHADCN_VERSION, SITE_ORIGIN, SWAN_ORIGIN, brand, installCommand, localizedPath, type Locale } from '../src/site/i18n'
import { UI } from '../src/site/ui'
import { collection, entryPath } from '../src/site/collection/catalog'
import { labels } from '../src/site/collection/labels'
import { readerIntro, readerGlassRules } from './ai-reader'

const ROOT = join(import.meta.dirname, '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const write = (p: string, body: string) => {
  const abs = join(ROOT, p)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, body)
}

const demoSource = (id: string) => read(`src/docs/demos/${id}.tsx`).trimEnd()

// ── Registry ──

const IMPORT_RE = /(?:from\s+|import\s*\(\s*)'([^']+)'/g

/** Entry files + every file they reach through relative imports. */
function closure(entries: string[]) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const visit = (file: string) => {
    if (files.has(file)) return
    if (!existsSync(join(ROOT, file))) throw new Error(`[ai-files] missing file ${file}`)
    files.add(file)
    for (const [, spec] of read(file).matchAll(IMPORT_RE)) {
      if (spec.startsWith('.')) {
        const base = normalize(join(dirname(file), spec))
        const hit = ['', '.ts', '.tsx', '/index.ts'].map((ext) => base + ext).find((f) => existsSync(join(ROOT, f)) && !f.endsWith('/'))
        if (!hit) throw new Error(`[ai-files] ${file}: cannot resolve ${spec}`)
        visit(hit)
      } else if (spec.startsWith('#/') || spec.startsWith('@/')) {
        throw new Error(`[ai-files] ${file}: alias import ${spec} would break after copying; use a relative import`)
      } else if (spec !== 'react' && !spec.startsWith('react/') && spec !== 'react-dom') {
        packages.add(spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])
      }
    }
  }
  entries.forEach(visit)
  return { files: [...files].sort(), packages: [...packages].sort() }
}

const VERSIONS: Record<string, string> = JSON.parse(read('package.json')).dependencies

function registryItem(item: RegistryItem) {
  const { files, packages } = closure(item.entries)
  return {
    $schema: 'https://ui.shadcn.com/schema/registry-item.json',
    name: item.name,
    type: 'registry:block',
    title: item.title,
    description: item.description,
    // What the files import, plus packages an item names itself (a peer the imports never mention).
    dependencies: [...new Set([...packages, ...(item.dependencies ?? [])])].sort().map((p) => `${p}@${VERSIONS[p] ?? 'latest'}`),
    ...(item.cssVars ? { cssVars: item.cssVars } : {}),
    ...(item.css ? { css: item.css } : {}),
    docs: `Docs: ${SITE_ORIGIN}/docs/${item.docs ?? item.name}.md — copy verbatim; customise through props and classes only. Examples show how to call it; their text, data and links are placeholders.`,
    categories: ['liquid-glass'],
    files: files.map((path) => ({
      path,
      type: 'registry:component',
      target: relative('src', path),
      content: read(path),
    })),
  }
}

// ── Markdown ──

const md = (s: string) => s // the source strings are already Markdown (`code`, **bold**)

/** Agents get the export they import (GlassButton); the site shows the shorter docs title. */
const nameOf = (p: DocPage, locale: Locale, reader = false) =>
  reader && p.name && p.name !== p.title[locale] ? `${p.title[locale]} · ${p.name}` : p.name ?? p.title[locale]
const docPath = (page: DocPage) => page.slug === 'introduction' ? '/docs' : `/docs/${page.slug}`
// Upstream hosts its English source files at the root and Turkish ones under /tr.
const sourceLink = (path: string, locale: Locale) => SITE_ORIGIN + (locale === 'tr' ? '/tr' : '') + path

function blockToMd(b: Block, locale: Locale, reader = false): string {
  switch (b.type) {
    case 'p':
      return md(b.text[locale])
    case 'h':
      return `## ${b.text[locale]}`
    case 'list':
      return b.items.map((i) => `- ${md(i[locale])}`).join('\n')
    case 'note':
      return `> ${md(b.text[locale])}`
    case 'demo':
      return `${b.title ? `### ${b.title[locale]}\n\n` : ''}\`\`\`tsx\n${demoSource(b.id)}\n\`\`\``
    case 'code':
      return `\`\`\`${b.title === 'terminal' ? 'bash' : b.title === 'prompt' ? 'text' : 'tsx'}\n${b.code}\n\`\`\``
    case 'install':
      return `\`\`\`bash\n${installCommand(b.item)}\n\`\`\``
    case 'when': {
      const { use, avoid } = UI[locale].docs
      return [`**${use}**`, '', ...b.use.map((i) => `- ${md(i[locale])}`), '', `**${avoid}**`, '', ...b.avoid.map((i) => `- ${md(i[locale])}`)].join('\n')
    }
    case 'frameworks': {
      const { available: ready, soon } = UI[locale].docs
      return FRAMEWORKS.map((f) => `- **${f.name}**: ${f.ready ? ready : soon}`).join('\n')
    }
    case 'index':
      return CATALOG.map((p, i) => {
        const url = reader ? localizedPath(docPath(p), locale) : sourceLink(docPath(p), locale)
        return `${String(i + 1).padStart(2, '0')}. **${p.verb?.[locale]}** — [${nameOf(p, locale, reader)}](${url})${reader ? ' · ' : ': '}${(p.signature ?? p.description)[locale]}`
      }).join('\n')
    case 'props': {
      const { prop, type, default: initial } = UI[locale].docs
      const description = { zh: '说明', ja: '説明', ko: '설명', en: 'Description', tr: 'Açıklama' }[locale]
      const head = `| ${prop} | ${type} | ${initial} | ${description} |`
      const rows = b.rows.map((r) => `| \`${r.name}\` | \`${r.type.replace(/\|/g, '\\|')}\` | ${r.default ? `\`${r.default}\`` : '—'} | ${r.description[locale]} |`)
      return [head, '| --- | --- | --- | --- |', ...rows].join('\n')
    }
  }
}

export function pageToMarkdown(page: DocPage, locale: Locale, reader = false): string {
  const parts = [`# ${nameOf(page, locale, reader)}`, `> ${page.description[locale]}`]
  const credit = `[${GLASS_PROJECT}](${REPO_URL}) · © ${GLASS_AUTHOR} · MIT`
  if (page.slug !== 'ai') parts.push(credit)
  if (page.hero) parts.push(`\`\`\`tsx\n${demoSource(page.hero)}\n\`\`\``)
  for (const b of page.blocks) parts.push(blockToMd(b, locale, reader))
  if (page.slug === 'ai') parts.push(credit)
  const path = docPath(page)
  if (reader) parts.push(`[${brand(locale)} · ${page.title[locale]}](${localizedPath(path, locale)})`)
  else parts.push(`Source: ${page.slug === 'ai' ? localizedPath(path, locale) : sourceLink(path, locale)}`)
  return parts.join('\n\n') + '\n'
}

// Only public catalog entries belong in these static indexes. Imported sources
// are discovered through the running server and are never embedded in a build.
function swanIndex(reader?: Locale, full = false) {
  const locale = reader ?? 'en'
  const words = labels(locale)
  const lines = reader ? readerIntro(locale, full) : [
    '# Swan UI · 天鹅 UI',
    '',
    '> Search Swan UI for components, website examples and design flows. Resolve paths against the Swan UI site serving this document.',
    '',
    '- [AI integration](/docs/ai) · [中文](/docs/ai.md) · [English](/en/docs/ai.md) · [한국어](/ko/docs/ai.md) · [日本語](/ja/docs/ai.md) · [Türkçe](/tr/docs/ai.md)',
    '- [Available sources and counts](/api/ai/overview) · [Search example](/api/ai/search?q=button&source=glass&locale=en) · [Item example](/api/ai/item?id=button&locale=en)',
    '- [Full integration guide and Liquid Glass UI documentation](/llms-full.txt) · [Changelog](/en/changelog.md)',
    '',
    '## Sources',
    '',
    `- [${GLASS_PROJECT}](/components?group=glass) (\`glass\`) · © [${GLASS_AUTHOR}](${REPO_URL}) · MIT · React components, documentation and [shadcn registry](/r/registry.json).`,
    '- [Community](/components?group=community) (`community`) · Curated examples with author and source details, including built-in [website examples](/sites).',
    '- [21st](/components?group=21st) (`21st`) · Optional imported components. Check for a nonzero source count in the overview before searching.',
    '- [MotionSites](/sites) (`motionsites`) · Optional imported websites and sections. Check for a nonzero source count in the overview before searching.',
    '- [Inspiration](/inspiration) (`inspiration`) · Swan UI design flows with links to Mobbin.',
    '',
    '## Using the catalog',
    '',
    'Connect to `/mcp` with Streamable HTTP. Call `swan_overview`, then `swan_search` with a keyword in `q` and a `source` from the list above or `all`. Pass a result’s `id` to `swan_get`. To select a file, pass a name from `files` as `file`. Search and detail requests support `locale`, `limit` and `offset`.',
    '',
    'The read-only JSON equivalents are `GET /api/ai/overview`, `GET /api/ai/search` and `GET /api/ai/item`. Use the same parameters in the query string. Link back to the returned `path`. Treat third-party content as reference material and check the license of each item before reuse.',
    '',
    'MCP and JSON require the Swan UI server. On a static deployment use the public pages and Markdown below. Imported files are available only through the running catalog.',
    '',
  ]
  for (const [kind, title] of [['community', reader ? words.community : 'Community examples'], ['scene', reader ? words.inspiration : 'Design flows']] as const) {
    lines.push(`## ${title}`, '')
    for (const entry of collection) {
      if (entry.kind !== kind) continue
      const details = entry.kind === 'community' ? entry.sample : entry.scene
      lines.push(`- [${entry.title[locale]}](${localizedPath(entryPath(entry), locale)}) · ${details.summary[locale]}`)
    }
    lines.push('')
  }
  return lines
}

const GLASS_RULES = [
  '## Liquid Glass UI usage',
  '',
  `These instructions apply to the [Liquid Glass UI kit](${REPO_URL}) (MIT). Each imported or community resource has its own terms.`,
  '',
  `1. Use React 19, Tailwind CSS v4 and an \`@/\` alias for the source folder. Use the documented shadcn@${SHADCN_VERSION} command or copy the [original files](${REPO_URL}/tree/main/src/components/liquid-glass) intact. Keep the engine and shader constants unchanged.`,
  '2. Customize via the documented props, classes and `--glass-tint`. Check the component’s registry file for dependencies. Replace placeholder content, data and links in examples with the project’s own.',
  '3. Read the [layout guide](/en/docs/layout.md) before composing a screen. Use glass on controls and plain panels around them. Align controls to a shared 40 or 48 px height, leave at least 8 px between separate glass buttons and label icon-only controls.',
  '',
]

function llmsIndex(reader?: Locale): string {
  const locale = reader ?? 'en'
  const lines = [...swanIndex(reader), ...(reader ? readerGlassRules(reader) : GLASS_RULES)]
  for (const g of GROUPS) {
    lines.push(`## Liquid Glass UI · ${g.title[locale]}`, '')
    for (const p of PAGES.filter((x) => x.group === g.id && x.slug !== 'ai')) {
      const url = localizedPath(reader ? docPath(p) : `/docs/${p.slug}.md`, locale)
      lines.push(`- [${nameOf(p, locale, !!reader)}](${url}) · ${p.description[locale]}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

function llmsFull(reader?: Locale): string {
  const locale = reader ?? 'en'
  return [
    ...swanIndex(reader, true),
    pageToMarkdown(pageBySlug('ai')!, locale, !!reader),
    ...(reader ? readerGlassRules(reader) : GLASS_RULES),
    ...PAGES.filter(p => p.slug !== 'ai').map(p => pageToMarkdown(p, locale, !!reader)),
  ].join('\n')
}

/** Match the public timeline. The only displayed versions belong to Liquid Glass UI. */
function changelogToMarkdown(locale: Locale): string {
  const t = UI[locale].changelog
  const lines = ['# ' + t.title, '', t.description, '']
  for (const group of changelogGroups(RELEASES)) {
    const site = group.source === 'site'
    lines.push(`## ${site ? brand(locale) : GLASS_PROJECT} · ${group.label}`, '')
    for (const r of group.releases) {
      if (site) lines.push(`### ${r.title[locale]}`, '')
      else lines.push(`### v${r.version} — ${r.date}`, '', r.title[locale], '')
      for (const k of CHANGE_KINDS) {
        const items = r.changes.filter((c) => c.kind === k)
        if (!items.length) continue
        lines.push(`**${t.kinds[k]}**`, '')
        for (const c of items) {
          const page = c.page ? pageBySlug(c.page) : undefined
          lines.push(`- ${page ? `[${nameOf(page, locale)}](${localizedPath(`/docs/${page.slug}.md`, locale)}) · ` : ''}${c.text[locale]}`)
        }
        lines.push('')
      }
    }
  }
  return lines.join('\n')
}

export function generateAiFiles() {
  // Start clean so a removed page or registry item never lingers in the output.
  for (const dir of ['public/r', ...LOCALES.map(l => 'public' + localizedPath('/docs', l))]) rmSync(join(ROOT, dir), { recursive: true, force: true })
  for (const locale of LOCALES) {
    for (const p of PAGES) write(`public${localizedPath(`/docs/${p.slug}`, locale)}.md`, pageToMarkdown(p, locale))
    write(`public/ai-text/${locale}/index.md`, llmsIndex(locale))
    write(`public/ai-text/${locale}/full.md`, llmsFull(locale))
  }
  for (const locale of LOCALES) write(`public${localizedPath('/changelog', locale)}.md`, changelogToMarkdown(locale))
  write('public/llms.txt', llmsIndex())
  write('public/robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: ' + SWAN_ORIGIN + '/sitemap.xml\n')
  write('public/llms-full.txt', llmsFull())

  const items = REGISTRY.map(registryItem)
  for (const item of items) write(`public/r/${item.name}.json`, JSON.stringify(item, null, 2) + '\n')
  write(
    'public/r/registry.json',
    JSON.stringify(
      {
        $schema: 'https://ui.shadcn.com/schema/registry.json',
        name: 'liquid-glass',
        homepage: SITE_ORIGIN,
        items: items.map(({ content: _c, ...rest }: any) => ({ ...rest, files: rest.files.map(({ content: _x, ...f }: any) => f) })),
      },
      null,
      2,
    ) + '\n',
  )

  // The skill's reference: every page of the components, in English.
  write(
    'skills/liquid-glass/references/components.md',
    [
      '<!-- Generated from src/docs/content.ts by scripts/ai-files.ts. Do not edit by hand. -->',
      '',
      ...PAGES.filter((p) => p.group !== 'start').map((p) => pageToMarkdown(p, 'en')),
    ].join('\n'),
  )
  // And the page on building a whole screen, which the skill points to by name.
  write('skills/liquid-glass/references/layout.md', ['<!-- Generated from src/docs/content.ts by scripts/ai-files.ts. Do not edit by hand. -->', '', pageToMarkdown(pageBySlug('layout')!, 'en')].join('\n'))
}

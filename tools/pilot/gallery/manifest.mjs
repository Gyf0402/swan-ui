import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { PAGES, recentPages } from '../../../liquid-glass/src/docs/directory.ts'
import { collection, entryPath } from '../../../liquid-glass/src/site/collection/catalog.ts'
import { categories, classify } from '../../../liquid-glass/src/site/collection/classify.ts'
import { pageSize } from '../../../liquid-glass/src/site/collection/grid.ts'
import { examplePath, originals } from '../../../liquid-glass/src/site/collection/showcase/manifest.ts'

export const locales = ['zh', 'en', 'ja', 'ko', 'tr']

// grid.ts keeps this editorial list private. Read the literal as data, without
// executing source fragments, copying the list or caching any buildGrid output.
function curatedSlugs() {
  const require = createRequire(new URL('../../../prototype/package.json', import.meta.url))
  const { parse } = require('@babel/parser')
  const source = new URL('../../../liquid-glass/src/site/collection/grid.ts', import.meta.url)
  const { program } = parse(readFileSync(source, 'utf8'), { sourceType:'module', plugins:['typescript'] })
  const list = program.body.flatMap(node => node.declarations || []).find(d => d.id.name === 'curated')?.init
  assert.ok(list?.type === 'ArrayExpression' && list.elements.every(e => e?.type === 'StringLiteral'),
    'grid.ts curated must be a literal slug list')
  return list.elements.map(e => e.value)
}

function labels(label, key) {
  for (const locale of locales) {
    assert.ok(typeof label?.[locale] === 'string' && label[locale].trim(), 'missing ' + key + '.' + locale)
  }
}

export function validate(data) {
  const ids = new Set(), paths = new Set()
  for (const [key, names] of Object.entries(data.categories)) labels(names, key)
  for (const row of data.entries) {
    assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.ok(!ids.has(row.id), 'duplicate ID ' + row.id)
    assert.ok(!paths.has(row.path), 'duplicate path ' + row.path)
    ids.add(row.id)
    paths.add(row.path)
    labels(row.title, row.id)
    if (row.kind === 'project') labels(row.topic, row.id + '.topic')
    else if (row.kind !== 'scene') assert.ok(Object.hasOwn(data.categories, row.category), 'unknown category ' + row.id)
  }
  for (const row of data.entries) {
    for (const id of row.related) assert.ok(ids.has(id), 'missing reference ' + row.id + ' -> ' + id)
  }
  for (const id of [...data.curated, ...data.recent]) assert.ok(ids.has(id), 'missing ordering reference ' + id)
}

export function manifest() {
  const entries = collection.map(entry => {
    const { kind, id, slug, title, sample, scene } = entry
    const related = [...(sample?.related || scene?.related || [])]
    if (sample) related.push('scene-' + sample.scene)
    const category = kind === 'scene' ? undefined : classify({ title:title.en, slug })
    return { id, kind, path:entryPath(entry), title, category, related }
  })
  for (const { id, title, category } of originals) {
    entries.push({ id, kind:'project', path:examplePath(id), title, topic:category, related:[] })
  }
  const components = collection.filter(e => e.kind !== 'scene')
  const bySlug = new Map(components.map(e => [e.slug, e.id]))
  const curated = curatedSlugs().map(slug => bySlug.get(slug))
  // Releases may also refer to guide pages, or have no page at all.
  for (const slug of recentPages) {
    assert.ok(slug === undefined || PAGES.some(p => p.slug === slug), 'missing release page ' + slug)
  }
  const recent = [...components.filter(e => e.kind === 'community').map(e => e.id),
    ...recentPages.filter(slug => bySlug.has(slug)).map(slug => bySlug.get(slug))]
  const data = { pageSize, categories, entries, curated, recent }
  validate(data)
  const sha256 = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return { version:1, sha256, data }
}

if (import.meta.main) {
  const file = process.argv[2]
  if (!file) throw Error('Usage: node manifest.mjs <output.json>')
  const result = manifest()
  writeFileSync(file, JSON.stringify(result) + '\n')
  console.log(result.data.entries.length, 'entries, sha256', result.sha256)
}

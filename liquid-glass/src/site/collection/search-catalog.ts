import { GLASS_AUTHOR, GLASS_PROJECT } from '../i18n.ts'
import { collection, type Entry } from './catalog.ts'
import { categories } from './classify.ts'
import { categoryOf, type Result } from './grid.ts'
import { createSearchDocument, createSearchQuery } from './search.ts'
import type { SnapshotEntry } from './snapshot'
import type { CreatorEntry } from '../space/model'

function categoryNames(category: keyof typeof categories) {
  const labels = categories[category] ?? categories.other
  // "Giriş bölümleri" means hero sections, but alone "giriş" means login.
  // Avoid giving every landing page a login alias through its Turkish label.
  return [category, ...Object.values(labels).filter(name => category !== 'hero' || name!==labels.tr)]
}

function localDocument(e: Entry) {
  const title = Object.values(e.title)
  const slug = e.slug
  if (e.kind === 'glass') {
    return createSearchDocument({
      title, slug, author: GLASS_AUTHOR,
      keywords: [GLASS_PROJECT, '液态玻璃 液体ガラス 유리 bilalgursen', e.doc.name ?? '', e.doc.hero ?? '', ...categoryNames(categoryOf(e))],
      description: Object.values(e.doc.signature ?? {}),
    })
  }
  if (e.kind === 'community') {
    return createSearchDocument({
      title, slug, author: e.sample.author,
      keywords: [e.sample.keywords, e.sample.scene, '社区 community', e.sample.page ? '21st' : '', ...categoryNames(categoryOf(e))],
      description: Object.values(e.sample.summary),
    })
  }
  return createSearchDocument({
    title, slug, keywords: ['mobbin', e.scene.platform, e.scene.keywords],
    description: Object.values(e.scene.summary),
  })
}

const localIndex = new Map(collection.map(e => [e.id, localDocument(e)]))
export function snapshotDocument(info: SnapshotEntry['info']) {
  return createSearchDocument({
    title: info.title, author: info.author, slug: info.id,
    keywords: ['21st', ...info.tags, ...categoryNames(info.category)],
  })
}

export function creatorDocument({work}: CreatorEntry) {
  return createSearchDocument({
    title: work.title, slug: work.id, author: [work.credit,work.author].filter(Boolean).join(' '),
    keywords: [...(Array.isArray(work.tags) ? work.tags : []), work.source, '创作者 creator', ...categoryNames(work.category)],
    description: work.description,
  })
}

export function indexCreators(works: CreatorEntry[]) {
  return works.filter(e => !e.work.hidden && e.work.kind !== 'site')
    .map(entry => ({entry, document: creatorDocument(entry)}))
}

// Every direct hit outranks a related flow or a supporting primitive. With a
// blank query the same index supplies the full lightweight catalogue used by
// advanced filters. Follow associations in one direction at a time so a linked
// button cannot pull in every other flow that also happens to have a button.
export function searchCatalog(query: string, visible: Entry[], creators: ReturnType<typeof indexCreators>, snapshots: SnapshotEntry[]) {
  const score = createSearchQuery(query)
  const scores = new Map<string,number>()
  const scenes: Result[] = []
  const library: Result[] = []
  const ideas: Result[] = []
  const searching = !!query.trim()
  if (!searching) {
    for (const row of visible) (row.kind === 'scene' ? scenes : library).push(row)
    for (const {entry} of creators) (entry.work.kind === 'component' ? library : ideas).push(entry)
    for (const row of snapshots) library.push(row)
    return { library, scenes, ideas, scores }
  }
  const related = new Set<string>()
  const sceneControls = new Set<string>()
  const sceneNames = new Set<string>()
  for (const row of visible) {
    const found = score(localIndex.get(row.id)!)
    if (!found) continue
    scores.set(row.id,found)
    if (row.kind === 'scene') {
      for (const slug of row.scene.related) related.add(slug)
    } else if (row.kind === 'glass') sceneControls.add(row.slug)
    else sceneNames.add(row.sample.scene)
  }
  for (const row of visible) {
    if (row.kind === 'scene') {
      if (scores.has(row.id) || sceneNames.has(row.slug) || row.scene.related.some(slug => sceneControls.has(slug))) scenes.push(row)
    } else if (scores.has(row.id) || (row.kind === 'glass' && related.has(row.slug))) library.push(row)
  }
  for (const {entry,document} of creators) {
    const found = score(document)
    if (!found) continue
    scores.set(entry.id,found)
    if (entry.work.kind==='component') library.push(entry)
    else ideas.push(entry)
  }
  for (const row of snapshots) {
    const found = score(row.document)
    if (!found) continue
    scores.set(row.id, found)
    library.push(row)
  }
  return { library, scenes, ideas, scores }
}

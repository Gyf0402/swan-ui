// Shared by the prerenderer, the local account service and the gallery.
import { CATALOG } from '../../docs/directory.ts'
import { community } from './community.ts'
import { scenes } from './scenes.ts'

export const collection = [
  ...CATALOG.map(doc => ({ kind: 'glass' as const, slug: doc.slug, title: doc.title, id: doc.slug, doc })),
  ...community.map(sample => ({ kind: 'community' as const, slug: sample.slug, title: sample.title, id: 'sample-' + sample.slug, sample })),
  ...scenes.map(scene => ({ kind: 'scene' as const, slug: scene.slug, title: scene.title, id: 'scene-' + scene.slug, scene })),
]
export type Entry = (typeof collection)[number]
export const sectionOf = (entry: Entry) => entry.kind === 'scene' ? 'inspiration' : 'components'
export const entryPath = (entry: Entry) => '/' + sectionOf(entry) + '/' + entry.slug
export const routes = ['/components', '/inspiration', ...collection.map(entryPath)]
export const getEntry = (section: string, slug: string) => collection.find(e => sectionOf(e) === section && e.slug === slug)

import { collection, entryPath } from '../../liquid-glass/src/site/collection/catalog.ts'
import { examplePath, originals } from '../../liquid-glass/src/site/collection/showcase/manifest.ts'

export const catalog = [
  ...collection.map(entry => ({
    id: entry.id,
    cn: entry.title.zh,
    path: entry.kind === 'glass' ? '/docs/' + entry.slug : entryPath(entry),
    label: entry.kind === 'scene' ? '设计灵感' : '组件',
  })),
  ...originals.map(project => ({
    id: project.id, cn: project.title.zh, path: examplePath(project.id), label: '网站案例',
  })),
]

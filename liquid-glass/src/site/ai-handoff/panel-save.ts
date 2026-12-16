export type PanelAssetInput = {
  id: string
  title: string
  source: string
  author?: string
  originalAuthor?: string
  license?: string
  changes?: string
  project?: string
  url?: string
  registryPath?: string
  path?: string
  description?: string
  files?: string[]
  entryFile?: string
  sourceAvailable?: boolean
  dependencies?: unknown
}

function isSiteRelativePath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//')
}

export function buildLocalLibraryItem(item: PanelAssetInput) {
  const rawUrl = typeof item.url === 'string' ? item.url.trim() : ''
  const urlIsRelative = rawUrl !== '' && isSiteRelativePath(rawUrl)
  const resolvedPath = item.path || (urlIsRelative ? rawUrl : undefined)
  const resolvedUrl = rawUrl && !urlIsRelative ? rawUrl : undefined
  const hasDeliverableSource = item.sourceAvailable !== false

  return {
    id: item.id,
    title: item.title,
    source: item.source,
    ...(item.author ? { author: item.author } : {}),
    ...(item.originalAuthor ? { originalAuthor: item.originalAuthor } : {}),
    ...(item.license ? { license: item.license } : {}),
    ...(item.changes ? { changes: item.changes } : {}),
    ...(item.project ? { project: item.project } : {}),
    ...(resolvedUrl ? { url: resolvedUrl } : {}),
    ...(item.registryPath ? { registryPath: item.registryPath } : {}),
    ...(resolvedPath ? { path: resolvedPath } : {}),
    ...(item.description ? { description: item.description } : {}),
    ...(typeof item.sourceAvailable === 'boolean' ? { sourceAvailable: item.sourceAvailable } : {}),
    ...(hasDeliverableSource && item.files?.length ? { files: item.files } : {}),
    ...(hasDeliverableSource && item.entryFile ? { entryFile: item.entryFile } : {}),
    ...(item.dependencies !== undefined ? { dependencies: item.dependencies } : {}),
  }
}

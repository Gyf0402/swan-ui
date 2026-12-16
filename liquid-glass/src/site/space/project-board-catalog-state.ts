export type CatalogFilters = { q: string; kind: string; source: string }

export type CatalogItemLike = { id: string }

export type CatalogPageLike<T extends CatalogItemLike = CatalogItemLike> = {
  items: T[]
  total: number
  offset: number
  limit: number
  hasMore: boolean
  kinds?: string[]
  sources?: string[]
}

export type CatalogState<T extends CatalogItemLike = CatalogItemLike> = {
  key: string
  filters: CatalogFilters
  page: CatalogPageLike<T> | null
  nextOffset: number
  loading: boolean
  error: string
  retryOffset: number | null
  retryReplace: boolean
  kinds: string[]
  sources: string[]
}

export function catalogQueryKey(filters: CatalogFilters) {
  return JSON.stringify([filters.q.trim(), filters.kind, filters.source])
}

export function initialCatalogState<T extends CatalogItemLike = CatalogItemLike>(): CatalogState<T> {
  const filters: CatalogFilters = { q: '', kind: '', source: '' }
  return {
    key: catalogQueryKey(filters),
    filters,
    page: null,
    nextOffset: 0,
    loading: true,
    error: '',
    retryOffset: null,
    retryReplace: true,
    kinds: [],
    sources: [],
  }
}

export function beginCatalogLoad<T extends CatalogItemLike>(
  state: CatalogState<T>,
  replace: boolean,
  filters: CatalogFilters,
): CatalogState<T> {
  const key = catalogQueryKey(filters)
  const fresh = replace || key !== state.key
  return {
    ...state,
    key,
    filters,
    page: fresh ? null : state.page,
    nextOffset: fresh ? 0 : state.nextOffset,
    loading: true,
    error: '',
    retryOffset: null,
    retryReplace: fresh,
  }
}

export function finishCatalogLoad<T extends CatalogItemLike>(
  state: CatalogState<T>,
  incoming: CatalogPageLike<T>,
  replace: boolean,
  filters: CatalogFilters,
): CatalogState<T> {
  const key = catalogQueryKey(filters)
  if (key !== state.key) return state
  const kinds = incoming.kinds?.length ? incoming.kinds : state.kinds
  const sources = incoming.sources?.length ? incoming.sources : state.sources
  const previous = replace ? null : state.page
  // The server consumes every row in the response, including duplicate IDs.
  const previousOffset = previous ? state.nextOffset : 0
  const nextOffset = Math.max(previousOffset, incoming.offset + incoming.items.length)
  const items = previous ? [...previous.items] : []
  const seen = new Set(items.map(item => item.id))
  for (const item of incoming.items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  return {
    ...state,
    page: {
      ...incoming,
      items,
      offset: previous?.offset ?? incoming.offset,
      hasMore: incoming.hasMore && incoming.items.length > 0 && nextOffset > previousOffset,
    },
    nextOffset,
    loading: false,
    error: '',
    retryOffset: null,
    retryReplace: !previous,
    kinds,
    sources,
  }
}

export function failCatalogLoad<T extends CatalogItemLike>(
  state: CatalogState<T>,
  error: string,
  offset: number,
  replace: boolean,
  filters: CatalogFilters,
): CatalogState<T> {
  const key = catalogQueryKey(filters)
  if (key !== state.key) return state
  const fresh = replace || !state.page
  return {
    ...state,
    loading: false,
    error,
    retryOffset: fresh ? 0 : offset,
    retryReplace: fresh,
  }
}

export function canLoadMoreCatalog<T extends CatalogItemLike>(state: CatalogState<T>) {
  return Boolean(state.page && state.page.hasMore)
}

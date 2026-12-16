import { useEffect, useState } from 'react'
import { categories, type Category } from './classify'
import type { L } from '../i18n'
import { usePublication } from '../publication'
import { snapshotDocument } from './search-catalog'
import type { SearchDocument } from './search'

type RecordInfo = {
  id: string
  title: string
  category: Category
  author: string
  tags: string[]
  image: boolean
  count: number
  tile?: string|null
  issue?: 'compile'|'runtime'|'empty'|'utility'|'blank'|'values'
  importedAt?:number
}

export type SnapshotEntry = {
  kind: 'snapshot'
  id: string
  slug: string
  title: L
  info: RecordInfo
  document: SearchDocument
}

export function toEntry(info: RecordInfo): SnapshotEntry {
  const name = info.title
  return {
    kind: 'snapshot', id: info.id, slug: info.id,
    title: { zh: name, en: name, ko: name, ja: name, tr: name }, info,
    document: snapshotDocument(info),
  }
}

// On back navigation the router restores scroll before the fresh index arrives.
// Reuse the last successful index so the filtered grid already has its full height.
type Index = { entries: SnapshotEntry[]; etag: string | null; generation: number }
let cached: Index | undefined
const empty: SnapshotEntry[] = []

export function useSnapshot(enabled: boolean) {
  const { generation } = usePublication()
  // An old empty index must be revalidated before it can remove a bookmarked
  // source. Keep its ETag for 304s and keep non-empty grids on back navigation.
  const [last, setIndex] = useState(() => cached?.entries.length ? cached : undefined)
  const index=last?.generation===generation?last:undefined
  const [error, setError] = useState<number>()
  const [attempt, retry] = useState(0)
  const failed = enabled && error===generation
  useEffect(() => {
    setError(undefined)
    if (!enabled) {
      setIndex(previous => previous?.entries.length ? previous : undefined)
      return
    }
    if (location.protocol === 'file:') {
      setIndex({ entries: empty, etag: null, generation })
      return
    }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => { controller.abort(); setError(generation) }, 20000)
    // Keep the index in this tab only. Validate before downloading or rebuilding 7k search entries.
    const previous = cached
    const headers = previous?.etag ? { 'If-None-Match': previous.etag } : undefined
    void fetch('/api/21st?grid=1', {signal: controller.signal, cache: 'no-store', headers, credentials:'omit', referrerPolicy:'no-referrer'})
      .then(async (response): Promise<Index> => {
        if (response.status === 304 && previous) return previous.generation===generation?previous:{...previous,generation}
        if (!response.ok) throw new Error('catalog')
        const rows = await response.json() as RecordInfo[]
        if (!Array.isArray(rows)) throw new Error('catalog')
        const entries: SnapshotEntry[] = []
        // Yield between chunks on slower devices so input stays responsive while indexing.
        let slice=performance.now()
        for(let i=0;i<rows.length;i++){
          const row=rows[i]
          if (!row || typeof row.title!=='string' || !row.id || !Array.isArray(row.tags) ||
            !Object.hasOwn(categories,row.category)) throw new Error('catalog row')
          entries.push(toEntry(row))
          if((i&255)===255&&performance.now()-slice>8){
            await new Promise<void>(resolve=>window.setTimeout(resolve,0))
            controller.signal.throwIfAborted()
            slice=performance.now()
          }
        }
        return { entries, etag: response.headers.get('etag'), generation }
      })
      .then(result => {
        if (controller.signal.aborted) return
        cached = result
        setIndex(result)
      })
      .catch(() => { if (!controller.signal.aborted) setError(generation) })
      .finally(() => window.clearTimeout(timeout))
    return () => {controller.abort(); window.clearTimeout(timeout)}
  }, [attempt, enabled, generation])
  return { entries: enabled && index ? index.entries : empty, loading: enabled && !index && !failed, failed,
    reload: () => {setError(undefined); retry(n => n+1)} }
}

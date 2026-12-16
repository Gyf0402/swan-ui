import { useEffect, useState } from 'react'
import { usePublication } from '../publication'
import { categories } from './classify'
import type { Work } from '../space/model'

type Source<T> = { version: string; data?: T[]; failed?: boolean }

// The community and popularity endpoints contain published metadata only.
// Never associate a keyword or a signed-in account with either request.
function usePublicList<T>(enabled: boolean, endpoint: string, read: (rows:unknown[]) => T[]) {
  const {generation} = usePublication()
  const [attempt, retry] = useState(0)
  const [last, set] = useState<Source<T>>()
  const version = generation + '/' + attempt
  const current = enabled && last?.version === version ? last : undefined
  useEffect(() => {
    if (!enabled) { set(undefined); return }
    if (location.protocol === 'file:') { set({version, data:[]}); return }
    const ctrl = new AbortController()
    const timeout = window.setTimeout(() => {ctrl.abort(); set({version,failed:true})}, 20000)
    void fetch(endpoint, {signal:ctrl.signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer'})
      .then(async response => {
        if (!response.ok) throw new Error('source')
        const result = await response.json()
        if (!Array.isArray(result)) throw new Error('list')
        const data = read(result)
        if (!ctrl.signal.aborted) set({version, data})
      }).catch(() => { if (!ctrl.signal.aborted) set({version,failed:true}) })
      .finally(() => window.clearTimeout(timeout))
    return () => {ctrl.abort(); window.clearTimeout(timeout)}
  }, [endpoint, enabled, version, read])
  return { data:current?.data, loading:enabled && !current, failed:!!current?.failed, retry:()=>retry(n=>n+1) }
}

function readWorks(rows: unknown[]) {
  const results: Work[] = []
  for (const row of rows as Work[]) {
    if (!row || typeof row.kind !== 'string') throw new Error('creator')
    if (row.hidden || row.kind === 'site') continue
    if ((row.kind !== 'inspiration' && row.kind !== 'component') || !row.id ||
      typeof row.title !== 'string' || !row.title.trim() || !Object.hasOwn(categories,row.category))
      throw new Error('work')
    results.push(row)
  }
  return results
}

const rankIds = (rows: unknown[]) => rows.filter((id):id is string => typeof id === 'string')
export const useSearchWorks = (enabled:boolean) => usePublicList(enabled, '/api/community', readWorks)
export const usePopularity = (enabled:boolean) => usePublicList(enabled, '/api/popular', rankIds)

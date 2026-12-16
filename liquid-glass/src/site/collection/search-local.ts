import { useHydrated, useLocation, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { publicSearchPhrase } from './search-terms.ts'

export type SearchSection = 'components' | 'inspiration' | 'sites' | 'community'
type LocalState = { localSearch?: string }
declare module '@tanstack/react-router' {
  interface HistoryState extends LocalState {}
}

// The address, router state and requests never contain a typed query. A history
// entry holds an opaque key. Free text lives only in this bounded in-memory map.
// A tab reload can restore known public UI terms, even with the network offline.
const active = new Map<string, string>()
const cachePrefix = 'swan:search:active:'
const validKey = /^(components|inspiration|sites|community)-[a-z0-9]{8,30}$/
const locales = new Set(['zh', 'en', 'ko', 'ja', 'tr'])

// A route transition can briefly keep the old page mounted. Never adopt a
// foreign token unless the location really belongs to this search area and
// its query has not already been replaced by another area's list shape.
function ownsLocation(pathname: string, section: SearchSection) {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] === 'dashboard' || parts[0] === 'admin') return false
  if (parts.length && locales.has(parts[0])) parts.shift()
  return parts[0] === section
}

function acceptsHandoff(source: SearchSection, section: SearchSection, search: Record<string, unknown>) {
  // Only accept deliberate free-text hand-offs ("all submissions" from /sites to
  // /community, and cross-area "view all" links between /components and
  // /inspiration). Keep this narrow: a token belonging to a swapped route must
  // never be adopted while React is finishing navigation.
  if (section === 'community' && source === 'sites') {
    return ['item', 'tab', 'collection', 'challenge', 'feature', 'album', 'page', 'author', 'origin']
      .every(key => search[key] === undefined)
  }
  if (section === 'inspiration' && source === 'components') {
    return ['page', 'platform'].every(key => search[key] === undefined)
  }
  if (section === 'components' && source === 'inspiration') {
    return ['page', 'group', 'category', 'sort', 'preview', 'stack', 'effect', 'license']
      .every(key => search[key] === undefined)
  }
  return false
}

export function readLocalSearch(state: LocalState): string | undefined {
  const key = state.localSearch
  if (!key || !validKey.test(key)) return
  if (active.has(key)) return active.get(key)
  try {
    const saved = sessionStorage.getItem(cachePrefix + key.split('-')[0])
    if (!saved?.startsWith(key + '|')) return
    const value = saved.slice(key.length + 1)
    if (publicSearchPhrase(value)) return value
  } catch { /* Private or restricted storage. */ }
}

function save(key: string, query: string) {
  active.delete(key)
  if (query) active.set(key, query)
  if (active.size > 12) active.delete(active.keys().next().value!)
  try {
    const slot = cachePrefix + key.split('-')[0]
    if (publicSearchPhrase(query)) sessionStorage.setItem(slot, key + '|' + query)
    else sessionStorage.removeItem(slot)
  } catch { /* Browsing and Back still work in memory. */ }
}

function makeKey(section: SearchSection) {
  return section + '-' + Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36).padStart(7,'0')).join('')
}

// Cross-area links can carry the opaque token from the previous gallery.
// Copy the phrase into a fresh key for this area so the receiving hook always
// owns a same-area token and never reads or overwrites the sender's slot.
export function adoptLocalSearch(section: SearchSection, state?: LocalState) {
  const source = state?.localSearch
  if (!source || !validKey.test(source)) return
  const query = readLocalSearch({ localSearch: source })
  if (query === undefined) return
  const localSearch = makeKey(section)
  save(localSearch, query)
  return { localSearch, query }
}

export function useLocalSearch({ section, search }: { section: SearchSection; search: Record<string, unknown> }) {
  const hydrated = useHydrated()
  const navigate = useNavigate()
  const located = useLocation({ select: l => l.state.localSearch })
  const pathname = useLocation({ select: l => l.pathname })
  const navigating = useRouterState({ select: router => router.status === 'pending' || router.isLoading })
  // History state is opaque. Same-area tokens restore directly; a foreign
  // token arrives only when a link intentionally forwards its state and is
  // copied into a new token for this area.
  const own = located && validKey.test(located) && located.startsWith(section + '-') ? located : undefined
  const source = located && validKey.test(located) && !located.startsWith(section + '-')
    ? located.split('-')[0] as SearchSection : undefined
  const foreign = !navigating && source && acceptsHandoff(source, section, search) &&
    ownsLocation(pathname, section) ? readLocalSearch({ localSearch: located }) : undefined
  const legacy = hydrated && typeof search.q === 'string' ? search.q.slice(0, 160) : ''
  const original = hydrated ? legacy || readLocalSearch({ localSearch: own }) || foreign || '' : ''
  const [query, set] = useState(original)
  const token = useRef(own)
  useEffect(() => {
    if (!hydrated || navigating) return
    if (!navigating && !own && foreign !== undefined && !token.current?.startsWith(section + '-')) {
      const adopted = adoptLocalSearch(section, { localSearch: located })
      if (!adopted) return
      token.current = adopted.localSearch
      set(adopted.query)
      const next: Record<string,unknown> = {...search, page: undefined, q: undefined}
      void navigate({ to: '.', replace: true, resetScroll: false, search: next, state: { localSearch: adopted.localSearch } })
      return
    }
    // The first keystroke can land before hydration finishes. Keep that
    // in-memory token, then write it into history once the router is ready.
    if (!own && token.current?.startsWith(section + '-')) {
      const pending = token.current
      const saved = readLocalSearch({ localSearch: pending })
      if (saved) {
        set(saved)
        const next: Record<string,unknown> = {...search, page:undefined, q:undefined}
        void navigate({ to: '.', replace: true, resetScroll: false, search: next, state: { localSearch: pending } })
        return
      }
    }
    token.current = own
    set(original)
    // Old bookmarks continue to work. Remove q before the next refresh.
    if (legacy) {
      const localSearch = token.current = makeKey(section)
      save(localSearch, legacy)
      const next: Record<string,unknown> = {...search, q:undefined}
      void navigate({ to: '.', replace: true, resetScroll: false, search:next, state:{localSearch} })
    }
  }, [hydrated, navigating, own, foreign, located, legacy, section, navigate, search])

  function setQuery(raw: string) {
    const value = raw.slice(0, 160)
    set(value)
    if (!token.current?.startsWith(section + '-')) token.current = makeKey(section)
    const localSearch = token.current
    save(localSearch, value)
    // Replacing the route on every keystroke would interrupt IME composition.
    if (hydrated && !navigating && (own !== localSearch || search.page !== undefined || search.q !== undefined)) {
      const next: Record<string,unknown> = {...search, page:undefined, q:undefined}
      void navigate({ to: '.', replace:true, resetScroll:false, state:{localSearch}, search:next })
    }
  }

  return { query, setQuery, state: { localSearch: token.current } }
}

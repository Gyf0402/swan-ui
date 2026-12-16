import { createRoot } from 'react-dom/client'
import { SwanScroll } from '../src/site/controls/scroll'
import { SwanHints } from '../src/site/controls/hints'
import { createHashHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { routeTree } from '../src/routeTree.gen'
import { LOCALES, LOCALE_KEY, DEFAULT_LOCALE, localeFromParam, localizedPath } from '../src/site/i18n'

if (document.getElementById('swan-device-root')) {
  void import('../src/site/collection/device-entry')
} else {
  openSite()
}

function openSite() {
  // The older desktop bookmark ends in #library. Keep all document navigation in this file.
  if (!location.hash.startsWith('#/')) {
    let pref = DEFAULT_LOCALE
    try { pref = localeFromParam(localStorage.getItem(LOCALE_KEY) ?? '') ?? DEFAULT_LOCALE } catch {}
    history.replaceState(null, '', '#' + localizedPath('/', pref))
  }

  const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: 'intent', scrollRestoration: true })
  function syncDocument(path: string) {
    const prefix = path.split('/')[1]
    document.documentElement.lang = LOCALES.find(l => l === prefix) ?? DEFAULT_LOCALE
  }
  syncDocument(router.history.location.pathname)
  router.subscribe('onResolved', ({ toLocation }) => {
    syncDocument(toLocation.pathname)
    const meta = router.state.matches.flatMap(m => m.meta ?? [])
    document.title = meta.reverse().find(m => m && 'title' in m)?.title ?? '天鹅 UI'
  })

  // Convert real fragment links to the second hash used by the file history.
  document.addEventListener('click', (event) => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]')
    const path = anchor?.getAttribute('href')
    if (!path || event.defaultPrevented) return
    if (path.startsWith('#') && !path.startsWith('#/')) {
      event.preventDefault()
      const id = path.slice(1)
      void router.navigate({ to: '.', search: true, hash: id, resetScroll: false })
      document.getElementById(id)?.scrollIntoView()
    }
    const docs = (window as Window & { glassDocs?: Record<string, string> }).glassDocs
    if (docs && Object.hasOwn(docs, path)) {
      event.preventDefault()
      const url = URL.createObjectURL(new Blob([docs[path]], { type: 'text/plain;charset=utf-8' }))
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    }
  })
  // The standalone viewer doesn't mount TanStack Start's document shell.
  createRoot(document.getElementById('app')!).render(<><RouterProvider router={router} /><SwanScroll /><SwanHints /></>)
}

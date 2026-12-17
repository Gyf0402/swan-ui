import { createMemoryHistory } from '@tanstack/react-router'
import { DEFAULT_LOCALE, localeFromParam, localizedPath } from './i18n.ts'

// A withdrawn page can still match a bundled route. Hydrate the standalone
// 404 document at its prerendered path and keep the requested URL in the browser.
export function staticNotFoundHistory(doc: Document | undefined) {
  if (!doc?.querySelector('main[data-not-found]')) return
  const locale = localeFromParam(doc.documentElement.lang) ?? DEFAULT_LOCALE
  return createMemoryHistory({ initialEntries: [localizedPath('/404', locale)] })
}

import type { Locale } from '../../i18n'

// Only load URLs here. Even the smallest WebPs stay out of the JS bundle.
const assets = import.meta.glob<string>('./*.webp', {
  eager: true, import: 'default', query: '?url&no-inline',
})
const posters = new Map<string, string>()
for (const [path, url] of Object.entries(assets)) {
  // The capture tool groups identical frames, e.g. glass-button-clear.light.en-tr.webp.
  const [name, theme, locales] = path.slice(2).split('.')
  for (const locale of locales.split('-')) posters.set(`${name}.${theme}.${locale}`, url)
}

// Neither standalone mode nor the capture tool should run scripted interactions.
export function renderPosterSource() {
  return typeof window !== 'undefined' && (window.location.protocol === 'file:' ||
    ('__SWAN_CAPTURE_POSTERS__' in window && window.__SWAN_CAPTURE_POSTERS__ === true))
}

export function glassPoster(name: string, locale: Locale, dark: boolean): string | undefined {
  return posters.get(`${name}.${dark ? 'dark' : 'light'}.${locale}`)
}

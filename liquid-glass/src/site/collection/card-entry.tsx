import { createRoot } from 'react-dom/client'
import { useLayoutEffect, type ComponentType } from 'react'
import type { Locale } from '../i18n'
import { cardDemo } from './preview-playback'
import { startPreviewAutoplay } from './preview-autoplay'

// One lazy module per example, sharing the actual localized demo modules
// with the docs. No source text, community registry, account or router.
export const deviceEntry = import.meta.url
const examples = import.meta.glob<Record<Locale, ComponentType>>(
  ['/src/docs/demos/{glass-*-basic,glass-button-clear,glass-slide-to-confirm-mirror,switch,checkbox,range-slider}.tsx',
    '!/src/docs/demos/glass-carousel-basic.tsx'],
  { query: '?card-preview' },
)

function Playback({ host, demo, locale, Example }: {
  host: HTMLElement; demo: string; locale: Locale; Example: ComponentType
}) {
  useLayoutEffect(() => {
    const stop = startPreviewAutoplay(demo, host, locale)
    const ready = requestAnimationFrame(() => {
      window.frameElement?.dispatchEvent(new Event('swan-ready'))
    })
    return () => {
      cancelAnimationFrame(ready)
      stop?.()
    }
  }, [demo, host, locale])
  return <div className="sw-sample"><Example /></div>
}

async function mount(host: HTMLElement) {
  const { kind, demo = '' } = host.dataset
  const locale = document.documentElement.lang as Locale
  if (kind !== 'glass' || !cardDemo(demo)) return
  const load = examples['/src/docs/demos/' + demo + '.tsx']
  const module = await load?.()
  const Example = module?.[locale]
  if (Example && window.frameElement) createRoot(host).render(<Playback {...{ host, demo, locale, Example }} />)
}

if (typeof window !== 'undefined' && window.frameElement?.hasAttribute('data-swan-card')) {
  const host = document.getElementById('swan-device-root')
  if (host) void mount(host).catch(() => window.frameElement?.dispatchEvent(new Event('swan-error')))
}

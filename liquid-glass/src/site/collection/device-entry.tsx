import { createRoot } from 'react-dom/client'
import { useLayoutEffect } from 'react'
import { DEMOS } from '@/docs/demos'
import type { Locale } from '../i18n'
import { CommunityPreview } from './community-preview'
import { SwanHints } from '../controls/hints'
import { SwanScroll } from '../controls/scroll'
import { SwanValidation } from '../controls/validation'

// Vite creates a separate entry for this dynamic import. Running it in the
// inner window gives glass snapshots, portals, sweeps and media queries the
// same document as the component, without booting another router or account.
export const deviceEntry = import.meta.url

function Scene({ host }: {host: HTMLElement}) {
  const locale = document.documentElement.lang as Locale
  const { demo = '', kind } = host.dataset
  const Example = kind === 'glass' ? DEMOS[demo].components[locale] : null
  useLayoutEffect(() => {
    const ready = requestAnimationFrame(() => {
      window.frameElement?.dispatchEvent(new Event('swan-ready'))
    })
    return () => cancelAnimationFrame(ready)
  }, [])
  return <>
    <div className="sw-display" data-kind={kind}>
      {Example ? <Example /> : <CommunityPreview slug={demo} locale={locale} />}
    </div>
    <SwanScroll />
    <SwanHints />
    <SwanValidation locale={locale} />
  </>
}

if (typeof document !== 'undefined' && window.frameElement?.hasAttribute('data-swan-device')) {
  const host = document.getElementById('swan-device-root')
  if (host) createRoot(host).render(<Scene host={host} />)
}

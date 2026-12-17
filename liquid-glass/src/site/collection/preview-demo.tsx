import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Locale } from '../i18n'
import { useTheme } from '../theme'
import { glassPoster } from './glass-posters'
import { PreviewPlayback } from './preview-playback'
import { startPreviewAutoplay } from './preview-autoplay'

type Props = { name: string; locale: Locale }

// Most pages contain no glass demos. Resolve the registry once, only when
// the first real preview comes into view, not when the gallery is opened.
const Surface = lazy(async () => {
  const { DEMOS } = await import('@/docs/demos')
  return {
    default: ({ name, locale }: Props) => {
      const Demo = DEMOS[name]?.components[locale]
      return Demo ? <Demo /> : null
    },
  }
})

export function PreviewDemo(props: Props) {
  const [theme] = useTheme()
  const [failed, setFailed] = useState<string>()
  const [live, setLive] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const sample = useRef<HTMLDivElement>(null)
  const poster = glassPoster(props.name, props.locale, theme === 'dark')
  const hasPoster = !!poster && failed !== poster
  const active = hasPoster ? live : true

  useEffect(() => {
    if (!hasPoster || !host.current) return
    const card = host.current.closest('article')
    if (!card) return
    let timer = 0
    const leave = (event?: Event) => {
      window.clearTimeout(timer)
      const next = (event as FocusEvent | undefined)?.relatedTarget
      if (next instanceof Node && card.contains(next)) return
      setLive(false)
    }
    const enter = (event: Event) => {
      if ((event as PointerEvent).pointerType === 'touch') return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setLive(true), 320)
    }
    card.addEventListener('pointerenter', enter)
    card.addEventListener('pointerleave', leave)
    card.addEventListener('focusin', enter)
    card.addEventListener('focusout', leave)
    return () => {
      card.removeEventListener('pointerenter', enter)
      card.removeEventListener('pointerleave', leave)
      card.removeEventListener('focusin', enter)
      card.removeEventListener('focusout', leave)
      window.clearTimeout(timer)
    }
  }, [hasPoster])
  useEffect(() => {
    if (!active || !sample.current || props.name === 'glass-slide-to-confirm-mirror') return
    return startPreviewAutoplay(props.name, sample.current)
  }, [active, props.name, props.locale])

  if (hasPoster) {
    return (
      <div ref={host} className="sw-card-preview">
        <img data-glass-poster="" className="absolute inset-0 size-full object-cover"
          width={1008} height={630} decoding="async" alt="" draggable={false}
          src={poster} onError={() => setFailed(poster)} />
        {live && (
          <Suspense fallback={null}>
            <PreviewPlayback.Provider value>
              <div ref={sample} className="sw-sample sw-preview-live"><Surface {...props} /></div>
            </PreviewPlayback.Provider>
          </Suspense>
        )}
      </div>
    )
  }
  return (
    <PreviewPlayback.Provider value>
      <div ref={sample} className="sw-sample"><Suspense fallback={null}><Surface {...props} /></Suspense></div>
    </PreviewPlayback.Provider>
  )
}

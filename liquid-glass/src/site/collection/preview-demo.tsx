import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Locale } from '../i18n'
import { useTheme } from '../theme'
import { glassPoster, renderPosterSource } from './glass-posters'
import { bindCard, cardDemo } from './preview-playback'
import { ExampleFrame, type FramePhase } from './device-preview'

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

// The first frame stays visible while a *single* local demo boots. Keep
// this boundary mounted only for the duration of the viewer's intent.
function CardFrame({ name, locale, title }: Props & { title: string }) {
  const [phase, report] = useState<FramePhase>('loading')
  return phase !== 'error' && <div className="sw-playing" data-phase={phase}>
    <ExampleFrame card demo={name} kind="glass" {...{ locale, title, report }} />
  </div>
}

export function PreviewDemo({ name, locale, title }: Props & { title: string }) {
  const [theme] = useTheme()
  const [failed, setFailed] = useState<string>()
  const [live, setLive] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const poster = glassPoster(name, locale, theme === 'dark')
  const offline = renderPosterSource()
  const eligible = !offline && cardDemo(name)

  useEffect(() => {
    const card = host.current?.closest<HTMLElement>('article.sw-card')
    if (!eligible || !card) return
    return bindCard(card, setLive)
  }, [eligible, name])

  // Poster capture and standalone file builds render the unmodified demo.
  if (offline) return <div className="sw-sample">
    <Suspense fallback={null}><Surface {...{ name, locale }} /></Suspense>
  </div>

  return <div ref={host} className="sw-card-preview">
    {!poster || failed === poster ? <span className="sw-poster-fallback">{title}</span> :
      <img data-glass-poster="" className="absolute inset-0 size-full object-cover"
        width={1008} height={630} decoding="async" alt="" draggable={false}
        src={poster} onError={() => setFailed(poster)} />}
    {eligible && live && <CardFrame key={name + locale} {...{ name, locale, title }} />}
  </div>
}

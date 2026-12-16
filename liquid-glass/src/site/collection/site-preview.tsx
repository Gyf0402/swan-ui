import { useEffect, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { useViewport } from './preview-stage'
import type { Site } from './site-catalog'
import type { Locale } from '../i18n'
import { labels } from './labels'
import { siteWords } from './site-words'
import { siteCovers } from './site-cover'

type Props = { item: Site; locale: Locale; fit?: boolean; tile?: boolean }

export function SitePreview(props: Props) {
  const { id, image, localImage, backup, html } = props.item
  return <Preview key={[id, image, localImage, backup, html].join('|')} {...props} />
}

function Preview({ item, locale, fit = true, tile = false }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [visible, setVisible] = useState(!tile)
  const [hover, setHover] = useState(false)
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState(false)
  const [index, setIndex] = useState(0)
  const [revision, retry] = useState(0)
  const cover = siteCovers(item)[index]
  const concept = !item.html && !cover
  // When every supplied cover fails, fall back to the same isolated renderer
  // used for an entry without a cover. A reconstruction is always labelled.
  const active = visible && !problem && (item.html ? !tile || !cover || hover : concept)
  useViewport(frame, fit, 'site', active && !tile)
  useEffect(() => {
    if (!host.current || !tile) return
    const card = host.current.closest('article')
    let timer = 0
    const enter = (event: Event) => {
      if ((event as PointerEvent).pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setHover(true), 320)
    }
    const leave = () => {
      window.clearTimeout(timer)
      setHover(false)
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting)
      if (!entry.isIntersecting) leave()
    }, { rootMargin: '80px 0px' })
    if (observer) observer.observe(host.current)
    else setVisible(true)
    card?.addEventListener('pointerenter', enter)
    card?.addEventListener('pointerleave', leave)
    card?.addEventListener('focusin', enter)
    card?.addEventListener('focusout', leave)
    return () => {
      observer?.disconnect()
      card?.removeEventListener('pointerenter', enter)
      card?.removeEventListener('pointerleave', leave)
      card?.removeEventListener('focusin', enter)
      card?.removeEventListener('focusout', leave)
      window.clearTimeout(timer)
    }
  }, [tile])
  useEffect(() => {
    if (!active) { setReady(false); return }
    const timeout = window.setTimeout(() => setProblem(true), 22000)
    function receive(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== 'null') return
      if (event.data !== 'swan:ready') return
      window.clearTimeout(timeout)
      setReady(true)
    }
    window.addEventListener('message', receive)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', receive)
    }
  }, [active, revision])
  const showImage = !!cover && (tile || !item.html || problem)
  // Offscreen tiles never load video. Pause a playing thumbnail on blur or
  // leave, and let the visitor control playback in the full-size preview.
  useEffect(() => {
    const el = video.current
    if (!el) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    function sync() {
      if (!el) return
      if (motion.matches || document.hidden || (tile && (!hover || item.html && ready))) el.pause()
      else void el.play().catch(() => {})
    }
    sync()
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      el.pause()
    }
  }, [tile, visible, hover, ready, item.html, showImage, cover?.url])
  const t = siteWords(locale)
  return (
    <div className="ms-viewport" ref={host} data-tile={tile || undefined} data-ready={ready || undefined}>
      {showImage && (cover.video
        ? visible && <video ref={video} aria-label={tile ? undefined : item.title} aria-hidden={tile || undefined} muted loop playsInline
            controls={!tile} preload="metadata" src={cover.url + '#t=0.08'} key={cover.url}
            onError={() => setIndex(index + 1)} />
        : <img alt={tile ? '' : item.title} loading={tile ? 'lazy' : 'eager'} decoding="async"
            referrerPolicy="no-referrer" src={cover.url} key={cover.url}
            onError={() => setIndex(index + 1)} />)}
      {active && <iframe sandbox="allow-scripts" referrerPolicy="no-referrer" ref={frame} key={revision}
        title={item.title} tabIndex={tile ? -1 : 0} className="ms-frame"
        src={'/api/sites/' + item.id + (item.html ? '/html' : '/concept') + (tile ? '?tile' : '')} />}
      {concept && ready && (tile || item.image) && <span className="ms-concept">{t.concept}</span>}
      {problem && (!tile || !showImage) ? (
        <div className="ms-status" data-over-cover={showImage || undefined} role="status">
          {t.previewFailed}
          {!tile && <GlassButton size="sm" onClick={() => {
            setProblem(false)
            setIndex(0)
            retry(n => n + 1)
          }}>{labels(locale).retry}</GlassButton>}
        </div>
      ) : !showImage && !ready && <div className="ms-status" aria-label={t.loading} aria-busy="true"><i /></div>}
    </div>
  )
}

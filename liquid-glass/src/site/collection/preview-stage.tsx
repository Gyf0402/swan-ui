import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { UI } from '../ui'
import './preview-stage.css'

const controls = {
  zh: ['适应窗口', '原始大小', '全屏预览', '退出全屏'],
  en: ['Fit to window', 'Actual size', 'Full screen', 'Exit full screen'],
  ja: ['全体を表示', '原寸大', '全画面で表示', '全画面を終了'],
  ko: ['화면에 맞추기', '실제 크기', '전체 화면', '전체 화면 종료'],
  tr: ['Pencereye sığdır', 'Gerçek boyut', 'Tam ekran', 'Tam ekrandan çık'],
}
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

type StageProps = {
  locale: Locale
  preview: boolean
  tabs: ReactNode
  children: (fit: boolean) => ReactNode
  resize?: boolean
}
export function PreviewStage({locale, preview, tabs, children, resize = true}: StageProps) {
  const [fit, setFit] = useState(true)
  const [full, setFull] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [fitText, originalText, expand, close] = controls[locale]
  // Measure before the first client paint. Waiting for a regular effect exposed
  // the CSS fallback height for a frame and pushed the description and related
  // content below the stage after hydration.
  useClientLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const page = el.closest('.sw-content')
    const tools = el.querySelector('.sw-tools')
    function update() {
      if (!el || !tools || full) return
      const top = tools.getBoundingClientRect().bottom + window.scrollY
      const available = Math.max(225, window.innerHeight - top - 18)
      el.style.setProperty('--frame-room', Math.min(940, available) + 'px')
    }
    update()
    const observer = new ResizeObserver(update)
    if (tools) observer.observe(tools)
    if (page) observer.observe(page)
    window.addEventListener('resize',update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize',update)
    }
  }, [full, preview])
  useEffect(() => {
    const exit = () => setFull(document.fullscreenElement === root.current)
    const escape = (e: KeyboardEvent) => {if (e.key === 'Escape') setFull(false)}
    document.addEventListener('fullscreenchange',exit)
    window.addEventListener('keydown',escape)
    return () => {
      document.removeEventListener('fullscreenchange',exit)
      window.removeEventListener('keydown',escape)
    }
  }, [])
  function toggle() {
    if (full) {
      setFull(false)
      if (document.fullscreenElement === root.current) void document.exitFullscreen().catch(() => {})
    } else {
      setFull(true)
      void root.current?.requestFullscreen?.().catch(() => {})
    }
  }
  const screen = {
    'aria-label': full ? close : expand,
    'data-swan-hint': full ? close : expand,
    onClick: toggle,
  }
  const screenIcon = <svg viewBox="0 0 20 20" aria-hidden>
    <path d={full ? 'M7.5 3v4.5H3M12.5 3v4.5H17M3 12.5h4.5V17M17 12.5h-4.5V17' : 'M3 8V3h5M12 3h5v5M3 12v5h5m4 0h5v-5'} />
  </svg>
  return <div ref={root} className="sw-stage sw-fit" data-swan-popup-root="" data-full={full || undefined}>
    <div className="sw-tools">
      {tabs}
      {preview && resize ? <GlassButtonGroup size="sm" tempo="quick" className="sw-resize bg-surface text-foreground" aria-label={UI[locale].code.preview}>
        <GlassButtonGroupItem data-swan-hint={fitText} aria-label={fitText} aria-pressed={fit} onClick={()=>setFit(true)}>
          <svg viewBox="0 0 20 20" aria-hidden><path d="M7 3H3v4M13 3h4v4M3 13v4h4m6 0h4v-4"/><rect x="6" y="7" width="8" height="6" rx="1" /></svg>
        </GlassButtonGroupItem>
        <GlassButtonGroupItem data-swan-hint={originalText} aria-label={originalText} aria-pressed={!fit} onClick={()=>setFit(false)}>1:1</GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem {...screen}>{screenIcon}</GlassButtonGroupItem>
      </GlassButtonGroup> : (preview || full) && <GlassButton size="sm" className="sw-resize" {...screen}>{screenIcon}</GlassButton>}
    </div>
    {children(fit)}
  </div>
}

// Single scenes need a bounded aspect ratio. Long pages use the full width
// and scroll inside the frame, with real breakpoints for phones and tablets.
export function useViewport(frame: RefObject<HTMLIFrameElement | null>, fit: boolean, type: 'site' | 'component', active: boolean) {
  useEffect(() => {
    const el=frame.current
    const host=el?.parentElement
    if (!el || !host || !active) return
    const notify = () => el.contentWindow?.postMessage(fit ? 'swan:fit' : 'swan:natural','*')
    const update = () => {
      const w=host.clientWidth, h=host.clientHeight
      if (!w || !h) return
      const narrow = w < 610
      const flow = type === 'site' && el.dataset.flow === 'true'
      const minWidth = flow ? (narrow ? 390 : w < 1024 ? 768 : 1280)
        : type === 'site' ? (narrow ? 390 : 1280) : (narrow ? 375 : 800)
      const minHeight = type === 'site' ? (narrow ? 735 : 780) : (narrow ? 520 : 480)
      const scale = fit ? Math.min(1, w/minWidth, flow ? 1 : h/minHeight) : 1
      const canvasWidth = Math.floor(fit && type === 'site' && !flow ? Math.min(w/scale, (h/scale)*1.78) : w/scale)
      el.style.width = canvasWidth+'px'
      el.style.left = Math.max(0,(w-canvasWidth*scale)/2)+'px'
      el.style.height = Math.floor(h/scale)+'px'
      el.style.transform = 'scale('+scale+')'
      notify()
    }
    const onLayout = (event: MessageEvent) => {
      if (event.source !== el.contentWindow || event.origin !== 'null' || event.data !== 'swan:flow') return
      if (el.dataset.flow === 'true') return
      el.dataset.flow = 'true'
      update()
    }
    if (type === 'site') window.addEventListener('message', onLayout)
    update()
    const observer=new ResizeObserver(update)
    observer.observe(host)
    el.addEventListener('load',notify)
    return () => {
      window.removeEventListener('message', onLayout)
      el.removeEventListener('load',notify)
      observer.disconnect()
    }
  },[frame,fit,type,active])
}

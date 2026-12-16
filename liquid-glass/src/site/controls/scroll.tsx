import { useEffect, useRef } from 'react'

// Leave the document as the scrolling element. Wheel, keys, touch, find in page,
// history restoration and scroll-linked animations all keep their usual owner.
export function SwanScroll() {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const track = rail.current
    const thumb = track?.firstElementChild as HTMLElement | null
    const root = document.documentElement
    const page = document.scrollingElement
    if (!track || !thumb || !page) return

    let frame = 0
    let timer = 0
    let max = 0
    let travel = 0
    let grip: number | undefined
    let pointer: number | undefined
    const show = () => {
      if (!track.hasAttribute('data-moving')) track.dataset.moving = ''
      window.clearTimeout(timer)
      timer = window.setTimeout(() => delete track.dataset.moving, 920)
    }
    const measure = () => {
      frame = 0
      const height = root.clientHeight
      max = Math.max(0, page.scrollHeight - height)
      const length = track.clientHeight
      const size = Math.min(length, Math.max(36, Math.round(length * height / (height + max))))
      travel = length - size
      const ratio = max ? Math.max(0, Math.min(1, page.scrollTop / max)) : 0
      track.toggleAttribute('data-empty', !max || !travel)
      if (thumb.style.height !== size + 'px') thumb.style.height = size + 'px'
      thumb.style.transform = 'translate3d(0,' + (ratio * travel).toFixed(2) + 'px,0)'
      if(pointer!==undefined)thumb.dataset.position=Math.round(ratio*100)+'%'
    }
    const refresh = () => { if (!frame) frame = requestAnimationFrame(measure) }
    const scroll = () => { refresh(); show() }
    const move = (e: PointerEvent) => {
      if (pointer !== e.pointerId || grip === undefined || !travel) return
      const y = e.clientY - track.getBoundingClientRect().top - grip
      window.scrollTo({ top: max * Math.max(0, Math.min(1, y / travel)), behavior: 'instant' })
    }
    const start = (e: PointerEvent) => {
      if (e.button !== 0 || pointer !== undefined || e.pointerType === 'touch') return
      cancelAnimationFrame(frame)
      measure()
      if (!travel || !max) return
      e.preventDefault()
      const box = thumb.getBoundingClientRect()
      pointer = e.pointerId
      thumb.dataset.position = Math.round(page.scrollTop / max * 100) + '%'
      grip = e.clientY >= box.top && e.clientY <= box.bottom ? e.clientY - box.top : box.height / 2
      track.setPointerCapture(e.pointerId)
      root.dataset.swanDragging = ''
      show()
      move(e)
    }
    const finish = () => {
      pointer = grip = undefined
      delete root.dataset.swanDragging
      delete thumb.dataset.position
    }

    root.dataset.swanScroll = ''
    const observer = new ResizeObserver(refresh)
    observer.observe(document.body)
    observer.observe(root)
    observer.observe(track)
    window.addEventListener('resize', refresh)
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('blur', finish)
    window.addEventListener('pageshow', refresh)
    track.addEventListener('pointerdown', start)
    track.addEventListener('pointermove', move)
    track.addEventListener('lostpointercapture', finish)
    measure()
    return () => {
      finish()
      delete root.dataset.swanScroll
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      window.removeEventListener('resize', refresh)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('blur', finish)
      window.removeEventListener('pageshow', refresh)
      track.removeEventListener('pointerdown', start)
      track.removeEventListener('pointermove', move)
      track.removeEventListener('lostpointercapture', finish)
    }
  }, [])
  return <div className="swan-rail" aria-hidden="true" data-glass-skip="" ref={rail}><span /></div>
}

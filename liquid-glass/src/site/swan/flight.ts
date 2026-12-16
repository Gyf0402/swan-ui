import { crystal } from './crystal'
import { material } from './material'
import { bounds, edge, feathers, hull, water, type SwanRenderer } from './model'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Low-power fallback for devices without WebGL2. Use the same joints, outlines
// and waterline with no shader or extra texture downloads.
function vector(canvas: HTMLCanvasElement, image: HTMLImageElement): SwanRenderer | null {
  const pen = canvas.getContext('2d')
  if (!pen) return null
  const bird = new Path2D(hull)
  const pool = new Path2D(water)
  let night = document.documentElement.dataset.theme === 'dark'
  let ink = material(image,night)
  const plumes = feathers.map(({rails}) => {
    const shape = new Path2D()
    for (let i = 0; i <= 64; i++) {
      const [x,y] = edge(rails, 1 - Math.abs(i / 32 - 1), i <= 32 ? 1 : 2)
      shape.lineTo(x,y)
    }
    shape.closePath()
    return shape
  })
  return {
    draw({time,progress,hover,pulse,rise,open}) {
      if (night !== (document.documentElement.dataset.theme === 'dark')) {
        night = !night
        ink = material(image,night)
      }
      const scale = canvas.width / bounds.w
      pen.setTransform(scale,0,0,scale,-bounds.x*scale,-bounds.y*scale)
      pen.clearRect(bounds.x,bounds.y,bounds.w,bounds.h)
      function paint(shape: Path2D, pitch = 0) {
        if (!pen) return
        pen.save()
        pen.translate(515,735)
        pen.rotate(-pitch)
        pen.translate(-515,-735)
        pen.clip(shape)
        pen.drawImage(ink,0,0,1536,1024)
        if (hover || progress) {
          const x = 300 + progress * 1000
          const streak = pen.createLinearGradient(x-175,0,x+175,0)
          streak.addColorStop(0,'transparent')
          streak.addColorStop(.46,'#1270ef')
          streak.addColorStop(.57,'white')
          streak.addColorStop(1,'transparent')
          pen.globalAlpha = .41 * (hover + progress)
          pen.globalCompositeOperation = 'source-atop'
          pen.fillStyle = streak
          pen.fillRect(0,0,1536,1024)
        }
        pen.restore()
      }
      paint(pool)
      const delay = Math.min(pulse,(time % 4.8))
      if (delay < 1.45) {
        pen.beginPath()
        const radius = 165 + delay*685
        pen.ellipse(718,920,radius,radius*.112,0,0,Math.PI*2)
        pen.strokeStyle = 'rgba(38,131,255,' + (.48*(1-delay/1.45)) + ')'
        pen.lineWidth = 6
        pen.stroke()
      }
      pen.translate(0,-rise)
      paint(bird)
      feathers.forEach(({lift,lag},i) => paint(plumes[i],lift*smooth((open-lag)/(1-lag))))
    },
    dispose() {},
  }
}

// Watch the actual accessible value of the upstream control. It includes the
// keyboard/hold gestures and the position of the spring while it returns.
export function attachFlight(host: HTMLDivElement, slider: HTMLElement) {
  const image = host.querySelector('img')!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const listeners = new AbortController()
  const { signal } = listeners
  let visible = false
  let canvas: HTMLCanvasElement | undefined
  let renderer: SwanRenderer | null = null
  let active = false
  let near = false
  let returning = false
  let launch = 0
  let lastPulse = -10000
  let last = 0
  let light = 0
  let push = 0
  let shown = 0
  let frame = 0
  let idle = 0

  function stop() {
    cancelAnimationFrame(frame)
    window.clearTimeout(idle)
    frame = idle = 0
  }
  function dispose() {
    stop()
    renderer?.dispose()
    renderer = null
    canvas?.remove()
    canvas = undefined
    delete host.dataset.ready
  }
  function wake() {
    if (frame || !renderer || !visible || document.hidden || reduced.matches) return
    window.clearTimeout(idle)
    frame = requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = 0
    if (!renderer || !visible || document.hidden || reduced.matches) return
    const dt = Math.min(.1, Math.max(0,(now - last) / 1000))
    last = now
    const raw = clamp((Number(slider.getAttribute('aria-valuenow')) || 0) / 100)
    const flight = launch ? clamp((now - launch) / 720) : 0
    const progress = launch ? 1 : raw
    if (returning && !progress) returning = false
    const phase = launch ? 'flight' : returning ? 'return' : progress ? 'drag' :
      active ? 'press' : near ? 'hover' : 'idle'
    const lightGoal = Number(near || active || progress > 0)
    const pushGoal = Number(active && !launch)
    light += (lightGoal - light) * (1 - Math.exp(-dt * 12))
    push += (pushGoal - push) * (1 - Math.exp(-dt * 20))
    shown += (progress - shown) * (1 - Math.exp(-dt * 26))
    const time = now / 1000
    const pulse = Math.max(0,(now - lastPulse) / 1000)
    // A small compression precedes the upstroke. The wing tips lead the body.
    const lift = smooth((flight - .12) / .82)
    const rise = Math.sin(1.5*time)*7 - push * 20 + 33*shown + 116*lift
    const open = clamp(.04*light + .90*shown + .25*Math.sin(flight*Math.PI))
    renderer.draw({time,progress:shown,hover:light,press:push,flight,pulse,rise,open})
    if (host.dataset.phase !== phase) host.dataset.phase = phase
    const value = progress.toFixed(2)
    if (host.dataset.progress !== value) host.dataset.progress = value
    if (!host.dataset.ready) host.dataset.ready = 'true'
    if (launch && flight === 1) return
    if (launch || pulse < 1.35 || Math.abs(progress-shown) > .001 ||
        Math.abs(light-lightGoal) > .003 || Math.abs(push-pushGoal) > .003) wake()
    else idle = window.setTimeout(wake, 60)
  }
  function resize() {
    if (!canvas) return
    const width = Math.round(host.clientWidth * bounds.w/1536 * Math.min(2,Math.max(1.5,devicePixelRatio)))
    if (canvas.width !== width) {
      canvas.width = width
      canvas.height = Math.round(width * bounds.h/bounds.w)
    }
    wake()
  }
  function start(fallback = false) {
    if (reduced.matches || !visible || signal.aborted || !image.naturalWidth || renderer) return
    const target = document.createElement('canvas')
    target.className = 'swan-flight'
    try {
      if (!fallback) renderer = crystal(target,image)
      if (renderer) {
        target.addEventListener('webglcontextlost', () => {
          if (canvas !== target) return
          dispose()
          start(true)
        }, { once:true })
        host.dataset.renderer = 'webgl'
        canvas = target
      } else {
        canvas = document.createElement('canvas')
        canvas.className = target.className
        renderer = vector(canvas,image)
        host.dataset.renderer = 'canvas'
      }
      if (!renderer) return
      host.appendChild(canvas)
      resize()
      wake()
    } catch {
      dispose()
      if (!fallback) start(true)
    }
  }
  const observe = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) { start(); wake() }
    else stop()
  })
  observe.observe(host)
  const size = new ResizeObserver(resize)
  size.observe(host)
  const progress = new MutationObserver(wake)
  progress.observe(slider,{attributes:true,attributeFilter:['aria-valuenow']})
  const theme = new MutationObserver(wake)
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
  image.addEventListener('load', () => start(),{signal})
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : wake(),{signal})
  reduced.addEventListener('change', () => reduced.matches ? dispose() : start(),{signal})

  function press() {
    if (active || launch) return
    active = true
    returning = false
    lastPulse = performance.now()
    wake()
  }
  function release() {
    if (!active) return
    active = false
    returning = !launch
    wake()
  }
  slider.addEventListener('pointerenter',e => { near = e.pointerType !== 'touch'; wake() }, {signal})
  slider.addEventListener('pointerleave',() => { near = false; wake() }, {signal})
  slider.addEventListener('pointerdown',e => {
    if (e.button === 0 && (slider.hasPointerCapture(e.pointerId) || slider.style.cursor === 'grabbing')) press()
  }, {signal})
  for (const event of ['pointerup','pointercancel','lostpointercapture','blur']) {
    slider.addEventListener(event,release,{signal})
  }
  slider.addEventListener('keydown',e => {
    if (['Enter',' '].includes(e.key)) press()
  }, {signal})
  slider.addEventListener('keyup',e => {
    if (['Enter',' '].includes(e.key)) release()
  }, {signal})
  return {
    fly() {
      if (!renderer || reduced.matches || !visible) return
      launch = lastPulse = performance.now()
      host.dataset.phase = 'flight'
      wake()
      const rect = host.getBoundingClientRect()
      return {x:rect.left+rect.width*718/1536, y:rect.top+rect.height*919/1024}
    },
    cancel() { launch = 0; active = false; returning = true; wake() },
    close() {
      listeners.abort()
      size.disconnect()
      observe.disconnect()
      progress.disconnect()
      theme.disconnect()
      dispose()
    },
  }
}

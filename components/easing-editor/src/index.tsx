import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { clamp, limit, normalize, presets, sample, type Curve } from './curve'
import './style.css'

export type { Curve } from './curve'

export interface EasingEditorProps {
  value: Curve
  onChange: (next: Curve) => void
  disabled?: boolean
  label?: string
  /** Optional elapsed fraction to mark on the graph. */
  time?: number
  /** Optional content below the coordinates, such as the demo's playback controls. */
  children?: ReactNode
}

type Point = 0 | 1
type Drag = {
  id: number
  point: Point
  curves?: { start: Curve; last: Curve }
  x: number
  y: number
  width: number
  height: number
}

const digits = (n: number) => n.toFixed(2)
const percent = (n: number) => Number((n * 100).toFixed(1)) + '%'
const y = (n: number) => (1.5 - n) * 100
const path = ([a, b, c, d]: Curve) => `M0 150 C${100*a} ${y(b)} ${100*c} ${y(d)} 100 50`
const css = (v: Curve) => 'cubic-bezier(' + v.join(', ') + ')'
const same = (a: Curve, b: Curve) => a.every((n, i) => n === b[i])
const points = [0, 1] as const
const axes = ['X', 'Y'] as const

function Field({ index, value, disabled, set }: {
  index: number
  value: number
  disabled: boolean
  set: (next: number) => void
}) {
  const [draft, edit] = useState<string>()
  const [notice, warn] = useState<{ text: string; at: number }>()
  const note = useId()
  const axis = index % 2
  const low = axis ? -0.5 : 0, high = axis ? 1.5 : 1
  useEffect(() => {
    edit(undefined)
    warn(previous => !disabled && previous?.at === value ? previous : undefined)
  }, [value, disabled])

  function commit() {
    if (disabled || draft === undefined) return
    const n = Number(draft)
    edit(undefined)
    if (!draft.trim() || !Number.isFinite(n)) {
      warn({ text: '已恢复原值', at: value })
      return
    }
    const next = limit(index, n)
    set(next)
    warn(n < low || n > high ? { text: '已取边界值', at: next } : undefined)
  }

  return <label className="swe-field">
    <span>{axes[axis]}</span>
    <input type="number" min={low} max={high} step="0.01"
      aria-label={`控制点 ${Math.floor(index / 2) + 1} 的 ${axes[axis]} 坐标`}
      aria-describedby={note} value={draft ?? digits(value)} disabled={disabled}
      onFocus={e => e.currentTarget.select()} onBlur={commit}
      onChange={e => { edit(e.target.value); warn(undefined) }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
        if (e.key === 'Escape' && draft !== undefined) {
          e.preventDefault()
          e.stopPropagation()
          edit(undefined)
          warn(undefined)
        }
      }}/>
    <span id={note} className="swe-sr">{low} 到 {high}，回车确认，Esc 取消</span>
    <span className="swe-notice" role="status">{!disabled && notice?.at === value ? notice.text : ''}</span>
  </label>
}

function Output({ text, disabled }: { text: string; disabled: boolean }) {
  const [status, set] = useState<'idle' | 'ok' | 'manual'>('idle')
  const code = useRef<HTMLElement>(null)
  useLayoutEffect(() => { set('idle') }, [text, disabled])

  function copy() {
    const el = code.current
    if (disabled || !el) return
    // Select the visible value on this click. Keep it selected for manual
    // copying if the browser won't copy the selection inside the preview.
    const range = document.createRange()
    range.selectNodeContents(el)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    try {
      if (selection?.toString() === text && document.execCommand?.('copy')) {
        selection.removeAllRanges()
        set('ok')
        return
      }
    } catch { /* The selection still works without clipboard permission. */ }
    el.focus()
    selection?.removeAllRanges()
    selection?.addRange(range)
    set('manual')
  }

  return <div className="swe-output">
    <code ref={code} tabIndex={0}><span>cubic-bezier</span>{text.slice(12)}</code>
    <button type="button" onClick={copy} disabled={disabled}>
      <svg aria-hidden="true" viewBox="0 0 20 20">
        {status === 'ok' ? <path d="m4 10 4 4 8-9"/> : <>
          <rect x="7" y="7" width="10" height="10" rx="2"/>
          <path d="M4 12H3.8A1.8 1.8 0 0 1 2 10.2V4a2 2 0 0 1 2-2h6.2A1.8 1.8 0 0 1 12 3.8V4"/>
        </>}
      </svg>
      {status === 'ok' ? '已复制' : '复制 CSS'}
    </button>
    <span role="status" className={status === 'manual' ? 'swe-manual' : 'swe-sr'}>
      {status === 'manual' ? '浏览器限制了复制，请手动复制选中的代码。' : status === 'ok' ? 'CSS 已复制' : ''}
    </span>
  </div>
}

export function EasingEditor({ value, onChange, label = '缓动曲线', disabled = false, time, children }: EasingEditorProps) {
  const v = normalize(value)
  const [active, choose] = useState<Point>(0)
  const [grabbing, grab] = useState(false)
  const drag = useRef<Drag | null>(null)
  const plot = useRef<HTMLDivElement>(null)
  const controls = useRef<Array<HTMLButtonElement | null>>([])
  const hint = useId()
  const title = useId()
  const fraction = time !== undefined && Number.isFinite(time) ? clamp(time) : undefined

  const progress = fraction === undefined ? undefined : sample(v, fraction)

  function change(next: Curve) {
    if (!disabled && !same(v, next)) onChange(next)
  }

  function setValue(index: number, n: number) {
    const next: [number, number, number, number] = [...v]
    next[index] = limit(index, n)
    change(next)
  }

  function finish(restore: boolean) {
    const current = drag.current
    if (!current) return
    drag.current = null
    grab(false)
    if (plot.current?.hasPointerCapture(current.id)) plot.current.releasePointerCapture(current.id)
    const { curves } = current
    if (restore && !disabled && curves && !same(curves.start, curves.last)) onChange(curves.start)
  }
  useLayoutEffect(() => { if (disabled) finish(false) }, [disabled])

  function key(event: KeyboardEvent<HTMLButtonElement>, point: Point) {
    const { key } = event
    if (event.altKey || event.metaKey || event.ctrlKey || disabled) return
    if (key === 'Escape' && drag.current) {
      event.preventDefault()
      event.stopPropagation()
      finish(true)
      return
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key) || drag.current) return
    event.preventDefault()
    const index = point * 2 + Number(key === 'ArrowUp' || key === 'ArrowDown')
    const sign = key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1
    setValue(index, v[index] + sign * (event.shiftKey ? 0.1 : 0.01))
  }

  // One capture surface resolves close targets by distance. The selected
  // point wins a tie, including when the two sets of coordinates coincide.
  function start(event: PointerEvent<HTMLDivElement>) {
    if (disabled || drag.current || event.button !== 0 || !event.isPrimary ||
        !(event.target as Element).closest('.swe-handle')) return
    const { width, height, left, top: originY } = event.currentTarget.getBoundingClientRect()
    if (!width || !height) return
    const distance = (i: number) => Math.hypot(event.clientX - left - v[i] * width,
      event.clientY - originY - y(v[i + 1]) / 200 * height)
    const diff = distance(0) - distance(2)
    const point = Math.abs(diff) < 1 ? active : diff < 0 ? 0 : 1
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId, point, width, height,
      x: event.clientX, y: event.clientY,
    }
    choose(point)
    grab(true)
    controls.current[point]?.focus({ preventScroll: true })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || event.pointerId !== d.id || disabled) return
    // Focusing the point on pointerdown can commit a field. Read the
    // parent's updated curve on the next pointer event, before applying deltas.
    const curves = d.curves ??= { start: v, last: v }
    const i = d.point * 2
    const next: [number, number, number, number] = [...v]
    next[i] = limit(i, curves.start[i] + (event.clientX - d.x) / d.width)
    next[i + 1] = limit(i + 1, curves.start[i + 1] - 2 * (event.clientY - d.y) / d.height)
    if (same(next, curves.last)) return
    curves.last = next
    change(next)
  }

  return <section className="swan-easing-editor swe-editor" aria-labelledby={title} data-disabled={disabled || undefined}>
    <div className="swe-top">
      <h2 id={title}>
        <svg aria-hidden="true" className="swe-mark" viewBox="0 0 24 24">
          <path d="M3 20C15 20 7 4 21 4"/>
          <circle fill="currentColor" cx="3" cy="20" r="2"/>
          <circle fill="currentColor" cx="21" cy="4" r="2"/>
        </svg>
        {label}
      </h2>
      <div className="swe-presets" role="group" aria-label="曲线预设">
        {presets.map(preset => <button key={preset.name} type="button" disabled={disabled}
          aria-pressed={same(v, preset.value)} onClick={() => change(preset.value)}>
          <svg aria-hidden="true" viewBox="-6 27 112 146" preserveAspectRatio="none">
            <path d={path(preset.value)}/>
          </svg>
          {preset.name}
        </button>)}
      </div>
    </div>
    <div className="swe-main">
      <div className="swe-graph" aria-hidden="true">
        <div className="swe-plot" ref={plot} data-dragging={grabbing || undefined}
          onPointerDown={start} onPointerMove={move}
          onPointerUp={e => { if (drag.current?.id === e.pointerId) { move(e); finish(false) } }}
          onPointerCancel={e => { if (drag.current?.id === e.pointerId) finish(true) }}
          onLostPointerCapture={e => { if (drag.current?.id === e.pointerId) finish(false) }}>
          <svg viewBox="0 0 100 200" preserveAspectRatio="none" className="swe-grid">
            <rect x="0" y="50" width="100" height="100" className="swe-band"/>
            {Array.from({ length: 11 }, (_, i) =>
              <path key={i} d={`M${i*10} 0v200 M0 ${i*20}h100`} className="swe-gridline"/>)}
            <path d="M0 50H100 M0 150H100 M0 100H100 M0 50V150 M100 50V150" className="swe-axis"/>
            <path d="M0 150L100 50" className="swe-diagonal"/>
            <path d={path(v) + ' L100 150Z'} className="swe-fill"/>
            <path d={`M0 150L${100*v[0]} ${y(v[1])}`} className="swe-arm swe-first"/>
            <path d={`M100 50L${100*v[2]} ${y(v[3])}`} className="swe-arm swe-second"/>
            <path d={path(v)} className="swe-curve"/>
            {fraction !== undefined && progress !== undefined && <path d={`M${100*fraction} 150V${y(progress)}H0`} className="swe-guide"/>}
          </svg>
          {[1.5, 1, 0.5, 0, -0.5].map(n =>
            <span key={n} className="swe-y" style={{ top: y(n) / 2 + '%' }}>{n === 0.5 ? '进度' : n*100 + '%'}</span>)}
          {[0, 0.5, 1].map(n =>
            <span key={n} className="swe-x" style={{ left: n*100 + '%' }}>{n === 0.5 ? '时间' : n*100 + '%'}</span>)}
          <i className="swe-origin"/><i className="swe-end"/>
          {fraction !== undefined && progress !== undefined && <i className="swe-dot" style={{
            left: fraction*100 + '%', top: y(progress)/2 + '%',
          }}/>}
          {points.map(p => <span key={p} className={'swe-handle ' + (p ? 'swe-second' : 'swe-first')}
            style={{ left: v[p*2]*100 + '%', top: y(v[p*2+1])/2 + '%', zIndex: p === active ? 2 : 1 }}>
            <b>{p+1}</b>
          </span>)}
        </div>
      </div>
      <div className="swe-inspector">
        <div className="swe-points" role="group" aria-label="控制点坐标">
          {points.map(p => <div key={p} className={'swe-row ' + (p ? 'swe-second' : 'swe-first')}>
            <button type="button" className="swe-point" aria-pressed={active === p}
              ref={el => { controls.current[p] = el }} aria-describedby={hint} disabled={disabled}
              onKeyDown={e => key(e, p)} onFocus={() => choose(p)} onClick={() => choose(p)}>
              <b aria-hidden="true">{p+1}</b><span>控制点 {p+1}</span>
              <span className="swe-sr">，X {v[p*2]}，Y {v[p*2+1]}</span>
            </button>
            {axes.map((axis, i) => <Field key={axis} index={p*2+i} value={v[p*2+i]} disabled={disabled}
              set={n => { choose(p); setValue(p*2+i, n) }}/>)}
          </div>)}
          <p id={hint} className="swe-hint"><span className="swe-sr">横轴是时间，纵轴是进度。</span>拖动圆点，或选中控制点用方向键微调。按住 Shift 每次调 0.1。</p>
        </div>
        {children}
      </div>
    </div>
    <Output text={css(v)} disabled={disabled}/>
  </section>
}

const initial = presets[4].value

export default function Demo() {
  const [curve, setCurve] = useState<Curve>(initial)
  const [time, setTime] = useState(0.5)
  const [playing, play] = useState(false)
  const [reduced, reduce] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      reduce(media.matches)
      if (media.matches || document.hidden) play(false)
    }
    sync()
    media.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      media.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  useEffect(() => {
    if (reduced || !playing) return
    // Use elapsed time, with a bounded update rate on high-refresh screens.
    const start = performance.now()
    const timer = window.setInterval(() => {
      const fraction = clamp((performance.now() - start) / 1200)
      setTime(fraction)
      if (fraction >= 1) {
        window.clearInterval(timer)
        play(false)
      }
    }, 1000 / 30)
    return () => window.clearInterval(timer)
  }, [playing, reduced])

  function update(next: Curve) {
    play(false)
    setCurve(next)
    if (time === 1 || time === 0) setTime(0.5)
  }

  const eased = sample(curve, time)
  return <main className="swan-easing-editor swe-demo">
    <div className="swe-stage">
      <EasingEditor value={curve} onChange={update} time={time}>
        <section className="swe-preview" aria-label="运动对照">
          <div className="swe-heading">
            <h3>运动对照</h3>
            <span>{reduced ? '静态' : '1.2 s'}</span>
            <button type="button" className="swe-play" onClick={() => {
              if (reduced) { setTime(0.5); return }
              if (!playing) setTime(0)
              play(!playing)
            }}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d={reduced ? 'M9 2h2v16H9z' : playing ? 'M4 4h4v12H4zm8 0h4v12h-4z' : 'M5 3 17 10 5 17z'}/>
              </svg>
              {reduced ? '看中点' : playing ? '停止' : '试播'}
            </button>
          </div>
          {/* Progress can reach about -30% or 130% even with fixed endpoints. */}
          {[eased, time].map((n, i) => <div className="swe-lane" key={i}>
            <span>{i ? '匀速' : '缓动'}</span>
            <span className="swe-track" aria-hidden="true"><i style={{ left: 24 + n*52 + '%' }}/></span>
            <span>{percent(n)}</span>
          </div>)}
          <label className="swe-scrub">
            时间
            <input type="range" min="0" max="100" step="1" value={Math.round(time*100)}
              aria-label="预览时间" aria-valuetext={percent(time)}
              onChange={e => { play(false); setTime(e.currentTarget.valueAsNumber / 100) }}/>
          </label>
        </section>
      </EasingEditor>
    </div>
  </main>
}

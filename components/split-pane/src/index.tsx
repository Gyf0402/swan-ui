import {
  useId, useLayoutEffect, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react'
import { Coast, Journal } from './coast'
import './style.css'

export type SplitPaneProps = {
  primary: ReactNode
  secondary: ReactNode
  primaryLabel?: string
  secondaryLabel?: string
  /** Percentage of the available space allocated to the first pane. */
  value: number
  onChange: (percent: number) => void
  disabled?: boolean
}

type Drag = {
  id: number
  origin: number
  start: number
  last: number
  room: number
  direction: number
}

const minimum = 25
const maximum = 75
const clamp = (value: number) => Number.isFinite(value)
  ? Math.max(minimum, Math.min(maximum, Math.round(value)))
  : 50

// Pointer coordinates and these bounds use the same space, even inside a zoomed host.
function available(track: HTMLElement, bar: HTMLElement, stacked: boolean) {
  const dimension = stacked ? 'height' : 'width'
  return track.getBoundingClientRect()[dimension] - bar.getBoundingClientRect()[dimension]
}

function release(handle: HTMLElement, drag: Drag) {
  if (handle.hasPointerCapture(drag.id)) handle.releasePointerCapture(drag.id)
}

export function SplitPane({
  primary, secondary, value, onChange, disabled = false,
  primaryLabel = '主面板', secondaryLabel = '副面板',
}: SplitPaneProps) {
  const first = primaryLabel.trim() || '主面板'
  const second = secondaryLabel.trim() || '副面板'
  const percent = clamp(value)
  const id = useId()
  const track = useRef<HTMLDivElement>(null)
  const handle = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [stacked, setStacked] = useState(false)

  // Keep both panes mounted when the container crosses the breakpoint.
  useLayoutEffect(() => {
    const el = track.current!
    const bar = handle.current!
    function measure(width: number) {
      const vertical = width < 600
      const active = drag.current
      if (active && (vertical !== (el.dataset.stacked === 'true') ||
        available(el, bar, vertical) !== active.room)) {
        drag.current = null
        release(bar, active)
      }
      setStacked(vertical)
    }
    // Use fractional layout widths in CSS pixels, even inside a zoomed host.
    measure(parseFloat(getComputedStyle(el).width))
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    observer.observe(el)
    // A quick release can start a browser fling that consumes the next tap.
    // Limit cancellation to moves on this bar while we own the pointer.
    function preventFling(event: TouchEvent) {
      if (drag.current && event.cancelable) event.preventDefault()
    }
    bar.addEventListener('touchmove', preventFling, { passive: false })
    return () => {
      bar.removeEventListener('touchmove', preventFling)
      observer.disconnect()
      const active = drag.current
      drag.current = null
      if (active) release(bar, active)
    }
  }, [])

  // A new external value, or disabling the control, supersedes the gesture.
  useLayoutEffect(() => {
    const active = drag.current
    if (active && (disabled || active.last !== percent)) {
      drag.current = null
      release(handle.current!, active)
    }
  }, [disabled, percent])

  const coordinate = (event: PointerEvent) => stacked ? event.clientY : event.clientX
  const direction = (el: HTMLElement) =>
    !stacked && getComputedStyle(el).direction === 'rtl' ? -1 : 1

  function start(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0 || drag.current) return
    const el = track.current!
    const bar = event.currentTarget
    const room = available(el, bar, stacked)
    if (room <= 0) return
    if (event.pointerType === 'mouse') event.preventDefault()
    bar.focus({ preventScroll: true })
    bar.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId, origin: coordinate(event),
      start: percent, last: percent, room, direction: direction(bar),
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (disabled || !active || active.id !== event.pointerId) return
    const delta = (coordinate(event) - active.origin) * active.direction
    const next = clamp(active.start + delta / active.room * 100)
    if (next === active.last) return
    active.last = next
    onChange(next)
  }

  function end(restore: boolean, pointerId?: number) {
    const active = drag.current
    if (!active || (pointerId !== undefined && pointerId !== active.id)) return
    drag.current = null
    release(handle.current!, active)
    if (restore && !disabled && active.last !== active.start) onChange(active.start)
  }

  function change(value: number) {
    if (disabled) return
    end(false)
    const next = clamp(value)
    if (next !== percent) onChange(next)
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && drag.current) {
      event.preventDefault()
      event.stopPropagation()
      end(true)
      return
    }
    const step = (event.shiftKey ? 10 : 1) * direction(event.currentTarget)
    let next: number
    if (event.key === 'Home') next = minimum
    else if (event.key === 'End') next = maximum
    else if (event.key === (stacked ? 'ArrowUp' : 'ArrowLeft')) next = percent - step
    else if (event.key === (stacked ? 'ArrowDown' : 'ArrowRight')) next = percent + step
    else return
    event.preventDefault()
    change(next)
  }

  const tracks = 'minmax(0,' + percent + 'fr) 44px minmax(0,' + (100 - percent) + 'fr)'
  return <div className="swan-split-pane">
    <div ref={track} className="swp-track" data-stacked={stacked}
      style={stacked ? { gridTemplateRows: tracks } : { gridTemplateColumns: tracks }}>
      <div id={id} role="region" aria-label={first} className="swp-pane" tabIndex={0}>{primary}</div>
      <div className="swp-handle" ref={handle} role="separator"
        tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
        aria-label={first} aria-controls={id} aria-orientation={stacked ? 'horizontal' : 'vertical'}
        aria-valuenow={percent} aria-valuemin={minimum} aria-valuemax={maximum}
        aria-valuetext={first + ' ' + percent + '%，' + second + ' ' + (100 - percent) + '%'}
        onKeyDown={keyDown} onPointerDown={start} onPointerMove={move}
        onPointerUp={event => { move(event); end(false, event.pointerId) }}
        onLostPointerCapture={event => end(true, event.pointerId)}
        onPointerCancel={event => end(true, event.pointerId)}
        onBlur={() => end(false)}>
        <span className="swp-grip" aria-hidden="true"><i/><i/><i/></span>
      </div>
      <div role="region" aria-label={second} className="swp-pane" tabIndex={0}>{secondary}</div>
    </div>
    <div className="swp-controls">
      <span className="swp-value">{first} <b>{percent}%</b></span>
      <div role="group" aria-label={'调整' + first + '占比'} className="swp-buttons">
        <button type="button" disabled={disabled} aria-disabled={disabled || percent === minimum}
          aria-label={'缩小' + first + ' 5 个百分点'} onClick={() => change(percent - 5)}>−</button>
        <button type="button" disabled={disabled} aria-disabled={disabled || percent === 50}
          onClick={() => change(50)}>均分</button>
        <button type="button" disabled={disabled} aria-disabled={disabled || percent === maximum}
          aria-label={'放大' + first + ' 5 个百分点'} onClick={() => change(percent + 5)}>+</button>
      </div>
      <span className="swp-value">{second} <b>{100 - percent}%</b></span>
    </div>
  </div>
}

export default function Demo() {
  const [value, setValue] = useState(55)
  return <div className="swp-demo">
    <div className="swp-book">
      <div className="swp-heading">
        <h2><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <rect x="2" y="4" width="20" height="16" rx="3"/><path d="M13 4v16M5 12h5m-2-2 2 2-2 2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>分栏阅读</h2>
        <span>拖动分隔条，或聚焦后用方向键调整</span>
      </div>
      <SplitPane primary={<Coast/>} secondary={<Journal/>}
        primaryLabel="插画" secondaryLabel="手记" value={value} onChange={setValue}/>
    </div>
  </div>
}

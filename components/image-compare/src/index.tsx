import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import './style.css'

const HANDLE_INSET = 26

export type ImageCompareOrientation = 'horizontal' | 'vertical'

export type ImageCompareProps = {
  before: ReactNode
  after: ReactNode
  beforeLabel?: string
  afterLabel?: string
  label?: string
  value?: number
  defaultValue?: number
  orientation?: ImageCompareOrientation
  disabled?: boolean
  aspectRatio?: string
  onChange?: (value: number) => void
}

function clampPercent(raw: number | undefined, fallback = 50) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return Math.round(Math.max(0, Math.min(100, raw)))
}

function cleanLabel(text: string | undefined) {
  const trimmed = text?.trim()
  return trimmed ? trimmed : undefined
}

function ratioFromHandleDrag(
  pos: number,
  startPos: number,
  startRatio: number,
  edgeStart: number,
  size: number,
) {
  if (pos === startPos) return startRatio
  const inset = Math.min(HANDLE_INSET, size / 2)
  const edgeEnd = edgeStart + size
  if (pos < startPos) {
    if (startRatio <= 0) return 0
    const minEdge = startPos > edgeStart + inset ? edgeStart + inset : edgeStart
    const span = Math.max(1, startPos - minEdge)
    return startRatio * ((pos - minEdge) / span)
  }
  if (startRatio >= 100) return 100
  const maxEdge = startPos < edgeEnd - inset ? edgeEnd - inset : edgeEnd
  const span = Math.max(1, maxEdge - startPos)
  return startRatio + (100 - startRatio) * ((pos - startPos) / span)
}

export function ImageCompare({
  before,
  after,
  beforeLabel = '改前',
  afterLabel = '改后',
  label = '前后对比滑块',
  value,
  defaultValue = 50,
  orientation = 'horizontal',
  disabled = false,
  aspectRatio = '16 / 10',
  onChange,
}: ImageCompareProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const gestureRef = useRef<{
    pointerId: number
    touch: boolean
    fromHandle: boolean
    startX: number
    startY: number
    startRatio: number
    locked: boolean
  } | null>(null)
  const [innerValue, setInnerValue] = useState(() => clampPercent(defaultValue, 50))
  const [dragging, setDragging] = useState(false)

  const handleId = useId()
  const beforeBadgeId = useId()
  const afterBadgeId = useId()

  const controlled = value !== undefined
  const ratio = clampPercent(controlled ? value : innerValue, 50)
  const vertical = orientation === 'vertical'
  const beforeText = cleanLabel(beforeLabel)
  const afterText = cleanLabel(afterLabel)

  useEffect(() => {
    if (disabled) {
      gestureRef.current = null
      setDragging(false)
    }
  }, [disabled])

  function commit(nextRaw: number) {
    if (disabled) return
    const next = clampPercent(nextRaw, ratio)
    if (!controlled) setInnerValue(next)
    if (next !== ratio) onChange?.(next)
  }

  function updateFromPointer(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return
    const raw = vertical
      ? ((clientY - rect.top) / rect.height) * 100
      : ((clientX - rect.left) / rect.width) * 100
    commit(raw)
  }

  function updateFromHandleDrag(
    clientX: number,
    clientY: number,
    gesture: NonNullable<typeof gestureRef.current>,
  ) {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return
    const raw = vertical
      ? ratioFromHandleDrag(clientY, gesture.startY, gesture.startRatio, rect.top, rect.height)
      : ratioFromHandleDrag(clientX, gesture.startX, gesture.startRatio, rect.left, rect.width)
    commit(raw)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button > 0 || gestureRef.current !== null) return
    const fromHandle = Boolean(handleRef.current?.contains(event.target as Node))
    const touch = event.pointerType !== 'mouse'
    const locked = !touch || fromHandle

    gestureRef.current = {
      pointerId: event.pointerId,
      touch,
      fromHandle,
      startX: event.clientX,
      startY: event.clientY,
      startRatio: ratio,
      locked,
    }

    if (locked) {
      setDragging(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
      if (!fromHandle) updateFromPointer(event.clientX, event.clientY)
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current
    if (disabled || !gesture || gesture.pointerId !== event.pointerId) return

    if (!gesture.locked) {
      const dx = Math.abs(event.clientX - gesture.startX)
      const dy = Math.abs(event.clientY - gesture.startY)
      if (dx < 6 && dy < 6) return
      // Let vertical touch swipes on the canvas scroll the page naturally.
      if (vertical || dy >= dx) {
        gestureRef.current = null
        return
      }
      gesture.locked = true
      setDragging(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }

    if (gesture.fromHandle) updateFromHandleDrag(event.clientX, event.clientY, gesture)
    else updateFromPointer(event.clientX, event.clientY)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    const shouldTapUpdate = gesture.touch && !gesture.locked && !gesture.fromHandle && event.type === 'pointerup'
    gestureRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (shouldTapUpdate) updateFromPointer(event.clientX, event.clientY)
  }

  function onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    gestureRef.current = null
    setDragging(false)
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    const step = event.shiftKey ? 10 : 1
    let next: number | null = null

    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = 100
    else if (event.key === 'PageUp') next = ratio + 10
    else if (event.key === 'PageDown') next = ratio - 10
    else if (vertical) {
      if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = ratio - step
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = ratio + step
    } else {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = ratio - step
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = ratio + step
    }

    if (next === null) return
    event.preventDefault()
    commit(next)
  }

  const clipPath = vertical
    ? `inset(0 0 ${100 - ratio}% 0)`
    : `inset(0 ${100 - ratio}% 0 0)`

  const dividerStyle = vertical ? { top: `${ratio}%` } : { left: `${ratio}%` }
  const handleOffset = `clamp(min(${HANDLE_INSET}px, 50%), ${ratio}%, max(50%, calc(100% - ${HANDLE_INSET}px)))`
  const handleStyle = vertical ? { top: handleOffset } : { left: handleOffset }
  const valueText = `${beforeText ?? '前层'} ${ratio}%，${afterText ?? '后层'} ${100 - ratio}%`

  return (
    <div
      className="swan-image-compare"
      data-orientation={orientation}
      data-disabled={disabled ? 'true' : undefined}
      data-dragging={dragging ? 'true' : undefined}
      dir="ltr"
    >
      <div
        ref={stageRef}
        className="ic-stage"
        style={{ aspectRatio }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={onLostPointerCapture}
      >
        <div className="ic-layer ic-after" aria-labelledby={afterText ? afterBadgeId : undefined}>
          {after}
        </div>

        <div
          className="ic-layer ic-before"
          style={{ clipPath }}
          aria-labelledby={beforeText ? beforeBadgeId : undefined}
        >
          {before}
        </div>

        {beforeText ? (
          <span id={beforeBadgeId} className="ic-badge ic-badge-before" style={{ opacity: ratio < 8 ? 0 : 1 }}>
            {beforeText}
          </span>
        ) : null}

        {afterText ? (
          <span id={afterBadgeId} className="ic-badge ic-badge-after" style={{ opacity: ratio > 92 ? 0 : 1 }}>
            {afterText}
          </span>
        ) : null}

        <div className="ic-divider" style={dividerStyle} aria-hidden="true" />

        <button
          ref={handleRef}
          id={handleId}
          type="button"
          className="ic-handle"
          style={handleStyle}
          role="slider"
          aria-label={label}
          aria-orientation={orientation}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={ratio}
          aria-valuetext={valueText}
          aria-disabled={disabled || undefined}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={onKeyDown}
        >
          <span className="ic-knob" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              {vertical ? (
                <>
                  <path d="M8 9l4-4 4 4" />
                  <path d="M8 15l4 4 4-4" />
                </>
              ) : (
                <>
                  <path d="M9 8l-4 4 4 4" />
                  <path d="M15 8l4 4-4 4" />
                </>
              )}
            </svg>
          </span>
        </button>
      </div>
    </div>
  )
}

function SceneWireframe() {
  return (
    <svg className="ic-scene" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="改版前的线框界面">
      <rect width="640" height="400" fill="#eef1f4" />
      <rect x="28" y="24" width="584" height="44" rx="6" fill="#d9dfe6" />
      <circle cx="54" cy="46" r="10" fill="#9aa5b4" />
      <rect x="76" y="40" width="96" height="12" rx="3" fill="#7c8899" />
      <rect x="466" y="34" width="126" height="24" rx="4" fill="#8b96a6" />

      <rect x="28" y="88" width="176" height="284" rx="6" fill="#e1e6ec" stroke="#c7d0da" strokeWidth="2" />
      <rect x="48" y="112" width="112" height="14" rx="3" fill="#8f9aa9" />
      <rect x="48" y="142" width="136" height="10" rx="3" fill="#aeb7c4" />
      <rect x="48" y="164" width="124" height="10" rx="3" fill="#aeb7c4" />
      <rect x="48" y="186" width="96" height="10" rx="3" fill="#aeb7c4" />
      <rect x="48" y="224" width="136" height="36" rx="4" fill="#c7d0da" />
      <rect x="48" y="274" width="136" height="36" rx="4" fill="#c7d0da" />

      <rect x="224" y="88" width="388" height="172" rx="6" fill="#ffffff" stroke="#c7d0da" strokeWidth="2" />
      <rect x="248" y="114" width="164" height="18" rx="3" fill="#7c8899" />
      <rect x="248" y="144" width="318" height="10" rx="3" fill="#b7c0cc" />
      <rect x="248" y="164" width="276" height="10" rx="3" fill="#b7c0cc" />
      <rect x="248" y="198" width="108" height="34" rx="4" fill="#7c8899" />
      <rect x="368" y="198" width="108" height="34" rx="4" fill="#d9dfe6" />

      <rect x="224" y="278" width="184" height="94" rx="6" fill="#ffffff" stroke="#c7d0da" strokeWidth="2" />
      <rect x="428" y="278" width="184" height="94" rx="6" fill="#ffffff" stroke="#c7d0da" strokeWidth="2" />
      <rect x="244" y="300" width="84" height="12" rx="3" fill="#9aa5b4" />
      <rect x="244" y="324" width="138" height="24" rx="4" fill="#e1e6ec" />
      <rect x="448" y="300" width="84" height="12" rx="3" fill="#9aa5b4" />
      <rect x="448" y="324" width="138" height="24" rx="4" fill="#e1e6ec" />
    </svg>
  )
}

function ScenePolished() {
  const uid = useId()
  const skyId = `${uid}-sky`
  const accentId = `${uid}-accent`
  return (
    <svg className="ic-scene" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="改版后的深色视觉界面">
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0f2336" />
          <stop offset="55%" stopColor="#123b4a" />
          <stop offset="100%" stopColor="#1b2640" />
        </linearGradient>
        <linearGradient id={accentId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3ad5b1" />
          <stop offset="100%" stopColor="#5ea3ff" />
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill={`url(#${skyId})`} />
      <circle cx="520" cy="70" r="130" fill="#3ad5b1" opacity="0.14" />
      <circle cx="130" cy="340" r="150" fill="#5ea3ff" opacity="0.16" />

      <rect x="28" y="24" width="584" height="44" rx="14" fill="#ffffff14" stroke="#ffffff2e" />
      <circle cx="54" cy="46" r="10" fill={`url(#${accentId})`} />
      <rect x="76" y="40" width="96" height="12" rx="6" fill="#e8f6f2" />
      <rect x="466" y="34" width="126" height="24" rx="12" fill={`url(#${accentId})`} />

      <rect x="28" y="88" width="176" height="284" rx="18" fill="#ffffff12" stroke="#ffffff26" />
      <rect x="48" y="112" width="112" height="14" rx="7" fill="#ffffff" />
      <rect x="48" y="142" width="136" height="10" rx="5" fill="#9ad1c4" opacity="0.7" />
      <rect x="48" y="164" width="124" height="10" rx="5" fill="#9ad1c4" opacity="0.55" />
      <rect x="48" y="186" width="96" height="10" rx="5" fill="#9ad1c4" opacity="0.45" />
      <rect x="48" y="224" width="136" height="36" rx="12" fill="#3ad5b130" stroke="#3ad5b180" />
      <rect x="48" y="274" width="136" height="36" rx="12" fill="#ffffff10" stroke="#ffffff24" />

      <rect x="224" y="88" width="388" height="172" rx="18" fill="#ffffff16" stroke="#ffffff33" />
      <rect x="248" y="114" width="164" height="18" rx="9" fill="#ffffff" />
      <rect x="248" y="144" width="318" height="10" rx="5" fill="#c7e4ef" opacity="0.78" />
      <rect x="248" y="164" width="276" height="10" rx="5" fill="#c7e4ef" opacity="0.6" />
      <rect x="248" y="198" width="108" height="34" rx="17" fill={`url(#${accentId})`} />
      <rect x="368" y="198" width="108" height="34" rx="17" fill="#ffffff14" stroke="#ffffff38" />

      <rect x="224" y="278" width="184" height="94" rx="18" fill="#ffffff14" stroke="#ffffff28" />
      <rect x="428" y="278" width="184" height="94" rx="18" fill="#ffffff14" stroke="#ffffff28" />
      <path d="M248 346 L276 322 L306 334 L344 304 L384 316" fill="none" stroke="#3ad5b1" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M452 346 L484 334 L516 312 L548 320 L588 296" fill="none" stroke="#78b7ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const presets = [0, 25, 50, 75, 100] as const

export default function Demo() {
  const [ratio, setRatio] = useState(50)
  const [orientation, setOrientation] = useState<ImageCompareOrientation>('horizontal')
  const [disabled, setDisabled] = useState(false)

  return (
    <div className="swan-image-compare-demo">
      <section className="ic-demo-card" aria-label="界面改版前后对比演示">
        <header className="ic-demo-head">
          <div>
            <strong>界面改版前后对比</strong>
            <span>拖动分隔线、点击画布或使用方向键调节</span>
          </div>
          <output className="ic-demo-readout" aria-live="polite">
            {ratio}%
          </output>
        </header>

        <ImageCompare
          before={<SceneWireframe />}
          after={<ScenePolished />}
          beforeLabel="改版前 · 线框"
          afterLabel="改版后 · 玻璃"
          label="界面改版前后对比滑块"
          value={ratio}
          orientation={orientation}
          disabled={disabled}
          onChange={setRatio}
        />

        <footer className="ic-demo-bar">
          <div className="ic-demo-presets" role="group" aria-label="快捷比例">
            {presets.map(mark => (
              <button
                key={mark}
                type="button"
                aria-pressed={ratio === mark}
                disabled={disabled}
                onClick={() => setRatio(mark)}
              >
                {mark}%
              </button>
            ))}
          </div>

          <div className="ic-demo-actions">
            <button
              type="button"
              aria-pressed={orientation === 'vertical'}
              onClick={() => setOrientation(current => (current === 'horizontal' ? 'vertical' : 'horizontal'))}
            >
              {orientation === 'horizontal' ? '切为上下对比' : '切为左右对比'}
            </button>
            <button
              type="button"
              aria-pressed={disabled}
              onClick={() => setDisabled(current => !current)}
            >
              {disabled ? '恢复交互' : '禁用滑块'}
            </button>
            <button type="button" onClick={() => setRatio(50)}>
              重置中线
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

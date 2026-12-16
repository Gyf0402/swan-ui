'use client'

import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'

export type GlassCounterProps = {
  value: number
  /** Roll down on decreases. Otherwise all changes roll up. */
  follow?: boolean
  locales?: Intl.LocalesArgument
  format?: Intl.NumberFormatOptions
  className?: string
}

// Retain the public tuning keys. The short roll omits anticipation and blur.
export const REEL = {
  stepDur: 160,
  stagger: 12,
  ease: [0.22, 0.7, 0.32, 1] as const,
  sideScale: 0.88,
  sideOffset: 0.85,
  sideOpacity: 0,
  centerScale: 1,
  centerBlur: 0,
  anticDur: 0,
  anticScale: 1,
  anticLift: 0,
  landDur: 40,
  landPeak: 1.02,
}

function roll(current: HTMLElement, before: string, direction: number, order: number) {
  const outgoing = current.cloneNode(false) as HTMLElement
  outgoing.textContent = before
  outgoing.style.position = 'absolute'
  outgoing.style.inset = '0'
  outgoing.style.opacity = '0'
  outgoing.style.userSelect = 'none'
  current.after(outgoing)

  const edge = (sign: number) => ({
    transform: `translateY(${sign * REEL.sideOffset}em) scale(${REEL.sideScale})`,
    opacity: REEL.sideOpacity,
  })
  const center = { transform: `translateY(0) scale(${REEL.centerScale})`, opacity: 1 }
  const timing: KeyframeAnimationOptions = {
    delay: Math.min(order, 3) * REEL.stagger,
    duration: REEL.stepDur,
    easing: `cubic-bezier(${REEL.ease.join(',')})`,
    fill: 'backwards',
  }
  const exit = outgoing.animate([center, edge(-direction)], timing)
  exit.onfinish = () => outgoing.remove()
  const enter = current.animate([
    edge(direction),
    { transform: `translateY(0) scale(${REEL.landPeak})`, offset: REEL.stepDur / (REEL.stepDur + REEL.landDur) },
    center,
  ], { ...timing, duration: REEL.stepDur + REEL.landDur })

  return () => {
    enter.cancel()
    exit.cancel()
    outgoing.remove()
  }
}

export function GlassCounter({ value, follow = false, locales, format, className }: GlassCounterProps) {
  const formatter = useMemo(() => new Intl.NumberFormat(locales, format), [locales, format])
  const parts = formatter.formatToParts(value)
  const label = parts.map(part => part.value).join('')
  const row = useRef<HTMLSpanElement>(null)
  const previous = useRef<{ value: number; time: number; digits: Map<string, string> } | null>(null)

  // Count from the decimal point so adding a thousands separator never shifts the units column.
  let places = parts.reduce((n, part) => part.type === 'integer' ? n + Array.from(part.value).length : n, 0)
  const children: ReactNode[] = []
  const digits = new Map<string, string>()
  for (const part of parts) {
    if (part.type !== 'integer' && part.type !== 'fraction' && part.type !== 'exponentInteger') {
      children.push(part.value)
      continue
    }
    let index = 0
    for (const glyph of part.value) {
      const key = part.type === 'integer' ? String(--places) : part.type + index++
      digits.set(key, glyph)
      children.push(
        <span key={key} style={{ display: 'inline-block', position: 'relative', overflow: 'hidden', verticalAlign: 'bottom' }}>
          <span data-place={key} style={{ display: 'block' }}>{glyph}</span>
        </span>,
      )
    }
  }

  useLayoutEffect(() => {
    const last = previous.current
    const now = performance.now()
    const time = last && value !== last.value ? now : last?.time ?? -Infinity
    previous.current = { value, time, digits }
    // The committed DOM already contains the final value. Never queue work during a drag.
    if (!last || value === last.value || now - last.time < REEL.stepDur || !row.current?.animate ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const direction = follow && value < last.value ? -1 : 1
    const cancel: Array<() => void> = []
    for (const cell of row.current.querySelectorAll<HTMLElement>('[data-place]')) {
      const before = last.digits.get(cell.dataset.place!)
      if (before && before !== cell.textContent) cancel.push(roll(cell, before, direction, cancel.length))
    }
    return () => cancel.forEach(stop => stop())
  }, [value, label, follow])

  return (
    <span className={className} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', userSelect: 'none' }}>{label}</span>
      <span ref={row} aria-hidden="true">{children}</span>
    </span>
  )
}

export default GlassCounter

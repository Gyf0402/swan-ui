'use client'

import { GlassCounter, type GlassCounterProps } from '../liquid-glass/glass-counter'

export type NumberPopProps = Omit<GlassCounterProps, 'follow'>

export function NumberPop(props: NumberPopProps) {
  return <GlassCounter {...props} follow />
}

export default NumberPop

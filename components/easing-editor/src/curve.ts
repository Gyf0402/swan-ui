export type Curve = readonly [x1: number, y1: number, x2: number, y2: number]

export const presets: ReadonlyArray<{ name: string; value: Curve }> = [
  { name: '线性', value: [0, 0, 1, 1] },
  { name: '缓入', value: [0.42, 0, 1, 1] },
  { name: '缓出', value: [0, 0, 0.58, 1] },
  { name: '缓入缓出', value: [0.42, 0, 0.58, 1] },
  { name: '回弹', value: [0.32, -0.24, 0.28, 1.32] },
]

export function clamp(n: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, n))
}

export function limit(index: number, n: number) {
  if (!Number.isFinite(n)) n = index < 2 ? 0 : 1
  const v = index % 2 === 0 ? clamp(n) : clamp(n, -0.5, 1.5)
  return Math.round(v * 100) / 100
}

export function normalize(input: Curve): Curve {
  return [limit(0, input?.[0]), limit(1, input?.[1]), limit(2, input?.[2]), limit(3, input?.[3])]
}

function cubic(t: number, a: number, b: number) {
  const u = 1 - t
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
}

// CSS supplies elapsed time on the x axis, not the curve parameter.
// Bisect x(t) first, including curves with a horizontal or stationary tangent.
export function sample([x1, y1, x2, y2]: Curve, time: number) {
  if (!Number.isFinite(time) || time <= 0) return 0
  if (time >= 1) return 1
  let lo = 0, hi = 1
  for (let i = 0; i < 32; i++) {
    const t = (lo + hi) / 2
    const x = cubic(t, x1, x2)
    if (x === time) return cubic(t, y1, y2)
    if (x < time) lo = t
    else hi = t
  }
  return cubic((lo + hi) / 2, y1, y2)
}

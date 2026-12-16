// Curved glass pinions in the original 1536 × 1024 view box. Each station gives
// x, the leading edge and the trailing edge. Adjacent feathers meet at the root.
type Station = [number, number, number]
type Feather = { rails: Station[]; lift: number; sweep: number; lag: number }

export const feathers: Feather[] = [
  {
    rails: [
      [494,734,734],[520,719,743],[560,660,736],[600,610,711],[640,570,690],
      [680,539,659],[720,511,602],[760,487,576],[800,468,554],[880,429,518],
      [960,394,491],[1040,357,466],[1120,314,437],[1200,261,396],[1240,228,366],
      [1280,190,330],[1320,143,273],[1360,87,174],[1380,48,110],[1407,5,5],
    ],
    lift: .399, sweep: .27, lag: .04,
  },
  {
    rails: [
      [537,748,748],[560,736,755],[600,711,738],[640,690,711],[680,659,681],
      [720,602,664],[760,576,647],[800,554,632],[880,518,618],[960,491,604],
      [1040,466,588],[1120,437,563],[1200,396,523],[1240,366,492],[1280,330,452],
      [1320,273,401],[1360,174,330],[1396,206,206],
    ],
    lift: .277, sweep: .17, lag: .14,
  },
  {
    rails: [
      [559,760,760],[600,738,756],[640,711,761],[680,681,754],[720,664,738],
      [760,647,719],[800,632,705],[880,618,695],[960,604,702],[1040,588,693],
      [1120,563,672],[1200,523,635],[1240,492,600],[1280,452,560],[1320,401,511],
      [1360,358,429],[1376,353,353],
    ],
    lift: .139, sweep: -.18, lag: .215,
  },
]

// Leave the small gap above the hull clear when the lowest feather lifts.
export const hull = 'M0 0 H720 V440 L491 731 L545 755 Q633 772 680 754 C793 708 812 687 960 702 C1160 690 1250 633 1343 533 L1430 580 L1050 834 Q903 921 761 920 L544 920 Q411 913 332 826 L0 790 Z'
export const water = 'M0 803 L320 832 Q402 914 544 918 L801 918 Q948 902 1045 831 L1536 808 V1024 H0 Z'

export const bounds = { x: -480, y: -544, w: 2496, h: 1680 }

export function edge(rails: Station[], t: number, side: 1 | 2) {
  const x = rails[0][0] + t * (rails[rails.length-1][0] - rails[0][0])
  let i = 0
  while (i < rails.length-2 && x > rails[i+1][0]) i++
  const a = rails[Math.max(0,i-1)][side]
  const b = rails[i][side]
  const c = rails[i+1][side]
  const d = rails[Math.min(rails.length-1,i+2)][side]
  const u = (x-rails[i][0])/(rails[i+1][0]-rails[i][0])
  return [x,b + .5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(3*(b-c)+d-a)))]
}

// Surface strips around the spine. Vertex attributes are rest position, span, cross-section
// and joint angles. The GPU rotates each joint in 3D before perspective projection.
export function geometry() {
  const rows = 10
  const segments = 52
  const vertices: number[] = []
  const indices: number[] = []
  for (const feather of feathers) {
    const start = vertices.length / 8
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const [ax, ay] = edge(feather.rails, t, 1)
      const [bx, by] = edge(feather.rails, t, 2)
      for (let j = 0; j <= rows; j++) {
        const f = j / rows
        const depth = (by - ay) * 0.36 * Math.sqrt(4 * f * (1 - f))
        vertices.push(ax + (bx - ax) * f, ay + (by - ay) * f, depth, t, f,
          feather.lift, feather.sweep, feather.lag)
        if (!i || !j) continue
        const p = start + i * (rows + 1) + j
        const q = p - rows - 1
        indices.push(q - 1, q, p, q - 1, p, p - 1)
      }
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) }
}

export type Pose = {
  time: number
  progress: number
  hover: number
  press: number
  flight: number
  pulse: number
  rise: number
  open: number
}

export type SwanRenderer = {
  draw: (pose: Pose) => void
  dispose: () => void
}

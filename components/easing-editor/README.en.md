# EasingEditor

Edit a CSS cubic Bézier timing function. The horizontal axis is elapsed time and the vertical axis is progress. Move either control point beyond the start or finish line to explore anticipation and overshoot.

## Try it

Import only the [src](src) directory into Swan Studio and open [index.tsx](src/index.tsx). Alternatively, install the locked dependencies as described in the [development guide](../../docs/develop.md), run `node tools/community.mjs preview easing-editor` from the repository root and open `build/easing-editor.html`. The demo uses Chinese labels.

1. The initial curve reaches about 84.2% progress halfway through. Select 线性 (linear) to align the two markers.
2. Drag either numbered point. Escape cancels a drag. When both points coincide, choose the point next to its coordinate fields before dragging.
3. Focus a point button and use the arrow keys for 0.01 steps. Hold Shift for 0.1 steps. Type a coordinate and press Enter or blur to commit. Escape discards a draft. An empty field restores its previous value.
4. Scrub the time slider or play the 1.2 second comparison once. Reduced motion keeps manual scrubbing and a midpoint shortcut. Copy CSS copies the function. If clipboard access fails, copy the selected text manually.
5. Run the demo again in Studio to restore the initial curve and midpoint.

### Check that cancelling a drag preserves the field edit

1. Select 回弹 and change point 1's X from `0.32` to `0.60`. Without pressing Enter, drag point 2 on the graph.
2. Press Escape during the drag or cancel the touch gesture with `pointercancel`. Point 2 should return to `(0.28, 1.32)`. Point 1's X should keep the value `0.60` committed when the field lost focus.
3. Select 回弹 again and enter `0.60` as before. Drag point 1 to the right by a tenth of the plot width. X should reach about `0.70`. Escape should restore `0.60`. Drag again and release to keep the new coordinates.

### Check the overshoot range

Each lane has two ticks for the start and finish, with space for overshoot on both sides. Scrub to these times to check the extremes. The linear readout should match the elapsed time.

| Coordinates | Time | Eased progress |
| --- | ---: | ---: |
| `[0, -0.5, 1, -0.5]` | 30% | −29.9% |
| `[0, 1.5, 1, 1.5]` | 70% | 129.9% |

## Use it

Keep the three [source files](src) together. The entry imports [style.css](src/style.css). React is the only dependency. No remote assets or services are required.

```tsx
import { useState } from 'react'
import { EasingEditor, type Curve } from './src'

export function Timing() {
  const [curve, setCurve] = useState<Curve>([0.42, 0, 0.58, 1])
  return <EasingEditor label="Drawer entrance" value={curve} onChange={setCurve} time={0.5} />
}
```

The entry exports `EasingEditor`, `EasingEditorProps` and `Curve`. The default export, `Demo`, owns the sample time, playback and demo layout.

| Prop | Contract |
| --- | --- |
| `value` | Required readonly tuple `[x1, y1, x2, y2]`. X is clamped to 0–1 and Y to −0.5–1.5, rounded to two decimals. Non-finite coordinates fall back to their endpoint values. |
| `onChange` | Required `(next: Curve) => void`. Called for a changed preset, committed field, arrow step or drag. Cancelling a changed drag sends the starting curve. The parent supplies the displayed values. Selecting a point alone never changes them. |
| `disabled` | Optional boolean, default `false`. Disables editing and the copy button. The code stays readable. |
| `time` | Optional elapsed fraction clamped to 0–1. An absent or non-finite value hides the sample. |
| `label` | Optional string. Defaults to 缓动曲线. Use distinct titles for multiple instances. |
| `children` | Optional `ReactNode` below the fields. The caller manages these controls. |

[curve.ts](src/curve.ts) bisects the horizontal coordinate to recover the curve parameter, then samples progress on the vertical axis. The result can overshoot. The exported CSS function works with `transition-timing-function` and `animation-timing-function`.

Original work by linlibot, MIT licensed. All graphics use SVG and CSS.

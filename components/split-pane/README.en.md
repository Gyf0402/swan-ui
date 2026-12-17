[简体中文](README.md)

# Split pane

Give either side of a reading view more room while keeping the other side in sight. Each pane scrolls independently. The demo pairs an original illustration with a short journal entry. Other uses include bilingual reading and editor previews.

## Usage

```tsx
import { useState } from 'react'
import { SplitPane } from './src'

export default function Reader() {
  const [share, setShare] = useState(55)
  return (
    <SplitPane
      primaryLabel="Original"
      primary={<p>The tide was going out.</p>}
      secondaryLabel="Translation"
      secondary={<p>潮水正在退去。</p>}
      value={share}
      onChange={setShare}
    />
  )
}
```

The named exports in `src/index.tsx` are `SplitPane` and `SplitPaneProps`. This file imports `./style.css`. The default export is a self-contained `Demo`. It supplies the two panes and owns the state. The component uses React, Pointer Events and ResizeObserver. Labels for the adjustment controls and the demo are in Chinese. There are no runtime requests for fonts, imagery or data.

| Prop | Type | Behavior |
| --- | --- | --- |
| `primary`, `secondary` | `ReactNode` | Required content in reading order. Pass a hint when the content is empty. |
| `primaryLabel`, `secondaryLabel` | `string` | Use distinct, short names. Missing or blank names fall back to 主面板 and 副面板. |
| `value` | `number` | Required primary share in percent. Rounded to an integer and clamped to 25–75. Non-finite values display as 50. Normalization alone never emits a change. |
| `onChange` | `(percent: number) => void` | Required callback for a requested share. A drag sends a request when the rounded share changes. Releasing at the same position does not repeat it. Feed changes back promptly. Rendering always follows the prop. |
| `disabled` | `boolean` | Defaults to `false`. Disables resizing while preserving scrolling and content interaction. |

The handle takes 44 CSS pixels. Percentages divide the remaining space. The panes sit side by side at an inner width of 600 CSS pixels or more. Below that width they stack in reading order. Both stay mounted. The browser may clamp scroll positions when text reflows. Set `--swp-height: 28rem` on a parent to override the default content height of `clamp(23rem, 58vh, 32rem)`.

## Operation and verification

- Tab to the separator. Use Left and Right when side by side, Up and Down when stacked. Each step moves one percentage point, or ten with Shift. Home and End set 25% and 75%. In right-to-left layouts the horizontal keys follow the physical direction of the separator.
- Minus and plus change the first share by five points within the limits. The middle button (均分) requests an even split. Actions that cannot change the share are disabled.
- Escape or pointer cancellation during a drag requests its initial share. Keyboard adjustments, focus loss, changes in the available length, disabling the component or a new external value end the old gesture without restoring a stale position.

From the repository root, run the following commands.

```sh
node tools/community.mjs check
node tools/community.mjs compile
node tools/community.mjs preview split-pane
```

Open `build/split-pane.html` or import only `src/` into Swan Studio with `index.tsx` as the entry. On a wide screen the illustration starts at 55%. Focus the separator and press Shift + Right to reach 65%. Scroll to the end of the article, select 均分 and narrow the container. The last paragraph should still be reachable. In the stacked layout, Home followed by Down should give 26%. Run again in Studio to return to 55%. Check touch, light and dark themes and reduced motion.

### Breakpoint and nesting checks

- Place the `Reader` above in a `601.75px` wide container. The two `1px` borders leave `599.75px` inside, so the panes should stack. Widen the container to `602px` to put the panes side by side, then shrink it to `601.5px` to stack them again.
- Render an outer `SplitPane` in a `580px` wide container and pass `<div style={{ zoom: 0.9 }}><Reader /></div>` as its `primary`. The outer separator should be horizontal and move up and down. The inner separator and grip should be vertical, with a left-right resize cursor. Dragging the inner separator left or right should change only the inner share.

## Credit

Original component, illustration and text by linlibot. MIT licensed.

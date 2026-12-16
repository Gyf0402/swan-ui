[Swan UI](../../README.en.md)　/　[简体中文](README.md) · **English**

# SeatPicker

Pick seats in a small theater or screening room. The demo shows a fictional concert with five rows, a center aisle and a fully occupied row C. B3 is selected initially. You can pick up to two seats. Running the demo again restores the initial selection. All data stays local. The demo makes no bookings or network requests.

## Run the demo

In Swan Studio, import just the `src/` folder and use [index.tsx](src/index.tsx) as the entry point. The default export, `Demo`, runs without props.

For local preview, follow the [development guide](../../docs/develop.en.md) to install the dependencies, then run `node tools/community.mjs preview seat-picker` at the repository root. Open `build/seat-picker.html` in a browser or import `build/seat-picker.swan.json` into the editor.

## Try the controls

- Tab into the seating grid at B3. Press Right to cross the aisle to B4, then Down to skip the occupied row C and reach D4.
- Press Space to select D4. Trying to select D5 will keep both current seats. Return to D4 and press Enter to deselect it. Now you can select D5.
- Left and Right move within a row. Up and Down find the next row with an available seat, preferring the same column, then the closest column, breaking ties to the left. Home and End jump to the first and last available seats in the row. Navigation stops at the edges.
- Click or tap a seat to toggle it. A check marks a selected seat and a cross marks a taken one. At the limit, remaining empty seats have dashed outlines. The footer lists your selection and includes a Clear button.

## Use your own seating plan

Keep the four files in `src/` together. The only dependency is React. The entry imports [style.css](src/style.css) and exports `SeatPickerProps`, `Seat` and `SeatRows` alongside the component.

```tsx
import { useState } from 'react'
import { SeatPicker } from './src'

const rows = [
  [{ id: 'A1' }, null, { id: 'A2', occupied: true }],
  [{ id: 'B1' }, null, { id: 'B2', label: 'Box 2' }],
]

export function Example() {
  const [ids, setIds] = useState<string[]>([])
  return (
    <SeatPicker title="Matinée" rows={rows} selectedIds={ids}
      onChange={setIds} limit={2} locale="en" />
  )
}
```

| Prop | Type and behavior |
| --- | --- |
| `title`, `subtitle?` | Strings. Supply a performance name and optionally a venue or time. |
| `rows` | `SeatRows`, a matrix starting with the row closest to the stage. Each seat needs a unique, nonblank string `id`. An optional string `label` defaults to the ID. The boolean `occupied` defaults to `false`. Use `null` for a gap and an entirely empty column for an aisle. |
| `selectedIds` | A controlled `readonly string[]`. Pass `[]` to reset. |
| `onChange` | `(ids: string[]) => void`. Reports a new array on selection, deselection or clearing. The display reflects the IDs supplied by the parent. Moving focus alone never calls it. |
| `limit?` | A number, default 2. Fractions round down. Negative and nonfinite values count as zero. Lowering the limit keeps existing choices, which you can remove or clear. |
| `disabled?` | A boolean, default `false`. When set, prevents selecting, deselecting and clearing. |
| `locale?` | Built-in prompts support `zh` (default), `en`, `ja`, `ko` and `tr`. The caller provides the event title and seat labels. |

Only the first occurrence of a seat ID is displayed. Selection ignores duplicates, missing seats and taken seats. Pass a new array when the layout changes. Wide rows scroll horizontally within the seating grid.

## Verify parent updates

- Focus B3 and pass a new seating plan that swaps B3 and B4 in the same row. Focus should follow B3. Space should toggle B3 alone. Reordering must leave focus in another picker or input if it is there.
- With B3 and B4 selected, lower `limit` from 2 to 1. The message should say to remove two seats to switch. Removing one puts the selection exactly at the limit. Removing the second makes room for another seat.
- Set `limit` to zero. The keyboard prompt for selecting seats disappears. Existing choices can still be removed individually or cleared together. New choices are blocked.

The original design, graphics and sample data are available under the [MIT license](../LICENSE). See the [design checklist](../../docs/design.en.md) and [component manifest](component.json).

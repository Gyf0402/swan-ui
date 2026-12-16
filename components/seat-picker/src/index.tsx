import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { layout, neighbor, type Place, type SeatRows } from './layout'
import { labels } from './labels'
import './style.css'

export type { Seat, SeatRows } from './layout'

export type SeatPickerProps = {
  title: string
  subtitle?: string
  rows: SeatRows
  selectedIds: readonly string[]
  onChange: (ids: string[]) => void
  limit?: number
  disabled?: boolean
  locale?: keyof typeof labels
}

function Mark({ selected }: { selected: boolean }) {
  return (
    <svg className="sp-mark" viewBox="0 0 16 16" aria-hidden="true">
      <path d={selected ? 'm4 8 2.7 2.7L12 5' : 'm5 5 6 6m0-6-6 6'} />
    </svg>
  )
}

export function SeatPicker({
  title, subtitle, rows, selectedIds, onChange, limit = 2, disabled = false, locale = 'zh',
}: SeatPickerProps) {
  const t = labels[locale]
  const id = useId()
  const { seats, available, tracks, columns, grid } = useMemo(() => layout(rows), [rows])
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const focused = useRef<string | null>(null)
  const [cursor, setCursor] = useState<string>()
  const byId = new Map(available.map(s => [s.id, s]))
  const selected = [...new Set(selectedIds)].filter(key => byId.has(key))
  const active = cursor && byId.has(cursor) ? cursor : selected[0] ?? available[0]?.id
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0
  const capacity = Math.min(count, available.length)
  const full = selected.length >= capacity
  const showKeys = !disabled && capacity > 0
  const excess = selected.length - count
  const status = !seats.length ? t.empty : !available.length ? t.sold
    : disabled ? t.disabled
    : count === 0 ? t.zero
    : excess > 0 ? t.over(count, excess + 1)
    : full ? t.full : t.left(capacity - selected.length)

  // Moving a seat between rows can remount its button. A remembered Tab stop
  // alone does not mean this instance still owns keyboard focus.
  useLayoutEffect(() => {
    if (!focused.current) return
    const target = buttons.current.get(focused.current)
    if (!target || target.disabled) {
      focused.current = null
      return
    }
    if (target.ownerDocument.activeElement === target.ownerDocument.body) target.focus()
  }, [rows, disabled])

  function toggle(seat: Place) {
    if (disabled || seat.occupied) return
    if (selected.includes(seat.id)) onChange(selected.filter(key => key !== seat.id))
    else if (!full) onChange([...selected, seat.id])
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, seat: Place) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = neighbor(grid, seat, event.key)
    if (next) buttons.current.get(next.id)?.focus()
  }

  return (
    <section className="swan-seat-picker" lang={locale} dir="ltr" aria-labelledby={id}>
      <header className="sp-heading">
        <svg className="sp-ticket" viewBox="0 0 44 44" aria-hidden="true">
          <g transform="rotate(-14 22 22)" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M9 15q0-2 2-2h22q2 0 2 2v4a3 3 0 0 0 0 6v4q0 2-2 2H11q-2 0-2-2v-4a3 3 0 0 0 0-6Z" />
            <path d="M27 13v18" strokeDasharray="3 2" />
            <path d="M14 22h2l1.5-4 2 8 1.5-4h2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
        <div>
          <strong id={id}>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
      </header>

      {seats.length > 0 && <>
        <div className="sp-stage">
          <svg aria-hidden="true" viewBox="0 0 320 22" preserveAspectRatio="none">
            <path d="M2 20Q160 -14 318 20" />
          </svg>
          <span>{t.stage}</span>
        </div>
        <div className="sp-scroll">
          <div role="grid" aria-label={title} aria-describedby={showKeys ? id + '-keys' : id + '-state'} aria-multiselectable="true"
            aria-disabled={disabled || !available.length} aria-colcount={columns} className="sp-map">
            {grid.map((line, row) => (
              <div key={row} role={line.some(Boolean) ? 'row' : 'presentation'} className="sp-row" style={{ gridTemplateColumns: tracks }}>
                {line.map((seat, col) => {
                  if (!seat) return <span key={col} role="presentation" />
                  const chosen = selected.includes(seat.id)
                  const blocked = !seat.occupied && !chosen && (full || disabled)
                  const label = seat.label?.trim() || seat.id
                  return (
                    <div role="gridcell" key={'seat-' + seat.id} aria-selected={chosen} aria-colindex={col + 1}>
                      <button
                        ref={node => {
                          if (node) buttons.current.set(seat.id, node)
                          else buttons.current.delete(seat.id)
                        }}
                        type="button"
                        className="sp-seat"
                        tabIndex={seat.id === active ? 0 : -1}
                        disabled={disabled || seat.occupied}
                        aria-disabled={blocked || undefined}
                        aria-label={label + ' · ' + (seat.occupied ? t.occupied : chosen ? t.selected : t.open)}
                        aria-pressed={chosen}
                        aria-describedby={blocked ? id + '-state' : undefined}
                        data-occupied={seat.occupied || undefined}
                        onClick={() => toggle(seat)}
                        onFocus={() => {
                          focused.current = seat.id
                          setCursor(seat.id)
                        }}
                        onBlur={() => { focused.current = null }}
                        onKeyDown={event => move(event, seat)}
                      >
                        <span className="sp-back">
                          {label}
                          {(seat.occupied || chosen) && <Mark selected={chosen} />}
                        </span>
                      </button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="sp-legend" aria-hidden="true">
          <span><i />{t.open}</span>
          <span><i className="sp-on"><Mark selected /></i>{t.selected}</span>
          <span><i className="sp-off"><Mark selected={false} /></i>{t.occupied}</span>
        </div>
        <p id={id + '-keys'} className="sp-keys">{showKeys ? t.keys : ''}</p>
      </>}

      <footer className="sp-footer">
        <div role="status" aria-atomic="true">
          <strong>{t.selected} {selected.length}{selected.length > 0 && ' · ' + selected.map(key => byId.get(key)?.label?.trim() || key).join(', ')}</strong>
          <span id={id + '-state'}>{status}</span>
        </div>
        <button className="sp-clear" type="button" disabled={disabled || !selected.length}
          onClick={() => {
            buttons.current.get(active)?.focus()
            onChange([])
          }}>
          {t.clear}
        </button>
      </footer>
    </section>
  )
}

const plan = [
  [null, 'A2', 'A3', null, 'A4', 'A5', null],
  ['B1', 'B2', 'B3', null, 'B4', 'B5', 'B6'],
  ['C1', 'C2', 'C3', null, 'C4', 'C5', 'C6'],
  ['D1', 'D2', 'D3', null, 'D4', 'D5', 'D6'],
  ['E1', 'E2', 'E3', null, 'E4', 'E5', 'E6'],
]
const rows = plan.map(line => line.map(id => id ? {
  id, occupied: id.startsWith('C') || ['A3', 'B1', 'B5', 'D2', 'D6', 'E5'].includes(id),
} : null))

export default function Demo() {
  const [selected, setSelected] = useState(['B3'])
  return (
    <div className="swan-seat-picker-demo">
      <SeatPicker title="弦乐之夜" subtitle="星桥小剧场 · 19:30" rows={rows}
        selectedIds={selected} onChange={setSelected} limit={2} />
    </div>
  )
}

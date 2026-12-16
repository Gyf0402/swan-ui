export type Seat = {
  id: string
  label?: string
  occupied?: boolean
}

export type SeatRows = readonly (readonly (Seat | null)[])[]
export type Place = Seat & { row: number; col: number }

export function layout(rows: SeatRows) {
  const seen = new Set<string>()
  const grid = rows.map((line, row) => line.map((seat, col) => {
    if (!seat?.id.trim() || seen.has(seat.id)) return null
    seen.add(seat.id)
    return { ...seat, row, col }
  }))
  const seats = grid.flat().filter((s): s is Place => s !== null)
  const available = seats.filter(s => !s.occupied)
  const columns = rows.reduce((n, line) => Math.max(n, line.length), 0)
  // Only an entirely empty column is an aisle. A missing seat keeps its place.
  const used = new Set(seats.map(s => s.col))
  const tracks = Array.from({ length: columns }, (_, i) =>
    used.has(i) ? 'minmax(max(44px, 2.75rem), 1fr)' : 'var(--sp-aisle)',
  ).join(' ')
  return { seats, available, tracks, columns, grid }
}

export function neighbor(grid: (Place | null)[][], from: Place, key: string) {
  const { row, col } = from
  const line = grid[row]
  if (key === 'Home' || key === 'End') {
    const open = line.filter(seat => seat && !seat.occupied)
    return key === 'Home' ? open[0] : open.at(-1)
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const step = key === 'ArrowLeft' ? -1 : 1
    for (let i = col + step; i >= 0 && i < line.length; i += step) {
      const seat = line[i]
      if (seat && !seat.occupied) return seat
    }
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const step = key === 'ArrowUp' ? -1 : 1
    for (let i = row + step; i >= 0 && i < grid.length; i += step) {
      let nearest: Place | undefined
      for (const seat of grid[i]) {
        if (!seat || seat.occupied) continue
        if (!nearest || Math.abs(seat.col - col) < Math.abs(nearest.col - col)) nearest = seat
      }
      if (nearest) return nearest
    }
  }
}

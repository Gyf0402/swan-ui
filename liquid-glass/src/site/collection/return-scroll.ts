// The router restores a history entry's scroll position once, in the layout
// effect that follows a browser back/forward. A gallery that paints its cards
// after the data arrives can still be a placeholder at that moment: the browser
// silently clamps scrollTo to the current document height and the router never
// tries again. A short list may also clamp the offset to a nonzero bottom.
// Only restore a nonzero offset when we observed that exact clamp during
// loading and the reader has not moved since.
export type EntryScroll = { scrollX?: number; scrollY?: number } | null | undefined
export type ListViewport = { top: number; height: number; viewport: number; clamped?: number }

export function resumeScroll(saved: EntryScroll, view: ListViewport): { top: number; left: number } | 'later' | undefined {
  const top = saved?.scrollY
  if (typeof top !== 'number' || !Number.isFinite(top) || top <= 0) return
  if (view.top !== 0 && (view.top !== view.clamped || view.top >= top)) return
  // Wait for the cards instead of asking the browser for an unreachable offset.
  if (view.height - view.viewport < top) return 'later'
  const left = saved?.scrollX
  return { top, left: typeof left === 'number' && Number.isFinite(left) ? left : 0 }
}

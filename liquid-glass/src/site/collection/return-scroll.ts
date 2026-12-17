// The router restores a history entry's scroll position once, in the layout
// effect that follows a browser back/forward. A gallery that paints its cards
// after the data arrives can still be a placeholder at that moment: the browser
// silently clamps scrollTo to the current document height and the router never
// tries again, so the list comes back at the top. `resumeScroll` answers only
// the question "may the gallery re-apply the saved offset itself": a positive
// entry offset, a page still at the top, and enough content to reach it. Every
// ordinary visit, filter, page change or language switch uses a new history
// entry without a saved offset, so none of them reach this branch.
export type EntryScroll = { scrollX?: number; scrollY?: number } | null | undefined
export type ListViewport = { top: number; height: number; viewport: number }

export function resumeScroll(saved: EntryScroll, view: ListViewport): { top: number; left: number } | 'later' | undefined {
  const top = saved?.scrollY
  if (typeof top !== 'number' || !Number.isFinite(top) || top <= 0) return
  // A moved page means the browser restored the entry or the reader scrolled.
  if (view.top !== 0) return
  // Wait for the cards instead of asking the browser for an unreachable offset.
  if (view.height - view.viewport < top) return 'later'
  const left = saved?.scrollX
  return { top, left: typeof left === 'number' && Number.isFinite(left) ? left : 0 }
}

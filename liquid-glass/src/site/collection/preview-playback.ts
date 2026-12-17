// Only an explicit catalog entry can opt into scripted playback. Never
// auto-click a new demo just because it has a button in its markup.
const cards = new Set([
  'switch', 'checkbox', 'range-slider', 'glass-tabs-basic', 'glass-button-clear',
  'glass-button-group-basic', 'glass-menu-basic', 'glass-dialog-basic', 'glass-toast-basic',
  'glass-dropdown-menu-basic', 'glass-popover-basic', 'glass-select-basic',
  'glass-input-basic', 'glass-search-basic', 'glass-slide-to-confirm-mirror',
  'glass-action-button-basic', 'glass-sweep-basic',
  'glass-card-basic', 'glass-badge-basic', 'glass-date-reel-basic', 'glass-accordion-basic',
])

export const cardDemo = (name: string) => cards.has(name)

export function playbackQueue(delay = 320) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let waiting: (() => void) | undefined
  let stop: (() => void) | undefined
  return {
    request(start: () => void, release: () => void) {
      clearTimeout(timer)
      waiting = release
      timer = setTimeout(() => {
        waiting = undefined
        if (stop !== release) stop?.()
        stop = release
        start()
      }, delay)
    },
    leave(release: () => void) {
      if (waiting === release) {
        clearTimeout(timer)
        waiting = undefined
      }
      if (stop === release) {
        stop = undefined
        release()
      }
    },
  }
}

const queue = playbackQueue()

export function bindCard(card: HTMLElement, setLive: (value: boolean) => void) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const hover = matchMedia('(any-hover: hover)')
  const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection
  let over = false
  let focus = false
  let onScreen = typeof IntersectionObserver === 'undefined'
  let touch = false
  const stop = () => setLive(false)
  const allowed = () => !reduce.matches && !document.hidden && onScreen && card.isConnected &&
    !connection?.saveData && !document.querySelector('dialog[open], [aria-modal="true"], [data-sweep]')
  const wantsPlayback = () => (focus || over) && allowed()
  const ready = () => {
    if (wantsPlayback()) setLive(true)
  }
  const sync = () => {
    if (wantsPlayback()) {
      queue.request(ready, stop)
      // Observe a real Escape even while typing in the search box. Do
      // not cancel its normal action or send keys back to the page.
      document.addEventListener('keydown', key, true)
    } else {
      document.removeEventListener('keydown', key, true)
      queue.leave(stop)
    }
  }
  const enter = (e: PointerEvent) => {
    touch = e.pointerType === 'touch'
    if (touch || !hover.matches || e.buttons) return
    over = true
    sync()
  }
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      touch = true
      over = focus = false
      sync()
    } else if (!(e.target instanceof Element && e.target.closest('h3 a'))) {
      over = false
      sync()
    }
  }
  const leave = () => {
    touch = false
    over = false
    if (!focus) sync()
  }
  const tab = (e: FocusEvent) => {
    focus = !touch && e.target instanceof Element && e.target.matches(':focus-visible')
    sync()
  }
  const blur = (e: FocusEvent) => {
    if (e.relatedTarget instanceof Node && card.contains(e.relatedTarget)) return
    focus = false
    touch = false
    if (!over) sync()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      focus = over = false
      sync()
    }
  }
  const bounds = onScreen ? undefined : new IntersectionObserver(entries => {
    const entry = entries.at(-1)
    if (entry && onScreen !== entry.isIntersecting) {
      onScreen = entry.isIntersecting
      sync()
    }
  })
  bounds?.observe(card)
  card.addEventListener('pointerenter', enter)
  card.addEventListener('pointerleave', leave)
  card.addEventListener('pointercancel', leave)
  card.addEventListener('pointerdown', down)
  card.addEventListener('focusin', tab)
  card.addEventListener('focusout', blur)
  document.addEventListener('visibilitychange', sync)
  reduce.addEventListener('change', sync)
  connection?.addEventListener?.('change', sync)
  return () => {
    queue.leave(stop)
    bounds?.disconnect()
    card.removeEventListener('pointerenter', enter)
    card.removeEventListener('pointerleave', leave)
    card.removeEventListener('pointercancel', leave)
    card.removeEventListener('pointerdown', down)
    card.removeEventListener('focusin', tab)
    card.removeEventListener('focusout', blur)
    document.removeEventListener('keydown', key, true)
    document.removeEventListener('visibilitychange', sync)
    reduce.removeEventListener('change', sync)
    connection?.removeEventListener?.('change', sync)
  }
}

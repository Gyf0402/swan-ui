const controlsSelector = [
  'button', '[role="button"]', '[role="switch"]', '[role="checkbox"]', '[role="radio"]',
  '[role="tab"]', '[role="slider"]', 'input:not([type="hidden"]):not([type="file"])',
].join(', ')

const openers = new Set([
  'glass-dialog-basic', 'glass-dropdown-menu-basic', 'glass-menu-basic',
  'glass-popover-basic', 'glass-select-basic',
])
const selfAnimating = new Set([
  'glass-badge-basic', 'glass-card-basic', 'glass-carousel-vertical', 'glass-slide-to-confirm-mirror',
])

export function startPreviewAutoplay(name: string, host: HTMLElement): () => void {
  if (selfAnimating.has(name)) return () => {}
  let cancelled = false
  let cursor = 0
  const timers = new Set<number>()
  const wait = (ms: number) => new Promise<void>(resolve => {
    const id = window.setTimeout(() => {
      timers.delete(id)
      resolve()
    }, ms)
    timers.add(id)
  })
  const controls = () => Array.from(host.querySelectorAll<HTMLElement>(controlsSelector)).filter(el => {
    const input = el as HTMLInputElement
    return !input.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getClientRects().length > 0
  })
  const escape = () => {
    const event = () => new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
    const active = document.activeElement
    if (active instanceof HTMLElement) active.dispatchEvent(event())
    document.dispatchEvent(event())
  }
  const setInput = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    if (!setter) return
    input.focus()
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  const run = async () => {
    await wait(650)
    let typed = false
    let rangeHigh = false
    while (!cancelled) {
      const list = controls()
      if (!list.length) {
        await wait(500)
        continue
      }
      if (openers.has(name)) {
        const trigger = list.find(el => el.hasAttribute('aria-haspopup') || el.getAttribute('role') === 'combobox') ?? list[0]
        trigger.click()
        await wait(1500)
        if (!cancelled) escape()
        await wait(650)
        continue
      }
      const el = list[cursor++ % list.length]
      if (el instanceof HTMLInputElement) {
        if (['checkbox', 'radio'].includes(el.type)) {
          el.click()
        } else if (el.type === 'range') {
          const min = Number(el.min || 0)
          const max = Number(el.max || 100)
          rangeHigh = !rangeHigh
          setInput(el, String(rangeHigh ? min + (max - min) * 0.75 : min + (max - min) * 0.25))
        } else {
          typed = !typed
          setInput(el, typed ? 'Liquid Glass' : '')
        }
      } else {
        el.click()
        if (name === 'glass-button-group-basic') escape()
      }
      await wait(1150)
    }
  }
  void run()
  return () => {
    cancelled = true
    for (const id of timers) window.clearTimeout(id)
    timers.clear()
  }
}

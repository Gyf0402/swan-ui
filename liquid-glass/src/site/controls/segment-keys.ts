import type { KeyboardEvent } from 'react'

// UI SDK handles arrow keys and activation. Preserve Home and End for the
// editors without stealing shortcuts from their inputs or neighbouring menus.
export function segmentKeys(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      event.nativeEvent.isComposing || (event.key !== 'Home' && event.key !== 'End')) return
  const item = event.target instanceof Element ? event.target.closest('[role=radio]') : null
  const group = item?.closest('[role=radiogroup]')
  if (!group || !event.currentTarget.contains(group)) return
  const items = group.querySelectorAll<HTMLElement>('[role=radio]:not(:disabled):not([aria-disabled=true])')
  const target = items[event.key === 'Home' ? 0 : items.length - 1]
  if (!target) return
  event.preventDefault()
  target.focus({ preventScroll: true })
  if (target.getAttribute('aria-checked') !== 'true') target.click()
}

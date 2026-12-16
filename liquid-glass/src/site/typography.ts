import { useSyncExternalStore } from 'react'

import {
  FONT_FAMILIES,
  FONT_KEY,
  FONT_SIZES,
  FONT_SIZE_KEY,
  fontFamilyFrom,
  fontSizeFrom,
  type FontFamily,
  type FontSize,
} from './i18n'

export { FONT_FAMILIES, FONT_SIZES, fontFamilyFrom, fontSizeFrom, type FontFamily, type FontSize }

const listeners = new Set<() => void>()
let synced = false

function notify() {
  listeners.forEach((listener) => listener())
}

function applyFont(font: FontFamily) {
  if (font === 'default') document.documentElement.removeAttribute('data-font')
  else document.documentElement.setAttribute('data-font', font)
}

function applySize(size: FontSize) {
  if (size === 'default') document.documentElement.removeAttribute('data-font-size')
  else document.documentElement.setAttribute('data-font-size', size)
}

function ensureSync() {
  if (synced || typeof window === 'undefined') return
  synced = true
  window.addEventListener('storage', (event) => {
    if (event.key === null) {
      applyFont('default')
      applySize('default')
      notify()
    } else if (event.key === FONT_KEY) {
      applyFont(fontFamilyFrom(event.newValue))
      notify()
    } else if (event.key === FONT_SIZE_KEY) {
      applySize(fontSizeFrom(event.newValue))
      notify()
    }
  })
}

function subscribe(cb: () => void) {
  ensureSync()
  listeners.add(cb)
  return () => listeners.delete(cb)
}

const readFont = (): FontFamily => fontFamilyFrom(document.documentElement.getAttribute('data-font'))
const readSize = (): FontSize => fontSizeFrom(document.documentElement.getAttribute('data-font-size'))

/** The page font family, held on <html data-font> (set before paint by the head script). */
export function useFontFamily(): [FontFamily, (font: FontFamily) => void] {
  const font = useSyncExternalStore(subscribe, readFont, () => 'default' as FontFamily)
  return [font, setFontFamily]
}

/** The page font size preset, held on <html data-font-size> (set before paint by the head script). */
export function useFontSize(): [FontSize, (size: FontSize) => void] {
  const size = useSyncExternalStore(subscribe, readSize, () => 'default' as FontSize)
  return [size, setFontSize]
}

export function setFontFamily(font: FontFamily) {
  applyFont(font)
  try {
    if (font === 'default') localStorage.removeItem(FONT_KEY)
    else localStorage.setItem(FONT_KEY, font)
  } catch {}
  notify()
}

export function setFontSize(size: FontSize) {
  applySize(size)
  try {
    if (size === 'default') localStorage.removeItem(FONT_SIZE_KEY)
    else localStorage.setItem(FONT_SIZE_KEY, size)
  } catch {}
  notify()
}

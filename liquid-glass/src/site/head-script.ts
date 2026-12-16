import { DEFAULT_LOCALE, ENTERED_KEY, FONT_FAMILIES, FONT_KEY, FONT_SIZES, FONT_SIZE_KEY, LOCALES, LOCALE_KEY, THEME_KEY } from './i18n.ts'

/**
 * Inline, render-blocking <head> script (runs before first paint):
 * 1. Theme: the stored choice, else the system preference → <html data-theme>. No flash.
 * 2. Typography: stored font family and size preset → <html data-font> / <html data-font-size>.
 * 3. Reopen the landing page in the selected language. Document links retain
 *    their own language. File previews use the same logic in the hash router.
 */
/** The page's background (--background in styles.css), for the browser's bars (meta theme-color). */
export const BAR = { light: '#fbfbfc', dark: '#08090a' }

export function headScript(): string {
  const others = LOCALES.filter((l) => l !== DEFAULT_LOCALE)
  const customFonts = FONT_FAMILIES.filter((f) => f !== 'default')
  const customSizes = FONT_SIZES.filter((s) => s !== 'default')
  return (
    '(function(){try{' +
    `var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});` +
    'if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";' +
    'document.documentElement.setAttribute("data-theme",t);document.documentElement.style.colorScheme=t;' +
    'if(location.pathname!=="/admin"&&location.pathname!=="/admin/"){' +
    `var f=localStorage.getItem(${JSON.stringify(FONT_KEY)});` +
    `if(${JSON.stringify(customFonts)}.includes(f))document.documentElement.setAttribute("data-font",f);` +
    `var s=localStorage.getItem(${JSON.stringify(FONT_SIZE_KEY)});` +
    `if(${JSON.stringify(customSizes)}.includes(s))document.documentElement.setAttribute("data-font-size",s);}` +
    // The browser's bars follow the chosen theme, not only the system's (the metas come after this script).
    `document.addEventListener("DOMContentLoaded",function(){var m=document.querySelectorAll('meta[name="theme-color"]');for(var j=0;j<m.length;j++)m[j].setAttribute("content",t==="dark"?${JSON.stringify(BAR.dark)}:${JSON.stringify(BAR.light)})});` +
    `try{if(sessionStorage.getItem(${JSON.stringify(ENTERED_KEY)}))document.documentElement.setAttribute("data-entered","")}catch(e){}` +
    `var l=localStorage.getItem(${JSON.stringify(LOCALE_KEY)});` +
    `if(location.pathname==="/"&&${JSON.stringify(others)}.includes(l)){` +
    'document.documentElement.style.visibility="hidden";location.replace("/"+l+location.search+location.hash)}' +
    '}catch(e){}})()'
  )
}

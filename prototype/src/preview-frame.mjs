import { previewCache } from './compile-snapshot.mjs'
import { registryStyles } from './preview-styles.mjs'
import { requiredInputs } from './preview-inputs.mjs'
import { registry } from './preview-registry.mjs'
import { offlineHdriNames } from './preview-assets.mjs'

export const policy = [
  "sandbox allow-scripts", "frame-ancestors 'self'", "default-src 'none'", "base-uri 'none'",
  "form-action 'none'", "object-src 'none'", "frame-src 'none'", "navigate-to 'none'",
  "script-src 'unsafe-inline' 'wasm-unsafe-eval'", "style-src 'unsafe-inline'",
  "font-src data: blob:", "img-src data: blob:", "media-src data: blob:",
  "connect-src data: blob:", "worker-src blob:",
].join('; ')

const bootstrap = [
  'window.swanState = (ready,reason) => { parent.postMessage(ready ? "swan:ready" : {type:"swan:unavailable",reason:reason||"runtime"},"*") };',
  'window.addEventListener("error", event => {if(event.error && !document.getElementById("stage")?.childElementCount) window.swanState(false)});',
  'document.addEventListener("click", event => {if(event.target?.closest?.("a,area")) event.preventDefault()}, true);',
  'document.addEventListener("auxclick", event => {if(event.target?.closest?.("a,area")) event.preventDefault()}, true);',
  'document.addEventListener("submit", event => event.preventDefault(), true);',
  'try { Object.defineProperty(window,"open",{value:()=>null,configurable:false}); } catch {}',
  'window.__swanSample="";window.__swanHdr=new Set('+JSON.stringify(offlineHdriNames)+');',
  '(function(){const native=window.fetch?.bind(window);if(!native)return;window.fetch=(input,init)=>{try{const raw=typeof input==="string"?input:input?.url||"";const match=raw.match(/\\/([a-z0-9_]+_1k\\.hdr)(?:$|[?#])/i);if(match&&window.__swanHdr.has(match[1])){window.__swanSample="hdr";return native("/preview-assets/hdri/"+match[1],init)}}catch{}return native(input,init)}})();',
].join('\n')

export function frames(library,{poster:allowPoster=false}={}) {
  const build = previewCache(registry(id=>library.get(id)))
  return async (item,tile) => {
    // These entries export a single looping video. Avoid loading all the MP4s in the grid.
    const source = item.files.length===1 && item.files[0].content
    const poster = allowPoster && tile && source && source.includes('function AsciiArt(')
      && source.match(/poster=\{"(https:\/\/assets\.21st\.dev\/ascii-recipes\/thumbnails\/[a-zA-Z0-9_\/-]+\.(?:webp|png|jpe?g))"\}/)?.[1]
    if (poster) return '<!doctype html><meta charset="utf-8"><style>body{margin:0}img{display:block;width:100vw;height:100vh;object-fit:cover}</style>'+
      '<script>'+bootstrap+'</script><img alt="" onload="swanState(true)" onerror="swanState(false)" src="'+poster+'">'
    const bundle = await build(item)
    const escapeClosingTags = text => text.replace(/<\/(style|script)/gi,'<\\/$1')
    const css = escapeClosingTags((bundle?.styles || '')+'\n'+registryStyles(item))
    const fields=bundle?.code ? requiredInputs(item) : {}
    const alt = bundle?.code ? requiredInputs(item,true) : {}
    const extra = Object.fromEntries(Object.entries(alt).filter(([key,value])=>JSON.stringify(fields[key])!==JSON.stringify(value)))
    const js = 'window.__swanExtra='+JSON.stringify(extra).replaceAll('<','\\u003c')+';window.__swanInputs='+JSON.stringify(fields).replaceAll('<','\\u003c')+';'+escapeClosingTags(bundle?.code || 'window.swanState(false,"compile")')
    return '<!doctype html><html lang="en"'+(tile?' data-tile':'')+'><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style>'+
      '<body><div id="stage"></div><script>'+bootstrap+'</script><script>'+js+'</script></body></html>'
  }
}

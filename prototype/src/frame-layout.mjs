import { localFonts } from './preview-fonts.mjs'
import { previewScroll } from './preview-scroll.mjs'

// This function runs only in an opaque browser frame. Keep the original layout viewport
// stable while fitting the rendered page, including elements sized in vh/vw.
function observePreview(site, tile, fallback) {
  const root = document.documentElement
  let fit = true
  let timer
  let sent = false
  let scaled = false
  let scrolling = false
  let previous = ''
  const original = {}
  const keys = ['transform','transform-origin','overflow','scrollbar-width']
  function restore() {
    if (!scaled) return
    for (const prop of keys) root.style.setProperty(prop,...original[prop])
    scaled = false
  }
  function layout() {
    const body = document.body
    if (!body) return
    restore()
    if (site && !sent && (body.querySelector('img,canvas,video,svg,main,section,header,div,button,p,h1,nav') || body.innerText.trim())) {
      sent=true
      parent.postMessage('swan:ready','*')
    }
    if (!fit || scrolling) return
    const stage = site ? body : document.getElementById('stage')
    if (!stage) return
    const w=innerWidth, h=innerHeight
    const bounds = stage.getBoundingClientRect()
    let left=Math.min(0,bounds.left), top=Math.min(0,bounds.top)
    let right=Math.max(w,stage.scrollWidth,Math.round(bounds.right))
    let bottom=Math.max(h,stage.scrollHeight,Math.round(bounds.bottom))
    // For a multi-section website the viewport, not the entire document, goes
    // inside the preview. Leave native scrolling, sticky elements and lazy media
    // alone. Stay in this mode across reflows so late images can't reset scroll.
    if (site && h > 0 && Math.max(bottom, root.scrollHeight) > h + Math.max(96,h*.15)) {
      scrolling=true
      if (!tile) parent.postMessage('swan:flow','*')
      return
    }
    if (!site) {
      for (const c of stage.children) {
        const rect=c.getBoundingClientRect()
        if (!rect.width || !rect.height) continue
        top=Math.min(rect.top,top)
        left=Math.min(rect.left,left)
        right=Math.max(rect.right,right)
        bottom=Math.max(rect.bottom,bottom)
      }
    }
    const ratio=Math.min(1,w/Math.max(1,right-left),h/Math.max(1,bottom-top))
    if (ratio < 0.999 || tile || site) {
      for (const prop of keys) original[prop]=[root.style.getPropertyValue(prop),root.style.getPropertyPriority(prop)]
      scaled = true
      root.style.setProperty('overflow','clip','important')
      root.style.setProperty('scrollbar-width','none','important')
      if (ratio < 0.999) {
        const x=(w-(right-left)*ratio)/2-left*ratio
        const y=(h-(bottom-top)*ratio)/2-top*ratio
        root.style.setProperty('transform-origin','0 0','important')
        root.style.setProperty('transform','translate('+x+'px,'+y+'px) scale('+ratio+')','important')
        for (const el of document.querySelectorAll('img[loading=lazy]')) el.loading='eager'
      }
      if (scrollY || scrollX) scrollTo({top:0,left:0,behavior:'instant'})
    }
  }
  function queue() {
    if (timer || (sent && (!fit || scrolling))) return
    timer = setTimeout(()=>{timer=0;layout()},90)
  }
  addEventListener('message', event=>{
    if (event.source!==parent || !['swan:fit','swan:natural'].includes(event.data)) return
    fit=event.data==='swan:fit'
    // A cached frame can finish before the host attaches its message listener.
    if (site && sent) parent.postMessage('swan:ready','*')
    if (scrolling && !tile && fit) parent.postMessage('swan:flow','*')
    layout()
  })
  document.addEventListener('error',event=>{
    const el=event.target
    if (!(el instanceof HTMLImageElement || el instanceof HTMLMediaElement)) return
    const alternate=fallback[el.currentSrc] || fallback[el.src]
    if (!alternate || el.dataset.swanTried) return
    el.dataset.swanTried='1'
    el.removeAttribute('srcset')
    el.src=alternate
    event.stopImmediatePropagation()
  },true)
  addEventListener('resize',queue)
  document.addEventListener('load',queue,true)
  document.addEventListener('DOMContentLoaded',()=>{
    const observer=new ResizeObserver(()=>{
      const target=site?document.body:document.getElementById('stage')
      if (!target) return
      const next=[target.offsetWidth,target.offsetHeight,target.scrollWidth,target.scrollHeight].join('/')
      if (next!==previous) {previous=next;queue()}
    })
    observer.observe(document.body)
    if (!site && document.getElementById('stage')) observer.observe(document.getElementById('stage'))
    layout()
    document.fonts?.ready.then(queue)
    for (const delay of [220,800,2000,3800]) setTimeout(queue,delay)
  })
}

export function fitDocument(source,media,{site=false,tile=false}={}) {
  const {html,fallback}=media.localize(localFonts(source))
  const args=JSON.stringify(fallback).replaceAll('<','\\u003c')
  const script=previewScroll+'<script>('+observePreview.toString()+')('+site+','+tile+','+args+')</script>'
  const anchor=/<head(?:\s[^>]*)?>|<meta charset="utf-8">/i
  return anchor.test(html) ? html.replace(anchor,tag=>tag+script) : script+html
}

export function assetPolicy(csp,origin,base){
  const local=origin+'/preview-assets/'+(base?.startsWith('https://')?' '+base:'')
  return csp.replace(/(img-src|media-src|font-src|connect-src) /g,(_,rule)=>rule+' '+local+' ')
}

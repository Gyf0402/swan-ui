import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { build, transform } from 'esbuild'
import { parse, serialize } from 'parse5'
import { compile } from 'tailwindcss'
import { Scanner } from '@tailwindcss/oxide'

const require = createRequire(import.meta.url)
const root = join(import.meta.dirname, '..')
const scripts = new Map()

// Only isolated frames can execute a site. Scripts are bundled below and media
// is served from the local preview cache. A page can no longer use image,
// font, stylesheet or fetch URLs to contact arbitrary third-party origins.
export const sitePolicy = [
  'sandbox allow-scripts', "frame-ancestors 'self'", "default-src 'none'", "base-uri 'none'", "form-action 'none'",
  "script-src 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'unsafe-inline'", 'img-src data: blob:', 'media-src data: blob:', 'font-src data: blob:',
  'worker-src blob:', 'connect-src data: blob:', "navigate-to 'none'",
].join('; ')

const text = node => node.childNodes.map(c => c.value ?? '').join('')
const attr = (node, name) => node.attrs.find(a => a.name === name)?.value
const remove = node => { node.parentNode.childNodes = node.parentNode.childNodes.filter(n => n!==node) }
function setAttr(node, name, value) {
  node.attrs = node.attrs.filter(a => a.name!==name)
  node.attrs.push({name,value})
}
function setText(node, value) {
  node.childNodes = [{nodeName:'#text', parentNode:node, value:value.replace(/<\/(script|style)/gi, '<\\/$1')}]
}
function inject(parent, tag, value, first = false) {
  const node = {nodeName:tag, tagName:tag, namespaceURI:parent.namespaceURI, attrs:[], childNodes:[], parentNode:parent}
  setText(node,value)
  if (first) parent.childNodes.unshift(node)
  else parent.childNodes.push(node)
}
function find(doc) {
  const found = []
  const queue = [doc]
  while(queue.length) {
    const node = queue.pop()
    if (node.tagName) found.push(node)
    for (let i=(node.childNodes?.length ?? 0)-1;i>=0;i--) queue.push(node.childNodes[i])
  }
  return found
}

// The resolver only sees known local distribution files, never a path supplied
// by a snapshot. No page JavaScript, plugin or Tailwind config is run by Node.
const localFiles = new Map([
  ['lenis.min.js','lenis/dist/lenis.min.js'],
  ['hls.min.js','hls.js/dist/hls.min.js'],
  ['matter.min.js','matter-js/build/matter.min.js'],
  ['mp4box.all.min.js','mp4box/dist/mp4box.all.min.js'],
  ['swiper-bundle.min.js','swiper/swiper-bundle.min.js'],
  ['qrcode.min.js','qrcode-generator/dist/qrcode.js'],
  ['index.min.js','split-type/umd/index.min.js'],
  ['flickity.pkgd.min.js','flickity/dist/flickity.pkgd.min.js'],
  ['locomotive-scroll.min.js','locomotive-scroll/bundled/locomotive-scroll.min.js'],
])
for (const name of ['gsap','ScrollTrigger','CustomEase','SplitText','Flip','InertiaPlugin','DrawSVGPlugin','ScrollToPlugin','ScrambleTextPlugin','EasePack']) {
  localFiles.set(name+'.min.js','gsap/dist/'+name+'.min.js')
}
// The two model-viewer scenes use an older release tied to another version
// of Three. Render their GLB files with the local Three runtime instead.
const modelViewer = `
  import * as T from 'three';
  import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
  import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
  import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
  customElements.define('model-viewer',class extends HTMLElement {
    async connectedCallback() {
      const ready = () => this.dispatchEvent(new Event('load'));
      const progress = totalProgress => this.dispatchEvent(new CustomEvent('progress',{detail:{totalProgress}}));
      try {
        const renderer = new T.WebGLRenderer({alpha:true,antialias:true});
        this.append(renderer.domElement);
        renderer.setPixelRatio(Math.min(devicePixelRatio,2));
        renderer.toneMapping=T.ACESFilmicToneMapping;
        renderer.toneMappingExposure=Number(this.getAttribute('exposure')) || 1;
        const scene=new T.Scene(), camera=new T.PerspectiveCamera(parseFloat(this.getAttribute('field-of-view'))||30);
        scene.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
        const controls=new OrbitControls(camera,renderer.domElement);
        controls.enablePan=false;
        controls.enableZoom=false;
        controls.autoRotate=this.hasAttribute('auto-rotate');
        controls.autoRotateSpeed=(parseFloat(this.getAttribute('rotation-per-second'))||12)/6;
        const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        const gltf=await loader.loadAsync(this.getAttribute('src'),e=>{if(e.total) progress(e.loaded/e.total)});
        const model=gltf.scene;
        scene.add(model);
        const sphere=new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere());
        model.position.sub(sphere.center);
        const resize=()=>{
          const w=this.clientWidth||innerWidth, h=this.clientHeight||innerHeight;
          renderer.setSize(w,h);
          camera.aspect=w/h;
          this.radius=sphere.radius*1.07/(Math.sin(camera.fov*Math.PI/360)*Math.min(1,camera.aspect));
          camera.near=this.radius/500;
          camera.far=this.radius*10;
          camera.updateProjectionMatrix();
          this.cameraOrbit=this.getAttribute('camera-orbit')||'0deg 65deg auto';
        };
        this.camera=camera;
        resize();
        new ResizeObserver(resize).observe(this);
        renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
        progress(1);
        ready();
      } catch {
        this.dispatchEvent(new Event('error'));
        this.closest('body')?.classList.add('loaded');
      }
    }
    set cameraOrbit(v){
      if(!this.camera) return;
      const [theta,phi]=v.split(' ').map(s=>parseFloat(s)*Math.PI/180);
      this.camera.position.setFromSphericalCoords(this.radius,Math.max(.001,phi),theta);
      this.camera.lookAt(0,0,0);
    }
  });
`
const snippets = new Map([
  ['model-viewer.min.js',modelViewer],
  ['three.min.js','import * as THREE from "three"; window.THREE={...THREE,sRGBEncoding:THREE.SRGBColorSpace};'],
  ['GLTFLoader.js','import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js"; THREE.GLTFLoader=GLTFLoader;'],
  ['OrbitControls.js','import {OrbitControls} from "three/addons/controls/OrbitControls.js"; THREE.OrbitControls=OrbitControls;'],
  ['react.production.min.js','import React from "react"; import * as dom from "react-dom"; import {createRoot} from "react-dom/client"; window.React=React;window.ReactDOM={...dom,createRoot,render:(n,e)=>createRoot(e).render(n)};'],
  ['spline-viewer.js','import "@splinetool/viewer";'],
])
async function localScript(src) {
  const url = new URL(src)
  if (url.protocol!=='https:' || !['cdn.jsdelivr.net','cdnjs.cloudflare.com','unpkg.com'].includes(url.hostname)) return ''
  const name = url.pathname.split('/').pop()
  if (scripts.has(name)) return scripts.get(name)
  if (localFiles.has(name)) {
    const value = readFileSync(join(root,'node_modules',localFiles.get(name)), 'utf8')
    scripts.set(name,value)
    return value
  }
  if (!snippets.has(name)) return ''
  const code = bundle(snippets.get(name),'iife')
  scripts.set(name,code)
  return code
}

const allowedModule = /^(?:three|three\/addons\/[\w-]+\/[\w.-]+\.js|lenis|gsap|gsap\/(?:ScrollTrigger|ScrollSmoother|SplitText)\.js)$/
function mapDependency(path) {
  if (allowedModule.test(path)) return path
  if (path==='lil-gui') return 'three/addons/libs/lil-gui.module.min.js'
  if (path==='rapier') return '@dimforge/rapier3d-compat'
  if (/^https:\/\/unpkg\.com\/lenis@[\d.]+\/dist\/lenis\.mjs$/.test(path)) return 'lenis'
  if (/^https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/three@[\d.]+\/build\/three\.module(?:\.min)?\.js$/.test(path)) return 'three'
  if (/^https:\/\/unpkg\.com\/meshoptimizer@[\d.]+\/meshopt_simplifier\.module\.js$/.test(path)) return 'three/addons/libs/meshopt_simplifier.module.js'
}
async function bundle(source, format, imports = {}) {
  const trusted = format==='iife'
  const result = await build({
    ...(trusted ? {stdin:{contents:source,resolveDir:root}} : {entryPoints:['site-entry']}),
    format, write:false, bundle:true, minify:true, logLevel:'silent', target:'es2022', platform:'browser',
    define:{'process.env.NODE_ENV':'"production"'},
    plugins:trusted ? [] : [{name:'isolated-site',setup(api){
      api.onResolve({filter:/^site-entry$/},()=>({path:'site-entry',namespace:'site'}))
      api.onResolve({filter:/.*/, namespace:'site'},({path,kind})=>{
        const dependency = mapDependency(path)
        if (dependency) return api.resolve(dependency,{kind,resolveDir:root})
        if (Object.hasOwn(imports,path)) return {path,namespace:'site'}
        return {errors:[{text:'Missing local module'}]}
      })
      api.onLoad({filter:/.*/, namespace:'site'},({path})=>({contents:path==='site-entry'?source:imports[path],loader:'js'}))
    }}],
  })
  return result.outputFiles[0].text
}

function collectImports(scripts) {
  const imports = Object.create(null)
  for (const script of scripts) {
    if (attr(script,'type')!=='importmap') continue
    try {
      for (const [name,value] of Object.entries(JSON.parse(text(script)).imports)) {
        if (typeof value==='string' && /^data:text\/javascript;base64,/.test(value) && value.length<3_000_000) {
          imports[name] = Buffer.from(value.slice(value.indexOf(',')+1),'base64').toString('utf8')
        }
      }
    } catch { /* A malformed map does not affect independent scripts. */ }
    remove(script)
  }
  return imports
}
async function tailwind(html) {
  const extras = []
  // Read only literal font families used by the Tailwind CDN examples.
  for (const [,fonts] of html.matchAll(/fontFamily\s*:\s*\{([^{}]{1,2500})\}/g)) {
    for (const [,name,values] of fonts.matchAll(/['"]?([\w-]+)['"]?\s*:\s*\[([a-zA-Z0-9 .,'"-]{1,220})\]/g)) {
      const family = values.split(',').map(v=>v.trim().slice(1,-1)).join(',')
      extras.push('--font-'+name+':'+family+';')
    }
  }
  const base = readFileSync(require.resolve('tailwindcss/index.css'),'utf8')
  const sheet = await compile(base+'\n@theme {'+extras.join('')+'}')
  const classes = new Scanner({sources:[]}).scanFiles([{content:html,extension:'html'}]).filter(c=>c.length<=320)
  return sheet.build(classes)
}

// This helper runs only inside the opaque iframe. A stalled full-screen loader
// must not hide the usable page behind it when an optional asset is missing.
const bootstrap = String.raw`
(() => {
  document.addEventListener('click', event => {
    const anchor = event.target.closest?.('a[href]');
    if (anchor && !anchor.getAttribute('href').startsWith('#')) event.preventDefault();
  }, true);
  document.addEventListener('submit', e => e.preventDefault(), true);
  function reveal() {
    let blocked = false;
    for (const node of document.querySelectorAll('#loader,#preloader,#loading,#loading-screen,#loading-overlay,.loading-screen,.preloader,.loader,.loading-overlay,[data-preloader]')) {
      const b = node.getBoundingClientRect(), css = getComputedStyle(node);
      if (!['fixed','absolute'].includes(css.position) || b.width < innerWidth*.8 || b.height < innerHeight*.75 || b.top>innerHeight*.2 || b.bottom<innerHeight*.75) continue;
      node.style.setProperty('display','none','important');
      blocked = true;
    }
    if (blocked) {
      for (const root of [document.documentElement, document.body]) {
        root.classList.remove('is-loading','loading','preloading');
        if (root.scrollHeight > innerHeight) root.style.setProperty('overflow-y','auto','important');
      }
    }
    for (const el of document.querySelectorAll('body,main,#app,#root,#wrapper,.page-wrapper')) {
      const style = getComputedStyle(el);
      if (parseFloat(style.opacity)===0 || style.visibility==='hidden') {
        el.style.setProperty('opacity','1','important');
        el.style.setProperty('visibility','visible','important');
      }
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    for (const v of document.querySelectorAll('video[autoplay]')) {
      v.muted = true;
      v.playsInline = true;
      v.play().catch(()=>{});
    }
    setTimeout(reveal, 4500);
  }, {once:true});
})();
`

// Jack's portfolio has 21 dead decorative GIFs. Supply local graphic studies
// for those two marquees only, preserving the real project images and captions.
function graphicStudy(slug, index) {
  const [paper,ink,light,shade] = [
    ['#091420','#eefaff','#bbfff3','#008798'],
    ['#ebf84d','#191f26','#4b6067','#0c1523'],
    ['#081222','#eef4ff','#ffbde0','#5632f9'],
    ['#ecece8','#141319','#ff6b42','#661934'],
    ['#081312','#f9f9eb','#d6fd64','#1c584b'],
    ['#1735b1','#f7f9ff','#e7fffc','#5275ff'],
    ['#2f1721','#fff6e6','#ffdeac','#df5924'],
  ][index%7]
  const title = slug.replace(/-v2$/,'').split('-').map(word=>['ai','evr'].includes(word)?word.toUpperCase():word[0].toUpperCase()+word.slice(1)).join(' ')
  const repeat = (length, fn) => Array.from({length}, (_,i)=>fn(i)).join('')
  const inkFill = 'fill="url(#glow)"'
  const blade = n=> `<rect ${inkFill} rx="30" x="-74" y="-22" width="162" height="54" transform="rotate(${n*18}) translate(59) skewX(-14)"/>`
  const ring = n=> `<ellipse fill="none" stroke="url(#metal)" stroke-width="4.8" rx="136" ry="${27+index%4*10}" transform="rotate(${n*10})"/>`
  const orb = n=> `<circle ${inkFill} cx="${45+Math.sqrt(n)*13}" cy="0" r="${6+n*.58}" transform="rotate(${n*22})"/>`
  const stripe = n=> `<rect ${inkFill} rx="16" x="-80" y="-17" width="160" height="34" transform="translate(0 ${n*13-125}) rotate(${n*(5+index%5)})"/>`
  const shape = [repeat(20,blade), repeat(18,ring),repeat(45,orb),repeat(20,stripe)][index%4]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="270" viewBox="0 0 420 270">
    <defs>
      <linearGradient id="metal" x1=".1" x2=".75" y2="1"><stop stop-color="${light}"/><stop offset=".5" stop-color="${shade}"/><stop offset="1" stop-color="${light}"/></linearGradient>
      <radialGradient id="glow" cx=".36" cy=".25" r=".89"><stop stop-color="${light}"/><stop offset=".59" stop-color="${shade}"/><stop offset="1" stop-color="${paper}"/></radialGradient>
    </defs>
    <path fill="${paper}" d="M0 0h420v270H0z"/>
    <g transform="translate(${295+index%3*10} ${118+index%5*8}) rotate(${index*27})">
      <g>${shape}<animateTransform attributeName="transform" type="rotate" dur="${26+index%5*5}s" from="0" to="360" repeatCount="indefinite"/></g>
    </g>
    <g fill="${ink}">
      <text x="23" y="32" font-family="monospace" font-size="10" letter-spacing="2">STUDY / ${String(index+1).padStart(2,'0')}</text>
      <text x="21" y="247" font-family="Arial,sans-serif" font-size="25" font-weight="600" letter-spacing="-1">${title}</text>
    </g>
  </svg>`
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')
}

function replaceMarquee(html) {
  if (!html.includes('function createMarqueeTiles(') || !html.includes('marqueeRow2')) return html
  let i = 0
  return html.replace(/https:\/\/motionsites\.ai\/assets\/hero-([a-z0-9]+(?:-[a-z0-9]+)*)-preview-[\w-]+\.gif/g,
    (url,slug)=>i<21 ? graphicStudy(slug,i++) : url)
}

async function prepare(html) {
  const doc = parse(replaceMarquee(html))
  const elements = find(doc)
  const head = elements.find(n=>n.tagName==='head')
  if (!head) return html
  const scripts = elements.filter(n=>n.tagName==='script')
  const imports = collectImports(scripts)
  for (const node of elements) {
    if (node.tagName==='meta' && /^(?:refresh|content-security-policy)$/i.test(attr(node,'http-equiv'))) remove(node)
    if (node.tagName==='base') remove(node)
    if (node.tagName==='link') {
      const rel = attr(node,'rel')
      if (/^(?:preconnect|modulepreload|prefetch|dns-prefetch|prerender)$/i.test(rel)) remove(node)
      if (rel==='stylesheet' && /^https:\/\/(?:fonts\.googleapis\.com|db\.onlinewebfonts\.com|api\.fontshare\.com)\//.test(attr(node,'href'))) {
        // Keep optional remote fonts out of the critical path.
        setAttr(node,'media','print')
        setAttr(node,'onload',"this.media='all'")
      }
    }
  }
  for (const script of scripts) {
    const type = attr(script,'type')?.toLowerCase()
    const src = attr(script,'src')
    try {
      if (src!==undefined) {
        if (/^https:\/\/cdn\.tailwindcss\.com(?:[/?]|$)/.test(src)) {
          inject(head,'style',await tailwind(html),true)
          script.attrs=[]
          setText(script,'window.tailwind={}')
        } else {
          const local = await localScript(src)
          if (!local) {remove(script);continue}
          // Preserve deferred execution of modules; classic scripts like GSAP
          // must still run before the inline initialization immediately after.
          script.attrs=script.attrs.filter(a=>a.name==='type')
          setText(script,local)
        }
      } else if (type==='text/babel') {
        const {code} = await transform(text(script),{loader:'jsx',target:'es2022',jsx:'transform'})
        script.attrs=[]
        setText(script,code)
      } else if (type==='module' && /\bimport\b\s*[{*\w"']/.test(text(script))) {
        setText(script,await bundle(text(script),'esm',imports))
      }
    } catch {
      // A missing optional dependency must not take down the entire preview.
      remove(script)
    }
  }
  // Jack's fixed-size portrait covers the navigation in landscape viewports.
  // Keep a single scroll surface and reserve the heading's space above it.
  if (html.includes('id="magnetWrap"') && html.includes('.hero-portrait-wrap')) {
    inject(head,'style',`
      body { overflow-x:clip; overflow-y:visible }
      .hero { min-height:340px }
      .hero-portrait-wrap { max-width:min(100vw - 704px, max(30vh, 92vh - 12vw - 76px)) }
      @media(max-width:1023px) {
        .hero { display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; padding-inline:3vw; row-gap:10px }
        .hero-inner { display:contents }
        .hero-inner > :nth-child(3) { display:none }
        .hero-title-wrap { margin-top:0; text-align:center }
        .hero-bottom { grid-row:4; padding-inline:3vw; gap:10px }
        .hero-portrait-wrap {
          grid-area:3 / 1; place-self:center; position:relative; inset:auto; transform:none;
          max-width:72vw; height:100%; min-height:0; max-height:490px
        }
        .hero-portrait-inner,.hero-portrait-inner img { display:block; height:100% }
      }
      @media(max-width:359px) {
        .navbar { padding-inline:1vw }
        .navbar a,.hero-tagline { font-size:11px }
        .contact-btn { padding:10px 15px }
      }
      @media(min-width:1024px) and (min-aspect-ratio:3/1) {
        .hero-title { font-size:36vh; text-align:center }
      }
    `)
  }
  // The archive uses white type on top of a large white heading. Keep the
  // product controls clear of the heading on both phone and desktop.
  if (html.includes('TOONHUB') && html.includes('.ghost-text span') && html.includes('.bottom-left')) {
    inject(head,'style',`
      .ghost-text { top: 0; bottom: 26% }
      .ghost-text span { font-size:min(24vw, 35vh); font-weight:400 }
      .bottom-left { max-width:min(23vw, 295px); bottom:5vh; left:4vw }
      .bottom-left .title,.bottom-left .desc { color:#151515; opacity:1 }
      .bottom-right { bottom:5vh; right:4vw }
      .bottom-right a { font-weight:400 }
      @media(max-width:639px){
        .ghost-text { bottom:56% }
        .bottom-left { max-width:48vw; bottom:4vh }
        .bottom-left .desc { display:none }
        .bottom-right { bottom:4vh }
      }
    `)
  }
  inject(head,'script',bootstrap,true)
  return serialize(doc)
}

const MiB = 1024 * 1024

export class SitePreviewError extends Error {
  constructor(code, message, status = 503, retryAfter = null) {
    super(message)
    this.name = 'SitePreviewError'
    this.code = code
    this.status = status
    this.expose = true
    if (Number.isSafeInteger(retryAfter) && retryAfter > 0) this.retryAfter = retryAfter
  }
}

function integer(value, name, {min = 0, max = Number.MAX_SAFE_INTEGER} = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(name + ' 无效。')
  return value
}

function createCompilationLane({
  maxActive,
  maxQueue,
  queueTimeoutMs,
  taskTimeoutMs,
  counters,
}) {
  const waiting = []
  let active = 0

  function release() {
    active--
    while (active < maxActive && waiting.length) {
      const waiter = waiting.shift()
      clearTimeout(waiter.timer)
      active++
      waiter.resolve(release)
    }
  }

  function acquire() {
    if (active < maxActive) {
      active++
      return Promise.resolve(release)
    }
    if (waiting.length >= maxQueue) {
      counters.rejected++
      return Promise.reject(new SitePreviewError('compile_busy', '网站预览任务较多，请稍后再试。', 503, 1))
    }
    return new Promise((resolve, reject) => {
      const waiter = {resolve, reject, timer: null}
      waiting.push(waiter)
      if (queueTimeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const at = waiting.indexOf(waiter)
          if (at < 0) return
          waiting.splice(at, 1)
          counters.rejected++
          reject(new SitePreviewError('compile_queue_timeout', '网站预览排队超时，请稍后再试。', 503, 1))
        }, queueTimeoutMs)
        waiter.timer.unref?.()
      }
    })
  }

  async function run(task) {
    const releaseTask = await acquire()
    const controller = new AbortController()
    const work = Promise.resolve().then(() => task(controller.signal))
    // A JavaScript promise cannot be force-cancelled. Keep the slot occupied
    // until the underlying compiler settles so timed out work cannot bypass
    // the concurrency bound.
    work.then(releaseTask, releaseTask)
    let timer
    const timeout = taskTimeoutMs > 0
      ? new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          counters.timeouts++
          reject(new SitePreviewError('compile_timeout', '网站预览生成超时，请稍后再试。', 504, 1))
        }, taskTimeoutMs)
        timer.unref?.()
      })
      : null
    try {
      return await (timeout ? Promise.race([work, timeout]) : work)
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  return {run, stats: () => ({active, queued: waiting.length, maxActive, maxQueue})}
}

function waitFor(promise, signal, onAbort) {
  if (!signal) return promise
  if (signal.aborted) {
    onAbort?.()
    return Promise.reject(new SitePreviewError('compile_aborted', '已取消网站预览。', 499))
  }
  return new Promise((resolve, reject) => {
    const abort = () => {
      onAbort?.()
      reject(new SitePreviewError('compile_aborted', '已取消网站预览。', 499))
    }
    signal.addEventListener('abort', abort, {once: true})
    promise.then(
      value => { signal.removeEventListener('abort', abort); resolve(value) },
      error => { signal.removeEventListener('abort', abort); reject(error) },
    )
  })
}

export function createSitePreviewCompiler(options = {}) {
  const compile = options.compile ?? prepare
  const maxInputBytes = integer(options.maxInputBytes ?? 12 * MiB, 'maxInputBytes', {min: 1024})
  const maxOutputBytes = integer(options.maxOutputBytes ?? 26 * MiB, 'maxOutputBytes', {min: 1024})
  const maxCacheBytes = integer(options.maxCacheBytes ?? 26 * MiB, 'maxCacheBytes')
  const maxCacheEntries = integer(options.maxCacheEntries ?? 256, 'maxCacheEntries')
  const counters = {
    hits: 0, misses: 0, coalesced: 0, stored: 0, evictions: 0,
    aborted: 0, rejected: 0, timeouts: 0, tooLarge: 0,
  }
  const cache = new Map()
  const inflight = new Map()
  let cachedBytes = 0
  const lane = createCompilationLane({
    maxActive: integer(options.maxConcurrent ?? 2, 'maxConcurrent', {min: 1, max: 64}),
    maxQueue: integer(options.maxQueue ?? 12, 'maxQueue', {max: 1000}),
    queueTimeoutMs: integer(options.queueTimeoutMs ?? 1500, 'queueTimeoutMs', {max: 3_600_000}),
    taskTimeoutMs: integer(options.taskTimeoutMs ?? 30_000, 'taskTimeoutMs', {max: 3_600_000}),
    counters,
  })

  function remove(key) {
    const prior = cache.get(key)
    if (!prior) return
    cache.delete(key)
    cachedBytes -= Buffer.byteLength(prior)
  }

  function remember(key, value, size) {
    if (!maxCacheEntries || !size || size > maxCacheBytes) return
    remove(key)
    cache.set(key, value)
    cachedBytes += size
    counters.stored++
    while (cache.size > maxCacheEntries || cachedBytes > maxCacheBytes) {
      const oldest = cache.keys().next().value
      remove(oldest)
      counters.evictions++
    }
  }

  function cached(key) {
    const value = cache.get(key)
    if (value === undefined) return undefined
    cache.delete(key)
    cache.set(key, value)
    counters.hits++
    return value
  }

  function build(html, key, scope) {
    counters.misses++
    const pending = lane.run(async signal => {
      const result = await compile(html, {signal, key, scope})
      if (typeof result !== 'string') throw new SitePreviewError('compile_result', '网站预览编译器返回了无效内容。', 500)
      const size = Buffer.byteLength(result)
      if (size > maxOutputBytes) {
        counters.tooLarge++
        throw new SitePreviewError('result_too_large', '网站预览生成结果过大，无法安全打开。', 413)
      }
      remember(key, result, size)
      return result
    }).finally(() => inflight.delete(key))
    inflight.set(key, pending)
    return pending
  }

  async function preview(html, settings = {}) {
    if (typeof html !== 'string') throw new SitePreviewError('invalid_input', '网站内容格式无效。', 400)
    const size = Buffer.byteLength(html)
    if (!size) throw new SitePreviewError('empty_input', '网站内容为空。', 400)
    if (size > maxInputBytes) {
      counters.tooLarge++
      throw new SitePreviewError('input_too_large', '网站源码超过可安全预览的大小上限。', 413)
    }
    const scope = typeof settings.scope === 'string' ? settings.scope.slice(0, 160) : ''
    const key = createHash('sha256').update(scope).update('\0').update(html).digest('hex')
    const found = cached(key)
    if (found !== undefined) return waitFor(Promise.resolve(found), settings.signal, () => counters.aborted++)
    let pending = inflight.get(key)
    if (pending) counters.coalesced++
    else pending = build(html, key, scope)
    return waitFor(pending, settings.signal, () => counters.aborted++)
  }

  return {
    preview,
    clear() {
      cache.clear()
      cachedBytes = 0
    },
    stats() {
      return {
        cacheEntries: cache.size, cachedBytes, maxCacheBytes, maxCacheEntries,
        inflight: inflight.size, maxInputBytes, maxOutputBytes, ...counters, ...lane.stats(),
      }
    },
  }
}

// Keep memory and CPU bounded even for pages containing embedded 3D models.
export const defaultSitePreviewCompiler = createSitePreviewCompiler()
export async function sitePreview(html, options = {}) {
  return defaultSitePreviewCompiler.preview(html, options)
}

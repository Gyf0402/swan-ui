import { build } from 'esbuild'
import { compile } from 'tailwindcss'
import { Scanner } from '@tailwindcss/oxide'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { posix, join, dirname, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { creatorModule } from './preview-registry.mjs'
import { adapter, adaptSource } from './preview-adapter.mjs'
import { previewContext } from './preview-adapter-context.mjs'

const root = join(import.meta.dirname,'..')
const require = createRequire(import.meta.url)
const read = path => readFileSync(path,'utf8')
const theme = [read(require.resolve('tailwindcss/index.css')),read(join(root,'node_modules/tw-animate-css/dist/tw-animate.css')),
  read(join(import.meta.dirname,'preview-theme.css'))].join('\n')
const packages = new Set([
  'react','react-dom','react-is','react-wrap-balancer','react-use-measure','react-aria-components','react-isokit',
  'motion','framer-motion','lucide-react','@hugeicons/react','@hugeicons/core-free-icons','@heroicons/react',
  '@tabler/icons-react','@remixicon/react','@number-flow/react','@astryxdesign/core','@astryxdesign/theme-neutral',
  'class-variance-authority','clsx','tailwind-merge','radix-ui','@base-ui/react','sonner','cmdk','date-fns',
  'zod','react-day-picker','recharts','embla-carousel-react','gsap','@gsap/react','three','@react-three/fiber',
  '@paper-design/shaders-react','next-themes','remotion','@remotion/google-fonts','@remotion/transitions',
  '@remotion/shapes','@remotion/paths','@remotion/layout-utils','@remotion/noise','@remotion/motion-blur',
  'vaul','react-hook-form','input-otp',
  'react-icons','react-pageflip','@react-three/drei','tailwind-variants','@usespaceui/sounds','@remotion/captions',
  '@ark-ui/react','@xyflow/react','@hookform/resolvers','react-router-dom','react-aria','lenis',
  '@dnd-kit/core','@dnd-kit/sortable','@dnd-kit/utilities','echarts','echarts-for-react','animejs',
  '@tanstack/react-table','@phosphor-icons/react','@floating-ui/react','@react-aria/interactions',
  'styled-components','roughjs','matter-js','ogl',
  'reshaped','@heroui/react','@paper-design/shaders','@solar-icons/react','@lucasmarkes/hairline','@aliimam/icons',
  'classnames','use-stick-to-bottom','use-sound','cobe','swiper','usehooks-ts','zustand','lil-gui',
  '@tanstack/react-form','@tanstack/react-virtual','@tanstack/highlight','@internationalized/date','@dnd-kit/modifiers',
  '@headlessui/react','embla-carousel','embla-carousel-autoplay','react-dropzone','react-markdown','remark-gfm',
  'web-haptics','uuid','canvas-confetti','@shadcn/react','@rexa-developer/tiks','metal-fx','border-beam','vgpu',
  'antd','react-pdf','maplibre-gl','@mui/material','@emotion/react','@emotion/styled',
  'fuse.js','tunnel-rat','@bysages/core','slot-text','@blobatar/react','blobatar','@aliimam/logos',
  'react-syntax-highlighter','react-barcode','@keyline-icons/react','country-flag-icons','@turf/great-circle',
  '@turf/bearing','prism-react-renderer','@pmndrs/detect-gpu','dicons','streamdown','simple-icons',
  'html2canvas','react-resizable-panels','@usespaceui/squishmoji','@usespaceui/avatars',
  '@react-three/postprocessing','postprocessing','react-easy-crop','react-intersection-observer',
])
// Exact package entry points only. The resolver never falls back to a general
// npm lookup or an external URL. These transitive packages are in the lock.
const approved = new Set([
  'prop-types','culori','@date-fns/tz','@ant-design/icons','@floating-ui/dom','@floating-ui/react-dom',
  'troika-three-text','marked','rehype-raw','uqr','lodash.debounce','hls.js','@base-ui/utils/useIsoLayoutEffect',
  '@base-ui/utils/useRefWithInit',
  '@react-spring/web','@intentui/icons','@liquefy-ui/core','react-tooltip','@formkit/auto-animate',
  'thinking-orbs','figma-squircle','gradflow','react-image-crop','react-medium-image-zoom',
  'use-scramble','react-type-animation','react-colorful',
  'rehype-sanitize',
  'three/addons/libs/lil-gui.module.min.js','three/addons/libs/meshopt_decoder.module.js',
  'three/examples/jsm/libs/meshopt_decoder.module.js','shiki/core','shiki/engine/javascript',
])
const redirects = new Map([
  ['@daypicker/react','react-day-picker'], ['@faker-js/faker','@faker-js/faker/locale/en'],
  ...['GLTFLoader','DRACOLoader','FontLoader','RGBELoader'].map(name=>['three/examples/jsm/loaders/'+name,'three/examples/jsm/loaders/'+name+'.js']),
  ['@radix-ui/hover-card-1','@radix-ui/react-hover-card'],
  ['../next/next-themes','next-themes'],
])
const packageStyles = new Set([
  'reshaped/bundle.css','reshaped/themes/slate/theme.css','@xyflow/react/dist/style.css',
  'react-image-crop/dist/ReactCrop.css','react-medium-image-zoom/dist/styles.css',
  'react-pdf/dist/Page/AnnotationLayer.css','react-pdf/dist/Page/TextLayer.css',
  'maplibre-gl/dist/maplibre-gl.css','swiper/css','swiper/css/bundle','swiper/css/pagination','swiper/css/navigation',
])
// HeroUI's package CSS uses Tailwind directives. Expand only styles from the
// installed package, never a path from the snapshot or from its CSS.
let heroStyles
async function compileHeroStyles() {
  const entry = require.resolve('@heroui/styles/css')
  const base = dirname(entry)
  const sheet = await compile(read(entry), {base, async loadStylesheet(id, dir) {
    let path
    if (id === 'tailwindcss') path = require.resolve('tailwindcss/index.css')
    else if (id === 'tw-animate-css') path = join(root,'node_modules/tw-animate-css/dist/tw-animate.css')
    else {
      path = resolve(dir,id)
      if (!path.startsWith(base+sep) || !path.endsWith('.css')) throw Error('Unsupported package stylesheet')
    }
    return {path,base:dirname(path),content:read(path)}
  }})
  return sheet.build([])
}
function trustedDependency(path) {
  if (!/^(?:fuse\.js|@?[\w-]+(?:\/[\w-]+)*(?:\.(?:js|css))?)$/.test(path)) return false
  const pkg = path.split('/').slice(0,path.startsWith('@')?2:1).join('/')
  return packages.has(pkg) || /^@radix-ui\/react-[a-z-]+$/.test(pkg)
}
const util = "import {clsx} from 'clsx'; import {twMerge} from 'tailwind-merge'; export const cn=(...args)=>twMerge(clsx(args)); export default cn"
const compat = new Map([
  ['framer',"export const RenderTarget={canvas:'canvas',current:()=> 'preview'}; export const ControlType={}; export function addPropertyControls(){}"],
  ['@/hooks/use-textarea-resize',"import {useRef,useLayoutEffect} from 'react';export function useTextareaResize(value,rows){const ref=useRef(null);useLayoutEffect(()=>{const el=ref.current;if(!el)return;el.style.height='auto';el.style.height=el.scrollHeight+'px'},[value,rows]);return ref}"],
  ['@/components/ui/resizable',"export {PanelGroup as ResizablePanelGroup,Panel as ResizablePanel} from 'react-resizable-panels';import {PanelResizeHandle} from 'react-resizable-panels';export function ResizableHandle({withHandle,...props}){return <PanelResizeHandle {...props} style={{background:'var(--border)',width:withHandle?5:1}}/>}"],
  ['@/lib/registry-theme',"export const registryTheme='bg-background text-foreground'"],
  ['next/dynamic', "import {lazy,Suspense} from 'react'; export default function dynamic(load,options={}){const Component=lazy(async()=>{const m=await load();return {default:m.default??m}});return props=><Suspense fallback={options.loading?.()??null}><Component {...props}/></Suspense>}"],
  ['https://esm.sh/three',"export * from 'three'"],
  ['@studio-freight/lenis',"export {default} from 'lenis'"],
  ['@/hooks/use-media-query',"export function useMediaQuery(query){return matchMedia(query).matches} export const useIsMobile=()=>useMediaQuery('(max-width: 767px)'); export default useMediaQuery"],
  ['@/hooks/use-mobile',"export function useIsMobile(){return matchMedia('(max-width: 767px)').matches} export default useIsMobile"],
  ['@/hooks/use-measure',"export {default} from 'react-use-measure'"],
  ['@/hooks/use-outside-click',`import {useEffect} from 'react'
    export function useOutsideClick(ref,fn){useEffect(()=>{const handle=e=>{if(ref.current&&!ref.current.contains(e.target)) fn(e)}
      document.addEventListener('pointerdown',handle);return()=>document.removeEventListener('pointerdown',handle)},[ref,fn])}`],
  ['@/lib/utils',util],['@/utils/cn',util],['@/lib/cn',util],['cn',util],
  ['@/components/ui/aspect-ratio',"export { Root as AspectRatio } from '@radix-ui/react-aspect-ratio'"],
  ['next/link',"export default function Link({prefetch,replace,scroll,passHref,legacyBehavior,...props}){return <a {...props}/> }"],
  ['next/image',"export default function Image({fill,style,quality,priority,placeholder,loader,unoptimized,blurDataURL,...props}){return <img {...props} style={fill?{position:'absolute',inset:0,width:'100%',height:'100%',...style}:style}/> }"],
])
// Select named icons from the package barrels without parsing thousands of unused files for each card.
const icons = new Map()
const iconLibs = new Set(['@hugeicons/core-free-icons','lucide-react','@tabler/icons-react'])
function barrel(pkg) {
  if (!icons.has(pkg)) {
    const base = join(root,'node_modules',pkg)
    const index = join(base,JSON.parse(read(join(base,'package.json'))).module)
    const map = new Map()
    for (const [,names,from] of read(index).matchAll(/export\s*\{([^}]+)\}\s*from ['"](.+?)['"]/g)) {
      for (const [,name] of names.matchAll(/default as (\w+)/g)) map.set(name,join(dirname(index),from))
    }
    icons.set(pkg,map)
  }
  return icons.get(pkg)
}
function iconImports(source, paths) {
  return source.replace(/import\s*\{([^{};]+)\}\s*from\s*['"]([^'"]+)['"];?/g,(original,imports,pkg)=>{
    if (!iconLibs.has(pkg)) return original
    const lines = []
    for (const part of imports.split(',')) {
      const value = part.trim()
      if (!value || value.startsWith('type ')) continue
      const [name,local] = value.split(/\s+as\s+/)
      if (!/^\w+$/.test(local || name)) return original
      const file = barrel(pkg).get(name) || (pkg==='lucide-react' && barrel('lucide-legacy').get(name))
      if (!file) return original
      const key = 'icon:'+paths.size
      paths.set(key,file)
      lines.push('import '+(local || name)+' from "'+key+'";')
    }
    return lines.join('\n')+'\n'
  })
}
const keyOf = path => path.replace(/\\/g,'/').replace(/^(?:\.\/)?(?:src\/)?/,'').replace(/\.[cm]?[jt]sx?$/i,'')
function virtualFiles(item, registry) {
  const files = new Map(), documents = new Map(), css = [], typeScripts = new Set()
  for (const file of item.files) {
    if (/\.css$/i.test(file.path)) css.push(file.content.replace(/@import\s+['"](?:tailwindcss|tw-animate-css|@heroui\/styles)['"]\s*;/g,''))
    if (/\.[cm]?[tj]sx?$/i.test(file.path) && !file.path.endsWith('.d.ts')) files.set(keyOf(file.path), file.content)
    if (/\.json$/i.test(file.path) && file.content.length<=512000) documents.set(keyOf(file.path), file.content)
    if (/\.[cm]?ts$/i.test(file.path)) typeScripts.add(keyOf(file.path))
  }
  const keys = [...files.keys()]
  const slug = item.sourceId?.split('/').pop()
  const entry = keys.find(k => k==='video/'+slug+'/'+slug) ?? keys.find(k => posix.basename(k)===slug) ??
    keys.find(k => /\/(?:demo|example|index)$/i.test(k)) ?? keys.find(k => /export default/.test(files.get(k))) ?? keys[0]
  if (!entry) throw Error('source')
  function locate(path,importer) {
    const id = keyOf(path.startsWith('.') ? posix.join(posix.dirname(importer),path) : path.replace(/^@\//,''))
    for (const candidate of [id,id+'/index','components/ui/'+posix.basename(id)]) {
      if ((files.has(candidate)||documents.has(candidate)) && candidate!==importer) return candidate
    }
    const dep = '@/'+id
    if (item.author==='alan-crts' && item.sourceId==='icon-picker' && path==='./icons-data') {
      const icons = [...new Set([...barrel('lucide-react').values()].map(file=>posix.basename(file.replace(/\\/g,'/'),'.mjs')))]
      files.set(id,'export const iconsData='+JSON.stringify(icons)+'.map(name=>({name,tags:name.split("-"),categories:[name[0].toUpperCase()]}))')
      return id
    }
    if (item.author==='aymanch-03' && item.sourceId==='authentication-modal' && path==='@solana/wallet-adapter-react') {
      // An unauthenticated, offline presentation of the modal. Never connect to a browser wallet.
      files.set(id,'export const useWallet=()=>({wallet:null})')
      return id
    }
    const basename = posix.basename(id)
    // A file called e.g. card-utils/utils.ts is private to that card. A
    // request for the standard cn helper must not resolve to that private file.
    if(dep==='@/lib/utils'||/^(?:\.\.\/)+lib\/utils(?:\.ts)?$/.test(path) ||
        (item.author==='coss.com'&&path==='./utils')){
      files.set(id,adapter(item,path,util) || util)
      return id
    }
    const bridge=adapter(item,path,path==='@/components/ui/stepper'?registry.get(path):undefined)
    if (bridge) {
      files.set(id,bridge)
      return id
    }
    const sibling = keys.filter(k=>posix.basename(k)===basename && k!==importer)
    if (sibling.length===1 && (path.startsWith('.') || path.startsWith('@/')) &&
       !/^(?:\s*\/\/[^\n]*\n)*\s*export\s*\{\s*\};?\s*$/.test(files.get(sibling[0]))) return sibling[0]
    // This entry ships the Button itself but omits its variant helper.
    // Use the same library's buttonVariants with the corresponding primary variant.
    if (item.author==='senommu' && path==='./button-variants' && registry.has('@/components/ui/button')) {
      files.set('shared/button',registry.get('@/components/ui/button'))
      files.set(id,"import {buttonVariants as styles} from '@/shared/button'; export const buttonVariants=({variant,size})=>styles({variant:variant==='primary'?'default':variant,size})")
      return id
    }
    const creator=/^(?:@\/(?:components|hooks|demos\/ui)\/|\.{1,2}\/)/.test(path) && creatorModule(registry,item,basename)
    if(item.author==='m.umairwaheedansari' && path==='@/components/ui/globe' &&
        registry.get(path)?.includes('export function Globe(')){
      files.set(id,registry.get(path)+'\nexport default Globe')
      return id
    }
    const source = creator || compat.get(path) || compat.get(dep) || registry.get(dep) ||
      (/^@\/hooks\/(?:use-pagination|use-auto-resize-textarea)$/.test(path) && registry.get('@/components/ui/'+basename)) ||
      (item.author==='cnippet-dev' && /^@\/demos\/ui\/(?:button|tabs|badge|marquee)$/.test(path) && registry.get('@/components/ui/'+basename)) ||
      (item.author==='sean0205' && path==='@/components/ui/badge-2' && registry.get('@/components/ui/badge')) ||
      (item.author==='sean0205' && path==='@/components/ui/button-1' && registry.get('@/components/ui/button')) ||
      (item.author==='theorcdev' && path==='@/components/ui/8bit-avatar' && registry.get('@/components/ui/avatar')) ||
      (path.startsWith('@/components/') && registry.get('@/components/ui/'+basename)) ||
      (path.startsWith('@/registry/default/motion/') && registry.get('@/components/ui/'+basename))
    if (source) {
      files.set(id,source)
      return id
    }
  }
  return {entry,files,documents,css,locate,typeScripts}
}

export async function bundlePreview(item, registry=new Map()) {
  const {files,documents,css,locate,entry,typeScripts} = virtualFiles(item,registry)
  const paths = new Map(), used = []
  const isAstryx = item.author==='Astryxdesign'
  const reshaped = item.author === 'reshaped'
  // Both generations occur in the archive. Never redirect newer examples
  // to older package APIs or allow snapshots to request arbitrary versions.
  const v8=item.files.some(f=>/\b(?:useReactTable|getCoreRowModel)\b/.test(f.content)&&f.content.includes('@tanstack/react-table'))
  const oldScene=item.files.some(f=>/\b(?:perspectiveCamera|orbitControls)\b/.test(f.content)&&f.content.includes('vgpu/scene'))
  let hero = false
  const video = item.category==='video' && files.has(entry+'.schema') && files.has(entry+'.meta')
  const meta = {title:item.title,category:item.category,author:item.author,slug:item.sourceId}
  const astryx = isAstryx ? [
    'import {Theme} from "@astryxdesign/core/theme";',
    'import {neutralTheme} from "@astryxdesign/theme-neutral/built";',
    'import {Button as AstryxButton} from "@astryxdesign/core/Button";',
    'import {Avatar as AstryxAvatar} from "@astryxdesign/core/Avatar";',
    'Object.assign(meta,{Theme,neutralTheme,AstryxButton,AstryxAvatar});',
  ].join('\n') : reshaped ? 'import {Reshaped} from "reshaped/bundle"; Object.assign(meta,{Theme:Reshaped,neutralTheme:"slate"});' : ''
  const videoSetup = video ? 'import Video from "./src/preview-video.jsx"; import {defaults} from "snapshot-schema"; import {meta as manifest} from "snapshot-meta"; Object.assign(meta,{Video,defaults,manifest});' : ''
  const motionSetup = item.author==='aymanch-03' && item.sourceId==='authentication-modal'
    ? 'import {useAnimationControls} from "framer-motion";meta.useAnimationControls=useAnimationControls;' : ''
  const context=previewContext(item,files.get(entry),video)
  const start = context.before+'import "./src/preview-globals.js"; import * as components from "snapshot-entry"; import start from "./src/preview-runtime.jsx"; const meta='+
    JSON.stringify(meta)+';'+astryx+videoSetup+motionSetup+context.setup+'start('+(context.sample?'sampleComponents':'components')+',meta);'
  const result = await build({
    stdin:{contents:start,resolveDir:root},bundle:true,platform:'browser',target:'es2022',format:'iife',
    write:false,outdir:'preview',logLevel:'silent',minify:true,legalComments:'none',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"',...context.define},loader:{'.woff2':'dataurl','.woff':'dataurl','.svg':'dataurl'},
    plugins:[{name:'snapshot',setup(api){
      // Reuse the installed drei loader, but point environment presets at the
      // renderer's local neutral HDRI. This keeps PBR lighting offline.
      api.onLoad({filter:/@react-three[\\/]drei[\\/]core[\\/]useEnvironment\.js$/},({path})=>({
        contents:read(path).replace(
          'const CUBEMAP_ROOT = \'https://raw.githack.com/pmndrs/drei-assets/456060a26bbeb8fdf79326f224b6d99b8bcce736/hdri/\';',
          'const CUBEMAP_ROOT = \'/preview-assets/hdri/\';'),
        loader:'js',
      }))
      api.onResolve({filter:/^snapshot-entry$/},()=>({path:entry,namespace:'component'}))
      if(context.theme&&files.has(context.theme))api.onResolve({filter:/^snapshot-theme$/},()=>({path:context.theme,namespace:'component'}))
      api.onResolve({filter:/^snapshot-(schema|meta)$/},({path})=>({path:entry+'.'+path.slice(9),namespace:'component'}))
      api.onResolve({filter:/.*/,namespace:'component'},async({path,importer,kind})=>{
        if (paths.has(path)) return {path:paths.get(path)}
        if (v8 && path==='@tanstack/react-table') return api.resolve('tanstack-table-v8',{kind,resolveDir:root})
        if (oldScene && /^vgpu(?:\/(?:scene|core|browser|three|client))?$/.test(path)) return api.resolve(path.replace(/^vgpu/,'vgpu-scene-v5'),{kind,resolveDir:root})
        if (redirects.has(path)) return api.resolve(redirects.get(path),{kind,resolveDir:root})
        if (approved.has(path)) return api.resolve(path,{kind,resolveDir:root})
        if (path==='@heroui/styles/css' || path==='@heroui/styles') {
          hero=true
          return {path,namespace:'empty'}
        }
        if (path==='cn/config' || path==='cn/engine' || packageStyles.has(path)) return api.resolve(path,{kind,resolveDir:root})
        if (path==='shiki'||path==='shiki/bundle/web') return {path:join(import.meta.dirname,'preview-highlight.mjs')}
        if (/^shiki\/(?:themes|langs)\/[\w-]+\.mjs$/.test(path)) return api.resolve(path,{kind,resolveDir:root})
        if (/^@remotion\/google-fonts\/\w+$/.test(path)) return {path,namespace:'font'}
        if (path.startsWith('@base-ui-components/react/')) path=path.replace('@base-ui-components/react/','@base-ui/react/')
        if (path.endsWith('.module.css')) return {path,namespace:'style-module'}
        if (path.endsWith('.css') || path==='tw-animate-css') return {path,namespace:'empty'}
        if (trustedDependency(path)) return api.resolve(path,{kind,resolveDir:root})
        const local = locate(path,importer)
        if (local) return {path:local,namespace:'component'}
        return {errors:[{text:'Unsupported import: '+path.slice(0,130)}]}
      })
      api.onLoad({filter:/.*/,namespace:'empty'},()=>({contents:''}))
      // Module CSS is inlined untouched. Bind its original class names without hashing them.
      api.onLoad({filter:/.*/,namespace:'style-module'},()=>({contents:'export default new Proxy({}, {get:(_,name)=>name})'}))
      api.onLoad({filter:/.*/,namespace:'font'},({path})=>{
        const family = path.includes('Mono') ? 'monospace' : /Serif|Baskerville/.test(path) ? 'Georgia' : 'system-ui'
        return {contents:'export const loadFont=()=>({fontFamily:"'+family+'",waitUntilDone:()=>Promise.resolve()})'}
      })
      api.onLoad({filter:/.*/,namespace:'component'},({path})=>{
        if(documents.has(path)) return {contents:documents.get(path),loader:'json'}
        let source = adaptSource(item,path,files.get(path),entry)
        if (path===entry && item.author==='kokonutd' && item.sourceId==='button-colorful' && /export function ButtonColorful/.test(source))
          source = source.replace(/^\s*export \{ ButtonColorful \};?\s*$/m,'')
        if (path===entry && item.sourceId==='aria-css-checkboxgroup') source+='\nexport {Checkbox} from "./aria-css-checkboxgroup-utils/components-ui-Checkbox";'
        used.push({content:source,extension:'tsx'})
        source = source.replace(/import\s+([\w$]+)\s*,\s*(\{[^}]+\})\s*from\s*['"]maplibre-gl['"]/g,
          "import * as $1 from 'maplibre-gl';import $2 from 'maplibre-gl'")
          .replace(/import\s+([\w$]+)\s+from\s*['"]maplibre-gl['"]/g,"import * as $1 from 'maplibre-gl'")
        return {contents:iconImports(source,paths),loader:typeScripts.has(path)?'ts':'tsx'}
      })
    }}],
  })
  const tokens = new Scanner({sources:[]}).scanFiles(used).filter(t=>t.length<=320)
  const sheet = (await compile(theme)).build(tokens)
  if (hero) css.unshift(await (heroStyles ??= compileHeroStyles()))
  if (item.dependencies?.includes('react-isokit')) css.unshift(read(require.resolve('react-isokit/styles.css')),read(require.resolve('react-isokit/themes.css')))
  if (isAstryx) for (const path of ['@astryxdesign/core/reset.css','@astryxdesign/core/astryx.css','@astryxdesign/theme-neutral/theme.css']) css.push(read(require.resolve(path)))
  const code = result.outputFiles.find(file=>file.path.endsWith('.js')).text
  const styles = [sheet,...css,...result.outputFiles.filter(file=>file.path.endsWith('.css')).map(file=>file.text),context.styles].join('\n')
  return {code,styles}
}

// Cached values are browser-only strings. Never import or execute a snapshot on the server.
export function previewCache(registry, capacity=48) {
  const cache = new Map()
  let pending = 0
  const queue = []
  async function render(item) {
    if(queue.length>=15)return null
    if (pending >= 3) await new Promise(resolve=>queue.push(resolve))
    pending++
    try {
      return await bundlePreview(item,registry)
    } catch {
      return null
    } finally {
      pending--
      queue.shift()?.()
    }
  }
  return item => {
    const key = createHash('sha256').update(JSON.stringify(item)).digest('hex')
    const cached = cache.get(key)
    if (cached) cache.delete(key)
    const work = cached || render(item)
    cache.set(key,work)
    if(!cached)void work.then(value=>{if(!value&&cache.get(key)===work)cache.delete(key)})
    if (cache.size>capacity) cache.delete(cache.keys().next().value)
    return work
  }
}

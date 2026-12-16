import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { compile } from 'tailwindcss'
import { compileProject, Problem } from './studio-project.mjs'
import { previewScroll } from './preview-scroll.mjs'

const require=createRequire(import.meta.url)
const hash=text=>createHash('sha256').update(text).digest('hex')
const compileKey='studio-1'
const runtimeCache=new Map()
const resultCache=new Map()
let active=0,theme
const common=[
  "import * as R from 'react'",
  "import * as DOM from 'react-dom/client'",
  "import * as Core from 'react-dom'",
  "import * as J from 'react/jsx-runtime'",
  "import { clsx } from 'clsx'",
  "import { twMerge } from 'tailwind-merge'",
  "window.React=R",
  "const cn=(...args)=>twMerge(clsx(args))",
  "window.__studioRuntime={react:R,'react-dom/client':DOM,'react-dom':Core,'react/jsx-runtime':J,clsx:Object.assign(clsx,{clsx,default:clsx}),'tailwind-merge':{twMerge},'@/lib/utils':{cn,default:cn}}",
]
// The runtime build has a fixed entry, never the user's file tree or options.
// Only load the extra libraries if an allowed import is present.
function runtime(deps){
  if(!deps.length){
    const code='window.__studioRuntime=Object.create(null)'
    return {code,id:hash(code)}
  }
  const extra=[]
  if(deps.includes('motion/react')||deps.includes('framer-motion'))extra.push("import * as motion from 'motion/react'; Object.assign(window.__studioRuntime,{'motion/react':motion,'framer-motion':motion})")
  if(deps.includes('motion'))extra.push("import * as animate from 'motion'; window.__studioRuntime.motion=animate")
  if(deps.includes('lucide-react'))extra.push("import * as icons from 'lucide-react'; window.__studioRuntime['lucide-react']=icons")
  const tag=hash(extra.join('\n'))
  if(!runtimeCache.has(tag)){
    const task=build({stdin:{contents:[...common,...extra].join(';\n'),loader:'js',resolveDir:import.meta.dirname},
      bundle:true,write:false,legalComments:'inline',platform:'browser',target:'es2021',minify:true,
      format:'iife',logLevel:'silent',define:{'process.env.NODE_ENV':'"production"'}})
      .then(result=>{
        const code=result.outputFiles[0].text
        return {code,id:hash(code)}
      })
    runtimeCache.set(tag,task)
    task.catch(()=>runtimeCache.delete(tag))
  }
  return runtimeCache.get(tag)
}

async function utilities(files){
  // Build only ordinary utility tokens from class literals. Never process user
  // @config, @source, @plugin or arbitrary CSS as a Tailwind entry point.
  const values=new Set()
  for(const {path,content} of files){
    if(!/\.(?:html?|jsx?|mjs|tsx?)$/i.test(path))continue
    const literals=content.matchAll(/\b(?:className|class)\s*=\s*\{?\s*(["'\x60])([^\n"'\x60]{1,1300})\1/g)
    for(const [, ,body] of literals){
      for(const item of body.split(/\s+/)){
        if(values.size>=800)break
        if(/^[\w:/.\-#%[\]]{1,92}$/.test(item)&&!item.includes('//')&&!item.includes('@'))values.add(item)
      }
    }
  }
  if(![...values].some(v=>/^(flex|grid|block|hidden|relative|absolute|container|(?:bg|text|font|grid|items|justify|rounded|[mp][xytblr]?|gap|flex|w|h)-)/.test(v)))return ''
  theme??=readFileSync(require.resolve('tailwindcss/index.css'),'utf8')
  const builder=await compile(theme)
  return builder.build([...values])
}

function inFrame(config) {
  const runtime=window.__studioRuntime
  const say=parent.postMessage.bind(parent)
  const send=(type,data)=>say({channel:'swan-studio',token:config.token,type,...data},'*')
  const cache=Object.create(null)
  const modules=new Map()
  const now=performance.now.bind(performance)
  const nativeTimeout=window.setTimeout.bind(window)
  const nativeInterval=window.setInterval.bind(window)
  const nativeClearTimeout=window.clearTimeout.bind(window)
  const nativeClearInterval=window.clearInterval.bind(window)
  const nativeFrame=window.requestAnimationFrame?.bind(window)
  const nativeCancelFrame=window.cancelAnimationFrame?.bind(window)
  const nativeMicrotask=window.queueMicrotask?.bind(window)
  let broken=false
  let windowStart=now(),sliceStart=windowStart,last=windowStart,used=0
  const guard=()=>{
    if(broken)throw Error('Studio execution budget reached')
    const t=now()
    // Returning to the event loop starts a fresh slice, but active time is
    // charged to a rolling one-second budget. Microtask recursion has no gap
    // and cannot reset either limit. Repeated short timers are rate-limited.
    if(t-last>12){
      used+=Math.max(0,last-sliceStart)
      if(t-windowStart>=1000){windowStart=t;used=0}
      sliceStart=t
    }else if(t-windowStart>=1000){
      windowStart=t;used=Math.max(0,t-sliceStart)
    }
    last=t
    if(t-sliceStart>380||used+(t-sliceStart)>760)throw Error('Studio execution budget reached')
  }
  const invoke=(handler,self,args)=>{
    if(broken)return
    try{
      if(typeof handler!=='function')throw TypeError('Timer handler must be a function')
      guard()
      return handler.apply(self,args)
    }catch(error){fail(error)}
  }
  window.setTimeout=(handler,delay,...args)=>nativeTimeout(()=>invoke(handler,window,args),delay)
  window.clearTimeout=id=>nativeClearTimeout(id)
  window.setInterval=(handler,delay,...args)=>nativeInterval(()=>invoke(handler,window,args),delay)
  window.clearInterval=id=>nativeClearInterval(id)
  if(nativeFrame){
    window.requestAnimationFrame=handler=>nativeFrame(t=>invoke(handler,window,[t]))
    window.cancelAnimationFrame=id=>nativeCancelFrame(id)
  }
  if(nativeMicrotask)window.queueMicrotask=handler=>nativeMicrotask(()=>invoke(handler,undefined,[]))
  const stop=event=>event.preventDefault()
  document.addEventListener('submit',stop,true)
  document.addEventListener('click',event=>{
    if(event.target?.closest?.('a,area'))stop(event)
  },true)
  function fail(error) {
    if(broken)return
    broken=true
    const msg=String(error?.message||error||'').slice(0,230)
    const stack=String(error?.stack||'')
    const match=stack.match(/swan-source-(\d+)\.js:(\d+)/)
    const mod=match&&config.sources[Number(match[1])]
    const line=mod&&mod.lines[Number(match[2])-2]
    send('issue',{kind:msg.includes('Studio execution budget')?'budget':'runtime',message:msg,file:mod?.path||config.entry,line:line||1})
  }
  window.addEventListener('error',e=>{e.preventDefault();fail(e.error||e.message)})
  window.addEventListener('unhandledrejection',e=>{e.preventDefault();fail(e.reason)})
  window.addEventListener('message',async event=>{
    const d=event.data
    if(event.source!==parent||!d||d.channel!=='swan-capture'||d.token!==config.token)return
    try{
      const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight)
      // Opaque origins cannot read a second iframe created by DOM snapshot
      // libraries. Rasterize a script-free copy inside this sandbox instead.
      if(document.body.getElementsByTagName('*').length>3000)throw Error()
      const body=document.body.cloneNode(true)
      const canvases=document.body.querySelectorAll('canvas')
      body.querySelectorAll('canvas').forEach((target,i)=>{
        const image=document.createElement('img')
        image.src=canvases[i].toDataURL()
        image.width=canvases[i].clientWidth;image.height=canvases[i].clientHeight
        target.replaceWith(image)
      })
      for(const node of body.querySelectorAll('script,iframe,object,embed,link,meta,base,video,audio,input[type=password]'))node.remove()
      for(const sheet of [...document.head.querySelectorAll('style')].reverse())body.prepend(sheet.cloneNode(true))
      body.style.width=width+'px'; body.style.height=height+'px'
      const staticStyle=document.createElement('style')
      staticStyle.textContent='*,*::before,*::after{animation-play-state:paused!important;transition:none!important}'
      body.appendChild(staticStyle)
      const xml=new XMLSerializer().serializeToString(body)
      if(xml.length>2200000)throw Error()
      const captured=new Image()
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+
        '<foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>'
      captured.src='data:image/svg+xml,'+encodeURIComponent(svg)
      await captured.decode()
      const cover=document.createElement('canvas')
      cover.width=960;cover.height=600
      const ctx=cover.getContext('2d')
      const factor=Math.min(960/width,600/height)
      const w=width*factor,h=height*factor
      ctx.fillStyle='#f4f5f7';ctx.fillRect(0,0,960,600)
      ctx.drawImage(captured,(960-w)/2,(600-h)/2,w,h)
      send('cover',{png:cover.toDataURL('image/png')})
    }catch{send('cover',{})}
  })
  window.__register=(index,fn)=>modules.set(config.sources[index].key,{...config.sources[index],fn})
  function run(name) {
    if(Object.hasOwn(runtime,name))return runtime[name]
    if(cache[name])return cache[name].exports
    const item=modules.get(name)
    if(!item)throw Error('Unknown module')
    const m=cache[name]={exports:{}}
    const require=ref=>{
      if(!Object.hasOwn(item.paths,ref))throw Error('Unsupported import')
      return run(item.paths[ref])
    }
    item.fn(m,m.exports,require,guard)
    return m.exports
  }
  window.__render=()=>{
    try{
      guard()
      for(const source of config.scripts){
        const output=run(source)
        const view=output?.default||output?.App||output?.Demo||
          (typeof output==='function'?output:Object.entries(output||{}).find(([k,v])=>/^[A-Z]/.test(k)&&typeof v==='function')?.[1])
        if(typeof view==='function'||view?.$$typeof){
          const root=document.getElementById('root')||document.body.appendChild(document.createElement('div'))
          root.id='root'
          const renderer=runtime['react-dom/client'].createRoot(root,{onUncaughtError:fail})
          renderer.render(React.isValidElement(view)?view:React.createElement(view))
        }
      }
      // A preview below the mobile fold can be denied animation frames. Check
      // on a bounded timer as well, leaving a short window for deferred mounts.
      let settled=false
      const check=final=>{
        if(broken||settled)return
        if(document.querySelector('body :not(script,style,#root)')||document.body.innerText.trim()){
          settled=true;send('ready',{})
        }else if(final){
          broken=true;send('issue',{kind:'empty',file:config.entry,line:1})
        }
      }
      if(nativeFrame)nativeFrame(()=>nativeFrame(()=>check(false)))
      nativeTimeout(()=>check(false),140)
      nativeTimeout(()=>check(true),1700)
    }catch(error){fail(error)}
  }
}
const quote=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const scriptBody=source=>source.replace(/<\/script/gi,'<\\/script').replace(/<!--/g,'<\\!--')
const baseStyle=[
  '*,*:before,*:after{box-sizing:border-box}',
  'body,html{margin:0;min-height:100%;font-family:system-ui,sans-serif}',
  'body{min-height:100vh;background:#f4f5f7;color:#191a1e}',
  'body:not([class]){display:grid;place-items:center}',
  'button,input,select,textarea{font:inherit}button{cursor:pointer}',
  '#root{width:100%;min-width:0}#root[data-swan-root]{display:grid;place-items:center;min-height:100vh}#root:empty{display:none}',
].join('')
const reduced='@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}'
function render(project,bundle,tailwind,kit,known){
  const token=randomBytes(18).toString('hex')
  const nonce=randomBytes(24).toString('base64')
  const csp="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; worker-src 'none'; connect-src 'none'; frame-src 'none';"
  const script=code=>'<script nonce="'+nonce+'">'+scriptBody(code)+'</script>'
  const {markup,modules,css}=bundle
  const config={token,scripts:markup.scripts,entry:project.entry,sources:modules.map(({code,...info})=>info)}
  const prefix='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+
    '"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    previewScroll+'<style>'+[baseStyle,tailwind,css,reduced].join('\n').replace(/<\/style/gi,'<\\/style')+'</style></head><body'+
    (markup.bodyClass?' class="'+quote(markup.bodyClass)+'"':'')+(markup.bodyStyle?' style="'+quote(markup.bodyStyle)+'"':'')+'>'+
    (markup.markup||'<div id="root" data-swan-root></div>')+'<script nonce="'+nonce+'">'
  const suffix='</script>'+script('('+inFrame.toString()+')('+JSON.stringify(config)+')')+
    modules.map(({code},i)=>script('window.__register('+i+',function(module,exports,require,__swanGuardInput){\n'+
      'const __swanGuard=__swanGuardInput;\n'+code+'\n})\n//# sourceURL=swan-source-'+i+'.js\n')).join('')+
    script('window.__render()')+'</body></html>'
  return {token,prefix,suffix,runtimeId:kit.id,...known===kit.id?{}:{runtime:scriptBody(kit.code)}}
}
export async function renderProject(project,known,check){
  const key=hash(compileKey+JSON.stringify(project))
  let task=resultCache.get(key)?.task
  if(!task){
    check(active<5,'工作台正在编译其他项目，请稍后重试。',429)
    active++
    task=Promise.all([compileProject(project),utilities(project.files)]).finally(()=>{active--})
    const forget=()=>{if(resultCache.get(key)?.task===task)resultCache.delete(key)}
    const timer=setTimeout(forget,5*60*1000)
    timer.unref()
    resultCache.set(key,{task,timer})
    if(resultCache.size>20){
      const oldest=resultCache.keys().next().value
      clearTimeout(resultCache.get(oldest).timer)
      resultCache.delete(oldest)
    }
    task.catch(()=>{clearTimeout(timer);forget()})
  }
  try{
    const [bundle,tailwind]=await task
    return render(project,bundle,tailwind,await runtime(bundle.deps),known)
  }catch(err){
    if(err instanceof Problem)return {issue:err.issue}
    return {issue:{kind:'failed',file:project.entry,line:1}}
  }
}

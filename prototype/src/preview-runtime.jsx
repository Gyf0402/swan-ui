import React from 'react'
import {invocation,namedPreview} from './preview-invocations.jsx'
import {compound} from './preview-compounds.jsx'
import {demoFields,InteractiveSample,usage} from './preview-samples.jsx'
import { createRoot } from 'react-dom/client'
import example from './preview-examples.jsx'
import { exampleExtra } from './preview-showcase-extra.jsx'
import { buttonA } from './preview-button-a.jsx'
import { buttonB } from './preview-button-b.jsx'

const clean = value => value.toLowerCase().replace(/[^a-z0-9]/g,'')
// Preview frames never fetch third-party media. A local abstract image keeps
// image-led examples meaningful while the original source stays untouched.
const localPhoto='data:image/svg+xml,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">'+
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#173978"/><stop offset=".5" stop-color="#4385d8"/><stop offset="1" stop-color="#efb17e"/></linearGradient>'+
  '<radialGradient id="s"><stop stop-color="#fff" stop-opacity=".72"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'+
  '<rect width="800" height="600" fill="url(#g)"/><circle cx="590" cy="155" r="220" fill="url(#s)"/>'+
  '<path d="M0 440C170 310 300 370 430 440s230 62 370-45v205H0Z" fill="#fff" fill-opacity=".22"/>'+
  '<path d="M0 510c180-90 340-80 480 8s220 36 320-28v110H0Z" fill="#081c45" fill-opacity=".38"/></svg>'
)
function localizeMedia() {
  const stage=document.getElementById('stage')
  if(!stage)return
  let replaced=false,notice
  if(/\/preview-assets\/(?:[a-f0-9]{64}\.auto|hdri\/)/.test(document.documentElement.innerHTML)){
    parent.postMessage('swan:sample','*')
  }
  const useLocal=(node,property)=>{
    const value=node.getAttribute(property)||''
    if(!/^(?:(?:https?:)?\/\/|\/preview-assets\/[a-f0-9]{64}\.auto(?:$|[?#]))/i.test(value.trim()))return false
    if(property==='src'){
      node.removeAttribute('srcset')
      node.setAttribute('src',localPhoto)
    }else node.setAttribute(property,localPhoto)
    return true
  }
  const scan=()=>{
    for(const video of stage.querySelectorAll('video')){
      const src=video.getAttribute('src')||video.querySelector('source')?.getAttribute('src')||''
      const poster=video.getAttribute('poster')||''
      if(!/^(?:(?:https?:)?\/\/|\/preview-assets\/[a-f0-9]{64}\.auto)/i.test(src)||
         !/^(?:(?:https?:)?\/\/|\/preview-assets\/[a-f0-9]{64}\.auto)/i.test(poster))continue
      // A missing remote video must not look healthy because an unrelated
      // local sample image filled its poster slot.
      video.removeAttribute('poster')
      video.dataset.swanMissingMedia='1'
      replaced=true
    }
    for(const image of stage.querySelectorAll('img'))if(!image.dataset.swanLocal&&useLocal(image,'src')){
      image.dataset.swanLocal='1';replaced=true
    }
    for(const image of stage.querySelectorAll('svg image'))if(!image.dataset.swanLocal&&useLocal(image,'href')){
      image.dataset.swanLocal='1';replaced=true
    }
    for(const node of stage.querySelectorAll('[style*="url("]')){
      const style=node.getAttribute('style')||''
      if(!/url\(\s*["']?(?:(?:https?:)?\/\/|\/preview-assets\/[a-f0-9]{64}\.auto)/i.test(style))continue
      node.setAttribute('style',style.replace(/url\(\s*["']?(?:(?:https?:)?\/\/[^)"']+|\/preview-assets\/[a-f0-9]{64}\.auto[^)"']*)["']?\s*\)/gi,`url("${localPhoto}")`))
      replaced=true
    }
  }
  const refresh=()=>{
    scan()
    clearTimeout(notice)
    if(replaced)notice=setTimeout(()=>parent.postMessage('swan:sample','*'),70)
  }
  refresh()
  new MutationObserver(refresh).observe(stage,{subtree:true,childList:true,attributes:true,attributeFilter:['src','href','srcset','style','poster']})
}
// Keep contrast choices specific to a creator and component. Same-name
// components from other registries often have a completely different theme.
const darkHosts=new Set([
  'cult-ui/halo-switch','rmahammad/animated-grid','smammar/perspective-highlight','serafimcloud/attachment-button',
  'aidankmcalister/confirm-switch','ai2/inputs-otp','halaska-studio/input-otp','reuno-ui/progressive-blur',
  'uiable/input-otp-alphanumeric','klyv-ui/radio','glasscn/liquid-text','rahil1202/text-scrammble',
  'starc007/be-ui-otp-input','kedhareswer/noise-dissolve-reveal','serafimcloud/send-button',
  'edwinvakayil/status-dot','arunachalam/inverted-cursor','kaif-ui/pendulum-component','nexus-ui/hover-highlight-text',
  'isaiahbjork/bjork-chromatic-text','isaiahbjork/bjork-lattice-orb','isaiahbjork/bjork-inline-ai-edit',
  'isaiahbjork/bjork-live-line','isaiahbjork/streaming-message','isaiahbjork/scatter-rewind',
  'jdavisson87/badge','luv-jeri_c92deb60/shape'
])
const softHosts=new Set([
  'oui/oui-text-area','originui/multiselect','hsuanyi-chou/multiple-selector','tom_ui/label-input','ddoemonn/otp-input',
  'flohoeller_5a53e102/otp-input','jshguo/interfaces-checkbox','skyleen77/components-headless-switch',
  'starc007/beui-checkbox','syeddhasnainn/inline-citation','isaiahbjork/primitive-checkbox','robertlib/switch'
])
function choose(module,slug) {
  const keys = Object.keys(module).filter(k => {
    const c = module[k]
    const callable = (typeof c==='function' || c?.$$typeof) &&
      !(typeof c==='function' && /^(?:use[A-Z_$]|create[A-Z_$])/.test(c.name||''))
    return (k==='default' || /^[A-Z]/.test(k)) && callable
  })
  const choice = keys.find(k=>/^(Demo|Example)$/.test(k)) || keys.find(k=>k==='default') ||
    keys.find(k=>clean(k)===clean(slug)) || keys.find(k=>/(Demo|Example)$/.test(k)) || keys[0]
  if(choice&&/(?:Container|Tooltip|Legend|Content|Provider|Context|Root|Item|Trigger|Portal|Wrapper|Layout|Label|Description|Title|Header|Footer|Body|List|Group|Menu)$/i.test(choice)){
    const specific=keys.find(k=>!/(?:Container|Tooltip|Legend|Content|Provider|Context|Root|Item|Trigger|Portal|Wrapper|Layout|Label|Description|Title|Header|Footer|Body|List|Group|Menu)$/i.test(k))
    if(specific)return specific
  }
  return choice
}

export default function start(components, meta) {
  const stage = document.getElementById('stage')
  const tile = document.documentElement.hasAttribute('data-tile')
  localizeMedia()
  const {slug,category,Theme,neutralTheme,Video} = meta
  const namespace = namedPreview({exports:components,author:meta.author,slug})
  const name = namespace ? 'namespace' : choose(components,slug || '')
  const Component = components[name]
  if(!namespace&&!Component){window.swanState(false,'utility');return}
  const wide = ['hero','sections','backgrounds','video'].includes(category)||name==='GradientBackground'
  if (name==='GradientBackground'||category==='backgrounds')stage.setAttribute('data-fill','')
  if (['hello_54e122be','lucasmarkes'].includes(meta.author)||slug?.startsWith('hairline-'))stage.setAttribute('data-art','')
  if (category==='typography'||/^(text|typography|heading)-/.test(slug))stage.setAttribute('data-type','')
  if (wide) stage.setAttribute('data-wide','')
  const hostKey=meta.author+'/'+slug
  if(darkHosts.has(hostKey))stage.dataset.surface='night'
  if(softHosts.has(hostKey))stage.dataset.surface='soft'
  if (meta.author==='loading-ui')stage.dataset.family='loading'
  if (meta.author==='deepraj21'&&slug?.startsWith('glass-'))stage.dataset.family='glass'
  if (/(?:^|-)skeleton(?:-|$)/.test(slug))stage.dataset.family='skeleton'
  if (name==='LiveWaveform'&&meta.author==='ElevenLabs-crawled')stage.dataset.family='waveform'
  const opts={React, exports:components, name, Component,...meta}
  const explicit = namespace ?? (Video ? <Video Component={Component} defaults={meta.defaults} meta={meta.manifest} tile={tile} />
    : invocation(opts) ?? buttonA(opts) ?? buttonB(opts) ?? exampleExtra(opts) ?? example(opts) ?? compound(opts) ?? usage(opts)
  )
  const defs=window.__swanInputs||{}
  const schema=defs[name]||(name==='default'&&Object.keys(defs).length===1?Object.values(defs)[0]:{})||{}
  const sample=explicit==null&&Object.keys(schema).length>0
  const fields=sample?demoFields(schema,meta):{}
  if (sample||explicit!=null&&!Video)parent.postMessage('swan:sample','*')
  const view=explicit??(sample?<InteractiveSample Component={Component} fields={fields}/>:<Component />)
  const extra=window.__swanExtra||{}
  const props=extra[name]||(name==='default'&&Object.keys(extra).length===1?Object.values(extra)[0]:null)
  const withTheme=node=>Theme ? <Theme theme={neutralTheme}>{node}</Theme> : node
  let tried=false,failed=false,reported=false
  // Closed overlays and primitives with optional content need a real invocation.
  // Preserve the first render whenever it contains anything useful.
  function alternate(){
    if(tried||explicit!=null||!props||reported)return false
    tried=true
    const next=demoFields({...schema,...props},meta)
    if(!Object.keys(next).some(key=>!Object.hasOwn(fields,key)))return false
    parent.postMessage('swan:sample','*')
    root.render(withTheme(<InteractiveSample key="optional" Component={Component} fields={next}/>))
    return true
  }
  const root = createRoot(stage,{onUncaughtError:()=>queueMicrotask(()=>{
    if(!alternate()){failed=true;window.swanState(false,'runtime')}
  })})
  root.render(withTheme(view))
  document.addEventListener('click',e=>{if(e.target.closest?.('a')) e.preventDefault()},true)
  document.addEventListener('submit',e=>e.preventDefault(),true)
  let attempts=0
  const check = () => {
    if(failed)return
    // Registry primitives often fill their parent. Some rely on an
    // absolutely positioned canvas inside an otherwise dimensionless div.
    if(!attempts){
      const first=stage.querySelector(':scope > :not(style,script,link,meta,template)')
      if(first instanceof HTMLElement&&first.getClientRects().length){
        const {width,height}=first.getBoundingClientRect()
        if((height<4||width<4)&&first.querySelector('canvas,svg,video,img,div')&&
           !first.hidden&&getComputedStyle(first).position!=='fixed'){
          if(width<4) first.style.minWidth=wide?'100vw':'min(80vw, 480px)'
          if(height<4) first.style.minHeight=wide?'100dvh':'min(70dvh, 320px)'
        }
      }
    }
    const missingVideo=!!stage.querySelector('video[data-swan-missing-media]')
    const drawn = !missingVideo && (!!stage.innerText.trim() || !!document.body.querySelector('[role="dialog"]:not([hidden]),[role="menu"][data-state="open"]') ||
      [...stage.querySelectorAll('*')].some(el=>{
      if (/^(STYLE|SCRIPT|LINK|SOURCE|META|TEMPLATE)$/.test(el.tagName)) return false
      const {width,height} = el.getBoundingClientRect()
      return width>3 && height>3
    }))
    if (!tried&&attempts<2&&props&&explicit==null&&!stage.innerText.trim()&&
        !stage.querySelector('img,svg,video,canvas,textarea,input,button,[role="switch"],[role="slider"]')&&
        !document.body.querySelector('[role="dialog"]:not([hidden]),[role="menu"][data-state="open"]')){
      if(attempts===0){attempts++;return setTimeout(check,130)}
      if(alternate()){attempts=0;return setTimeout(check,160)}
    }
    if (!drawn && ++attempts<14) return setTimeout(check,120)
    // Never count a numeric placeholder as a healthy render. A short delay
    // lets stateful charts replace their first, uninitialized calculation.
    if (drawn&&/\b(?:NaN|Invalid Date)\b/.test(stage.innerText)&&!stage.querySelector('pre,code')){
      if(alternate()){attempts=0;return setTimeout(check,130)}
      if(++attempts<6)return setTimeout(check,140)
      window.swanState(false,'values')
      return
    }
    if(tile&&drawn&&!wide){
      const roots=[...stage.children].filter(n=>n instanceof HTMLElement&&n.offsetWidth>0&&n.offsetHeight>0)
      const el=roots[0]
      if(roots.length===1&&!el.querySelector('canvas,video,iframe,[data-radix-popper-content-wrapper]')&&
        !el.matches('canvas,video')&&getComputedStyle(el).position!=='fixed'){
        const w=el.offsetWidth,h=el.offsetHeight
        if(w>5&&h>5&&w<innerWidth*.48&&h<innerHeight*.38){
          const z=Math.min(innerWidth*.62/w,innerHeight*.54/h,innerWidth>500?1.83:1.36)
          if(z>1.12)el.style.zoom=z.toFixed(2)
        }
      }
    }
    reported=true
    if(window.__swanSample)parent.postMessage('swan:sample','*')
    window.swanState(drawn,drawn ? undefined : missingVideo?'runtime':'empty')
  }
  setTimeout(check,120)
}

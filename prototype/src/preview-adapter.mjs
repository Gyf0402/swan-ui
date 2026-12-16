// Small, opt-in helpers for known examples in the offline registry. Each
// snippet is source text in the browser bundle, never evaluated by Node.
// The entry component, its props, animation variants and data are the author's.
const animationIcon = String.raw`
import React from 'react'
import { useAnimationControls } from 'motion/react'
const Animation=React.createContext(null)
export const useAnimateIconContext=()=>React.useContext(Animation)
export function getVariants(animations){
  const {animation}=useAnimateIconContext()
  return animations[animation]||animations.default
}
export function IconWrapper({icon:Icon,animation='default',size=24,animate,animateOnHover=true,animateOnTap,...props}){
  const controls=useAnimationControls()
  const play=()=>{controls.set('initial');controls.start('animate')}
  React.useEffect(()=>{ if(animate) play() },[animate,animation])
  return <Animation.Provider value={{controls,animation}}>
    <Icon size={size} onPointerEnter={animateOnHover?play:undefined}
      onPointerDown={animateOnTap?play:undefined} {...props}/>
  </Animation.Provider>
}`

// In these framecn examples CSS keyframes and shaders belong to the author.
// Only the fixed-duration group and its requestAnimationFrame clock are absent.
const clock = String.raw`
import React from 'react'
const durations=new WeakMap()
export const Timegroup=React.forwardRef(function Timegroup({mode,duration,...props},ref){
  return <div {...props} ref={node=>{
    if(node)durations.set(node,parseFloat(duration)*(/ms$/.test(duration)?1:1000))
    if(typeof ref==='function')ref(node)
    else if(ref)ref.current=node
  }}/>
})
export function useTimingInfo(){
  const ref=React.useRef(null)
  const [ownCurrentTimeMs,set]=React.useState(0)
  React.useEffect(()=>{
    const max=durations.get(ref.current)
    if(!Number.isFinite(max)||max<=0)return
    const start=performance.now()
    let frame
    function update(now){
      const t=Math.min(max,Math.max(0,now-start))
      set(t)
      if(t<max)frame=requestAnimationFrame(update)
    }
    frame=requestAnimationFrame(update)
    return ()=>cancelAnimationFrame(frame)
  },[])
  return {ref,ownCurrentTimeMs}
}`

const responsive=String.raw`
import React from 'react'
const subscribe=fn=>{window.addEventListener('resize',fn);return()=>window.removeEventListener('resize',fn)}
export function useResponsive(value){
  const width=React.useSyncExternalStore(subscribe,()=>window.innerWidth)
  if(!value||typeof value!=='object')return value
  for(const [key,px] of [['xl',1280],['lg',1024],['md',768],['sm',0]]){
    if(width>=px&&value[key]!=null)return value[key]
  }
  return value.sm??value.md??value.lg??value.xl
}`

const visible=String.raw`
import React from 'react'
import {useInView} from 'motion/react'
export function useIsInView(forwarded,{inView=true,inViewOnce=true,inViewMargin='0px'}={}){
  const element=React.useRef(null)
  const ref=React.useCallback(node=>{
    element.current=node
    if(typeof forwarded==='function')forwarded(node)
    else if(forwarded)forwarded.current=node
  },[forwarded])
  const shown=useInView(element,{once:inViewOnce,margin:inViewMargin})
  return {ref,isInView:!inView||shown}
}`

const scroll=String.raw`
import React from 'react'
const listen=notify=>{window.addEventListener('scroll',notify,{passive:true});return()=>window.removeEventListener('scroll',notify)}
export function useScroll(threshold=0){
  return React.useSyncExternalStore(listen,()=>window.scrollY>threshold)
}`

const countdown=String.raw`
import React from 'react'
export const formatTimeValue=n=>String(n).padStart(2,'0')
export function useHover(){
  const [isHovered,set]=React.useState(false)
  return {isHovered,handlers:{onMouseEnter:()=>set(true),onMouseLeave:()=>set(false)}}
}
export function useCountdownTimer({hours=0,minutes=0,seconds=0}){
  const [total,set]=React.useState(()=>hours*3600+minutes*60+seconds)
  const [isPlaying,run]=React.useState(true)
  React.useEffect(()=>{
    if(!isPlaying||total<=0)return
    const h=setTimeout(()=>set(t=>Math.max(0,t-1)),1000)
    return ()=>clearTimeout(h)
  },[total,isPlaying])
  return {timeLeft:{hours:Math.floor(total/3600),minutes:Math.floor(total%3600/60),seconds:total%60},isPlaying:isPlaying&&total>0,toggleTimer:()=>run(t=>!t)}
}`


const fonts=String.raw`
import React from 'react'
const glyphs=text=>Array.from(String(text??''))
const axisPairs=(a,b)=>{
  const parse=source=>[...String(source).matchAll(/["'](\w{4})["']\s+(-?\d+\.?\d*)/g)].map(m=>[m[1],Number(m[2])])
  const end=new Map(parse(b))
  return parse(a).map(([name,value])=>[name,value,end.get(name)??value])
}
function axes(list,f){
  const result={}
  result.fontVariationSettings=list.map(([tag,start,end])=>{
    const value=start+(end-start)*f
    if(tag==='wght')result.fontWeight=value
    return '"'+tag+'" '+value.toFixed(2)
  }).join(', ')
  return result
}
export function VariableFontHover({label,children,fromFontVariationSettings:from,toFontVariationSettings:to,
   staggerDuration=.025,staggerFrom='first',transition,...props}){
  const [hover,set]=React.useState(false)
  const letters=glyphs(label??children)
  const settings=axes(axisPairs(from,to),hover?1:0)
  return <span {...props} onPointerEnter={()=>set(true)} onPointerLeave={()=>set(false)}>
    {letters.map((letter,i)=>{
      const d=staggerFrom==='first'?i:staggerFrom==='last'?letters.length-i-1:Math.abs((letters.length-1)/2-i)
      return <span key={i} style={{...settings,transitionProperty:'font-variation-settings,font-weight',
        transitionDuration:(transition?.duration??.3)+'s',transitionDelay:d*staggerDuration+'s'}}>{letter}</span>
    })}
  </span>
}
export function VariableFontCursorProximity({label,children,containerRef,radius=100,falloff,fromFontVariationSettings:from,toFontVariationSettings:to,...props}){
  const ref=React.useRef(null)
  const list=React.useMemo(()=>axisPairs(from,to),[from,to])
  React.useEffect(()=>{
    const area=containerRef?.current??ref.current
    if(!area)return
    let frame
    const update=event=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const chars=Array.from(ref.current.children)
        const values=chars.map(ch=>{
          if(event.type==='pointerleave')return 0
          const b=ch.getBoundingClientRect()
          const t=Math.hypot(b.left+b.width/2-event.clientX,b.top+b.height/2-event.clientY)/Math.max(1,radius)
          return falloff==='gaussian'?Math.exp(-3*t*t):Math.max(0,1-t)
        })
        chars.forEach((ch,i)=>Object.assign(ch.style,axes(list,values[i])))
      })
    }
    area.addEventListener('pointermove',update)
    area.addEventListener('pointerleave',update)
    return ()=>{cancelAnimationFrame(frame);area.removeEventListener('pointermove',update);area.removeEventListener('pointerleave',update)}
  },[containerRef,list,falloff,radius])
  return <span ref={ref} {...props}>{glyphs(label??children).map((letter,i)=>
    <span key={i} style={axes(list,0)}>{letter}</span>)}</span>
}`

const qr=String.raw`
import React from 'react'
import {encode} from 'uqr'
export function create(value,{errorCorrectionLevel='M'}={}){
  const {size,data}=encode(value,{ecc:errorCorrectionLevel,border:0,boostEcc:false})
  return {modules:{size,get:(row,col)=>Number(data[row]?.[col]),data:Uint8Array.from(data.flat())}}
}
export default {create}
export function QRCodeCanvas({value,size=128,level='L',fgColor='#000',bgColor='#fff',...options}){
  const ref=React.useRef(null)
  React.useLayoutEffect(()=>{
    const {modules}=create(value,{errorCorrectionLevel:level})
    const canvas=ref.current,ctx=canvas.getContext('2d')
    ctx.fillStyle=bgColor
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle=fgColor
    const stop=i=>Math.round(i*canvas.width/modules.size)
    for(let y=0;y<modules.size;y++)for(let x=0;x<modules.size;x++)if(modules.get(y,x))
      ctx.fillRect(stop(x),stop(y),stop(x+1)-stop(x),stop(y+1)-stop(y))
  },[value,size,level,fgColor,bgColor])
  return <canvas {...options} ref={ref} width={size*2} height={size*2} style={{width:size,height:size}}/>
}`

const slider=String.raw`
import {Slider as Primitive} from '@base-ui/react/slider'
export const SliderValue=Primitive.Value
export function Slider({children,...props}){
  const values=Array.isArray(props.value)?props.value:[props.value]
  return <Primitive.Root {...props}>{children}
    <Primitive.Control className="flex h-5 w-full touch-none items-center">
      <Primitive.Track className="h-1.5 w-full rounded-full bg-muted">
        <Primitive.Indicator className="rounded-full bg-primary"/>
        {values.map((_,index)=><Primitive.Thumb key={index} index={index} className="size-4 rounded-full border border-primary bg-background shadow-sm"/>)}
      </Primitive.Track>
    </Primitive.Control>
  </Primitive.Root>
}`

const hotkeys=String.raw`
import React from 'react'
export function useHotkeys(keys,notify,{enabled=true,keydown=true,keyup=false,preventDefault=false}={}){
  React.useEffect(()=>{
    if(!enabled)return
    const list=keys.toLowerCase().split('+')
    const fn=event=>{
      const action=list.at(-1)
      const key=event.key.toLowerCase()
      if(action!==key||(list.includes('ctrl')&&!event.ctrlKey)||(list.includes('meta')&&!event.metaKey)||
         (list.includes('shift')&&!event.shiftKey)||(list.includes('alt')&&!event.altKey))return
      if(preventDefault)event.preventDefault()
      notify(event)
    }
    if(keydown)window.addEventListener('keydown',fn)
    if(keyup)window.addEventListener('keyup',fn)
    return ()=>{window.removeEventListener('keydown',fn);window.removeEventListener('keyup',fn)}
  },[keys,notify,enabled,keydown,keyup,preventDefault])
}`

const extra = new Map([
  ['skyleen77',new Map([['@/components/animate-ui/icons/icon',animationIcon],['@/hooks/use-is-in-view',visible]])],
  ['framecn',new Map([['@editframe/react',clock]])],
  ['shugar',new Map([
    ['@/components/ui/use-responsive',responsive],
    ['@/components/ui/use-click-outside',"export {useOutsideClick as useClickOutside} from '@/hooks/use-outside-click'"],
  ])],
  ['efferd',new Map([['@/components/ui/use-scroll',scroll]])],
])

export function adapter(item,path,source) {
  if(item.author==='kedhareswer'&&item.sourceId==='glass-cards'&&path==='../../lib/utils')
    return "export const cardData=[{id:1,title:'Glass',description:'Refraction, light and depth',color:'#4586ff'},"+
      "{id:2,title:'Motion',description:'Gestures and transitions',color:'#16b99b'},"+
      "{id:3,title:'Forms',description:'Inputs and controls',color:'#9e79e6'}]"
  if(item.author==='campsite'&&item.sourceId==='theme-toggle'&&path==='@/components/ui/light-theme'){
    // The matching system thumbnail contains both complete light and dark
    // SVG layers, clipped by masks. Reuse just this author's light layer.
    const system=item.files.find(f=>f.path.endsWith('/system-theme.tsx'))?.content
    const light=system?.split('<g mask="url(#mask1_77_39)">')[1]?.split('</g>')[0]
    if(light?.includes('#F5F5F5')&&light.includes('<path')&&!/[{}]|<(?!path\b)/.test(light))
      return 'export const LightTheme=()=> <svg width="177" height="140" viewBox="0 0 177 140" fill="none">'+light+'</svg>'
  }
  if(item.author==='shugar'&&path==='@/components/ui/material-1')
    return "import {forwardRef} from 'react';export const Material=forwardRef(({type,...props},ref)=><div data-material={type} {...props} ref={ref}/>)"
  if(item.author==='shugar'&&path==='@/components/ui/skeleton-1')
    return "import {Skeleton as Base} from '@/components/ui/skeleton';export const Skeleton=({width,height,rounded,...props})=><Base style={{width,height,borderRadius:rounded?'50%':undefined}} {...props}/>"
  if(item.author==='jolbol1'&&item.sourceId==='datefield'&&path==='./field')
    return "export {FieldError,Label} from 'react-aria-components';export const fieldGroupVariants=()=> 'flex gap-px rounded-md border px-3 py-2'"
  if(item.author==='intentui'&&item.sourceId==='color-slider'&&path==='@/components/ui/field')
    return "export const fieldStyles=()=> 'flex w-full flex-col gap-2'"
  if(item.author==='preetsuthar17'&&item.sourceId==='ai-thinking-block'&&path==='@/components/ui/loader')
    return "import {LoaderCircle} from 'lucide-react';export const Loader=({size})=><LoaderCircle role='status' size={size==='sm'?16:24} className='animate-spin'/>"
  if(item.author==='cnippet-dev' && /^@\/(?:components\/ui|registry\/default\/motion)\/variable-font-(?:hover|cursor-proximity)$/.test(path))return fonts
  if(item.author==='coss.com'&&item.sourceId==='p-slider-23'&&path==='@/components/ui/slider')return slider
  if(item.author==='tom_ui'&&path==='react-hotkeys-hook')return hotkeys
  if(path==='qrcode'||path==='qrcode.react')return qr
  if(item.author==='openstatusHQ'&&path==='@date-fns/utc')
    return "import {TZDate} from '@date-fns/tz'; export class UTCDate extends TZDate {constructor(date){super(date,'UTC')}}"
  if(path==='qss')return 'export const encode=params=>new URLSearchParams(params).toString()'
  if(path==='@animate-ui/react/utils/motion')
    return "export {useReducedMotion as useShouldReduceMotion,MotionConfig as ReducedMotionConfig} from 'motion/react'"
  if(path==='@animate-ui/react/utils/use-page-visible')
    return "import {useSyncExternalStore} from 'react';const listen=f=>{document.addEventListener('visibilitychange',f);return()=>document.removeEventListener('visibilitychange',f)};export const usePageVisible=()=>useSyncExternalStore(listen,()=>!document.hidden)"
  if(path==='@motionone/utils')return "export {wrap} from 'motion'"
  if(item.author==='joyco'&&item.sourceId==='chat'&&path==='debounce')
    return "import wait from 'lodash.debounce';export default (...args)=>{const fn=wait(...args);fn.clear=fn.cancel;return fn}"
  if(item.author==='jolbol1'&&path==='@/components/ui/text-field-basic')
    return "export {Label} from 'react-aria-components'"
  if(path==='@/lib/utils'||path==='../../lib/utils'){
    if(item.author==='flower0wine'&&item.sourceId==='file-upload')
      return source+"\nexport const generateUniqueId=prefix=>prefix+'-'+crypto.randomUUID()"
    if(item.author==='nparashar150'&&item.sourceId==='timeline')
      return source+"\nexport const formatTime=seconds=>[Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':')"
    if(item.author==='shailendrakumar19999'&&item.sourceId==='cta')return source+'\n'+countdown
  }
  if(item.author==='sean0205'&&path==='@/components/ui/stepper'&&source?.includes('const useStepper =')){
    return source+String.raw`
export function StepperNav({className,...props}){
  const {orientation}=useStepper()
  return <div {...props} className={cn('flex w-full',orientation==='vertical'&&'flex-col',className)}/>
}
export function StepperPanel(props){return <div {...props}/>}
export function StepperContent({value,...props}){
  const {activeStep}=useStepper()
  return value===activeStep?<div {...props}/>:null
}`
  }
  return extra.get(item.author)?.get(path)
}

// Narrow repair of redundant export declarations, obsolete symbol names and a
// single truncated literal. The original download is never modified.
export function adaptSource(item,path,source,entry) {
  const id=item.author+'/'+item.sourceId
  if(id==='isaiahbjork/primitive-calendar'&&path.endsWith('/calendar')){
    // DayPicker now exposes day content under DayButton, and hands the
    // caption its formatted children instead of a displayMonth Date.
    const slots={
      caption:'month_caption',nav_button_previous:'button_previous',nav_button_next:'button_next',
      table:'month_grid',head_row:'weekdays',head_cell:'weekday',row:'week',cell:'day',day:'day_button',
      day_selected:'selected',day_today:'today',day_outside:'outside',day_disabled:'disabled',
      day_hidden:'hidden',day_range_start:'range_start',day_range_end:'range_end',day_range_middle:'range_middle',
    }
    return source.replace(/^\s*DayContent,\s*$/m,'  DayButton,')
      .replace('components?.DayContent ?? DayContent','components?.DayContent ?? (({children})=>children)')
      .replace(/key=\{[^}]*\$\{captionProps\.displayMonth[^\n]+/,'key={String(captionProps.children)}')
      .replace('DayContent: AnimatedDayContent,',
        'DayButton: props => <DayButton {...props}><AnimatedDayContent date={props.day.date}>{props.children}</AnimatedDayContent></DayButton>,')
      .replace(/^\s*([a-z_]+):(?=\s*(?:"|cn\())/gm,(line,name)=>slots[name]?line.replace(name,slots[name]):line)
  }
  if(id==='uilayout.contact/code-block'&&source.includes('shiki/bundle/web'))
    return source.replaceAll('"slack-dark"','"github-dark"')
  if(path===entry) {
    if(id==='educalvolpz/team-1'&&source.includes('members.map((member, index)')){
      // Keep working portraits. Supply local sample textures only if an
      // external image cannot be loaded in the isolated document.
      return source.replace('src={getAvatarUrl(member.avatar, AVATAR_SIZE)}',
        "src={getAvatarUrl(member.avatar, AVATAR_SIZE)} onError={event=>{const img=event.currentTarget;"+
        "if(img.dataset.fallback)return;img.dataset.fallback='1';const images=window.__swanGallerySamples;"+
        "img.src=images[index%images.length];parent.postMessage('swan:sample','*')}}")
    }
    if(id==='automate_flows/interactive-workflow-blueprint'&&source.includes('@xyflow/react')&&
        source.includes('applyNodeChanges(boundedChanges, g.nodes)')&&source.includes('applyEdgeChanges(changes, g.edges)')){
      // React Flow 13 emits iterable changesets rather than arrays. Preserve
      // the author's boundary clipping before applying the new position set.
      return source.replace(/applyNodeChanges,\s*applyEdgeChanges,\s*/, 'NodeChangeset, ')
        .replace('changes.map(', 'changes.toArray().map(')
        .replace('changes.find(', 'changes.toArray().find(')
        .replace('applyNodeChanges(boundedChanges, g.nodes)','new NodeChangeset(boundedChanges).applyTo(g.nodes)')
        .replace('applyEdgeChanges(changes, g.edges)','changes.applyTo(g.edges)')
    }
    if(id==='zweiundeins/theme-switch'&&source.includes('document.cookie')){
      // Only the switch's preview preference. The iframe stays opaque.
      return "const temporaryThemePreference={value:''};\n"+source.replaceAll('document.cookie','temporaryThemePreference.value')
    }
    if(id==='moazamtrade/3d-orbit-gallery'&&source.includes('@react-three/fiber')&&!/<Canvas\b/.test(source)){
      // The archived example is missing every texture. Keep the meshes,
      // camera and motion intact and pass local, labelled sample textures.
      return source.replace(/useTexture\(\[\s*(?:"https:\/\/cdn\.21st\.dev\/assets\/mirror\/[a-f0-9]{2}\/[a-f0-9]{64}\.jpg",?\s*)+\]\)/,
        'useTexture(window.__swanGallerySamples)')
    }
    if(/^(?:cult-ui\/(?:color-picker|popover-form)|kokonutd\/text-rewind|jolbol1\/file-trigger)$/.test(id))
      return source.replace(/^\s*export \{\s*(ColorPicker|PopoverForm|TextRewind|FileTriggerButton)\s*\};?\s*$/gm,
        (line,name)=>source.includes('export function '+name+'(')?'':line)
    if(id==='jolbol1/file-trigger-2'&&source.includes('export function FileTriggerButtonDemo('))
      return source.replace(/^export FileTriggerButtonDemo\s*$/m,'')
    if(id==='jolbol1/tree')return source.replace(/\bUNSTABLE_(Tree(?:Item(?:Content)?)?)\s+as\b/g,'$1 as')
    if(id==='shadcnspace/shadcn-accordion')return source.replace(/setBookingStatus\("loadi\s*\n/,'setBookingStatus("loading");\n')
    if(id==='efferd/contact-page')return source.replace(/\bLucideIcon,/,'type LucideIcon,')
    if(id==='kokonutd/tag-input')return source.replace(/import\s*\{\s*useOnClickOutside\s*\}/,'import {useClickOutside as useOnClickOutside}')
    if(item.author==='designali-in'&&/^(?:book-a-demo-[34]|call-to-action-01)$/.test(item.sourceId))
      return source.replace(/import\s*\{([^}]+)\}\s*from\s*(['"])@aliimam\/logos\2/g,(_,names)=>
        'import {'+names.replace(/\bGemini\b/g,'GoogleGeminiWordmark as Gemini').replace(/\bGoogle\b/g,'GoogleWordmark as Google')+'} from "@aliimam/logos"')
    if(/^(?:uniquesonu\/animated-logo-rolodex|makviesainte\/hover-brand-logo)$/.test(id))
      return source.replace(/import\s*\{([^}]*\bSiAmazon\b[^}]*)\}\s*from\s*(['"])react-icons\/si\2/g,(_,names)=>
        'import {FaAmazon as SiAmazon} from "react-icons/fa";import {'+names.replace(/\bSiAmazon\b\s*,?/,'')+'} from "react-icons/si"')
  }
  return source
}

import { memo, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { DEFAULT_LOCALE, localeFromParam, type Locale } from '../i18n'
import { useData, type Edition, type Work } from './model'
import { words } from './words'
import { LiveFrame } from './lab-frame'
import './preview.css'

// Never render the submitted source in the parent. Only the server can produce
// the passive HTML document used here, including for drafts and moderator review.
export const PassivePreview=memo(function PassivePreview({html,src,title,tile=false}:{html?:string;src?:string;title:string;tile?:boolean}) {
  return <div className="uc-frame" data-tile={tile||undefined}>
    <iframe sandbox="" referrerPolicy="no-referrer" loading={tile?'lazy':'eager'} tabIndex={tile?-1:0}
      title={title} srcDoc={html||undefined} src={html?undefined:src} />
  </div>
})

export const WorkPreview=memo(function WorkPreview({work,locale,tile=false,privateView=false,account,start=true}:{work:Work|Edition;locale:Locale;tile?:boolean;privateView?:boolean;account?:string;start?:boolean}) {
  const current='version' in work?work:null
  const local=current && privateView
  const t=words(locale)
  const base='/api/showcase/'+work.id+'/'
  const cover=work.picture && (local?base+'draft?v='+current.version:base+'cover?v='+work.published)
  const html=work.format==='html'
  const load=!!(local && html && current.preview===undefined && !cover)
  const {data,failed}=useData<Edition>(load?'/api/studio?item='+work.id:'',current?.version)
  const preview=current?.preview??data?.preview
  if(!tile&&work.format==='code'&&work.code&&(!privateView||account)){
    return <LiveFrame key={work.id+':'+(current?.version||work.published)} locale={locale} title={work.title||t.preview}
      cover={cover||undefined} code={work.code} account={account} item={privateView?undefined:work.id} start={start}/>
  }
  if (cover && (tile || !html)) return <img className="uc-art" alt={work.title} src={cover} loading={tile?'lazy':'eager'} />
  if (html&&(!local||preview)) return <PassivePreview tile={tile} title={work.title||t.preview}
    html={local?preview:undefined} src={local?undefined:base+'preview?v='+work.published}/>
  if (cover) return <img className="uc-art" alt={work.title} src={cover}/>
  return <div className="uc-missing">{load&&!failed&&!data?t.loading:t.missing}</div>
})

function onBackdrop(event:PointerEvent<HTMLDialogElement>){
  if(event.target!==event.currentTarget||!event.isPrimary||event.button!==0)return false
  // The dialog itself can also be the target on its scrollbar or during touch capture.
  const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect()
  return event.clientX<left||event.clientX>=right||event.clientY<top||event.clientY>=bottom
}

export function Dialog({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:ReactNode;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  const backdrop=useRef<{id:number;released:boolean}|null>(null)
  const lang=typeof document==='undefined'?undefined:document.documentElement.lang.toLowerCase().split('-')[0]
  const closeLabel=useMemo(()=>words(localeFromParam(lang)??DEFAULT_LOCALE).close,[lang])
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    const old=document.body.style.overflow
    document.body.style.overflow='hidden'
    const reset=()=>{backdrop.current=null}
    window.addEventListener('blur',reset)
    return ()=>{window.removeEventListener('blur',reset);document.body.style.overflow=old;dialog.close()}
  },[])
  return <dialog aria-label={title} ref={ref} className="uc-dialog" data-wide={wide||undefined}
    onCancel={e=>{e.preventDefault();backdrop.current=null;onClose()}}
    onPointerDownCapture={e=>{backdrop.current=onBackdrop(e)?{id:e.pointerId,released:false}:null}}
    onPointerUpCapture={e=>{
      const press=backdrop.current
      if(press?.id===e.pointerId&&onBackdrop(e))press.released=true
      else backdrop.current=null
    }}
    onPointerCancel={()=>{backdrop.current=null}}
    onLostPointerCapture={()=>{if(!backdrop.current?.released)backdrop.current=null}}
    onClick={e=>{
      const press=backdrop.current
      backdrop.current=null
      if(!press?.released||e.target!==e.currentTarget||!e.detail)return
      if(!('pointerId' in e.nativeEvent)||e.nativeEvent.pointerId===press.id)onClose()
    }}>
    <div><header><h2>{title}</h2><GlassButton type="button" className="uc-quiet bg-muted px-0!" size="sm" material="tinted" pull={false} aria-label={closeLabel} onClick={onClose}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden><path d="m6 6 12 12M6 18 18 6"/></svg>
    </GlassButton></header>{children}</div>
  </dialog>
}

export function Avatar({name,size=32,photo}:{name:string;size?:number;photo?:string}) {
  const [failed,setFailed]=useState('')
  if(photo&&photo!==failed)return <img className="sp-photo" src={photo} alt="" width={size} height={size} onError={()=>setFailed(photo)}
    style={{width:size,height:size,objectFit:'cover',borderRadius:'50%',flexShrink:0}}/>
  let n=0
  for(const letter of name) n=(Math.imul(33,n)+letter.codePointAt(0)!)>>>0
  const hue=[213,176,262,24,332,44][n%6]
  return <span aria-hidden className="uc-avatar" style={{width:size,height:size,fontSize:size*.39,
    background:`color-mix(in srgb,hsl(${hue} 65% 58%) 15%,var(--surface))`}}>
    {Array.from(name.trim())[0]?.toUpperCase()}</span>
}

// Share one observer across card grids. Leaving a page releases the last target.
let nearby: IntersectionObserver | undefined
const targets=new Map<Element,(visible:boolean)=>void>()
export function Near({children}:{children:ReactNode}) {
  const node=useRef<HTMLDivElement>(null)
  const [visible,show]=useState(false)
  useEffect(()=>{
    if (typeof IntersectionObserver==='undefined') return show(true)
    const element=node.current!
    nearby??=new IntersectionObserver(entries=>{
      for (const entry of entries) targets.get(entry.target)?.(entry.isIntersecting)
    },{rootMargin:'300px 0px'})
    targets.set(element,show)
    nearby.observe(element)
    return ()=>{
      nearby?.unobserve(element)
      targets.delete(element)
      if(!targets.size){
        nearby?.disconnect()
        nearby=undefined
      }
    }
  },[])
  return <div className="sw-poster" aria-hidden inert ref={node}>{visible&&children}</div>
}

import { Children, isValidElement, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from '@ui-sdk/react/select'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from '@/components/liquid-glass/glass-popup'

type Value = string | number
type Props = {
  children: ReactNode
  leading?: ReactNode
  caption?: ReactNode
  value?: Value
  defaultValue?: Value
  name?: string
  disabled?: boolean
  required?: boolean
  title?: string
  'aria-label'?: string
  className?: string
  onValueChange?: (value:string)=>void
}
type Entry={value:string;label:string;disabled:boolean}

// Options are a convenient data format at call sites. No browser picker is mounted.
// Keep the SDK's focus management, typeahead, form integration and popup positioning.
function choices(children:ReactNode):Entry[] {
  return Children.toArray(children).flatMap(child=>{
    if(!isValidElement<{value?:Value;children?:ReactNode;disabled?:boolean}>(child))return []
    const label=Children.toArray(child.props.children).join('').trim()
    return [{label,value:String(child.props.value??label),disabled:!!child.props.disabled}]
  })
}

export function SwanSelect({children,leading,caption,value,defaultValue,name,onValueChange,required,disabled,className='',title,'aria-label':label}:Props){
  const items=choices(children)
  const trigger=useRef<HTMLButtonElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const [open,setOpen]=useState(false)
  const [portal,setPortal]=useState<Element|null>(null)
  const initial=String(defaultValue??items[0]?.value??'')
  const [local,setLocal]=useState(initial)
  const selected=items.find(o=>o.value===String(value??local))??items[0]
  const popup=useGlassPopup({tempo:'quick'})
  useEffect(()=>{
    const control=trigger.current
    const form=control?.form
    // Native modal dialogs are top-layer focus boundaries. Keep the list inside
    // that boundary even when the form itself is a clipped scroll container.
    const locate=()=>setPortal(control?.closest('dialog,[data-swan-popup-root],:fullscreen')??document.body)
    locate()
    document.addEventListener('fullscreenchange',locate)
    const reset=()=>setLocal(initial)
    if(value===undefined)form?.addEventListener('reset',reset)
    return ()=>{
      document.removeEventListener('fullscreenchange',locate)
      form?.removeEventListener('reset',reset)
    }
  },[initial,value])
  // Reveal the current value inside this menu only, never move the parent
  // page or its dialog. The SDK first mounts a hidden positioning layer.
  useEffect(()=>{
    if(!open||!list.current)return
    const viewport=list.current
    const observer=new ResizeObserver(()=>{
      const current=viewport.querySelector<HTMLElement>('[data-selected]')
      if(!viewport.clientHeight||!current)return
      viewport.scrollTop=current.offsetTop-(viewport.clientHeight-current.offsetHeight)/2
      observer.disconnect()
    })
    observer.observe(viewport)
    return ()=>observer.disconnect()
  },[open])
  const unset=required&&selected?.value===''
  const choose=(next:string|null)=>{
    if(next==null)return
    if(value===undefined)setLocal(next)
    onValueChange?.(next)
  }
  return <Select<string> value={unset?null:selected?.value??null} disabled={disabled||!items.length}
    name={name} required={required} container={portal} onValueChange={choose} onOpenChange={setOpen}>
    <SelectTrigger ref={trigger} type="button" aria-label={label} title={title}
      data-glass-host="" data-field={name} data-unset={unset||undefined}
      className={'swan-choice '+className}>
      <GlassPopupAnchor popup={popup}/>
      {leading}
      <span className="swan-choice-text">{caption??selected?.label}</span>
      <svg className="swan-chevron" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5.5 8 4.5 4.5L14.5 8"/></svg>
    </SelectTrigger>
    <SelectContent data-glass-popup="" data-glass-skip="" alignItemWithTrigger={false} sideOffset={7} collisionPadding={12}
      className="swan-options">
      <GlassPopupSurface popup={popup}/>
      <SelectList ref={list} className="swan-options-list" aria-label={label}>
        <div className="swan-option-rows" role="presentation">
          {items.map((o,i)=><SelectItem key={o.value} value={o.value} disabled={o.disabled||!!required&&!o.value}
            data-value={o.value} style={{'--glass-i':Math.min(i,6)} as CSSProperties} className="swan-option">
            <span>{o.label}</span>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.6 3.6 7.6-8"/></svg>
          </SelectItem>)}
        </div>
      </SelectList>
    </SelectContent>
  </Select>
}

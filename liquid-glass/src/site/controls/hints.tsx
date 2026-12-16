import { useEffect, useId } from 'react'

// One floating hint for dense tables, truncated paths and icon-only controls.
// Delegation also covers freshly filtered rows, with no listeners per cell.
export function SwanHints(){
  const id=useId()
  useEffect(()=>{
    let anchor:HTMLElement|null=null
    let timer=0
    const hint=document.createElement('span')
    hint.className='swan-hint'
    hint.id=id
    hint.setAttribute('role','tooltip')
    hint.setAttribute('data-glass-skip','')
    function clear(){
      window.clearTimeout(timer)
      if(anchor?.getAttribute('aria-describedby')===id)anchor.removeAttribute('aria-describedby')
      hint.remove()
      anchor=null
    }
    function show(){
      const label=anchor?.dataset.swanHint
      if(!anchor?.isConnected||!label||anchor.matches(':disabled,[aria-expanded=true]'))return
      const bounds=anchor.getBoundingClientRect()
      if(!bounds.height||!bounds.width)return
      hint.textContent=label
      const host=anchor.closest('dialog,[role=dialog],:fullscreen')??document.body
      host.appendChild(hint)
      if(!anchor.hasAttribute('aria-describedby')&&anchor.getAttribute('aria-label')!==label)anchor.setAttribute('aria-describedby',id)
      if(typeof hint.showPopover==='function'){
        hint.setAttribute('popover','manual')
        hint.showPopover()
      }
      const left=bounds.left+(bounds.width-hint.offsetWidth)/2
      const top=bounds.top-hint.offsetHeight-8
      hint.style.left=Math.max(10,Math.min(left,innerWidth-hint.offsetWidth-10))+'px'
      hint.style.top=(top>6?top:Math.min(bounds.bottom+8,innerHeight-hint.offsetHeight-6))+'px'
    }
    function start(event:Event){
      if(event instanceof PointerEvent&&event.pointerType==='touch')return
      const element=event.target instanceof Element?event.target.closest<HTMLElement>('[data-swan-hint]'):null
      if(element===anchor)return
      clear()
      if(!element||event.type==='focusin'&&!element.matches(':focus-visible'))return
      anchor=element
      timer=window.setTimeout(show,event.type==='focusin'?160:430)
    }
    function leave(event:PointerEvent){
      if(anchor&&(!(event.relatedTarget instanceof Node)||!anchor.contains(event.relatedTarget)))clear()
    }
    const events=new AbortController()
    const options={signal:events.signal,capture:true}
    document.addEventListener('pointerover',start,options)
    document.addEventListener('pointerout',leave,options)
    document.addEventListener('focusin',start,options)
    for(const key of ['pointerdown','focusout','keydown','scroll'])document.addEventListener(key,clear,options)
    window.addEventListener('blur',clear,options)
    window.addEventListener('resize',clear,options)
    return ()=>{events.abort();clear()}
  },[id])
  return null
}

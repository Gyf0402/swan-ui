import { useEffect, useId } from 'react'
import { localeFromParam, type Locale } from '../i18n'

const hints = {
  zh: ['请先选择一项。','请勾选此项后继续。','请填写此项。','请输入有效的邮箱地址。','请输入完整的网址。'],
  en: ['Choose an option.','Check this box to continue.','Please fill in this field.','Enter a valid email address.','Enter the full web address.'],
  ko: ['항목을 선택해 주세요.','계속하려면 이 항목을 선택해 주세요.','이 항목을 입력해 주세요.','올바른 이메일 주소를 입력해 주세요.','전체 주소를 입력해 주세요.'],
  ja: ['選択してください。','続けるにはチェックを入れてください。','この項目を入力してください。','正しいメールアドレスを入力してください。','完全な URL を入力してください。'],
  tr: ['Bir seçenek belirleyin.','Devam etmek için bu kutuyu işaretleyin.','Lütfen bu alanı doldurun.','Geçerli bir e-posta adresi girin.','Tam web adresini girin.'],
}
type Field = HTMLInputElement | HTMLTextAreaElement

function issue(field:Field, locale:Locale) {
  const message=hints[locale]
  if(field.validity.valueMissing){
    if(field.dataset.slot==='select-form-input')return message[0]
    if(field.type==='checkbox')return message[1]
    if(field.type!=='file')return message[2]
  }
  if(field.validity.typeMismatch&&field.type==='email')return message[3]
  if(field.validity.typeMismatch&&field.type==='url')return message[4]
  // The browser knows the exact min/max, step, pattern and length constraints.
  return field.validationMessage
}

// Keep constraint validation and reportValidity(). Replace only its floating
// bubble, and only for our forms. Examples embedded in the library are independent.
export function SwanValidation({locale}:{locale:Locale}) {
  const id=useId()
  useEffect(()=>{
    let release:undefined|(()=>void)
    let queued=false
    const invalid=(event:Event)=>{
      const field=event.target
      if(!(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement))return
      if(!field.form||!field.closest('.uc-dialog,.ops-page,.sp-form,.we-page,.swan-sign-in,.ws-main'))return
      const anchor=field.dataset.slot==='select-form-input'
        ?field.closest('label')?.querySelector<HTMLElement>('.swan-choice'):field
      if(!anchor||!anchor.getClientRects().length)return
      // The workspace changes its own language without changing the route.
      const lang=field.closest<HTMLElement>('[lang]')?.lang.split('-')[0].toLowerCase()
      const activeLocale=localeFromParam(lang||locale)??locale
      const text=issue(field,activeLocale)
      if(!text)return
      event.preventDefault()
      // One check can emit multiple invalid events, in document order.
      if(queued)return
      queued=true
      queueMicrotask(()=>{
        queued=false
        if(!field.isConnected||field.validity.valid||!anchor.isConnected)return
        release?.()
        const hint=document.createElement('span')
        hint.id=id
        hint.lang=activeLocale
        hint.className='swan-invalid'
        hint.textContent=text
        hint.setAttribute('role','alert')
        hint.setAttribute('data-glass-skip','')
        const host=anchor.closest('dialog,[role=dialog]')??document.body
        host.appendChild(hint)
        if(typeof hint.showPopover==='function'){
          hint.setAttribute('popover','manual')
          hint.showPopover()
        }
        const described=anchor.getAttribute('aria-describedby')
        anchor.setAttribute('aria-describedby', [described,id].filter(Boolean).join(' '))
        anchor.setAttribute('data-swan-invalid','')
        anchor.focus({preventScroll:true})
        const box=anchor.getBoundingClientRect()
        if(box.top<90||box.bottom>window.innerHeight-75)anchor.scrollIntoView({block:'center',behavior:'instant'})
        const place=()=>{
          if(!anchor.isConnected||!anchor.getClientRects().length){dismiss();return}
          const rect=anchor.getBoundingClientRect()
          const view=window.visualViewport
          const top=view?.offsetTop||0
          const bottom=top+(view?.height||window.innerHeight)
          const width=view?.width||window.innerWidth
          const height=hint.offsetHeight
          const y=rect.bottom+height+20<=bottom?rect.bottom+8:rect.top-height-8
          hint.style.top=Math.max(top+8,Math.min(bottom-height-8,y))+'px'
          hint.style.left=Math.max(12,Math.min(width-hint.offsetWidth-12,rect.left))+'px'
        }
        const events=new AbortController()
        const observer=new ResizeObserver(place)
        const dismiss=()=>{
          observer.disconnect()
          events.abort()
          if(anchor.hasAttribute('data-swan-invalid')){
            delete anchor.dataset.swanInvalid
            if(described)anchor.setAttribute('aria-describedby',described)
            else anchor.removeAttribute('aria-describedby')
          }
          hint.remove()
          release=undefined
        }
        release=dismiss
        const options={signal:events.signal,capture:true}
        document.addEventListener('pointerdown',dismiss,options)
        document.addEventListener('input',dismiss,options)
        document.addEventListener('change',dismiss,options)
        document.addEventListener('keydown',dismiss,options)
        field.form?.addEventListener('reset',dismiss,options)
        window.addEventListener('scroll',place,options)
        window.addEventListener('resize',place,options)
        window.visualViewport?.addEventListener('resize',place,options)
        observer.observe(anchor)
        place()
      })
    }
    document.addEventListener('invalid',invalid,true)
    return ()=>{document.removeEventListener('invalid',invalid,true);release?.()}
  },[id,locale])
  return null
}

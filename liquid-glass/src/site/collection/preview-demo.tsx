import {lazy,Suspense} from 'react'
import type {Locale} from '../i18n'
type Props={name:string;locale:Locale}

// Most pages contain no glass demos. Resolve the registry once, only when
// the first real preview comes into view, not when the gallery is opened.
const Surface=lazy(async()=>{
  const {DEMOS}=await import('@/docs/demos')
  return {default:({name,locale}:Props)=>{
    const Demo=DEMOS[name]?.components[locale]
    return Demo?<Demo/>:null
  }}
})
export function PreviewDemo(props:Props){
  return <div className="sw-sample"><Suspense fallback={null}><Surface {...props}/></Suspense></div>
}

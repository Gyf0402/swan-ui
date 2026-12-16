import {lazy,Suspense,useState} from 'react'
import type {Locale} from '../i18n'
import {useTheme} from '../theme'
import {glassPoster} from './glass-posters'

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
  const [theme]=useTheme()
  const [failed,setFailed]=useState<string>()
  const poster=glassPoster(props.name,props.locale,theme==='dark')
  // The listing is inert. The demo in the component's own page always runs live.
  if (poster && failed!==poster) return <img data-glass-poster="" className="absolute inset-0 size-full object-cover"
    width={1008} height={630} decoding="async" alt="" draggable={false}
    src={poster} onError={()=>setFailed(poster)}/>
  return <div className="sw-sample"><Suspense fallback={null}><Surface {...props}/></Suspense></div>
}

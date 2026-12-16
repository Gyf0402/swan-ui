import { lazy, Suspense, type ComponentType } from 'react'
import type { Locale } from '../i18n'

type Props={
  locale:Locale; account:string; disabled:boolean; id?:string; version?:number
  beginApply:()=>boolean; endApply:()=>void
  onSaved:(saved:{id:string;version:number;updated:number;picture:boolean;price?:number},code:string)=>void
}

// Optional pilot. The editor can ship independently, including on builds
// where the generation module is absent.
const modules=import.meta.glob<{default:ComponentType<Props>}>('./generation.tsx')
const load=modules['./generation.tsx']
const Generation=load&&lazy(()=>load().catch(()=>({default:()=>null})))
export function LabGeneration(props:Props){
  return Generation?<Suspense fallback={null}><Generation {...props}/></Suspense>:null
}

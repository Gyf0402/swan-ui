import { useEffect, useState } from 'react'

export type RecommendationFocus='balanced'|'fresh'|'style'
export type RecommendationView='auto'|'new'
export type RecommendationPreferences={version:1;enabled:boolean;focus:RecommendationFocus;dismissed:string[]}
export type RecommendationEntry={reason:string;fresh:boolean;item:{id:string}}

const KEY='swan:recommend-preferences'
const EVENT='swan-recommend-preferences'
const DENSITY_KEY='swan:discovery-density'
const DENSITY_EVENT='swan-discovery-density'
const FOCUS:readonly RecommendationFocus[]=['balanced','fresh','style']
const MAX_DISMISSED=60
export const defaultRecommendationPreferences=():RecommendationPreferences=>({version:1,enabled:true,focus:'balanced',dismissed:[]})
let memoryPreferences:RecommendationPreferences=defaultRecommendationPreferences()
let memoryDensity:'a'|'b'='a'
let preferencesInMemory=false
let densityInMemory=false

function cleanId(value:unknown){
  return typeof value==='string'&&value.length>0&&value.length<=192?value:undefined
}

export function parseRecommendationPreferences(raw:unknown):RecommendationPreferences {
  const fallback=defaultRecommendationPreferences()
  if(!raw||typeof raw!=='object')return fallback
  const row=raw as Partial<RecommendationPreferences>
  const dismissed=(Array.isArray(row.dismissed)?row.dismissed:[]).map(cleanId).filter((id):id is string=>!!id)
  return {
    version:1,
    enabled:row.enabled!==false,
    focus:FOCUS.includes(row.focus as RecommendationFocus)?row.focus as RecommendationFocus:'balanced',
    dismissed:[...new Set(dismissed)].slice(0,MAX_DISMISSED),
  }
}

export function tightenPreferences(prefs:RecommendationPreferences){
  return {...prefs,version:1 as const,dismissed:[...new Set(prefs.dismissed.filter(cleanId))].slice(0,MAX_DISMISSED)}
}

function readPreferences(){
  if(preferencesInMemory)return memoryPreferences
  try {
    const raw=localStorage.getItem(KEY)
    memoryPreferences=parseRecommendationPreferences(JSON.parse(raw??'null'))
  } catch { /* Restricted storage keeps the in-tab preferences. */ }
  return memoryPreferences
}

function writePreferences(prefs:RecommendationPreferences){
  const next=tightenPreferences(prefs)
  memoryPreferences=next
  try{localStorage.setItem(KEY,JSON.stringify(next));preferencesInMemory=false}
  catch{preferencesInMemory=true}
  window.dispatchEvent(new Event(EVENT))
  return next
}

export function useRecommendationPreferences(){
  const [prefs,set]=useState(defaultRecommendationPreferences)
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    const refresh=()=>{set(readPreferences());setReady(true)}
    refresh()
    window.addEventListener('storage',refresh)
    window.addEventListener(EVENT,refresh)
    return ()=>{window.removeEventListener('storage',refresh);window.removeEventListener(EVENT,refresh)}
  },[])
  function update(change:(current:RecommendationPreferences)=>RecommendationPreferences){
    const current=readPreferences()
    set(writePreferences(change(current)))
  }
  return {
    prefs,ready,
    setEnabled:(enabled:boolean)=>update(current=>({...current,enabled})),
    setFocus:(focus:RecommendationFocus)=>update(current=>({...current,focus})),
    dismiss:(id:string)=>{const value=cleanId(id);if(!value)return;update(current=>({...current,dismissed:[value,...current.dismissed.filter(key=>key!==value)]}))},
    restore:(id:string)=>update(current=>({...current,dismissed:current.dismissed.filter(key=>key!==id)})),
    clear:()=>update(current=>({...current,dismissed:[]})),
  }
}

const reasonRank:Record<string,number>={style:0,purpose:1,pair:2,topic:3,category:4}
export function applyRecommendationControls<T extends RecommendationEntry>(
  rows:readonly T[],
  prefs:RecommendationPreferences,
  view:RecommendationView='auto',
){
  const dismissed=new Set(prefs.enabled?prefs.dismissed:[])
  const indexed=rows.map((row,order)=>({row,order}))
  const shown=indexed.filter(({row})=>!dismissed.has(row.item.id))
  if(!prefs.enabled||view==='new'||prefs.focus==='balanced')return {items:shown.map(row=>row.row),hidden:indexed.length-shown.length}
  const ordered=[...shown].sort((a,b)=>{
    const pin=Number(b.row.reason==='pin')-Number(a.row.reason==='pin')
    if(pin)return pin
    if(prefs.focus==='fresh'){
      const fresh=Number(b.row.fresh)-Number(a.row.fresh)
      if(fresh)return fresh
    }else{
      const left=reasonRank[a.row.reason]??5,right=reasonRank[b.row.reason]??5
      if(left!==right)return left-right
    }
    return a.order-b.order
  })
  return {items:ordered.map(row=>row.row),hidden:indexed.length-shown.length}
}

export type DiscoveryDensity='a'|'b'
export function useDiscoveryDensity(){
  const [density,setDensity]=useState<DiscoveryDensity>('a')
  useEffect(()=>{
    const refresh=()=>{
      if(!densityInMemory)try{const value=localStorage.getItem(DENSITY_KEY);if(value==='a'||value==='b')memoryDensity=value}
      catch{/* Default layout. */}
      document.documentElement.dataset.discoveryDensity=memoryDensity
      setDensity(memoryDensity)
    }
    refresh()
    window.addEventListener('storage',refresh)
    window.addEventListener(DENSITY_EVENT,refresh)
    return ()=>{window.removeEventListener('storage',refresh);window.removeEventListener(DENSITY_EVENT,refresh)}
  },[])
  return [density,(value:DiscoveryDensity)=>{
    memoryDensity=value
    setDensity(value)
    document.documentElement.dataset.discoveryDensity=value
    try{localStorage.setItem(DENSITY_KEY,value);densityInMemory=false}
    catch{densityInMemory=true}
    window.dispatchEvent(new Event(DENSITY_EVENT))
  }] as const
}

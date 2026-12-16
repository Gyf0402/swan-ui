import { useState, type ReactNode, type FormEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { ApiIssue, type Desk, type Work } from './model'
import { words } from './words'
import { copyFor } from './lex'
import { Avatar } from './preview'
import { Icon } from './controls'
import './portal.css'

export const personal=['stats','profile','albums','network','inbox','security','feedback','rights','wallet','income'] as const
export type Personal=typeof personal[number]
export type Area={locale:Locale;desk:Desk;refresh:()=>Promise<void>}
export type Portrait={handle:string;nickname:string;bio:string;url:string;theme:string;avatar:string;certified:boolean}
export type Album={id:string;title:string;blurb:string;items:string[];updated:number}
export type Author=Portrait&{followers:number;works:number;mine:boolean;following:boolean;albums:Album[]}
export type Network={profile:Portrait|null;badge:{status:string;note:string;proof:string;reason:string}|null;albums:Album[];following:Portrait[];works:Work[];followers:number}
export type Policy={operator:string;contact:string;version:string;requireVerified:boolean;email:boolean;demo:boolean}
export type MainForm=FormEvent<HTMLFormElement>
export const money=(n:number)=>'¥'+(n/100).toLocaleString('zh-CN',{maximumFractionDigits:2})
export const shortDate=(time:number,locale:Locale)=>new Date(time).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
export const fields=(event:MainForm)=>{
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>
}
export function useTask(locale:Locale){
  const [busy,set]=useState(false)
  const [status,show]=useState<{error?:boolean;text:string}>()
  const run=async(task:()=>Promise<void>,label?:string)=>{
    if(busy)return
    set(true);show(undefined)
    try{await task();if(label)show({text:label})}
    catch(e){show({error:true,text:e instanceof ApiIssue&&locale==='zh'?e.message:words(locale).failed})}
    finally{set(false)}
  }
  return {busy,run,clear:()=>show(undefined),message:status?<p role={status.error?'alert':'status'} className={'sp-feedback'+(status.error?' sp-bad':'')}>{status.text}</p>:null}
}
export function Action({children,disabled=false,click,plain=false}:{children:ReactNode;disabled?:boolean;click?:()=>void;plain?:boolean}) {
  return <GlassButton size="sm" type={click?'button':'submit'} disabled={disabled} onClick={click}
    {...(!plain&&{className:'uc-primary',material:'tinted' as const})}>{children}</GlassButton>
}
export function State({locale,failed,retry}:{locale:Locale;failed?:boolean;retry?:()=>void}) {
  return <div className="uc-pending" role="status">{failed?<button onClick={retry}>{words(locale).retry}</button>:words(locale).loading}</div>
}
export function Badge({locale}:{locale:Locale}){
  return <span className="sp-verified" data-swan-hint={copyFor(locale).badge} role="img" aria-label={copyFor(locale).badge}><Icon name="check" size={13}/></span>
}
export function Photo({profile,size=52}:{profile:Portrait;size?:number}){
  return <Avatar name={profile.nickname} size={size} photo={profile.avatar}/>
}
export const themes=['lagoon','night','iris','peach','mint','silver'] as const
export function Cover({theme,src,alt=''}:{theme:string;src?:string;alt?:string}){
  const [failed,setFailed]=useState('')
  if(src&&src!==failed)return <img className="cpg-cover-image" src={src} alt={alt} onError={()=>setFailed(src)}/>
  return <div className="sp-banner" data-tone={theme} aria-hidden><div className="sp-ribbon"/><div className="sp-contour"/></div>
}
export function Row({title,info,children}:{title:string;info?:string;children?:ReactNode}){
  return <div className="sp-row"><div><b>{title}</b>{info&&<p>{info}</p>}</div>{children}</div>
}

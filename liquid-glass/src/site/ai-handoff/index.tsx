import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ComponentType } from 'react'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import type { PanelProps } from './panel'
import './trigger.css'

export type AgentMenuProps = {
  id:string
  title:string
  locale:Locale
  compact?:boolean
  plain?:boolean
  /** Join the surrounding GlassButtonGroup, including its roving tab stop. */
  grouped?:boolean
  image?:string|(()=>Promise<Blob>)
  example?:string
}

const labels={
  zh:['复制提示词','AI 工具与文件','已复制','暂时无法加载，请重试'],
  en:['Copy prompt','AI tools and files','Copied','Could not load. Try again.'],
  ko:['프롬프트 복사','AI 도구 및 파일','복사됨','불러오지 못했어요. 다시 시도해 주세요.'],
  ja:['プロンプトをコピー','AI ツールとファイル','コピーしました','読み込めませんでした。再試行してください。'],
  tr:['İstemi kopyala','Yapay zekâ araçları ve dosyalar','Kopyalandı','Yükleme başarısız. Tekrar deneyin.'],
}

type Access={ '21st':boolean; motionsites:boolean }
let access:Promise<Access>|undefined
function capabilities() {
  return access??=fetch('/api/ai/access',{mode:'same-origin',credentials:'omit',referrerPolicy:'no-referrer'})
    .then(r=>r.ok?r.json():Promise.reject())
    .catch(()=>{access=undefined;return {'21st':false,motionsites:false}})
}
const load=()=>import('./panel')
const warm=()=>{void load().catch(()=>{})}

export function AgentMenu(props:AgentMenuProps){
  const source=props.id.startsWith('21st-')?'21st':props.id.startsWith('ms-')?'motionsites':null
  return source&&!props.plain?<Managed key={source} source={source} options={props}/>:<Control key={props.id} {...props}/>
}
function Managed({source,options}:{source:keyof Access;options:AgentMenuProps}){
  const [allowed,allow]=useState(false)
  useEffect(()=>{
    let active=true
    if(location.protocol!=='file:') void capabilities().then(value=>{if(active) allow(value[source]===true)})
    return ()=>{active=false}
  },[source])
  return allowed?<Control key={options.id} {...options}/>:null
}

function Control(props:AgentMenuProps) {
  const {id,title,locale,compact,plain,grouped}=props
  const [copy,tools,copied,failed]=labels[locale]
  const panelId=useId()
  const [current,show]=useState<{Panel:ComponentType<PanelProps>;quick:boolean;anchor:HTMLButtonElement;initialFocus:PanelProps['initialFocus']}>()
  const [message,say]=useState(''),[busy,wait]=useState(false)
  const pending=busy||!!current?.quick
  const timer=useRef<number>(undefined),live=useRef(true)
  useEffect(()=>{live.current=true;return ()=>{live.current=false;clearTimeout(timer.current)}},[])
  function notice(value:string){
    say(value);clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>say(''),2100)
  }
  async function start(anchor:HTMLButtonElement,quick:boolean,initialFocus?:PanelProps['initialFocus']){
    if(pending) return
    if(current){show(undefined);return}
    say('');wait(true)
    try{
      const {Panel}=await load()
      if(live.current&&anchor.isConnected) show({Panel,quick,anchor,initialFocus})
    } catch { if(live.current)notice(failed) }
    finally { if(live.current)wait(false) }
  }
  const listeners={
    onPointerEnter:warm,onFocus:warm,
    'aria-busy':pending||undefined,
  }
  const menu={
    ...listeners,'aria-haspopup':'dialog' as const,'aria-expanded':!!current&&!current.quick,
    'aria-controls':current&&!current.quick?panelId:undefined,
    'aria-label':tools+' · '+title,'data-swan-hint':tools,
    onClick:(event:React.MouseEvent<HTMLButtonElement>)=>{
      event.stopPropagation()
      void start(event.currentTarget,false,event.detail===0?'first':undefined)
    },
    onKeyDown:(event:React.KeyboardEvent<HTMLButtonElement>)=>{
      if((event.key==='ArrowDown'||event.key==='ArrowUp')&&!current){
        event.preventDefault()
        event.stopPropagation()
        void start(event.currentTarget,false,event.key==='ArrowUp'?'last':'first')
      }
    },
  }
  const main={
    ...listeners,'aria-label':copy+' · '+title,
    onClick:(event:React.MouseEvent<HTMLButtonElement>)=>{event.stopPropagation();void start(event.currentTarget,true)},
  }
  const symbol=<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {pending?<path className="ah-wait" d="M21 12a9 9 0 1 1-9-9"/>:message===failed?<path d="M5 5l14 14M19 5 5 19"/>:
      message?<path d="m5 13 4 4L19 7"/>:<><rect x="8" y="8" width="12" height="13" rx="2.5"/><path d="M15 5V4a1 1 0 0 0-1-1H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/></>}
  </svg>
  // Cards and search rows can use an item alone without mounting a lens per row.
  const trigger=plain?
    <GlassButtonGroupItem className="ai-result-copy px-0!" data-swan-hint={copy} {...main}>
      {symbol}
    </GlassButtonGroupItem>:compact?
      <GlassButtonGroupItem className={grouped?'ah-quick px-0!':'ah-trigger ah-quick size-8! p-0! hover:bg-muted'} {...menu}>
        {pending?symbol:<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" aria-hidden>
          <path d="M10 3.5c.9 5.5 2.7 7.8 8 9-5.3.9-7.2 3-8 8.5-.9-5.5-2.6-7.6-8-8.5 5.4-1.2 7.1-3.5 8-9Z"/>
          <path d="M18.5 1.5c.3 2.1 1.1 3 3.5 3.5-2.4.4-3.2 1.4-3.5 3.5-.4-2.1-1.2-3.1-3.5-3.5 2.3-.5 3.1-1.4 3.5-3.5Z"/>
        </svg>}
      </GlassButtonGroupItem>:<>
        <GlassButtonGroupItem className="ah-copy" {...main}>{symbol}{copy}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem className="ah-expand px-0!" {...menu}><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="m4.5 6.25 3.5 3.5 3.5-3.5" stroke="currentColor" fill="none" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"/></svg></GlassButtonGroupItem>
      </>
  return <>
    {grouped||plain||compact?trigger:
      <GlassButtonGroup size="sm" className="ah-trigger ah-split bg-foreground text-background" aria-label={tools}>
        {trigger}
      </GlassButtonGroup>}
    {current&&<current.Panel key={id} {...props} anchor={current.anchor} quick={current.quick}
      panelId={panelId} initialFocus={current.initialFocus}
      interactive={()=>show(value=>value?.quick?{...value,quick:false}:value)}
      done={who=>{show(undefined);if(who!==undefined)notice(who?copied+' · '+who:copied)}}/>}
    {!!message&&createPortal(<div className="ah-feedback" role="status">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={message===failed?'M5 5l14 14M19 5 5 19':'m5 13 4 4L19 7'}/>
      </svg>
      <span>{message}</span>
    </div>,document.body)}
  </>
}

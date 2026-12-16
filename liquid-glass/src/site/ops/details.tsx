import { memo, useId, useMemo, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUpRight01Icon, ArrowRight01Icon, ComputerIcon, SmartPhone01Icon } from '@hugeicons/core-free-icons'
import { GlassButton, GlassCounter } from '@/components/liquid-glass'
import { SwanArtwork } from '../swan/Artwork'
import { Identity } from './tables'
import { fmt, type Totals } from './chart'

export function SwanPanel({users,disabled,resources,unpublished,owner}:{
  users:number;disabled:number;resources:number;unpublished:number;owner:boolean
}) {
  const people=<><span>注册用户</span><strong>{fmt(users)}</strong><small>{fmt(disabled)} 个已停用</small></>
  return <section className="op-swan-panel">
    <div className="op-swan-scene" aria-hidden>
      <svg viewBox="0 0 480 290" preserveAspectRatio="none">
        {Array.from({length:44},(_,i)=><path key={i} fill="none" stroke="white" strokeOpacity={.065+i*.0042} strokeWidth=".8"
          d={'M-10 '+(70+i*4.7)+' C155 '+(30+i*4.2)+' 265 '+(416-i*5.6)+' 510 '+(95+i*4.4)}/>)}
      </svg>
      <div className="ops-art"><SwanArtwork/></div>
    </div>
    <div className="ops-row"><h2>站点概况</h2><GlassButton asChild size="sm">
      <a href="/" target="_blank" rel="noreferrer" aria-label="打开前台"><HugeiconsIcon icon={ArrowUpRight01Icon} size={18} aria-hidden/></a>
    </GlassButton></div>
    <div className="op-summary">
      {owner?<a href="#users">{people}</a>:<div>{people}</div>}
      <a href="#resources"><span>已上架资源</span><strong>{fmt(resources-unpublished)}</strong><small>{fmt(unpublished)} 项已下架</small></a>
    </div>
  </section>
}

type Device = 'desktop'|'mobile'
const ratioFormat = {minimumFractionDigits:1,maximumFractionDigits:1}
export const Devices=memo(function Devices({totals}:{totals:Totals}) {
  const [selected,pick]=useState<Device>('desktop')
  const [highlight,hover]=useState<Device>()
  const active=highlight||selected
  const {views, mobile}=totals
  const wide=views-mobile
  const desktopRatio=views?wide/views:0
  const percent=views?(active==='desktop'?desktopRatio:1-desktopRatio)*100:0
  const id=useId().replaceAll(':','')
  const cutoff=views?Math.round(100*desktopRatio):0
  const devices=[
    {name:'desktop',label:'宽屏端',value:wide,icon:ComputerIcon},
    {name:'mobile',label:'移动端',value:mobile,icon:SmartPhone01Icon},
  ] as const
  const current=devices[active==='desktop'?0:1]
  const dial=useMemo(()=><svg viewBox="-122 -122 244 244" aria-hidden onPointerLeave={()=>hover(undefined)}>
        <defs>
          <linearGradient id={id+'blue'} gradientUnits="userSpaceOnUse" x1="0" y1="-76" x2="0" y2="-111">
            <stop stopColor="var(--ops-sky)"/><stop offset=".48" stopColor="var(--ops-line)"/><stop offset="1" stopColor="var(--ops-deep)"/>
          </linearGradient>
          <linearGradient id={id+'aqua'} gradientUnits="userSpaceOnUse" x1="0" y1="-76" x2="0" y2="-111">
            <stop stopColor="var(--ops-mint)"/><stop offset=".7" stopColor="var(--ops-teal)"/><stop offset="1" stopColor="var(--ops-ocean)"/>
          </linearGradient>
        </defs>
        <circle r="119" fill="none" stroke="var(--ops-border)" strokeDasharray="1 5.23" strokeWidth="2.8"/>
        <circle r="68" fill="var(--ops-surface)" stroke="var(--ops-border)" strokeWidth=".9" />
        {Array.from({length:100},(_,i)=>{
          const desktop=i<cutoff
          const key=desktop?'desktop':'mobile'
          const end=desktop?cutoff:100
          const start=desktop?0:cutoff
          const edge=!!views&&cutoff>0&&cutoff<100&&(i===end-1||i===start)
          return <g key={i} transform={'rotate('+(i+.5)*3.6+')'} data-device={key} onPointerEnter={()=>hover(key)}
             onClick={()=>pick(key)} className="op-groove">
            <rect y="-113" x="-3.5" width="7" height="41" fill="transparent"/>
            <path d="M-2.25-107Q-2.25-109 0-109T2.25-107L1.6-78Q1.6-76 0-76T-1.6-78Z" data-edge={edge}
              fill={views?'url(#'+id+(desktop?'blue':'aqua')+')':'var(--ops-divider)'}/>
          </g>
        })}
      </svg>,[cutoff,id,views])
  return <section className="ops-box op-device">
    <div className="ops-row"><h2>设备分布</h2><small>按浏览量</small></div>
    <div className="op-dial" data-active={active}>
      {dial}
      <div className="op-dial-value">
        <HugeiconsIcon icon={current.icon} size={20} strokeWidth={1.6}/>
        <strong>{views?<><GlassCounter follow value={percent} locales="zh-CN" format={ratioFormat}/><small>%</small></>:'—'}</strong>
        <span>{current.label}</span>
      </div>
    </div>
    <div className="op-device-legend" onPointerLeave={()=>hover(undefined)}>
      {devices.map(d=><button key={d.name} aria-pressed={d.name===selected}
        onClick={()=>pick(d.name)} onPointerEnter={()=>hover(d.name)}>
        <i/><span>{d.label}</span><strong>{fmt(d.value)}</strong>
        <small>{views?(d.value/views*100).toFixed(1)+'%':'—'}</small>
      </button>)}
    </div>
  </section>
})

export type Event = {id:number; actor:string; time:number; target:string; action:string}
const when = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
export function Activity({events}:{events:Event[]}) {
  return <section className="ops-box op-activity">
    <div className="ops-row"><h2>最近操作</h2>
      <a className="ops-link" href="#audit">全部记录 <HugeiconsIcon size={14} icon={ArrowRight01Icon}/></a>
    </div>
    {!events.length && <p>暂无操作记录</p>}
    {events.map(r=><div className="op-event" key={r.id}>
      <Identity name={r.actor}/>
      <div><strong>{r.actor}</strong><span>{r.action}</span><b data-swan-hint={r.target}>{r.target}</b></div>
      <time dateTime={new Date(r.time).toISOString()}>{when.format(r.time)}</time>
    </div>)}
  </section>
}

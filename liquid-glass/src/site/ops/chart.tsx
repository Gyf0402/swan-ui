import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ChartLineData01Icon, ViewIcon, Layers01Icon, ChartBarLineIcon } from '@hugeicons/core-free-icons'
import { GlassCounter, GlassTabs } from '@/components/liquid-glass'

export type Totals = { views:number; starts:number; mobile:number }
export type Day = Totals & { day:string }
export type Period = Totals & { series:Day[] }
export type Scope = Period & { prior:Period|null }
type Metric = 'views'|'starts'|'depth'
const formatter = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2})
const depthFormat = {minimumFractionDigits:2,maximumFractionDigits:2}
export const fmt = (value:number) => formatter.format(value)
export const dateLabel = (day:string) => day.slice(5).replace('-','/')
const metrics = [
  {key:'views',title:'浏览量',icon:ViewIcon},
  {key:'starts',title:'访问次数',icon:ChartLineData01Icon},
  {key:'depth',title:'次均浏览页数',icon:Layers01Icon},
] as const
const plotTypes = [
  {value:'line',label:'','aria-label':'折线图',icon:<HugeiconsIcon icon={ChartLineData01Icon} size={16} aria-hidden data-swan-hint="折线图"/>},
  {value:'bars',label:'','aria-label':'柱状图',icon:<HugeiconsIcon icon={ChartBarLineIcon} size={16} aria-hidden data-swan-hint="柱状图"/>},
]
const read = (s:Totals,key:Metric) => key==='depth' ? (s.starts?s.views/s.starts:0) : s[key]
function ceiling(max:number) {
  const n = Math.max(max/4,0.25)
  const unit = 10 ** Math.floor(Math.log10(n))
  const step = [1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,9,10].find(v=>v*unit>=n) || 10
  return step*unit*4
}

// Monotone cubic interpolation keeps local peaks at the measured values.
export function pathFor(values:number[], max:number, height=212, width=750) {
  const y = values.map(n=>height*(1-n/max))
  const step = width / (values.length-1)
  const slopes = y.slice(1).map((p,i)=>p-y[i])
  const tangent = (i:number) => {
    if (i===0 || i===slopes.length) return slopes[i]??slopes[i-1]
    const a=slopes[i-1], b=slopes[i]
    return a*b>0 ? 2*a*b/(a+b) : 0
  }
  return y.reduce((s,p,i)=>i===0?'M0 '+p:
    s+' C'+(i-2/3)*step+' '+(y[i-1]+tangent(i-1)/3)+' '+(i-1/3)*step+' '+(p-tangent(i)/3)+' '+i*step+' '+p,'')
}
const titleFor = (key:Metric, drill:boolean) => {
  if (drill && key==='depth') return '移动端浏览量'
  if (drill && key==='starts') return '入口次数'
  return metrics.find(m=>m.key===key)!.title
}
const valueFor = (s:Totals,key:Metric,drill:boolean) => drill&&key==='depth'?s.mobile:read(s,key)
function Change({current,previous}:{current:number;previous?:number}) {
  if (!previous) return null
  const value = Math.round((current/previous-1)*1000)/10
  return <span className="op-delta" data-tone={value>0?'up':value<0?'down':'flat'} data-swan-hint={'上期 '+fmt(previous)}>
    {value!==0 && <svg viewBox="0 0 12 12" width="12" height="12" fill="none" aria-hidden>
      <path d={value>0?'M2 9.5 9.5 2M3 2h6.5v6.5':'M2 2l7.5 7.5M3 9.5h6.5V3'} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.55"/>
    </svg>}<span className="sr-only">{value<0?'下降':'增长'}</span>{fmt(Math.abs(value))}%
  </span>
}

export const Performance = memo(function Performance({scope,drill}:{scope:Scope;drill:boolean}) {
  const [metric,setMetric]=useState<Metric>('views')
  const [drawBars,setBars]=useState(false)
  const [compare,setCompare]=useState(true)
  return <section className="ops-box op-performance" aria-label="访问趋势">
    <div className="op-scores">
      {metrics.map(m=>{
        const key=m.key
        const value=valueFor(scope,key,drill)
        const prior=scope.prior?valueFor(scope.prior,key,drill):undefined
        const depth=key==='depth'&&!drill
        return <button key={key} type="button" onClick={()=>setMetric(key)} aria-pressed={metric===key}>
          <span><HugeiconsIcon icon={m.icon} size={16}/>{titleFor(key,drill)}</span>
          <div><strong>{depth&&!scope.starts?'—':<GlassCounter locales="zh-CN" follow value={value} format={depth?depthFormat:undefined}/>}</strong>
            {!(depth&&!scope.starts)&&<Change current={value} previous={prior}/>}</div>
        </button>
      })}
    </div>
    <div className="op-trend-top">
      <div className="op-key"><span><i/>本期</span>
        {scope.prior && <button aria-pressed={compare} onClick={()=>setCompare(v=>!v)} data-swan-hint={compare?'隐藏上期':'显示上期'}><i/>上期</button>}
      </div>
      <GlassTabs size="sm" className="op-plot-types" aria-label="图表类型" options={plotTypes}
        value={drawBars?'bars':'line'} onValueChange={value=>setBars(value==='bars')}/>
    </div>
    <Plot scope={scope} metric={metric} drill={drill} drawBars={drawBars} compare={compare}/>
  </section>
})

function Plot({scope,metric,drill,drawBars,compare}:{
  scope:Scope;metric:Metric;drill:boolean;drawBars:boolean;compare:boolean
}) {
  const [at,hover]=useState<number>()
  const uid=useId().replaceAll(':','')
  const frame=useRef(0)
  const latestX=useRef(0)
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);frame.current=0},[scope,drawBars])
  // Cache the drawing and both axes. Pointer movement only changes the probe
  // and, in bar mode, a single SVG reference to the highlighted day.
  const {heights,previous,peak,max,last,axis,ticks,drawing}=useMemo(()=>{
    const heights=scope.series.map(d=>valueFor(d,metric,drill))
    const previous=compare?scope.prior?.series.map(d=>valueFor(d,metric,drill)):undefined
    const peak=Math.max(...heights)
    const max=ceiling(Math.max(peak,...(previous||[]),1))
    const last=heights.length-1
    const path=drawBars?'':pathFor(heights,max)
    const axis=<div className="op-axis">{[4,3,2,1,0].map(n=><span key={n}>{fmt(max*n/4)}</span>)}</div>
    const ticks=<div className="op-axis-x">{Array.from({length:7},(_,i)=>{
      const tick=Math.round(i*last/6)
      return <span key={i} style={{left:position(tick,last,drawBars)+'%'}}>{dateLabel(scope.series[tick].day)}</span>
    })}</div>
    const drawing=<>
          <defs>
            <linearGradient id={uid+'a'} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--ops-line)" stopOpacity=".29"/>
              <stop offset=".62" stopColor="var(--ops-line)" stopOpacity=".09"/>
              <stop offset="1" stopColor="var(--ops-line)" stopOpacity=".015"/>
            </linearGradient>
            <linearGradient id={uid+'b'} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--ops-line)"/><stop offset="1" stopColor="var(--ops-line)" stopOpacity=".54"/></linearGradient>
            <pattern id={uid+'dots'} width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r=".77" fill="var(--ops-line)" opacity=".18"/></pattern>
          </defs>
          {[0,53,106,159,212].map(y=><path key={y} d={'M0 '+y+'h750'} stroke="var(--ops-divider)" strokeDasharray={y===212?'':'3 5'} vectorEffect="non-scaling-stroke"/>)}
          <g className="op-ink" key={metric+last+drawBars+drill}>
            {!drawBars && <>
              <path d={path+'V212 H0Z'} fill={'url(#'+uid+'a)'}/>
              <path d={path+'V212 H0Z'} fill={'url(#'+uid+'dots)'}/>
              {previous && <path d={pathFor(previous,max)} fill="none" stroke="var(--ops-previous)" strokeWidth="1.9" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>}
              <path d={path} stroke="var(--ops-line)" strokeWidth="2.7" fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
            </>}
            {drawBars && heights.map((value,i)=>{
              const step=750/(last+1)
              const w=Math.min(48,step*.72)
              const start=(i+.5)*step-w/2
              const size=previous?w*.46:w
              return <g key={i} id={uid+'bar'+i}>
                {previous && <rect x={start} width={size} y={212-previous[i]/max*212} height={previous[i]/max*212} rx={Math.min(5,size/2)} fill="var(--ops-previous)" opacity=".56"/>}
                <rect x={start+w-size} width={size} y={212-value/max*212} height={value/max*212} rx={Math.min(5,size/2)} fill={'url(#'+uid+'b)'}/>
              </g>
            })}
          </g>
    </>
    return {heights,previous,peak,max,last,axis,ticks,drawing}
  },[scope,metric,drill,drawBars,compare,uid])
  const index=at===undefined?heights.indexOf(peak):Math.min(at,last)
  const focused=scope.series[index]
  const left=position(index,last,drawBars)
  function stopProbe() {
    cancelAnimationFrame(frame.current)
    frame.current=0
  }
  function clearProbe() {
    stopProbe()
    hover(undefined)
  }
  function probe(element:HTMLDivElement,x:number) {
    latestX.current=x
    if(frame.current)return
    frame.current=requestAnimationFrame(()=>{
      frame.current=0
      const rect=element.getBoundingClientRect()
      if(!rect.width)return
      const t=Math.max(0,Math.min(1,(latestX.current-rect.left)/rect.width))
      hover(drawBars?Math.min(last,Math.floor(t*(last+1))):Math.round(t*last))
    })
  }
  const present=heights[index]
  const date=dateLabel(focused.day)
  const label=titleFor(metric,drill)
  const undefinedDepth=!drill&&metric==='depth'&&!scope.starts
  return <div className="op-chart">
      {axis}
      <div className="ops-plot" role="slider" aria-label={label+'，用方向键逐日查看'} aria-valuemin={1} aria-valuemax={last+1}
        aria-valuenow={index+1} aria-valuetext={date+' '+label+' '+fmt(present)} tabIndex={0}
        onFocus={()=>hover(i=>i??last)} onBlur={clearProbe}
        onPointerLeave={e=>{if(e.pointerType!=='touch')clearProbe()}}
        onPointerCancel={clearProbe}
        onPointerDown={e=>probe(e.currentTarget,e.clientX)}
        onPointerMove={e=>probe(e.currentTarget,e.clientX)}
        onKeyDown={e=>{
          const next:Record<string,number>={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index+1,ArrowDown:index-1,Home:0,End:last}
          if(Object.hasOwn(next,e.key)){e.preventDefault();stopProbe();hover(Math.max(0,Math.min(last,next[e.key])))}
          if(e.key==='Escape')clearProbe()
        }}>
        <svg viewBox="0 0 750 212" preserveAspectRatio="none" aria-hidden>
          {drawing}
          {drawBars&&at!==undefined&&<use href={'#'+uid+'bar'+index}/>}
        </svg>
        {peak===0 && <div className="op-empty">{undefinedDepth?'当前周期没有访问起点':'当前周期暂无记录'}</div>}
        {(at!==undefined||peak>0&&!drawBars) && <div className="op-probe" data-active={at!==undefined} style={{left:left+'%'}}>
          {!drawBars && <i style={{top:(1-present/max)*100+'%'}}/>}
          {at!==undefined && <div className="op-pop" data-left={left>54}>
            <strong>{focused.day}</strong>
            <span><i/>{label} <b>{fmt(present)}</b></span>
            {previous && <span><i/>{dateLabel(scope.prior!.series[index].day)} <b>{fmt(previous[index])}</b></span>}
          </div>}
        </div>}
        {ticks}
      </div>
    </div>
}

function position(i:number,last:number,bars:boolean) {
  return (bars?(i+.5)/(last+1):i/Math.max(last,1))*100
}

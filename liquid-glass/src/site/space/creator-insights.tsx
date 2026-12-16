import { useState, type PointerEvent } from 'react'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { SwanSelect } from '../controls/choice'
import { localizedPath, type Locale } from '../i18n'
import { useData } from './model'
import { type Area, money, State } from './portal'
import { creatorWords } from './creator-words'
import { words } from './words'
import { writing } from './writing'
import { copyFor } from './lex'
import { Icon } from './controls'
import './creator-insights.css'

const measures=['views','copies','saved','remixes','earned'] as const
type Metric=typeof measures[number]
type Point={day:string}&Record<Metric,number|null>
type Credit={id:string;title:string;credit:string;published:number}
type Details={
  title:string;published:number;enabled:boolean;copyAvailable:boolean;series:Point[]
  saved:number;earnings:null|{earned:number;hold:number;sold:number}
  parent:Credit|null;remixes:Credit[]
}

const formatMetric=(n:number|null,key:Metric,locale:Locale)=>n===null?'—':key==='earned'?money(n):n.toLocaleString(locale)

// Pointer scrubbing only changes the chart, not the filters or daily table.
function TrendChart({series,metric,locale,t}:{series:Point[];metric:Metric;locale:Locale;t:ReturnType<typeof creatorWords>}){
  const [index,inspect]=useState(series.length-1)
  const active=Math.min(index,series.length-1)
  const value=series[active]?.[metric]??null
  const peak=Math.max(0,...series.map(point=>point[metric]??0))
  const current=series[active]?.day+' · '+(value===null?t.unavailable:formatMetric(value,metric,locale))
  function pointAt(event:PointerEvent<HTMLDivElement>){
    const {left,width}=event.currentTarget.getBoundingClientRect()
    const index=Math.floor((event.clientX-left)*series.length/width)
    inspect(Math.max(0,Math.min(index,series.length-1)))
  }
  return <>
    <div className="ci-current">
      <span>{t[metric]}</span><strong>{current}</strong>
    </div>
    <div className="ci-bars" role="slider" tabIndex={0} aria-label={t[metric]} aria-valuemin={0}
      aria-valuemax={series.length-1} aria-valuenow={active} aria-valuetext={current}
      onPointerMove={pointAt} onPointerDown={pointAt}
      onKeyDown={e=>{
        if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End'].includes(e.key))return
        e.preventDefault()
        inspect(e.key==='Home'?0:e.key==='End'?series.length-1:Math.min(series.length-1,Math.max(0,active+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1))))
      }}>
      {series.map((point,i)=><div key={point.day} aria-hidden data-current={active===i||undefined}>
        {point[metric]===null?<i data-empty=""/>:<i data-zero={point[metric]===0||undefined} style={{height:100*point[metric]/(peak||1)+'%'}}/>}
      </div>)}
    </div>
    <div className="ci-axis" aria-hidden>{[0,Math.floor(series.length/2),series.length-1].map(i=><span key={i}>{series[i].day.slice(5)}</span>)}</div>
  </>
}

export function WorkInsights({id,desk,locale}:Area&{id:string}){
  const w=words(locale),t=creatorWords(locale),c=copyFor(locale)
  const [days,change]=useState<'7'|'30'|'90'>('30')
  const [metric,select]=useState<Metric>('views')
  const {data,...request}=useData<Details>('/api/insights?item='+id+'&days='+days,desk.user.id)
  const back=<a className="sp-link" href="#stats"><Icon name="back" size={15}/>{t.overview}</a>
  if(request.failed)return <>{back}<State locale={locale} {...request}/></>
  const {series=[],remixes=[],parent,earnings}=data??{}
  const available=measures.filter(key=>key!=='earned'||!!earnings)
  const detail=(work:string)=>localizedPath('/community?item='+work,locale)
  const count=(n:number|null,key:Metric)=>formatMetric(n,key,locale)
  const totals=(key:Metric)=>{
    const seen=series.flatMap(point=>point[key]===null?[]:[point[key]])
    return seen.length?seen.reduce((n,x)=>n+x,0):null
  }
  const hint=metric==='saved'?t.saveInfo:metric==='remixes'?t.remixInfo:metric==='earned'?t.incomeInfo:t.privacy
  const options=desk.works.filter(work=>!!work.published&&!work.hidden)
  function relation(work:Credit){
    return <a className="ci-credit" key={work.id} href={detail(work.id)}>
      <bdi>{work.title}</bdi><span><bdi>{work.credit}</bdi> · {new Date(work.published).toLocaleDateString(locale,{timeZone:'Asia/Shanghai'})}</span>
      <Icon name="out" size={15}/>
    </a>
  }
  return <section className="ci-root" aria-label={t.open}>
    <div className="ci-head sn-actions">
      {back}
      <SwanSelect aria-label={t.choose} value={id} onValueChange={next=>location.hash='stats='+next}>
        {options.map(item=><option key={item.id} value={item.id}>{item.id===id&&data?data.title:item.title}</option>)}
      </SwanSelect>
      <GlassButtonGroup size="sm" tempo="quick" className="ci-actions bg-surface text-foreground" aria-label={data?.title||t.open}>
        <GlassButtonGroupItem asChild><a href={detail(id)}>{writing(locale).public}<Icon name="out" size={15}/></a></GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem asChild><a href={'#edit='+id}><Icon name="edit" size={15}/>{w.edit}</a></GlassButtonGroupItem>
      </GlassButtonGroup>
    </div>
    <div className="sn-panel ci-trend">
      <div className="sp-flex">
        <div><h3>{t.trend}</h3>{!!series.length&&<span className="ci-range">{series[0].day} – {series.at(-1)?.day}</span>}</div>
        <GlassTabs size="sm" className="ci-period" aria-label={t.date} value={days} onValueChange={change}
          options={[{value:'7',label:w.week},{value:'30',label:w.month},{value:'90',label:t.days90}]}/>
      </div>
      {!data?<State locale={locale}/>:<>
        <div className="ci-metrics" role="group" aria-label={t.trend}>
          {available.map(key=>
            <button type="button" key={key} aria-pressed={key===metric} data-metric={key} onClick={()=>select(key)}>
              <span>{t[key]}</span>
              <strong>{count(totals(key),key)}</strong>
            </button>)}
        </div>
        {!!series.length&&<TrendChart key={days} series={series} metric={metric} locale={locale} t={t}/>}
        <p>{hint}</p>
        {!data.enabled&&<p>{t.disabled}</p>}
        {!data.copyAvailable&&<p>{t.restricted}</p>}
        <details className="ci-table swan-disclosure"><summary>{t.daily}</summary>
          <div tabIndex={0}>
            <table>
              <thead><tr><th scope="col">{t.date}</th>{available.map(key=><th scope="col" key={key}>{t[key]}</th>)}</tr></thead>
              <tbody>{[...series].reverse().map(point=><tr key={point.day}><th scope="row">{point.day}</th>
                {available.map(key=><td key={key}>{count(point[key],key)}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
    </div>
    {data&&<>
      <div className="ci-totals">
        <h3>{t.overview}</h3>
        <div className="ci-summaries">
          <div><span>{c.total}</span><strong>{data.saved.toLocaleString(locale)}</strong></div>
          <div><span>{t.totalRemixes}</span><strong>{remixes.length.toLocaleString(locale)}</strong></div>
          {earnings&&<>
            <div><span>{t.revenue}</span><strong>{money(earnings.earned)}</strong></div>
            <div><span>{t.hold}</span><strong>{money(earnings.hold)}</strong></div>
            <div><span>{t.sold}</span><strong>{earnings.sold.toLocaleString(locale)}</strong></div>
          </>}
        </div>
        <p>{earnings?t.incomeInfo:t.offline}</p>
        {earnings&&<a href="#income" className="sp-link">{c.income}<Icon name="forward" size={14}/></a>}
      </div>
      <div className="ci-relations sn-rail">
        {parent&&<><h3>{w.originalWork}</h3>{relation(parent)}</>}
        <h3>{t.totalRemixes}</h3>
        {!remixes.length?<p>{t.none}</p>:remixes.map(relation)}
      </div>
    </>}
  </section>
}

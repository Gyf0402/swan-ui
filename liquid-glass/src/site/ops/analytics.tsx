
import { memo, useEffect, useMemo, useState } from 'react'
import { DailyStrip } from './operations-center'
import { Engagement } from './engagement'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowRight01Icon, ArrowUpDownIcon, Cancel01Icon, Search01Icon, Download01Icon, Calendar03Icon,
  Home01Icon, Layers01Icon, BookOpen01Icon, AiBrain01Icon, Globe02Icon, Image01Icon, LinkSquare01Icon,
} from '@hugeicons/core-free-icons'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { collection, entryPath } from '../collection/catalog'
import { request } from './api'
import { Activity, Devices, SwanPanel, type Event } from './details'
import { fmt, pathFor, Performance, type Scope, type Day, type Totals } from './chart'
import { buildAnalyticsCsv, resolveAnalyticsResult, watchAnalyticsRequest, type AnalyticsResult } from './analytics-scope'
import './analytics.css'

type Ranking = Totals & {path:string; series:number[]; daily:Day[]; prior:Scope['prior']}
type Overview = {
  users:number; disabled:number; resources:number; unpublished:number
  stats:Scope & {top:Ranking[]}; recent:Event[]
}
const names:Record<string,string> = {
  '/':'首页', '/sites':'网站案例', '/components':'组件库', '/docs/ai':'AI 接入', '/docs':'文档',
  '/inspiration':'设计灵感', '/components/21st':'21st 组件详情', '/ai/guide':'接入指南',
  '/ai/llms':'资源索引', '/ai/llms-full':'完整文档',
  ...Object.fromEntries(collection.map(e=>[entryPath(e),e.title.zh])),
}
const icons:Record<string,typeof Home01Icon> = {
  '/':Home01Icon,'/sites':Globe02Icon,'/components':Layers01Icon,
  '/docs/ai':AiBrain01Icon,'/inspiration':Image01Icon,'/docs':BookOpen01Icon,
}
const periods=['7','30','90'].map(value=>({value,label:value+' 天'}))
const searchOptics={shadow:.38,shadowOffset:.5,shadowSoftness:2.4}
const percent=(n:number,denom:number)=>denom?(n/denom*100).toFixed(1)+'%':'—'
const periodLabel=(p:Scope)=>{
  const [a,b]=[p.series[0].day,p.series.at(-1)!.day]
  return a.replaceAll('-','.')+' – '+(a.slice(0,4)===b.slice(0,4)?b.slice(5):b).replaceAll('-','.')
}
function download(scope:Scope,name:string) {
  const csv=buildAnalyticsCsv(scope,name)
  const url=URL.createObjectURL(new Blob([csv.content],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=csv.filename
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}

type SortKey = 'views'|'starts'|'mobile'
const Sparkline=memo(function Sparkline({series}:{series:number[]}) {
  const floor=.93*Math.min(...series)
  const path=pathFor(series.map(v=>v-floor),Math.max(1,Math.max(...series)-floor),24,96)
  return <svg viewBox="0 0 96 26" preserveAspectRatio="none" aria-hidden>
    <path d={path} fill="none" stroke="var(--ops-line)" strokeWidth="1.7" vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
  </svg>
})

function Pages({stats,detail,active,choose}:{
  stats:Overview['stats'];detail:boolean;active?:string;choose:(path?:string)=>void
}) {
  const [query,filter]=useState('')
  const [sort,order]=useState<{key:SortKey;desc:boolean}>({key:'views',desc:true})
  const result=useMemo(()=>{
    if(!detail) return stats.top.slice(0,5)
    const score=(r:Ranking)=>sort.key==='mobile'?r.mobile/r.views:r[sort.key]
    const text=query.trim().toLowerCase()
    return stats.top.filter(r=>(r.path+' '+(names[r.path]||'')).toLowerCase().includes(text))
      .sort((a,b)=>(sort.desc?-1:1)*(score(a)-score(b)))
  },[detail,stats,sort,query])
  const heading=(key:SortKey,title:string)=><th scope="col" className={'op-by-'+key}
    aria-sort={sort.key!==key?'none':sort.desc?'descending':'ascending'}>
    {detail?<button onClick={()=>order({key,desc:key!==sort.key||!sort.desc})}>
      {title}<HugeiconsIcon icon={ArrowUpDownIcon} size={13}/></button>:title}
  </th>
  return <section className="ops-box op-pages" data-short={!detail}>
    <div className="ops-row">
      <h2>热门页面{detail && <small>{stats.top.length}</small>}</h2>
      {detail?<GlassInput size="sm" className="op-search" aria-label="搜索热门页面" aria-keyshortcuts="/" placeholder="搜索页面或路径"
        start={<HugeiconsIcon icon={Search01Icon} size={16}/>} clearLabel="清空" value={query}
        onValueChange={filter} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing)filter('')}}
        optics={searchOptics}/>:
        <a className="ops-link" href="#analytics">查看统计<HugeiconsIcon icon={ArrowRight01Icon} size={14}/></a>}
    </div>
    {result.length===0?<p>{stats.top.length?'没有匹配的页面':'当前时间段暂无浏览记录'}</p>:
      <table>
        <thead><tr><th scope="col">页面</th>{heading('views','浏览量')}
          {detail && <><th scope="col" className="op-share">全站占比</th>{heading('starts','入口次数')}{heading('mobile','移动占比')}</>}
          <th scope="col" className="op-mini">流量走势</th>{detail && <th aria-label="打开页面"/>}
        </tr></thead>
        <tbody>{result.map(r=>{
          const caption=names[r.path]||r.path
          return <tr key={r.path} data-current={r.path===active}>
            <td><button type="button" data-swan-hint={'查看 '+caption+' 的访问数据'} aria-pressed={r.path===active}
              onClick={()=>choose(active===r.path?undefined:r.path)}>
              <span className="op-site-icon"><HugeiconsIcon icon={icons[r.path]||Layers01Icon} size={16}/></span>
              <span><b>{caption}</b>{detail && names[r.path] && <small>{r.path}</small>}</span>
            </button></td>
            <td className="op-by-views"><b>{fmt(r.views)}</b></td>
            {detail && <>
              <td className="op-share"><div><span><i style={{width:percent(r.views,stats.views)}}/></span>{percent(r.views,stats.views)}</div></td>
              <td className="op-by-starts">{fmt(r.starts)}</td>
              <td className="op-by-mobile">{percent(r.mobile,r.views)}</td>
            </>}
            <td className="op-mini"><Sparkline series={r.series}/></td>
            {detail && <td className="op-open"><a href={r.path} aria-label={'访问 '+caption} target="_blank" rel="noreferrer"><HugeiconsIcon size={15} icon={LinkSquare01Icon}/></a></td>}
          </tr>
        })}</tbody>
      </table>}
  </section>
}

export const Analytics=memo(function Analytics({days,period,detail,refresh,owner,permissions}:{
  days:string;period:(v:string)=>void; detail:boolean; refresh:number;owner:boolean;permissions?:string[]
}) {
  const [result,set]=useState<AnalyticsResult<Overview>>()
  const [active,choose]=useState<string>()
  const [retry,again]=useState(0)
  // Each visit to a period needs its own successful response, even for 7 → 30 → 7.
  const query=useMemo(()=>({days,refresh,retry}),[days,refresh,retry])
  useEffect(()=>watchAnalyticsRequest(query,request<Overview>('/api/admin/overview?days='+query.days),set),[query])
  const resolved=useMemo(()=>resolveAnalyticsResult(query,result,active,names),[query,result,active])
  const {overview,error,item,scope,pending,missing,canExport,label:name}=resolved
  const periodScope=scope??overview?.stats
  function change(path?:string) {
    if(path && !detail) window.location.hash='analytics'
    choose(path)
    window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
  }
  useEffect(()=>{if(!detail)choose(undefined)},[detail])
  return <>
    <div className="ops-heading">
      <div className="op-title">
        <h1>{detail?'访问统计':'运营总览'}</h1>
        {active && <GlassButton size="sm" className="op-focus" onClick={()=>choose(undefined)} aria-label={'清除页面筛选 · '+name}
          data-swan-hint="清除页面筛选" icon={<HugeiconsIcon icon={Cancel01Icon} size={13} aria-hidden/>}><span>{name}</span></GlassButton>}
        {periodScope && <span className="op-period"><HugeiconsIcon icon={Calendar03Icon} size={15}/>{periodLabel(periodScope)}</span>}
      </div>
      <div className="ops-tools">
        <GlassTabs size="sm" aria-label="统计时间" options={periods} value={days} onValueChange={period}/>
        <GlassButton size="sm" className="ops-primary" material="tinted" disabled={!canExport} icon={<HugeiconsIcon icon={Download01Icon} size={15}/>}
          onClick={()=>canExport&&scope&&download(scope as Scope,name)}>导出 CSV</GlassButton>
      </div>
    </div>
    {error?<div role="alert">{error} <GlassButton size="sm" onClick={()=>again(n=>n+1)}>重试</GlassButton></div>:!overview||(!scope&&!missing)?<div role="status" className="op-placeholder">正在读取数据…</div>:
      <div className="ops-analytics" aria-busy={pending}>
        {!detail&&<DailyStrip refresh={refresh} owner={owner} permissions={permissions}/>}
        {missing?<section className="ops-box" role="status">
          <h2>当前 {days} 天无「{name}」单页明细</h2>
          <p>「{name}」（{active}）未进入近 {days} 天浏览量前 15 名，因此暂不展示或导出单页报表，也不会以全站数据替代。你可以切换回上榜统计周期，或清除筛选查看全站统计。</p>
          <GlassButton size="sm" onClick={()=>choose(undefined)}>清除筛选，查看全站</GlassButton>
        </section>:<div className="op-main-row">
          <Performance scope={scope as Scope} drill={!!item}/>
          {detail?<Devices totals={scope as Scope}/>:<SwanPanel {...overview} owner={owner}/>}
        </div>}
        {detail&&<Engagement days={days} refresh={refresh}/>}
        <div className="op-lower" data-detail={detail}>
          <Pages stats={overview.stats} detail={detail} active={active} choose={change}/>
          {!detail && <Activity events={overview.recent}/>}
        </div>
        {detail&&<p className="op-method">北京时间 · 页面按浏览量取前 15 名。移动端指宽度小于 768 像素的屏幕。打开新标签页或间隔 30 分钟重新浏览计一次访问，首个页面记一次入口。{periodScope?.prior?'涨跌对比前一个等长周期。':'暂无完整上期数据。'}</p>}
      </div>}
  </>
})

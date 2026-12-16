import { memo, useMemo, useState } from 'react'
import { GlassTabs,GlassButton } from '@/components/liquid-glass'
import type { Area, EventName } from '../event-types'
import { useData } from '../space/model'
import { Icon } from '../space/controls'
import './engagement.css'

type Sample={day:string;area:Area;event:EventName;n:number}
type Data={start:string;end:string;enabled:boolean;rows:Sample[]}
const areas={components:'组件库',sites:'网站案例',inspiration:'设计灵感',community:'社区',home:'首页',docs:'文档与 AI'}
const events={found:'搜索命中',empty:'搜索无结果',open:'打开资源',feature:'精选入口点击',share:'复制专题链接',
  copy:'复制代码或命令',prompt:'复制 AI 提示',setup:'复制 AI 配置',recommend:'点击资源推荐入口',
  related_view:'相关推荐展示',related_open:'相关推荐点击',fresh_view:'近期新作展示',fresh_open:'近期新作点击'}
const titles={search:'搜索表现',copy:'复制使用',open:'内容点击'} as const
const series={search:['found','empty'],copy:['copy','prompt','setup'],open:['open','feature','share','recommend']} as const
const options=Object.entries(titles).map(([value,label])=>({value,label}))
const fmt=(v:number)=>v.toLocaleString('zh-CN')
function csv(data:Data){
  const text=['日期,栏目,操作,次数',...data.rows.map(row=>[row.day,areas[row.area],events[row.event],row.n].join(','))].join('\r\n')
  const anchor=document.createElement('a')
  anchor.href=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}))
  anchor.download='天鹅UI-内容使用-'+data.start+'-'+data.end+'.csv'
  anchor.click()
  setTimeout(()=>URL.revokeObjectURL(anchor.href),1000)
}

export const Engagement=memo(function Engagement({days,refresh}:{days:string;refresh:number}){
  const {data,failed,retry}=useData<Data>('/api/admin/engagement?days='+days,refresh)
  const [tab,set]=useState<keyof typeof series>('search')
  const counts=useMemo(()=>{
    const totals:Partial<Record<EventName,number>>={}
    const groups:Partial<Record<Area,typeof totals>>={}
    for(const {event,area,n} of data?.rows??[]){
      const group:typeof totals=(groups[area] ??= {})
      group[event]=(group[event]??0)+n
      totals[event]=(totals[event]??0)+n
    }
    return {groups,totals}
  },[data])
  if(!data)return <section className="ops-box oe-report" role="status">{failed?<GlassButton size="sm" onClick={retry}>未能读取使用数据，点击重试</GlassButton>:'读取使用数据…'}</section>
  const kinds=series[tab]
  const count=(event:EventName,area?:Area)=>(area?counts.groups[area]:counts.totals)?.[event]??0
  const group=(area?:Area)=>kinds.map(k=>count(k,area))
  const blocks=(Object.keys(areas) as Area[]).map(area=>({area,values:group(area)}))
    .map(r=>({...r,total:r.values.reduce((a,b)=>a+b,0)})).filter(r=>r.total).sort((a,b)=>b.total-a.total)
  const total=blocks.reduce((n,row)=>n+row.total,0)
  const percent=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—'
  const max=blocks[0]?.total||1
  return <section className="ops-box oe-report">
    <header><div><h2>内容使用 <span>全站 · {days} 天</span></h2>
      {!data.enabled&&<p>统计已暂停，以下为历史记录。</p>}
    </div>
      <GlassTabs aria-label="内容使用类型" size="sm" value={tab} onValueChange={v=>set(v as keyof typeof series)}
        options={options}/>
      <GlassButton disabled={!data.rows.length} size="sm" onClick={()=>csv(data)} icon={<Icon name="upload" size={15}/>}>导出明细</GlassButton>
    </header>
    {!total?<p className="oe-empty" role="status">本期暂无{titles[tab]}记录</p>:<div className="oe-body">
      <div className="oe-summary">
        <div>{tab==='search'?'搜索命中率':tab==='copy'?'成功复制次数':'点击与分享次数'}</div>
        <strong>{tab==='search'?percent(count('found'),total):fmt(total)}</strong>
        {kinds.map((event,i)=><div key={event}><i data-color={i}/>{events[event]}<b>{fmt(count(event))}</b></div>)}
      </div>
      <div className="oe-bars" aria-label={titles[tab]+'按栏目汇总'}>
        {blocks.map(({area,values,total:sum})=>{
          const label=values.map((v,i)=>events[kinds[i]]+' '+fmt(v)).join(' · ')
          return <div key={area} tabIndex={0} role="img" aria-label={areas[area]+' '+label} data-swan-hint={label}>
            <b>{areas[area]}</b>
            <div>{values.map((n,i)=>n>0&&<i key={i} data-color={i} style={{width:(100*n/max)+'%'}}/>)}</div>
            <span>{fmt(sum)}</span>
            <span>{tab==='search'?percent(values[0],sum):percent(sum,total)}</span>
          </div>
        })}
        <small>{tab==='search'?'右侧为搜索次数和命中率':'右侧为本栏次数和全站占比'}</small>
      </div>
    </div>}
    <footer>{tab==='search'?'搜索停顿 0.9 秒后计一次，列表有结果记为命中。只统计提供搜索的栏目，不保存关键词。':tab==='copy'?
      '仅计剪贴板写入成功的次数，不读取剪贴板，不代表项目实际采用。':'统计资源卡片、精选入口、推荐入口的点击及专题分享链接复制。'}
      按次数汇总，不按人数去重。</footer>
  </section>
})

import { useRef, useState } from 'react'
import { RefreshIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { useData } from '../space/model'
import { Icon } from '../space/controls'
import { dateTime, type Management, useDesk } from './management'
import { resolveTodayPlan, type QueueRow } from './operations-access'
import './operations-center.css'

const icons={feedback:'feedback',cases:'rights',reports:'security',works:'works',recommend:'pin',badges:'profile',payouts:'income',refunds:'wallet'} as const
type Queue=QueueRow
type TodayData={
  now:number;start:number;demo:boolean;queue:Queue[];total:number;late:number;autoSources:boolean;picks:number
  metrics:Record<'accounts'|'published'|'messages'|'incoming'|'pool'|'available'|'outages'|'stale'|'mine',number>
}
type Item={id:string;title:string;info:string;status:'pass'|'blocked'|'review'|'todo'|'changed'|'expired';href?:string}
type Manual=Item&{confirmed:number;signature:string;days:number}
type Service={healthy:boolean;uptime:number;size:number|null;free:number|null;low:boolean;errors:number}
type Health={entries:Item[];manual:Manual[];demo:boolean;now:number;runtime:Service}
const labels={pass:'已通过',blocked:'待解决',review:'建议核对',todo:'待确认',changed:'配置已变',expired:'已到期'}
const stamp=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format
const age=(now:number,time:number)=>{
  const minutes=Math.max(0,Math.floor((now-time)/60000))
  if(minutes<60)return minutes<1?'不到 1 分钟':minutes+' 分钟'
  if(minutes<1440)return Math.floor(minutes/60)+' 小时'
  return Math.floor(minutes/1440)+' 天 '+Math.floor(minutes/60%24)+' 小时'
}
export function DailyStrip({owner,permissions,refresh}:Pick<Management,'owner'|'permissions'|'refresh'>){
  const {data,failed}=useData<TodayData>('/api/admin/today',refresh)
  const plan=data?resolveTodayPlan(data.queue,data.total,data.late,{owner,permissions}):null
  return <div className="oc-strip">
    <a href="#manage/today"><Icon name="day" size={18}/><b>今日待办</b>
      <strong>{data?.total??'—'}</strong>
      {plan&&plan.actionableTotal<plan.total&&<span>{plan.actionableTotal>0?'可处理 '+plan.actionableTotal+' 项':'当前无可处理项'}</span>}
      {plan&&plan.actionableLate>0?<small>{plan.actionableLate} 项超时</small>:plan&&plan.late>0?<small>全站 {plan.late} 项超时</small>:failed?<span>重新查看</span>:null}
      <Icon name="forward" size={13}/>
    </a>
    <div>{plan?.items.filter(row=>row.n).slice(0,4).map(row=>row.canOpen
      ?<a key={row.key} href={row.href}>{row.title} <b>{row.n}</b></a>
      :<span key={row.key} className="oc-strip-item" data-locked="true">{row.title} <b>{row.n}</b></span>)}</div>
    {owner&&<a href="#manage/readiness"><Icon name="launch"/>上线检查</a>}
  </div>
}

export function Today(props:Management){
  const {data,wait,retry}=useDesk<TodayData>(props,'today')
  const [filter,choose]=useState('all')
  if(!data)return wait
  const {metrics:m,queue,total,late,now}=data
  const plan=resolveTodayPlan(queue,total,late,props)
  const {top,actionableTotal,actionableLate,primaryAction,readOnly,canOpenContent,canOpenSupport,canOpenReview}=plan
  const rows=plan.items.filter(r=>filter==='all'||(filter==='late'?r.late:r.n))
  const stats=[
    ['新增账号',m.accounts,props.owner?'#users':''],
    ['新增反馈',m.incoming,canOpenSupport?'#manage/feedback/all':''],
    ['已发送回复',m.messages,canOpenSupport?'#manage/feedback/all':''],
    ['更新上线',m.published,canOpenReview?'#review/published':''],
  ] as const
  const summaryNote=top
    ?actionableTotal<total
      ?<>全站共 {total} 项待办，当前可处理 <b>{actionableTotal} 项</b>。{actionableLate?<>其中 <b>{actionableLate} 项超时</b>，建议先处理{top.title}。</>:'下一项可以处理'+top.title+'。'}</>
      :late?<><b>{late} 项超时</b>，建议先处理{top.title}。</>:'下一项可以处理'+top.title+'。'
    :total>0
      ?readOnly?'全站共 '+total+' 项待办，当前为只读角色，暂时没有可处理事项。':'全站共 '+total+' 项待办，当前角色暂时没有可处理事项。'
      :primaryAction?'暂时没有可处理事项，可以去候选池挑选新的设计。':readOnly?'当前为只读角色，暂时没有可处理事项。':'暂时没有可处理事项。'
  const renderShortcut=(href:string,allowed:boolean,label:string,value?:string|number)=>{
    if(allowed){
      return <a className="oc-jump" href={href}><span>{label}</span>{value!==undefined&&<b>{value}</b>}<Icon name="forward" size={14}/></a>
    }
    return <div className="oc-jump" data-locked="true"><span>{label}</span>{value!==undefined&&<b>{value}</b>}<span className="oc-access-tag">无权限</span></div>
  }
  return <div className="oc-daily">
    <section className="oc-summary">
      <div className="oc-leading">
        <div>
          <small>今日待办 <time dateTime={new Date(now).toISOString()}>{stamp(now)} 北京时间</time></small>
          <h2>{total?<><strong>{total}</strong> 项等待处理</>:'待办已清空'}</h2>
          <p>{summaryNote}</p>
        </div>
        <GlassButtonGroup className="ops-toolbar oc-ctas" tempo="quick" aria-label="今日待办操作">
          {primaryAction&&<>
            <GlassButtonGroupItem asChild>
              <a href={primaryAction.href}>{primaryAction.label}<Icon name="forward" size={14}/></a>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
          </>}
          <GlassButtonGroupItem onClick={retry} aria-label="刷新待办" data-swan-hint="刷新待办">
            <HugeiconsIcon icon={RefreshIcon} size={16} strokeWidth={1.6}/>
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
      <div className="oc-metrics">
        {stats.map(([label,n,href])=>href
          ?<a href={href} key={label}><span>{label}<Icon name="out" size={13}/></span><strong>{n.toLocaleString('zh-CN')}</strong></a>
          :<div key={label}><span>{label}</span><strong>{n.toLocaleString('zh-CN')}</strong></div>)}
      </div>
    </section>
    <div className="oc-split">
      <section className="oc-panel sn-panel">
        <header><h3>处理队列</h3>
          <GlassTabs size="sm" value={filter} onValueChange={choose} aria-label="待办筛选" options={[
            {value:'all',label:'全部'},{value:'open',label:'待办'},{value:'late',label:'超时'}
          ]}/>
        </header>
        {!rows.length&&<div className="oc-empty" role="status"><Icon name="check"/>当前筛选下没有待处理事项</div>}
        {rows.map(row=>{
          const body=<>
            <Icon name={icons[row.key]} size={18}/>
            <div><b>{row.title}</b><p>{row.oldest?'最长已等 '+age(now,row.oldest):row.n?'待处理':'已清空'}</p></div>
            {row.late>0&&<small>{row.late} 项超时</small>}
            {!row.canOpen?<span className="oc-access-tag">无权限</span>:!row.canHandle&&<span className="oc-access-tag">只读</span>}
            <strong>{row.n}</strong>
            {row.canOpen&&<Icon name="forward" size={15}/>}
          </>
          return row.canOpen
            ?<a className="oc-job" href={row.href} key={row.key} data-empty={!row.n||undefined} data-readonly={!row.canHandle||undefined}>{body}</a>
            :<div className="oc-job" key={row.key} data-empty={!row.n||undefined} data-locked="true">{body}</div>
        })}
        <footer>按最早的建议处理时间排序。举报、申诉与普通反馈 24 小时，投稿与推荐 48 小时，认证 72 小时。</footer>
      </section>
      <aside>
        <section>
          <header><h3>内容运营</h3></header>
          {renderShortcut('#manage/curate',canOpenContent,'待筛选的候选',m.pool)}
          {renderShortcut('#manage/picks',canOpenContent,'编辑精选席位',data.picks+' / 36')}
          {renderShortcut('#manage/features',canOpenContent,'首页专题排期')}
          {renderShortcut('#manage/channels',canOpenContent,'启用来源',m.available)}
          {!!(m.outages||m.stale)&&(canOpenContent
            ?<a className="oc-warning" href="#manage/channels">{m.outages} 个读取异常，{m.stale} 个自动更新超过两天未完成。</a>
            :<p className="oc-warning">{m.outages} 个读取异常，{m.stale} 个自动更新超过两天未完成。</p>)}
        </section>
        <section>
          <header><h3>反馈收件箱</h3></header>
          {renderShortcut('#manage/feedback/mine',canOpenSupport,'我负责的反馈',m.mine)}
          {renderShortcut('#manage/feedback/unassigned',canOpenSupport,'查看未分配')}
        </section>
        {props.owner&&<a href="#manage/readiness" className="oc-check-link"><Icon name="launch" size={18}/><div><b>上线检查</b><p>检查当前配置和验收有效期</p></div><Icon name="forward" size={15}/></a>}
        {data.demo&&<p>演示数据仅在当前体验环境内有效。</p>}
      </aside>
    </div>
  </div>
}
function size(bytes:number|null){
  if(bytes===null)return '未读取'
  const units=['B','KiB','MiB','GiB','TiB']
  const n=Math.min(units.length-1,Math.floor(Math.log(Math.max(1,bytes))/Math.log(1024)))
  return Number((bytes/1024**n).toFixed(1))+' '+units[n]
}
function uptime(elapsed:number){
  const m=Math.floor(elapsed/60000)
  return m<1?'不到 1 分钟':m<60?m+' 分钟':m<1440?Math.floor(m/60)+' 时 '+m%60+' 分':Math.floor(m/1440)+' 天 '+Math.floor(m/60)%24+' 时'
}
function measures(r:Service){
  return [
    ['本次连续运行',uptime(r.uptime),!r.healthy],
    ['近 60 分钟 · 5xx',String(r.errors),!!r.errors],
    ['双库及日志占用',size(r.size),false],
    ['数据盘可用',size(r.free),r.low],
  ] as const
}
function report(data:Health){
  const time=new Date(data.now+28800000).toISOString().slice(0,16).replace('T',' ')
  const rows=['天鹅 UI · 上线检查',time+' 北京时间 · '+(data.demo?'独立演示环境，仅供体验':'本站环境'),'',
    ...measures(data.runtime).map(([label,value])=>label+'  '+value),
    '服务错误仅统计当前进程最近 60 个自然分钟，重启后重新计算。','','系统检查',
    ...data.entries.map(v=>'['+labels[v.status]+'] '+v.title+'  '+v.info),
    '','人工验收',...data.manual.map(v=>'['+labels[v.status]+'] '+v.title+'  '+v.info+
      (v.confirmed?' 上次确认于 '+stamp(v.confirmed)+'。':'')+' 有效期 '+v.days+' 天。')]
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download='天鹅UI-上线检查-'+time.slice(0,10)+'.txt';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),3000)
}
export function Readiness(props:Management){
  const {data,submit,wait,busy,issue,clear,retry}=useDesk<Health>(props,'readiness')
  const [filter,set]=useState('all')
  const [confirm,ask]=useState<string>()
  const manualTitle=useRef<HTMLHeadingElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  if(!data)return wait
  const entries=[...data.entries,...data.manual]
  const done=entries.filter(v=>v.status==='pass').length
  const blocked=data.entries.filter(v=>v.status==='blocked').length
  const unfinished=data.manual.filter(v=>v.status!=='pass').length
  const auto=data.entries.filter(v=>filter==='all'||v.status!=='pass')
  const manual=data.manual.filter(v=>filter==='all'||v.status!=='pass')
  function jumpToManual(){
    manualTitle.current?.focus({preventScroll:true})
    manualTitle.current?.scrollIntoView({block:'start'})
  }
  function cancel(){
    if(busy)return
    clear()
    ask(undefined)
    trigger.current?.focus({preventScroll:true})
  }
  function mark(row:Manual){
    const value=row.status!=='pass'
    void submit({id:row.id,signature:row.signature,confirmed:value,previous:row.confirmed},
      value?'已记录本次验收':'已撤回验收',()=>ask(undefined))
  }
  return <div className="oc-checks">
    <section className="oc-summary">
      <div className="oc-leading">
        <div className="oc-meter" role="img" aria-label={'已通过 '+done+' 项，共 '+entries.length+' 项'}>
          <svg viewBox="0 0 88 88" aria-hidden><circle cx="44" cy="44" r="38" pathLength="100"/>
            {done>0&&<circle cx="44" cy="44" r="38" pathLength="100" strokeDasharray={100*done/entries.length+' 100'}/>}</svg>
          <strong>{done}<span>/{entries.length}</span></strong>
        </div>
        <div>
          <small>上线检查 <time dateTime={new Date(data.now).toISOString()}>{data.demo?'演示环境':'本站环境'} · {stamp(data.now)}</time></small>
          <h2>{blocked?blocked+' 项配置待解决':unfinished?'等待人工验收':'请复核上线范围'}</h2>
          <p><button type="button" onClick={jumpToManual} className="oc-manual-link">
            {unfinished?unfinished+' 项待验收':'站长验收已完成'}<Icon name="down" size={14}/>
          </button>　{entries.length-done-blocked-unfinished} 项建议核对</p>
        </div>
        <GlassButton size="sm" className="oc-retry ops-primary" material="tinted" onClick={retry}
          icon={<HugeiconsIcon icon={RefreshIcon} size={15} strokeWidth={1.6}/>} iconPosition="start">重新检查</GlassButton>
      </div>
      <section className="oc-metrics oc-vitals" aria-label="当前服务状态">
        {measures(data.runtime).map(([label,value,alert])=>
          <div key={label} data-alert={alert||undefined}><span>{label}</span><strong>{value}</strong></div>)}
      </section>
    </section>
    <div className="oc-controls">
      <GlassTabs aria-label="检查筛选" size="sm" value={filter} onValueChange={value=>{set(value);ask(undefined);clear()}}
        options={[{value:'all',label:'全部'},{value:'todo',label:'未通过'}]}/>
      {data.demo&&<span>演示确认不会带入正式站。</span>}
      <GlassButton size="sm" onClick={()=>report(data)} icon={<Icon name="upload" size={15}/>}>导出检查单</GlassButton>
    </div>
    <div className="oc-review">
      <section className="oc-panel sn-panel">
        <header><h3>系统检查 <span>{auto.length}</span></h3><span>只读 · 自动更新</span></header>
        {auto.map(row=><div key={row.id} className="oc-row" data-status={row.status}>
          <span className="oc-mark"><Icon name={row.status==='pass'?'check':row.status==='blocked'?'close':'recent'} size={15}/></span>
          <b>{row.title}</b>
          <span className="oc-state">{labels[row.status]}</span>
          {row.href&&<a className="pm-link" href={row.href} aria-label={'查看'+row.title}>查看 <Icon name="forward" size={13}/></a>}
          <p>{row.info}</p>
        </div>)}
        {!auto.length&&<p className="oc-empty" role="status">当前筛选下没有待处理配置</p>}
      </section>
      <section className="oc-panel sn-panel">
        <header><h3 ref={manualTitle} tabIndex={-1}>站长验收 <span>{manual.length}</span></h3><span>确认与撤回写入操作记录</span></header>
        {manual.map(row=><div key={row.id} className="oc-entry" onKeyDown={e=>{if(e.key==='Escape'&&confirm===row.id)cancel()}}>
          <div className="oc-row" data-status={row.status}>
            <span className="oc-mark"><Icon name={row.status==='pass'?'check':'day'} size={15}/></span>
            <b id={'oc-name-'+row.id}>{row.title}</b>
            <span className="oc-state">{labels[row.status]}</span>
            <button disabled={busy} className="sn-button" aria-expanded={confirm===row.id} aria-describedby={'oc-name-'+row.id}
              onClick={event=>{
                clear()
                trigger.current=event.currentTarget
                ask(confirm===row.id?undefined:row.id)
              }}>{row.status==='pass'?'撤回':'核验'}</button>
            <p>{row.info}</p>
            <small>{!!row.confirmed&&'上次确认 '+dateTime(row.confirmed)+' · '}每 {row.days} 天复核</small>
          </div>
          {confirm===row.id&&<div className="oc-verify">
            <span>{row.status==='pass'?'撤回后该项将重新列为待确认。':'已完成「'+row.title+'」的实际检查，并确认结果通过。'}</span>
            <GlassButtonGroup className="ops-toolbar" size="sm" tempo="quick" aria-label="人工验收操作" disabled={busy}>
              <GlassButtonGroupItem onClick={cancel}>取消</GlassButtonGroupItem>
              <GlassButtonGroupSeparator/>
              <GlassButtonGroupItem onClick={()=>mark(row)}>{row.status==='pass'?'确认撤回':'确认通过'}</GlassButtonGroupItem>
            </GlassButtonGroup>{issue}
          </div>}
        </div>)}
        {!manual.length&&<p className="oc-empty" role="status">当前筛选下没有待验收事项</p>}
      </section>
    </div>
  </div>
}

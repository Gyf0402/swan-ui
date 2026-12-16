import { useMemo, useState, type ReactNode } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import type { Locale } from '../i18n'
import { Icon } from './controls'
import { copyFor } from './lex'
import { words } from './words'
import { incomeWords, flowDays, ledger, series, yuan, type Flow, type Statement } from './income-model'
import type { Market } from './wallet'
import './income.css'

type Props = {locale: Locale; data: Market}
const metricIcon = {sale: 'income', cost: 'out', payout: 'wallet'} as const
const partKeys = ['available', 'hold', 'pending', 'paidOut'] as const
const phases = [7, 30, 90] as const
const searchOptics = {shadow:.4, shadowOffset:.62, shadowSoftness:2.1}
const shortDay = (d:string)=>d.slice(5).replace('-','/')

// A guilloché pattern behind the balance, independent of the plotted values.
const waves = Array.from({length: 34}, (_, i) => {
  const dy = i * 3.1
  return 'M-20 ' + (206 + dy) + ' C160 ' + (138 + 2*dy) + ' 262 ' + (307 - dy*1.5) +
    ' 357 ' + (137 - dy*.57) + ' S480 ' + (32 + dy*1.7) + ' 554 ' + (10 + dy)
})
function BalanceCard({locale, data, actions}: Props & {actions: ReactNode}) {
  const b = data.balance
  const t = incomeWords(locale), c = copyFor(locale)
  return <section className="earn-wallet" aria-label={t.available}>
    <svg className="earn-waves" viewBox="0 0 500 240" preserveAspectRatio="none" aria-hidden="true">
      {waves.map(path => <path key={path} d={path} />)}
    </svg>
    <div className="earn-top"><h3>{b.available < 0 ? c.offset : t.available}</h3>
      <span className="earn-demo">{t.demo}</span><i aria-hidden="true" />
    </div>
    <strong data-amount="balance">{yuan(Math.abs(b.available))}</strong>
    <p>{b.available < 0 ? c.offsetInfo : c.walletHint}</p>
    <div className="earn-cta">{actions}</div>
  </section>
}

function Summary({locale, data}: Props) {
  const b = data.balance, s = data.statement
  const t = incomeWords(locale), c = copyFor(locale)
  const charges = s.paid - s.shareBeforeRefunds + s.reversed
  const part = [b.withdrawable, b.hold, b.pending, b.settled]
  const total = part.reduce((prev, n) => prev+n, 0)
  const numbers = [s.paid, charges, b.settled]
  return <section className="sn-panel earn-summary">
    <div className="earn-top"><h3>{t.earnings}</h3><span>{c.split} {data.settings.share}%</span></div>
    <strong data-amount="earned">{yuan(b.earned)}</strong>
    <dl className="earn-split">{series.map((key,i)=>
      <div data-flow={key} key={key}>
        <dt><Icon name={metricIcon[key]} size={15} />{key==='payout'?t.paidOut:t[key]}</dt>
        <dd>{yuan(numbers[i])}</dd>
      </div>)}
    </dl>
    <div className="earn-track" aria-hidden="true">
      {part.map((n,i)=>n>0 && <span key={partKeys[i]} data-part={partKeys[i]} style={{flexGrow:n/total}} />)}
    </div>
    <dl className="earn-part">{partKeys.map((key,i)=>
      <div key={key} data-part={key}><dt>{t[key]}</dt><dd>{yuan(part[i])}</dd></div>)}
    </dl>
  </section>
}

function Equation({locale,data,finance}: Props & {finance:string}) {
  const b = data.balance, s = data.statement
  const t = incomeWords(locale), c = copyFor(locale)
  const pairs: [string, number][][] = [
    [[t.sale,s.paid],[t.fee,s.shareBeforeRefunds-s.paid],[t.refund,-s.reversed],[c.earned,b.earned]],
    [[c.earned,b.earned],[t.paidOut,-b.settled],[t.pending,-b.pending],[t.hold,-b.hold],[b.available < 0 ? c.offset : t.available,b.available]],
  ]
  return <details className="earn-equation">
    <summary><span><Icon name="rights" size={16}/>{finance}</span>
      <span>{t.how}<Icon name="down" size={14}/></span>
    </summary>
    <div className="earn-equations">{pairs.map((rows,i)=><dl key={i}>
      {rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value<0?'−':''}{yuan(Math.abs(value))}</dd></div>)}
    </dl>)}</div>
    <p>{t.costs}</p>
    <div className="earn-personal">
      <span>{t.personal} <strong>{yuan(data.spending.netSpent)}</strong> · {t.separate}</span>
      <a className="sp-link" href="#wallet">{c.wallet} <Icon name="forward" size={14}/></a>
    </div>
  </details>
}

function Trend({locale,statement}: {locale:Locale;statement:Statement}) {
  const [span, choose] = useState<number>(7)
  const [point, inspect] = useState<number|null>(null)
  const rows = useMemo(()=>flowDays(statement.days,span),[statement.days,span])
  const t = useMemo(()=>incomeWords(locale),[locale]), w = useMemo(()=>words(locale),[locale])
  // Keep the bars and period control stable while the pointer moves across the plot.
  const {max,top,totals,bars} = useMemo(()=>{
    const max = Math.max(...rows.flatMap(r=>series.map(k=>r[k])))
    const step = Math.max(2, 2 * 10**Math.floor(Math.log10(Math.max(1, max/2))))
    const top = Math.max(step, Math.ceil(max / step) * step)
    const totals = series.map(key=>rows.reduce((sum,row)=>sum+row[key],0))
    const bars = max===0?[]:rows.map((row,i)=><>
      {series.map(k=><i key={k} data-flow={k} style={{height:(row[k]*100/top)+'%', minHeight:row[k] ? 2 : 0}} />)}
      {(span===7 || i===span-1 || i===0 || (i+1)%(span/5)===0 || i+1===span/2) &&
        <small>{shortDay(row.day)}</small>}
    </>)
    return {max,top,totals,bars}
  },[rows,span])
  const period = useMemo(()=>{
    const labels = [w.week,w.month,t.days90]
    return <GlassTabs className="earn-period" aria-label={t.period} value={String(span)}
      onValueChange={value=>{inspect(null);choose(Number(value))}}
      options={phases.map((days,i)=>({value:String(days),label:<span data-days={days}>{labels[i]}</span>}))}/>
  },[span,w.week,w.month,t.days90,t.period])
  const active = point===null ? undefined : rows[point]
  const selected = point ?? rows.length - 1
  const focusAt = (index:number) => inspect(Math.max(0,Math.min(rows.length-1,index)))
  return <section className="sn-panel earn-flow">
    <div className="earn-top">
      <h3>{t.trend}</h3>
      <span className="earn-calendar">{active ? active.day : shortDay(rows[0].day)+' – '+shortDay(rows[rows.length-1].day)}</span>
      {period}
    </div>
    <dl className="earn-legend">{series.map((key,i)=>
      <div key={key} data-flow={key}><dt>{key==='payout'?t.paidOut:t[key]}</dt><dd>{yuan(active ? active[key] : totals[i])}</dd></div>
    )}</dl>
    {max===0 ? <div className="earn-zero">{t.empty}</div> :
      <div className="earn-plot" data-count={span}>
        <div className="earn-scale" aria-hidden>{[1,.5,0].map(scale=><span key={scale}>{'¥'+(scale*top/100).toLocaleString(locale,{maximumFractionDigits:2})}</span>)}</div>
        <div className="earn-series" role="slider" tabIndex={0} aria-label={t.select}
          aria-valuemin={1} aria-valuemax={rows.length} aria-valuenow={selected+1}
          aria-valuetext={rows[selected].day+' '+series.map(k=>t[k]+' '+yuan(rows[selected][k])).join(', ')}
          onPointerMove={event=>{
            const rect=event.currentTarget.getBoundingClientRect()
            focusAt(Math.floor((event.clientX-rect.left)/rect.width*rows.length))
          }}
          onPointerLeave={()=>inspect(null)}
          onFocus={()=>inspect(rows.length-1)} onBlur={()=>inspect(null)}
          onKeyDown={e=>{
            if(e.key==='ArrowRight'||e.key==='ArrowUp')focusAt(selected+1)
            else if(e.key==='ArrowLeft'||e.key==='ArrowDown')focusAt(selected-1)
            else if(e.key==='Home')focusAt(0)
            else if(e.key==='End')focusAt(rows.length-1)
            else if(e.key==='Escape')inspect(null)
            else return
            e.preventDefault()
          }}>
          {rows.map((row,i)=><span key={row.day} className="earn-group" data-day={row.day} data-active={point===i} aria-hidden="true"
            onClick={()=>focusAt(i)}>
            {bars[i]}
          </span>)}
        </div>
      </div>}
  </section>
}

function Journal({locale,statement}: {locale:Locale;statement:Statement}) {
  const t = incomeWords(locale), w = words(locale), c = copyFor(locale)
  const [filter,setFilter]=useState<'all'|Flow>('all')
  const [q,change]=useState('')
  const [limit,take]=useState(8)
  const query=q.trim().toLocaleLowerCase(locale).replace(/^#/,'')
  const lines=useMemo(()=>ledger(statement.entries),[statement.entries])
  const visible=lines.filter(({flow,entry})=> (filter==='all'||filter===flow) &&
    (!query || [entry.title,entry.id,entry.note].some(v=>v.toLocaleLowerCase(locale).includes(query))))
  const date=useMemo(()=>new Intl.DateTimeFormat(locale,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'}),[locale])
  return <section className="sp-box earn-ledger">
    <div className="earn-top"><h3>{t.lines}</h3>{statement.total>statement.entries.length && <small>{t.first}</small>}
      <div className="earn-find">
        <GlassInput size="sm" type="search" value={q} aria-label={t.search} placeholder={t.search}
          optics={searchOptics}
          onValueChange={v=>{change(v);take(8)}} className="w-full" start={<Icon name="search" size={15}/>} clearLabel={w.reset}/>
      </div>
    </div>
    <GlassTabs className="earn-tabs" aria-label={t.searchLabel} value={filter}
      onValueChange={value=>{setFilter(value);take(8)}}
      options={(['all',...series] as const).map(value=>({value,label:<span data-filter={value}>{value==='all'?w.all:t[value]}</span>}))}/>
    {!visible.length&&<div className="earn-zero">{!lines.length?c.noOrder:t.none}</div>}
    {visible.slice(0,limit).map(row=>{
      const {entry:e,type}=row
      const payment = type==='payout'
      const status=payment?(e.state==='done'?c.settled:e.state==='pending'?w.pending:w.rejected):
        type==='sale'&&e.frozen>0?c.refunding:''
      const key = type==='refund' ? e.id.split(':')[1] : e.id
      return <details className="earn-item" data-flow={row.flow} key={e.id+'-'+type} data-entry={type}
        data-day={e.at?new Date(e.at+8*3600_000).toISOString().slice(0,10):undefined}>
        <summary>
          <span className="earn-icon"><Icon name={type==='refund'?'recent':metricIcon[row.flow]} size={17}/></span>
          <span className="earn-name"><b>{payment?t.bank:e.title}</b>
            <small>{!payment&&<>{t[type]} · </>}{e.at?date.format(e.at):t.unknown}</small>
          </span>
          <span className="earn-state">{status&&<i data-state={e.state}>{status}</i>}</span>
          <strong>{row.sign}{yuan(row.value)}</strong>
          <span className="earn-more"><Icon name="down" size={15}/></span>
        </summary>
        <dl className="earn-detail">
          <div><dt>{payment?t.bank:t.ref}</dt><dd>#{key}</dd></div>
          {payment ? <>{e.note&&<div><dt>{c.note}</dt><dd>{e.note}</dd></div>}{e.state==='rejected'&&<div><dt>{t.payout}</dt><dd>{t.reason}</dd></div>}</> : <>
            <div><dt>{type==='refund'?c.refunded:t.sale}</dt><dd>{yuan(e.amount)}</dd></div>
            <div><dt>{t.fee}</dt><dd>{yuan(e.fee)}</dd></div>
            <div><dt>{type==='refund'?t.refund:t.share}</dt><dd>{yuan(e.share)}</dd></div>
            {e.frozen>0&&<div><dt>{t.hold}</dt><dd>{yuan(e.frozen)}</dd></div>}
          </>}
        </dl>
      </details>
    })}
    {visible.length>limit&&<GlassButton size="sm" className="earn-next" onClick={()=>take(n=>n+12)}>{w.more}<Icon name="down" size={14}/></GlassButton>}
  </section>
}

export function Income({locale,data,actions,finance,message}: Props & {actions: ReactNode; finance:string; message:ReactNode}) {
  return <>
    <div className="earn-head">
      <BalanceCard locale={locale} data={data} actions={actions}/>
      <Summary locale={locale} data={data}/>
    </div>
    {message}
    <Equation locale={locale} data={data} finance={finance}/>
    <Trend locale={locale} statement={data.statement}/>
    <Journal locale={locale} statement={data.statement}/>
  </>
}

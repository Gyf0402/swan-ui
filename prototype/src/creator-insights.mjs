import { day } from './community-store.mjs'

const valid=id=>typeof id==='string'&&/^sw-[a-f0-9]{20}$/.test(id)
const offset=8*3600000
const date=time=>new Date(time+offset).toISOString().slice(0,10)
const copyAvailable=w=>!w.price&&w.origin!=='find'&&w.format!=='link'&&w.license!=='reference'
const related=w=>({id:w.id,title:w.title,credit:w.credit,published:w.published})

// One anonymous counter per work and local day. Nothing here identifies a
// visitor. An absent counter means no sample, not an observed zero.
export function creatorInsights(ctx,now=Date.now){
  const {db,ops,studio,check,get,rows,run,ownerOf,demo}=ctx
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.creator_activity (
      work TEXT NOT NULL, day TEXT NOT NULL, views INTEGER, copies INTEGER,
      PRIMARY KEY(work,day)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.creator_day ON creator_activity(day);
    CREATE TRIGGER IF NOT EXISTS ops.clear_creator_activity AFTER DELETE ON works
    BEGIN
      DELETE FROM creator_activity WHERE work=OLD.id;
    END;
  `)
  let cleaned
  function cleanup(time){
    const today=date(time)
    if(cleaned===today)return
    run('DELETE FROM ops.creator_activity WHERE day<?',date(time-day*89))
    cleaned=today
  }
  cleanup(now())
  function record(entry){
    check(entry!==null&&typeof entry==='object'&&!Array.isArray(entry)&&Object.keys(entry).length===2&&
      valid(entry.item)&&['view','copy'].includes(entry.event),'不支持的作品统计项。')
    if(!ops.config().analytics||!studio.has(entry.item))return
    const work=get('SELECT summary FROM ops.editions WHERE id=?',entry.item)
    if(!work)return
    const canCopy=copyAvailable(JSON.parse(work.summary))
    if(!canCopy&&entry.event==='copy')return
    const time=now()
    cleanup(time)
    run(`INSERT INTO ops.creator_activity VALUES (?,?,?,?)
      ON CONFLICT(work,day) DO UPDATE SET
      views=CASE WHEN excluded.views IS NULL THEN views ELSE COALESCE(views,0)+excluded.views END,
      copies=CASE WHEN excluded.copies IS NULL THEN copies ELSE COALESCE(copies,0)+excluded.copies END`,
      entry.item,date(time),entry.event==='view'?1:null,canCopy?Number(entry.event==='copy'):null)
  }
  function insights(owner,id,span){
    check(valid(id)&&ownerOf(id)===owner&&studio.has(id),'未找到公开作品。',404)
    const days=Number(span??30)
    check([7,30,90].includes(days),'请选择 7、30 或 90 天。')
    const visible=studio.index()
    const work=visible.find(item=>item.id===id)
    check(work,'作品暂不可用。',404)
    const time=now()
    cleanup(time)
    const start=Math.floor((time+offset)/day)*day-offset-(days-1)*day
    const series=Array.from({length:days},(_,i)=>({
      day:date(start+i*day),views:null,copies:null,saved:0,remixes:0,earned:demo?0:null,
    }))
    const bucket=t=>Number.isSafeInteger(t)&&t<=time?series[Math.floor((t-start)/day)]:undefined
    const byDay=new Map(series.map(point=>[point.day,point]))
    for(const row of rows('SELECT day,views,copies FROM ops.creator_activity WHERE work=? AND day BETWEEN ? AND ?',id,series[0].day,series.at(-1).day)){
      Object.assign(byDay.get(row.day),row)
    }
    // Match the creator overview and count only current saves by other active
    // accounts. Share aggregated counts, never names or individual timestamps.
    const saves=rows(`SELECT MAX(json_extract(a.state,'$._desk.savedAt.'||s.value)) AS since
      FROM main.accounts a JOIN json_each(a.state,'$.saved') s
      LEFT JOIN ops.people p ON p.id=a.id
      WHERE s.value=? AND a.id<>? AND COALESCE(p.disabled,0)=0 GROUP BY a.id`,id,owner)
    for(const {since} of saves){
      const point=bucket(since)
      if(point)point.saved++
    }
    const parent=work.origin==='remix'&&visible.find(row=>work.source==='/community?item='+row.id)
    const remixes=visible.filter(row=>row.origin==='remix'&&row.source==='/community?item='+id).map(related)
    for(const child of remixes){
      const point=bucket(child.published)
      if(point)point.remixes++
    }
    let earnings=null
    if(demo){
      earnings={earned:0,hold:0,sold:0}
      const orders=rows("SELECT paid,cut,state FROM ops.orders WHERE seller=? AND sku=? AND kind='component' AND state IN ('paid','refunding') AND paid IS NOT NULL",owner,id)
      for(const order of orders){
        earnings.sold++
        earnings.earned+=order.cut
        if(order.state==='refunding')earnings.hold+=order.cut
        const point=bucket(order.paid)
        if(point)point.earned+=order.cut
      }
    }
    return {
      id,title:work.title,published:work.published,kind:work.kind,days,
      enabled:ops.config().analytics,copyAvailable:copyAvailable(work),series,
      saved:saves.length,parent:parent?related(parent):null,remixes,earnings,
    }
  }
  insights.record=record
  return insights
}

// Swan UI · Independent interaction study. Reference — https://reui.io/docs/components/base/data-grid
import {useState} from 'react'

const people=[
  ['MK','Mika Chen','5,180',18,169,'1,26 9,21 18,23 30,14 39,17 49,9 56,12 68,5 81,8 95,2'],
  ['AL','Alex Li','3,922',13,230,'1,22 12,23 20,17 28,16 37,20 45,12 51,14 61,6 68,9 76,4 85,6 95,1'],
  ['YM','Yuna Mori','3,280',-4,16,'1,7 12,3 22,13 31,11 42,8 53,16 63,13 76,23 85,18 95,21'],
  ['SN','Sona Kim','1,764',8,283,'1,25 11,19 18,21 27,14 35,20 45,19 53,11 60,16 68,10 79,6 87,9 95,1'],
] as const
const labels:Record<string,string[]>={
  zh:['创作者排行','浏览量','趋势','只看增长'],en:['Creators','Views','Trend','Growing'],
  ja:['クリエイター','閲覧数','傾向','上昇中'], ko:['크리에이터','조회수','추세','상승'],
  tr:['Üreticiler','Görüntüleme','Trend','Artan'],
}
export default function SignalGrid({locale='zh'}:{locale?:string}){
  const [rising,filter]=useState(false)
  const [asc,sort]=useState(false)
  const t=labels[locale]||labels.en
  const rows=people.filter(row=>!rising||row[3]>0)
  if(asc)rows.reverse()
  return <>
    <style>{`
.sg-demo{container-type:inline-size;display:grid;place-items:center;background:linear-gradient(143deg,#e3edff,#e8edfa 58%,#d4daec);min-height:440px;height:100%;color:#151829;font:15px/1.25 system-ui}
.sg-demo section{width:min(87cqw,614px);border:1px solid #111a380c;background:#fff;box-shadow:0 26px 45px -18px #06173c2b,0 2px 6px #0a21540d;border-radius:24px;padding:23px 27px;box-sizing:border-box}
.sg-demo header,.sg-demo button,.sg-demo td>span{display:flex;align-items:center;gap:9px}
.sg-demo header{justify-content:space-between;margin-bottom:16px}
.sg-demo header strong{font-size:21px;letter-spacing:-.5px}
.sg-demo button{font:inherit;cursor:pointer;border:0;background:transparent;color:inherit;padding:0}
.sg-demo header button{border:1px solid #dfe3eb;border-radius:20px;padding:6px 11px;font-size:13px;color:#536178}
.sg-demo header button[aria-pressed=true]{color:#008163;background:#e4faf3;border-color:transparent}
.sg-demo table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.sg-demo th{color:#7c8395;font-size:13px;text-align:left;font-weight:500;height:32px}
.sg-demo td{height:63px;border-top:1px solid #eff1f6;font-weight:560}
.sg-demo td:first-child{width:40%}
.sg-demo td i{display:grid;place-items:center;width:35px;aspect-ratio:1;border-radius:50%;font:660 12px system-ui;color:#fff}
.sg-demo td:nth-child(2){width:23%}
.sg-demo td:last-child{text-align:right;font-weight:600;font-size:14px}
.sg-demo td:last-child b{padding:4px 8px;border-radius:20px;background:color-mix(in srgb,currentColor 9%,white);font-weight:inherit}
.sg-demo svg{max-width:100px;width:100%;display:block}
@container(max-width:570px){.sg-demo section{width:95cqw;padding:18px 12px}.sg-demo td:nth-child(3),.sg-demo th:nth-child(3){display:none}.sg-demo td{font-size:13px}.sg-demo td:first-child{width:47%}.sg-demo header strong{font-size:17px}.sg-demo td i{width:27px;font-size:10px}}
`}</style>
    <div className="sg-demo"><section>
      <header><strong>{t[0]}</strong>
        <button type="button" aria-pressed={rising} onClick={()=>filter(!rising)}>↗ {t[3]}</button>
      </header>
      <table>
        <thead><tr><th>{t[0]}</th><th aria-sort={asc?'ascending':'descending'}><button type="button" onClick={()=>sort(!asc)}>{t[1]} {asc?'↑':'↓'}</button></th><th>{t[2]}</th><th>7d</th></tr></thead>
        <tbody>{rows.map(([key,name,views,change,hue,points])=>
          <tr key={key}>
            <td><span><i style={{background:'linear-gradient(155deg,hsl('+hue+' 80% 74%),hsl('+(hue+19)+' 72% 48%))'}}>{key}</i>{name}</span></td>
            <td>{views}</td>
            <td><svg viewBox="0 0 98 30" aria-hidden><polyline points={points} fill="none" stroke={change>0?'#3377fb':'#e8666f'} strokeWidth="2.5" strokeLinejoin="round"/></svg></td>
            <td style={{color:change>0?'#078061':'#c63449'}}><b>{change>0?'+':''}{change}%</b></td>
          </tr>)}</tbody>
      </table>
    </section></div>
  </>
}

// Swan UI · Independent interaction study. Reference — https://www.radix-ui.com/primitives/docs/components/slider
import {useState} from 'react'

const labels:Record<string,string[]>={
  zh:['价格区间','最低','最高','重置'],en:['Price range','Minimum','Maximum','Reset'],
  ja:['価格帯','下限','上限','リセット'],ko:['가격대','최소','최대','초기화'],
  tr:['Fiyat aralığı','En az','En çok','Sıfırla'],
}
export default function BudgetRange({locale='zh'}:{locale?:string}){
  const [low,l]=useState(150)
  const [high,h]=useState(605)
  const t=labels[locale]||labels.en
  return <>
    <style>{`
.br-range{height:100%;min-height:446px;display:grid;place-items:center;background:#e5f1ec;container-type:inline-size;color:#18382d;font-family:system-ui}
.br-range section{box-sizing:border-box;width:min(615px,88cqw);padding:32px 36px;background:white;border-radius:28px;box-shadow:0 22px 48px -18px #164e3533,inset 0 0 0 1px #194c2912}
.br-range header,.br-range footer{display:flex;align-items:center;justify-content:space-between}
.br-range strong{font-size:22px}
.br-range button{font:500 15px system-ui;color:#007954;background:none;border:0;cursor:pointer}
.br-range figure{margin:15px 0 0;height:116px;display:flex;gap:4px;align-items:flex-end}
.br-range figure b{background:#e9edeb;border-radius:3px 3px 0 0;flex:1;transition:background .15s}
.br-range figure b[data-on=true]{background:#42be8d}
.br-range section>div{position:relative;height:5px;border-radius:6px;background:#dce8e2}
.br-range section>div i{position:absolute;height:5px;background:#0f9061}
.br-range input{appearance:none;-webkit-appearance:none;pointer-events:none;position:absolute;left:-12px;top:50%;transform:translateY(-50%);margin:0;width:calc(100% + 24px);background:none}
.br-range input::-webkit-slider-thumb{appearance:none;width:24px;height:24px;border-radius:50%;pointer-events:auto;cursor:grab;border:2px solid #079564;background:#fff;box-shadow:0 2px 6px #164e3544}
.br-range input::-moz-range-thumb{width:22px;height:22px;border-radius:50%;pointer-events:auto;cursor:grab;border:2px solid #079564;background:#fff}
.br-range footer{margin-top:28px;gap:14px}
.br-range footer span{border:1px solid #e3ebe7;background:#f7f9f8;line-height:1.2;padding:10px 16px;flex:1;font-size:20px;border-radius:13px;font-weight:585}
.br-range small{display:block;font-size:12px;font-weight:450;color:#638073;margin-bottom:4px}
@container(max-width:500px){.br-range section{padding:21px}.br-range figure{gap:2px}.br-range footer span{padding:8px}.br-range strong{font-size:18px}}
`}</style>
    <div className="br-range"><section>
      <header><strong>{t[0]}</strong><button type="button" onClick={()=>{l(150);h(605)}}>{t[3]}</button></header>
      <figure aria-hidden>{Array.from({length:48},(_,i)=>{
        const y=8+(.6+.4*Math.sin(i*8.36)**2)*(82*Math.exp(-((i-18)**2)/106)+43*Math.exp(-((i-35)**2)/71))
        return <b key={i} data-on={i*800/48>=low&&i*800/48<=high} style={{height:y+'%'}}/>
      })}</figure>
      <div><i style={{left:low/8+'%',width:(high-low)/8+'%'}}/>
        <input type="range" aria-label={t[1]} min={0} max={800} step={5} value={low} onChange={e=>l(Math.min(high-40,+e.target.value))}/>
        <input type="range" aria-label={t[2]} min={0} max={800} step={5} value={high} onChange={e=>h(Math.max(low+40,+e.target.value))}/>
      </div>
      <footer><span><small>{t[1]}</small>$ {low}</span> – <span><small>{t[2]}</small>$ {high}</span></footer>
    </section></div>
  </>
}

// Swan UI · Independent interaction study. Reference — https://magicui.design/docs/components/orbiting-circles
import {useState,type CSSProperties} from 'react'
const marks=['✦','◈','✳','✱','⌘','✧','◒','✽','↗']
const hues=[267,184,343,143,30,213,293,37,217]
export default function OrbitStudy({locale='zh'}:{locale?:string}){
  const [stop,pause]=useState(false)
  const label=({zh:'暂停轨道',ja:'軌道を一時停止',ko:'궤도 정지',tr:'Yörüngeyi duraklat'} as Record<string,string>)[locale]||'Pause orbit'
  return <>
    <style>{`
.orb-demo{position:relative;height:100%;min-height:440px;display:grid;place-items:center;isolation:isolate;overflow:hidden;background:radial-gradient(ellipse at 50% 109%,#6d5fff77,transparent 48%),radial-gradient(ellipse at 54% 26%,#251757,#0a091b 70%);container-type:inline-size}
.orb-demo:before{content:"";position:absolute;inset:0;background:radial-gradient(#c1afff48 1px,transparent 1.1px) center/26px 26px;mask-image:linear-gradient(165deg,black,transparent 72%);z-index:-1}
.orb-demo>div{width:min(80cqw,520px);aspect-ratio:1;position:relative;display:grid;place-items:center;isolation:isolate;transform:scaleY(.83) rotate(-16deg)}
.orb-ring,.orb-path{position:absolute;inset:0;border-radius:50%}
.orb-ring{box-shadow:inset 0 0 0 1.5px #b7adff47,0 1px 0 #070611;animation:orb-roll 38s linear infinite}
.orb-ring:first-of-type{inset:21%;animation:orb-roll 21s linear infinite reverse}
.orb-path{display:flex;align-items:center;justify-content:flex-start;transform:rotate(var(--a));pointer-events:none}
.orb-path b{display:grid;place-items:center;border-radius:50%;background:radial-gradient(ellipse at 32% 10%,hsl(var(--h) 78% 70% / .44),transparent 72%),#16152f;box-shadow:0 0 35px hsl(var(--h) 87% 60% / .2),inset 0 1px 3px #ffffffa6,inset 0 0 0 1px hsl(var(--h) 90% 78% / .48);font:500 min(4.85cqw,29px)/1 system-ui;color:hsl(var(--h) 95% 87%);width:min(10cqw,58px);aspect-ratio:1;transform:translateX(-50%) scaleY(1.16)}
.orb-demo button{display:grid;place-items:center;border:none;background:radial-gradient(ellipse at top,#ecedff,#a58eff 55%,#453af4);width:24%;aspect-ratio:1;border-radius:31%;font:500 min(9cqw,63px)/1 system-ui;color:white;text-shadow:0 3px 16px #6860d5;cursor:pointer;transform:rotate(16deg) scaleY(1.2);box-shadow:0 0 70px #9569ff9c,inset 0 3px 6px #fffc,inset 0 -3px 7px #5146df;z-index:2;transition:scale .25s}
.orb-demo button:hover{scale:1.08}.orb-demo button:active{scale:.94}
.orb-demo[data-stop=true] .orb-ring{animation-play-state:paused}
@keyframes orb-roll{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.orb-demo .orb-ring{animation:none}}
`}</style>
    <div className="orb-demo" data-stop={stop}>
      <div>
        {[4,5].map((n,j)=><div className="orb-ring" key={n} aria-hidden>
          {Array.from({length:n},(_,i)=><span key={i} className="orb-path"
            style={{'--a':(i*360/n+j*26)+'deg','--h':hues[i+j*4]} as CSSProperties}><b>{marks[i+j*4]}</b></span>)}
        </div>)}
        <button type="button" aria-label={label} aria-pressed={stop} onClick={()=>pause(!stop)}>{stop?'▶':'✦'}</button>
      </div>
    </div>
  </>
}

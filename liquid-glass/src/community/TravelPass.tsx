// Swan UI · Independent interaction study. Reference — https://ui.aceternity.com/components/3d-card-effect
import {useRef,useState} from 'react'

export default function TravelPass({locale='zh'}:{locale?:string}){
  const ref=useRef<HTMLButtonElement>(null)
  const [flip,turn]=useState(false)
  const title=({zh:'翻转票卡',ja:'カードを裏返す',ko:'티켓 뒤집기',tr:'Bileti çevir'} as Record<string,string>)[locale]||'Flip pass'
  function tilt(x=0,y=0){
    ref.current?.style.setProperty('--tx',(-y*14)+'deg')
    ref.current?.style.setProperty('--ty',(x*17)+'deg')
    ref.current?.style.setProperty('--gx',(50+x*60)+'%')
  }
  return <>
    <style>{`
.tp-stage{background:radial-gradient(circle at 10% 4%,#fcf9d8,transparent 47%),#eef0d6;overflow:hidden;min-height:445px;height:100%;display:grid;place-items:center;container-type:inline-size;perspective:1040px}
.tp-stage button{position:relative;display:block;transform:rotateX(var(--tx,0deg)) rotateY(var(--ty,0deg)) rotateZ(-7deg);width:min(72cqw,435px);font:600 min(2.75cqw,16px)/1.25 system-ui;aspect-ratio:1.56;padding:0;cursor:pointer;background:none;border:none;transition:transform .23s ease-out;transform-style:preserve-3d}
.tp-spin{position:absolute;inset:0;border-radius:1.5em;display:block;transform-style:preserve-3d;transition:transform .8s cubic-bezier(.26,.9,.26,1);box-shadow:-3px 5px 0 #c5bf8c,0 32px 58px -16px #5b532b6b}
.tp-stage button[aria-pressed=true] .tp-spin{transform:rotateY(180deg)}
.tp-side{box-sizing:border-box;position:absolute;inset:0;background:linear-gradient(129deg,#325aef,#1533b0);color:white;overflow:hidden;backface-visibility:hidden;border-radius:inherit;display:flex;flex-direction:column;text-align:left;padding:1.7em;justify-content:space-between;isolation:isolate;box-shadow:inset 0 1px 2px #fff6}
.tp-side+span{transform:rotateY(180deg);background:#ede462;color:#12172c}
.tp-side:before{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;background:radial-gradient(circle at var(--gx,12%) 0,#ffffff66,transparent 50%);mix-blend-mode:soft-light}
.tp-side>i{position:absolute;right:-17%;bottom:-42%;width:86%;aspect-ratio:1;border-radius:50%;transform:rotate(-27deg) scaleY(.78);background:repeating-radial-gradient(circle at 56% 50%,#f6f691 0 3px,transparent 4px 10px);z-index:-1}
.tp-side>strong{display:flex;justify-content:space-between;align-items:center;letter-spacing:-.03em;font-size:.94em}
.tp-side>strong b{font:600 1.52em system-ui;letter-spacing:-.06em}
.tp-side>em{font:italic 500 3.5em/.86 Georgia,serif;letter-spacing:-.07em}
.tp-side>small{letter-spacing:.12em;font-size:.76em}
.tp-side>u{background:repeating-linear-gradient(90deg,#101723 0 3px,transparent 3px 6px,#101723 6px 7px,transparent 7px 14px,#101723 14px 19px,transparent 19px 22px);height:38%}
@media(prefers-reduced-motion:reduce){.tp-stage button,.tp-spin{transition:none}.tp-stage button{transform:rotateZ(-5deg)}}
`}</style>
    <div className="tp-stage" onPointerMove={e=>{
      const box=e.currentTarget.getBoundingClientRect()
      tilt((e.clientX-box.left)/box.width*2-1,(e.clientY-box.top)/box.height*2-1)
    }} onPointerLeave={()=>tilt()}>
      <button ref={ref} type="button" onClick={()=>turn(!flip)} aria-label={title} aria-pressed={flip}>
        <span className="tp-spin">
          <span className="tp-side"><i/><strong><b>Studio Pass</b>◉　01</strong><em>Design<br/>Festival.</em><small>SEOUL　 /　 HALL 03</small></span>
          <span className="tp-side"><strong><b>Visitor</b>✳</strong><u/><small>DEMO　 /　 SWAN STUDIO</small></span>
        </span>
      </button>
    </div>
  </>
}

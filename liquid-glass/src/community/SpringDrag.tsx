// Swan UI · Independent interaction study. Reference — https://motion.dev/docs/react-drag
import {useEffect,useRef} from 'react'

export default function SpringDrag({locale='zh'}:{locale?:string}){
  const ball=useRef<HTMLButtonElement>(null)
  const state=useRef({x:0,y:0,vx:0,vy:0,frame:0,startX:0,startY:0,id:-1})
  const title=({zh:'拖动再松开',ja:'ドラッグして離す',ko:'드래그 후 놓기',tr:'Sürükle ve bırak'} as Record<string,string>)[locale]||'Drag & release'
  function paint(){
    const {x,y}=state.current
    if(ball.current)ball.current.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+x/8+'deg)'
  }
  function reset(){
    const s=state.current
    cancelAnimationFrame(s.frame)
    s.id=-1
    s.vx=s.vy=0
    if(matchMedia('(prefers-reduced-motion:reduce)').matches){
      s.x=s.y=0;paint();return
    }
    let last=performance.now()
    const step=(now:number)=>{
      const dt=Math.min(Math.max((now-last)/1000,0),.032)
      last=now
      s.vx+=(-287*s.x-17*s.vx)*dt
      s.vy+=(-287*s.y-17*s.vy)*dt
      s.x+=s.vx*dt
      s.y+=s.vy*dt
      if(Math.hypot(s.x,s.y,s.vx,s.vy)<.08){s.x=s.y=0;paint();return}
      paint()
      s.frame=requestAnimationFrame(step)
    }
    s.frame=requestAnimationFrame(step)
  }
  useEffect(()=>()=>cancelAnimationFrame(state.current.frame),[])
  return <>
    <style>{`
.bd-demo{position:relative;height:100%;min-height:430px;background:radial-gradient(#48548166 1px,transparent 1.5px) center/23px 23px,radial-gradient(ellipse at 50% 110%,#211d4e,#0e0e1a 75%);display:grid;place-items:center;overflow:hidden;container-type:inline-size}
.bd-demo:before{content:"";width:195px;height:195px;border-radius:50%;border:2px dashed #9ab6ff5c;position:absolute}
.bd-demo button{width:min(38cqw,161px);display:grid;place-items:center;aspect-ratio:1;border-radius:50%;touch-action:none;cursor:grab;position:relative;font:470 54px sans-serif;color:#fff;border:1px solid #ffffffb5;box-shadow:0 20px 90px #9b48ff75,inset 2px 3px 6px #ffffffe0,inset -2px -15px 22px #5324eb99;will-change:transform;background:radial-gradient(ellipse at 24% 10%,#fee9ff 0%,#ff8ad900 45%),radial-gradient(ellipse at 70% 88%,#ffa581 0%,#fa73bf00 40%),conic-gradient(from 25deg,#ffab8c,#ff4793,#8541ff,#267cff,#ee67f8,#ffab8c)}
.bd-demo button:active{cursor:grabbing}
.bd-demo button svg{width:37%;height:auto;filter:drop-shadow(0 2px 5px #56138d42)}
.bd-demo button:focus-visible{outline:#fff solid 2px;outline-offset:7px}
.bd-demo p{position:absolute;bottom:10%;left:0;right:0;color:#b5acd4;text-align:center;letter-spacing:.1em;font:500 16px/1 system-ui;margin:0;pointer-events:none}
`}</style>
    <div className="bd-demo">
      <button ref={ball} type="button" aria-label={title}
        onPointerDown={e=>{
          if(!e.isPrimary)return
          const s=state.current
          cancelAnimationFrame(s.frame)
          s.id=e.pointerId;s.startX=e.clientX-s.x;s.startY=e.clientY-s.y
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e=>{
          const s=state.current
          if(s.id!==e.pointerId)return
          const box=e.currentTarget.parentElement!.getBoundingClientRect()
          const r=e.currentTarget.offsetWidth/2
          const dx=box.width/2-r-8,dy=box.height/2-r-8
          s.x=dx*Math.tanh((e.clientX-s.startX)/dx)
          s.y=dy*Math.tanh((e.clientY-s.startY)/dy)
          paint()
        }}
        onLostPointerCapture={e=>{if(e.pointerId===state.current.id)reset()}}
        onClick={e=>{if(e.detail===0){state.current.y=-85;reset()}}}>
        <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" aria-hidden>
          <path d="M20 3v34M3 20h34M14 9l6-6 6 6m0 22-6 6-6-6M9 14l-6 6 6 6m22 0 6-6-6-6"/>
        </svg>
      </button>
      <p>{title}</p>
    </div>
  </>
}

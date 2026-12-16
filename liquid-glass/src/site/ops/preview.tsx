import { useEffect, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ComputerIcon, SmartPhone01Icon, Menu01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { AnnouncementBar } from '../publication'
import { homeCopy } from '../home-copy'
import { SwanArtwork } from '../swan/Artwork'
import './preview.css'

const hero = homeCopy('zh')

// Render the public notice itself without visiting the site or producing a page view.
export function SitePreview({ announcement, changed }: { announcement:string; changed:boolean }) {
  const [preview,setPreview] = useState<'desktop'|'phone'>()
  const [dismissed,dismiss] = useState(false)
  const [width,measure] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const observer = new ResizeObserver(([entry])=>measure(entry.contentRect.width))
    observer.observe(stage.current!)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>dismiss(false),[announcement])
  const phone = preview ? preview==='phone' : width<430
  const basis = phone ? 390 : 1024
  const zoom = Math.min(width/basis,phone ? .84 : .74)
  return <section className="ops-box ops-preview">
    <div className="ops-row">
      <h2>首页预览</h2>
      <div className="op-plot-types" role="group" aria-label="预览尺寸">
        <button type="button" aria-label="桌面预览" data-swan-hint="桌面预览" aria-pressed={!phone} onClick={()=>setPreview('desktop')}><HugeiconsIcon icon={ComputerIcon} size={16}/></button>
        <button type="button" aria-label="手机预览" data-swan-hint="手机预览" aria-pressed={phone} onClick={()=>setPreview('phone')}><HugeiconsIcon icon={SmartPhone01Icon} size={16}/></button>
      </div>
    </div>
    <div className="op-scene" ref={stage}>
      {width>0 && <div className="op-screen" data-phone={phone} style={{zoom,width:basis}}>
        {announcement && !dismissed && <AnnouncementBar locale="zh" announcement={announcement} dismissNotice={()=>dismiss(true)}/>}
        <div className="op-mast" aria-hidden>
          <strong><img width="27" height="27" src="/swan.svg" alt=""/>天鹅 UI</strong>
          {!phone&&<span>文档　　 组件　　 网站案例　　 设计灵感　　 AI 接入</span>}
          {phone?<HugeiconsIcon icon={Menu01Icon} size={20}/>:<b>登录</b>}
        </div>
        <div className="op-cover" aria-hidden>
          <div className="ops-art"><SwanArtwork/></div>
          <strong>{hero.title.map(part=><span key={part}>{part}</span>)}</strong>
          <small>{hero.subtitle}</small>
          <div><i><HugeiconsIcon icon={ArrowRight01Icon} size={24}/></i>{hero.slide}</div>
        </div>
      </div>}
    </div>
    <div className="op-preview-note">
      <span data-pending={changed}>{changed?'尚未保存':announcement?'公告已发布':'暂无公告'}</span>
      {dismissed && announcement && <button type="button" onClick={()=>dismiss(false)}>重新预览公告</button>}
    </div>
  </section>
}

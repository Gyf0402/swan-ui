import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowLeft02Icon, ArrowRight02Icon } from '@hugeicons/core-free-icons'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassButtonGroupText } from '@/components/liquid-glass'
import { SwanSelect } from '@/site/controls/choice'

type Props = { page:number; pages:number; change:(page:number)=>void; label?:string; jump?:boolean }
export function PageTurn({page,pages,change,label='表格分页',jump=true}: Props) {
  return <nav className="ops-turn" aria-label={label}>
    {jump&&<SwanSelect aria-label="跳转页码" disabled={pages<=1} value={page} onValueChange={value=>change(Number(value))}>
      {Array.from({length:pages},(_,i)=><option key={i} value={i+1}>{i+1} / {pages}</option>)}
    </SwanSelect>}
    <GlassButtonGroup aria-label="翻页" className="ops-toolbar" size="sm" tempo="quick" loop={false}>
      <GlassButtonGroupItem aria-label="上一页" disabled={page<=1} onClick={()=>change(page-1)}>
        <HugeiconsIcon icon={ArrowLeft02Icon} size={15} aria-hidden />
      </GlassButtonGroupItem>
      <GlassButtonGroupSeparator/>
      {!jump&&<>
        <GlassButtonGroupText aria-live="polite" aria-atomic="true">{page} / {pages}</GlassButtonGroupText>
        <GlassButtonGroupSeparator/>
      </>}
      <GlassButtonGroupItem aria-label="下一页" disabled={page>=pages} onClick={()=>change(page+1)}>
        <HugeiconsIcon icon={ArrowRight02Icon} size={15} aria-hidden />
      </GlassButtonGroupItem>
    </GlassButtonGroup>
  </nav>
}

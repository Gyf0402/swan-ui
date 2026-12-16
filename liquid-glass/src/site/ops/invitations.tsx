import { useEffect, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { SwanSelect } from '../controls/choice'
import { Icon } from '../space/controls'
import { Dialog } from '../space/preview'
import { request } from './api'
import './invitations.css'

type Batch={id:string;created:number;expires:number;capacity:number;used:number;revoked:number|null}
type Ledger={now:number;enabled:boolean;entries:Batch[];seats:number;issued?:{id:string;code:string}}
const path='/api/admin/invitations'
const date=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function state(row:Batch,now:number) {
  return row.revoked?'已撤回':row.used>=row.capacity?'名额已满':row.expires<=now?'已过期':'可使用'
}

export function Invitations({account,disabled}:{account:string;disabled:boolean}) {
  const [open,toggle]=useState(false)
  return <>
    <GlassButton size="sm" className="iv-trigger" disabled={disabled} onClick={()=>toggle(true)}
      aria-haspopup="dialog" icon={<Icon name="forward" size={15}/>}>管理邀请码</GlassButton>
    {open&&<Manager account={account} close={()=>toggle(false)}/>}
  </>
}

function Manager({account,close}:{account:string;close:()=>void}) {
  const [capacity,size]=useState('5'),[days,term]=useState('7')
  const [data,load]=useState<Ledger>(),[busy,lock]=useState(false)
  const [error,fail]=useState(''),[copy,hint]=useState(''),[confirm,ask]=useState('')
  const [version,reload]=useState(0)
  useEffect(()=>{
    let current=true
    request<Ledger>(path).then(result=>{if(current){load(result);fail('')}})
      .catch(err=>{if(current)fail(err.message)})
    return ()=>{current=false}
  },[version])
  async function submit(body:object) {
    if(busy)return
    fail('');lock(true);hint('')
    try{load(await request<Ledger>(path,body,account));ask('')}
    catch(e){fail((e as Error).message)}
    finally{lock(false)}
  }
  async function copyCode(value:string) {
    try{await navigator.clipboard.writeText(value);hint('已复制邀请码')}
    catch{hint('请选中上方邀请码，手动复制。')}
  }
  const issued=data?.issued
  const batch=data?.entries.find(row=>row.id===issued?.id)
  return <Dialog title="管理邀请码" onClose={()=>{if(!busy)close()}}>
    <section className="iv-manager">
      {!data&&!error&&<p role="status">正在读取邀请批次…</p>}
      {data&&!data.enabled&&<p role="alert">注册方式已变更，请刷新网站配置。</p>}
      {data?.enabled&&<>
        {issued&&batch?<div className="iv-pass">
          <div><b>本批邀请码</b><span>{batch.capacity} 个名额 · {date.format(batch.expires)} 截止</span></div>
          <code dir="ltr">{issued.code}</code>
          <p>仅本次显示。请先复制，再单独交给受邀者。拿到此码的人均可使用剩余名额。</p>
          <GlassButtonGroup className="ops-toolbar" aria-label="本批邀请码操作" size="sm" tempo="quick">
            <GlassButtonGroupItem onClick={()=>{hint('');load({...data,issued:undefined})}}>已保存，隐藏</GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
            <GlassButtonGroupItem onClick={()=>void copyCode(issued.code)}>
              <Icon name={copy==='已复制邀请码'?'check':'pin'} size={14}/>复制邀请码
            </GlassButtonGroupItem>
          </GlassButtonGroup>
          {copy&&<p role="status">{copy}</p>}
        </div>:<>
          <p>每批生成一个共享码。单人邀请请选择 1 个名额。注册成功才会扣减，时间按北京时间显示。</p>
          <div className="iv-fields">
            <div>名额<SwanSelect aria-label="邀请名额" disabled={busy} value={capacity} onValueChange={size}>
              {[1,5,10,25,50,100].map(n=><option key={n} value={String(n)}>{n} 人</option>)}
            </SwanSelect></div>
            <div>有效期<SwanSelect aria-label="邀请有效期" disabled={busy} value={days} onValueChange={term}>
              {[1,3,7,14,30].map(n=><option key={n} value={String(n)}>{n} 天</option>)}
            </SwanSelect></div>
            <GlassButton type="button" size="sm" disabled={busy} material="tinted" className="uc-primary"
              onClick={()=>void submit({action:'issue',capacity:Number(capacity),days:Number(days)})}>
              生成邀请码
            </GlassButton>
          </div>
        </>}
        <div className="iv-meta">
          <b>可用名额 {data.seats}</b>
          {!issued&&<GlassButton size="sm" className="iv-trigger" disabled={busy} onClick={()=>{ask('');reload(v=>v+1)}}>刷新批次</GlassButton>}
        </div>
        {!data.entries.length&&<p>暂无批次。已生成的邀请码只能查看一次。</p>}
        <div className="iv-list">
          {data.entries.map(row=>{
            const status=state(row,data.now),active=status==='可使用'
            return <div key={row.id} className="iv-line">
              <div><b>批次 {row.id.slice(0,8)}</b><small>{date.format(row.expires)} 截止</small></div>
              <div><b>{row.used} / {row.capacity}</b><small data-active={active||undefined}>{status}</small></div>
              {active&&<div>
                {confirm===row.id?<GlassButtonGroup className="ops-toolbar" size="sm" tempo="quick" orientation="vertical" aria-label="撤回邀请" disabled={busy}>
                  <GlassButtonGroupItem onClick={()=>ask('')}>取消</GlassButtonGroupItem>
                  <GlassButtonGroupSeparator/>
                  <GlassButtonGroupItem onClick={()=>void submit({action:'revoke',id:row.id})}>确认撤回</GlassButtonGroupItem>
                </GlassButtonGroup>:
                  <button type="button" className="iv-trigger" disabled={busy||!!issued} onClick={()=>ask(row.id)}>撤回</button>}
              </div>}
            </div>
          })}
        </div>
        {!!data.entries.length&&<p>优先展示有效批次，最多 30 批。撤回只会取消剩余名额，已注册的账号可正常登录。</p>}
      </>}
      {error&&<p role="alert">{error} {!data&&<GlassButton size="sm" onClick={()=>reload(v=>v+1)}>重试</GlassButton>}</p>}
    </section>
  </Dialog>
}

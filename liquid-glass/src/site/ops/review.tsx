import { memo, useEffect, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { words } from '../space/words'
import { Dialog, Avatar, WorkPreview } from '../space/preview'
import { SourceView } from '../space/lab-view'
import { api, useData, type Work, type Edition } from '../space/model'
import { categories } from '../collection/classify'
import { PageTurn } from './page-turn'
import './review.css'

const t=words('zh')
const labels={pending:'待审核',rejected:'已退回',published:'已通过',reports:'举报处理'}
type Queue=keyof typeof labels
type Ticket={ticket:string;reason:'copyright'|'broken'|'unsafe'|'other';id:string;sent:number;edition:number;note:string;work?:Work}
type Row=Ticket|Edition
type Results={page:number;items:Row[];counts:Record<Queue,number>}
type Props={account:string;owner:boolean;canDecide?:boolean;refresh:number;changed:()=>void;notify:(s:string)=>void}
const stamp=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'}).format
const cl={approve:'通过审核',reject:'退回修改',resolve:'关闭举报',hide:'下架作品'}
type Choice=keyof typeof cl
const DraftPreview=memo(WorkPreview)
const DraftSource=memo(SourceView)

function ReviewTile({work}:{work:Edition}) {
  const {data}=useData<Edition>(work.picture?'':'/api/admin/review?item='+work.id,work.version)
  return <div className="or-thumb" inert aria-hidden>
    {(work.picture||data)&&<WorkPreview tile locale="zh" work={data||work} privateView/>}
  </div>
}

const ReviewCard=memo(function ReviewCard({row,status,open}:{row:Row;status:Queue;open:(row:Row)=>void}) {
  const report='ticket' in row
  const work=report?row.work:row
  const title=work?.title||'作品已不可用'
  return <article>
    <button className="or-peek" onClick={()=>open(row)} aria-label={'查看'+title} aria-haspopup="dialog">
      {report?<div className="or-thumb" inert>{work&&<WorkPreview tile locale="zh" work={work}/>}</div>:<ReviewTile work={row}/>}
    </button>
    <div className="or-title"><h2>{title}</h2><span>{report?t[row.reason]:t[row.origin]}</span></div>
    <p>{report?row.note||'未添加说明':row.description}</p>
    <div className="or-meta">
      <Avatar name={work?.credit||'–'} size={27}/>
      <div><b>{work?.credit||'–'}</b><time>{stamp(report?row.sent:row.updated)} {work?' · '+t[work.kind]:''}</time></div>
      <button type="button" aria-haspopup="dialog" onClick={()=>open(row)}>{report?'核查举报':status==='pending'?'审核作品':'查看详情'}</button>
    </div>
  </article>
})

export function Review(props:Props) {
  const selected=():Queue=>{
    const key=location.hash.split('/')[1]||''
    return Object.hasOwn(labels,key)?key as Queue:'pending'
  }
  const [status,tab]=useState<Queue>(selected)
  const [page,go]=useState(1)
  const [item,open]=useState<Row>()
  useEffect(()=>{
    const jump=()=>{tab(selected());go(1);open(undefined)}
    window.addEventListener('hashchange',jump)
    return ()=>window.removeEventListener('hashchange',jump)
  },[])
  const {data,failed,retry}=useData<Results>('/api/admin/review?status='+status+'&page='+page,props.refresh)
  useEffect(()=>{if(data&&data.page!==page)go(data.page)},[page,data])
  useEffect(()=>{
    window.addEventListener('focus',retry)
    return ()=>window.removeEventListener('focus',retry)
  },[retry])
  return <section className="or-board">
    <div className="or-tabs">
      <GlassTabs aria-label="审核状态" size="md" value={status}
        options={(Object.keys(labels) as Queue[]).map(value=>({value,label:<>{labels[value]}<small>{data?.counts[value]??'–'}</small></>}))}
        onValueChange={key=>{tab(key);go(1);location.hash='review/'+key}}/>
    </div>
    {failed?<div role="alert" className="or-empty">未能获取稿件 <GlassButton size="sm" onClick={retry}>重试</GlassButton></div>:
      !data?<p className="or-empty" aria-busy>正在读取投稿…</p>:
      !data.items.length?<p className="or-empty">{status==='pending'?'待审稿件已全部处理':status==='reports'?'暂无待处理举报':'暂无相关稿件'}</p>:
      <div className="or-grid">{data.items.map(row=>
        <ReviewCard key={'ticket' in row?row.ticket:row.id} row={row} status={status} open={open}/>
      )}</div>}
    {data&&data.counts[status]>12&&<div className="or-pages">
      <PageTurn label="投稿分页" jump={false} page={data.page} pages={Math.ceil(data.counts[status]/12)} change={go}/>
    </div>}
    {item&&<Read {...props} row={item} close={()=>open(undefined)}/>}
  </section>
}

function Read({account,owner,canDecide=true,changed,notify,row,close}:Props&{row:Row;close:()=>void}) {
  const report='ticket' in row?row:undefined
  const {data,failed}=useData<Edition>(report?'':'/api/admin/review?item='+row.id)
  const work=report?report.work:data
  const [code,show]=useState(false)
  const [run,allow]=useState(false)
  const [note,write]=useState('')
  const [busy,wait]=useState(false)
  const [error,say]=useState('')
  const [action,choose]=useState<Choice>()
  const permitted=data?.status==='pending'&&(!data.self||owner)
  const unread=!report&&!!data&&data.status!=='published'
  useEffect(()=>allow(false),[row,data?.version])
  async function commit(key:Choice){
    if(busy)return
    if(action!==key){choose(key);say('');return}
    if((key==='reject'||key==='hide')&&!note.trim())return say('请填写具体原因，作者可以据此修改作品。')
    wait(true)
    try{
      const res=await api<{hidden?:boolean}>('/api/admin/review',{id:row.id,ticket:report?.ticket,version:data?.version,action:key,reason:note},account)
      changed()
      notify(key==='approve'?(res.hidden?'审核通过，请核对下架原因后在资源管理重新上架':'审核通过，作品已发布'):key==='reject'?'修改建议已反馈给作者':key==='resolve'?'举报已关闭':'作品已下架')
      close()
    }catch(e){say((e as Error).message)}finally{wait(false)}
  }
  const control=(key:Choice)=><GlassButtonGroupItem data-confirm={action===key} data-caution={key==='hide'||key==='reject'}
    onClick={()=>void commit(key)}>{(action===key?'确认':'')+cl[key]}</GlassButtonGroupItem>
  return <Dialog title={report?'核查举报':work?.title||'查看稿件'} wide onClose={()=>{if(!busy)close()}}>
    {failed?<p>稿件已变更或已撤回，请刷新。</p>:!report&&!data?<p>读取中…</p>:<>
      {report&&<div className="or-alert"><strong>{t[report.reason]} · {stamp(report.sent)}</strong><p>{report.note||'未附说明'}</p>
        {work?.published!==report.edition&&<p>举报对应的版本已更新或撤下。请重新核查当前内容。</p>}</div>}
      {work&&<div className="or-read">
        <div>
          <div className="or-preview">{code?<DraftSource code={work.code||''} locale="zh"/>:
            unread&&work.format==='code'&&work.code&&!run?
              <div className="or-gate">
                <strong>未审源码尚未执行</strong>
                <p>待审和已退回的投稿不会自动运行。请先核对源码及来源，确认后再手动启动受限预览。</p>
                <GlassButton size="sm" onClick={()=>allow(true)}>运行未审预览</GlassButton>
              </div>
              :<DraftPreview account={account} work={work} locale="zh" privateView={!report} start={!unread||run}/>}</div>
          {work.code&&<GlassTabs size="sm" aria-label="查看稿件" value={code?'code':'art'} onValueChange={v=>show(v==='code')}
            options={[{value:'art',label:'预览'},{value:'code',label:'源码'}]}/>}
          {!report&&work.published&&!work.hidden&&<a href={'/community?item='+work.id} target="_blank" rel="noreferrer">查看当前线上版本 ↗</a>}
        </div>
        <div>
          <strong>{work.title}</strong>
          <p>{work.description}</p>
          <dl>
            <dt>类型</dt><dd>{t[work.origin]} · {t[work.kind]} {work.kind==='component'&&categories[work.category].zh}</dd>
            {!!work.price&&<><dt>模拟售价</dt><dd>¥{(work.price/100).toFixed(2)} · {work.included?'会员可用':'单独购买'}</dd></>}
            <dt>公开署名</dt><dd>{work.credit}</dd>
            {work.author&&<><dt>原作者</dt><dd>{work.author}</dd></>}
            {work.source&&<><dt>原作</dt><dd><a href={work.source} target="_blank" rel="noreferrer noopener nofollow">{work.source} ↗</a></dd></>}
            {work.changes&&<><dt>改动</dt><dd>{work.changes}</dd></>}
            <dt>许可</dt><dd>{work.license==='reference'?t.reference:work.license}</dd>
            <dt>AI 接入</dt><dd>{work.ai?'作者允许':'未授权'}</dd>
            {work.tags&&<><dt>标签</dt><dd>{work.tags}</dd></>}
            {data?.reason&&<><dt>审核意见</dt><dd>{data.reason}</dd></>}
          </dl>
        </div>
      </div>}
      {data?.self&&!owner&&<p>请由其他运营人员审核你的投稿。</p>}
      {data?.hidden&&<p>作品处于下架状态。通过审核后，仍需在资源管理中单独上架。</p>}
      {canDecide&&(report||permitted)&&<>
        <label className="or-note">{report?'处理说明':'给作者的审核意见'}<textarea value={note} maxLength={400}
          placeholder={report?'下架时必填，请说明核查结果':'请核对来源、署名、预览内容和授权。退回时需填写修改建议。'} onChange={e=>write(e.target.value)}/></label>
        {error&&<p role="alert" className="uc-error">{error}</p>}
        <footer>{report&&work?.published!==report.edition?
          <GlassButton size="sm" disabled={busy} onClick={()=>void commit('resolve')}>{(action==='resolve'?'确认':'')+cl.resolve}</GlassButton>:
          <GlassButtonGroup className="ops-toolbar or-decision" size="md" tempo="quick" aria-label={report?'处理举报':'审核操作'} disabled={busy}>
            {control(report?'resolve':'reject')}
            <GlassButtonGroupSeparator/>
            {control(report?'hide':'approve')}
          </GlassButtonGroup>}
        </footer>
      </>}
      {!canDecide&&<p>当前身份仅可查看投稿与举报，没有审核处置权限。</p>}
    </>}
  </Dialog>
}

import { key, day } from './community-store.mjs'
import { candidateUrl } from './curation.mjs'

const kinds=['preview','link','content','idea','account','recommend','other']
const activeStates=['open','active']
const perPage=12
const base=` FROM ops.feedback f
  LEFT JOIN ops.staff_access s ON s.account=f.assigned
  LEFT JOIN ops.people p ON p.id=f.assigned AND p.disabled=0
    AND (p.role IN ('editor','owner') OR (p.role='user' AND EXISTS (
      SELECT 1 FROM json_each(coalesce(s.roles,'[]')) granted WHERE granted.value IN ('editor','support')
    )))
  LEFT JOIN main.accounts a ON a.id=p.id
  LEFT JOIN ops.deletion_requests d ON d.owner=f.owner`
const columns=`f.*,a.name handler,(SELECT message FROM ops.feedback_notes n WHERE n.thread=f.id ORDER BY n.id DESC LIMIT 1) last`
const filters={
  all:'1',waiting:"f.status IN ('open','active')",unassigned:"f.status IN ('open','active') AND a.id IS NULL",
  replied:"f.status='replied'",closed:"f.status='closed'",mine:"f.status IN ('open','active') AND a.id=?",
  issues:"f.kind<>'recommend' AND f.status IN ('open','active')",
  recommend:"f.kind='recommend' AND f.status IN ('open','active')"
}

export function support(ctx,editor){
  const {get,rows,run,tx,text,check,audit,notify,ops,publishing}=ctx
  function resource(id){
    if(!id)return null
    const item=publishing.lookup().get(id)
    return item&&publishing.visible(id)?{id,title:item.title,path:item.path}:null
  }
  function read(actor,staff,params){
    if(!staff&&params.has('resource'))return {resource:resource(text(params.get('resource'),192))}
    const state=params.get('scope')||(staff?'waiting':'all')
    check(Object.hasOwn(filters,state)&&(staff||['all','waiting','closed','replied'].includes(state)),'未知筛选条件。')
    const query=text(params.get('q'),80).toLowerCase()
    const args=staff?[]:[actor.id]
    const scope=staff?' WHERE d.owner IS NULL':' WHERE f.owner=?'
    const where=base+scope+' AND '+filters[state]+(query?" AND instr(lower(f.title||' '||f.id||' '||f.resource||' '||f.url),?)>0":'')
    if(state==='mine')args.push(actor.id)
    if(query)args.push(query)
    const total=get('SELECT count(*) n'+where,...args).n
    const page=Math.max(1,Math.min(Math.ceil(total/perPage),Number.parseInt(params.get('page'),10)||1))
    const records=rows('SELECT '+columns+where+(staff?
      ' ORDER BY f.waiting IS NULL,f.waiting,f.updated DESC,f.id':' ORDER BY f.updated DESC,f.id')+' LIMIT ? OFFSET ?',...args,perPage,(page-1)*perPage)
    function summary(row){
      return {id:row.id,number:row.id.slice(-8).toUpperCase(),kind:row.kind,title:row.title,status:row.status,created:row.created,updated:row.updated,
        waiting:row.waiting,revision:row.revision,accepted:!!row.candidate,excerpt:row.last?.slice(0,110)||'',
        ...(staff?{handler:row.handler,mine:row.assigned===actor.id,self:row.owner===actor.id}:{} )}
    }
    const choice=params.get('item')
    const row=choice?get('SELECT '+columns+base+scope+' AND f.id=?',...(staff?[]:[actor.id]),choice):records[0]
    if(choice)check(row,'找不到这条反馈。',404)
    const selected=row?{...summary(row),url:row.url,resource:resource(row.resource),
      messages:rows('SELECT id,staff,message,sent FROM ops.feedback_notes WHERE thread=? ORDER BY id',row.id)}:null
    return {page,total,perPage,items:records.map(summary),selected}
  }
  function addNote(id,staff,message,now){
    if(message)run('INSERT INTO ops.feedback_notes(thread,staff,message,sent) VALUES(?,?,?,?)',id,+staff,message,now)
  }
  function create(actor,body,now){
    const {kind}=body
    check(kinds.includes(kind),'请选择反馈类型。')
    const title=text(body.title,72,true),message=text(body.message,1200,true)
    const id=key(),item=text(body.resource,192)
    check(!item||resource(item),'关联资源已下线。请移除关联后重试。',409)
    let url=''
    if(kind==='recommend'){
      url=candidateUrl(ctx.link(body.url,true),check)
    }
    check(!get(`SELECT 1 FROM ops.feedback WHERE owner=? AND status!='closed' AND
      ((url<>'' AND url=?) OR (title=? AND kind=? AND resource=?))`,actor.id,url,title,kind,item),'已提交过相同反馈，可在原对话中补充。',409)
    check(get('SELECT count(*) n FROM ops.feedback WHERE owner=? AND created>?',actor.id,now-day).n<8,'今天的提交次数已达上限。',429)
    run(`INSERT INTO ops.feedback(id,owner,kind,title,resource,url,status,created,updated,waiting,revision)
      VALUES(?,?,?,?,?,?,'open',?,?,?,1)`,id,actor.id,kind,title,item,url,now,now,now)
    addNote(id,false,message,now)
    return {ok:true,id,number:id.slice(-8).toUpperCase()}
  }
  function handle(actor,body,params,staff=false){
    if(staff)ctx.role(actor)
    if(!body)return read(actor,staff,params)
    return tx(()=>{
      const now=Date.now()
      const {action,id}=body
      if(!staff&&action==='create')return create(actor,body,now)
      const row=typeof id==='string'&&get('SELECT '+columns+base+' WHERE f.id=?',id)
      check(row&&(staff||row.owner===actor.id),'找不到这条反馈。',404)
      check(row.revision===body.revision,'该反馈刚刚有更新，请刷新后再操作。',409)
      let {status,assigned,candidate}=row
      if(!row.handler)assigned=null
      let message='',label=''
      if(staff){
        check(row.owner!==actor.id,'请由其他运营处理自己提交的反馈。',403)
        check(status!=='closed','这条反馈已结束。',409)
        const mine=assigned===actor.id
        if(action==='claim'){
          check(!assigned&&activeStates.includes(status),'该反馈已有处理人或正在等待用户回复。',409)
          assigned=actor.id;status='active';label='接手反馈'
        }else if(action==='release'){
          check(assigned&&(mine||ops.role(actor.id)==='owner'),'仅处理人或站长可以退回。',403)
          assigned=null;status=status==='replied'?status:'open';label='退回反馈'
        }else{
          check(['reply','resolve','accept'].includes(action),'未知操作。')
          check(!assigned||mine,'已有其他运营在处理。',409)
          message=text(body.message,1200,true)
          if(action==='accept'){
            check(row.kind==='recommend'&&!candidate,'此条推荐无法重复采纳。',409)
            candidate=editor.accept(actor,row)
          }
          assigned=actor.id
          status=action==='reply'?'replied':'closed'
          label=action==='accept'?'推荐已加入候选池':status==='replied'?'收到运营回复':'反馈已处理'
          notify(row.owner,'feedback',label,row.title,'#feedback='+id)
        }
        audit(actor,label,id)
      }else if(action==='close'){
        check(status!=='closed','这条反馈已结束。',409)
        status='closed'
      }else{
        check(action==='follow','未知操作。')
        check(status!=='closed'||now-row.updated<=14*day,'已结束超过 14 天，请新建反馈。',409)
        message=text(body.message,1200,true)
        check(message!==row.last,'请勿重复发送。',409)
        check(get('SELECT count(*) n FROM ops.feedback_notes WHERE thread=? AND staff=0 AND sent>?',id,now-day).n<16,'今天的补充次数已达上限。',429)
        status=assigned?'active':'open'
      }
      if(message&&(!staff||status!=='closed'))check(get('SELECT count(*) n FROM ops.feedback_notes WHERE thread=?',id).n<100,'对话过长，请结束后另建反馈。',409)
      const waiting=activeStates.includes(status)?row.waiting??now:null
      run('UPDATE ops.feedback SET assigned=?,candidate=?,status=?,updated=?,waiting=?,revision=revision+1 WHERE id=?',assigned,candidate,status,now,waiting,id)
      addNote(id,staff,message,now)
      return {ok:true,id}
    })
  }
  return handle
}

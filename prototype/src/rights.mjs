import {day,key} from './community-store.mjs'

// Cases are private conversations with the review team. Neither identity,
// evidence nor free-form correspondence is present in a public resource.
export function rights(ctx,network) {
  const {db,get,rows,run,check,text,link,tx,role,notify,audit,ownerOf,change,publishing}=ctx
  db.exec(`CREATE TABLE IF NOT EXISTS ops.case_events (
    id INTEGER PRIMARY KEY,
    caseId TEXT NOT NULL,
    state TEXT NOT NULL,
    actor TEXT NOT NULL,
    note TEXT NOT NULL,
    time INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ops.case_events_case ON case_events(caseId,id);`)
  const event=(id,state,actor,note,time)=>run('INSERT INTO ops.case_events(caseId,state,actor,note,time) VALUES(?,?,?,?,?)',id,state,actor,note,time)
  const outcomeState={hide:'hidden',restore:'restored',answer:'answered',reject:'rejected'}
  function trail(record){
    const events=rows('SELECT state,actor,note,time FROM ops.case_events WHERE caseId=? ORDER BY id',record.id)
    if(events.length)return events
    const legacy=[{state:'received',actor:'member',note:'',time:record.sent}]
    if(record.closed)legacy.push({state:outcomeState[record.outcome]||record.outcome||'closed',actor:'staff',note:record.resolution||'',time:record.closed})
    return legacy
  }
  const view=record=>({...record,number:record.id.slice(-8).toUpperCase(),status:record.closed?(outcomeState[record.outcome]||record.outcome||'closed'):'open',
    timeline:trail(record)})
  const mine=id=>rows('SELECT id,kind,work,subject,evidence,detail,sent,resolution,outcome,closed FROM ops.cases WHERE owner=? ORDER BY sent DESC',id).map(view)
  function submit(actor,body) {
    const id=actor.id
    if(body)tx(()=>{
      if(body.action==='withdraw'){
        const now=Date.now()
        check(typeof body.id==='string'&&run("UPDATE ops.cases SET closed=?,outcome='withdrawn',resolution='' WHERE owner=? AND id=? AND closed IS NULL",now,id,body.id).changes,'该申请已处理。',409)
        event(body.id,'withdrawn','member','由申请人撤回',now)
        audit(actor,'撤回版权或个人请求',body.id)
        return
      }
      const {kind}=body
      check(['copyright','appeal','privacy'].includes(kind)&&body.confirm===true,'请确认陈述真实、准确。')
      const work=text(body.work,130)
      const item=work&&publishing.lookup().get(work)
      if(kind==='appeal'){
        check(item&&ownerOf(work)===id&&!publishing.visible(work),'请指定本人已下架的公开作品。')
      } else if(kind==='copyright'&&work)check(item&&publishing.visible(work),'找不到该资源。')
      else check(!work,'请选择对应的请求类型。')
      const subject=text(body.subject,145,true),detail=text(body.detail,1700,true)
      const evidence=link(body.evidence,kind==='copyright')
      check(get('SELECT COUNT(*) n FROM ops.cases WHERE owner=? AND sent>?',id,Date.now()-day).n<10,'今天的请求量已达上限。',429)
      check(!get('SELECT 1 FROM ops.cases WHERE owner=? AND kind=? AND work=? AND (work<>\'\' OR subject=?) AND closed IS NULL',id,kind,work,subject),'相同请求正在处理中。',409)
      const ticket=key(),now=Date.now()
      run('INSERT INTO ops.cases(id,kind,owner,work,subject,evidence,detail,sent) VALUES(?,?,?,?,?,?,?,?)',
        ticket,kind,id,work,subject,evidence,detail,now)
      event(ticket,'received','member','申请已提交',now)
      notify(id,'case','已收到你的请求',subject,'#rights')
    })
    return {items:mine(id)}
  }
  function review(actor,body){
    role(actor)
    if(body)tx(()=>{
      const c=typeof body.id==='string'&&get('SELECT * FROM ops.cases WHERE id=? AND closed IS NULL',body.id)
      check(c,'其他审核人员已经处理。',409)
      check(c.owner!==actor.id&&ownerOf(c.work)!==actor.id,'不能裁定自己参与的申诉。',403)
      const action=body.action,reason=text(body.reason,640,true)
      check(['hide','restore','answer','reject'].includes(action),'未知处理方式。')
      const now=Date.now()
      if(action==='hide'||action==='restore'){
        const hide=action==='hide'
        const target=publishing.lookup().get(c.work)
        check(target&&c.kind===(hide?'copyright':'appeal')&&publishing.visible(c.work)===hide,
          '资源状态已改变，请重新核对。',409)
        if(target.work)check(target.work.published===body.edition,'内容已更新，请重新核对最新版本。',409)
        if(hide)run('INSERT INTO ops.hidden VALUES(?)',c.work)
        else run('DELETE FROM ops.hidden WHERE id=?',c.work)
        run('UPDATE ops.works SET reason=?,version=version+1 WHERE id=?',hide?reason:'',c.work)
        network.workChange(c.work,hide,reason)
        change()
      }
      const label={answer:'已答复',reject:'未通过',restore:'恢复上架',hide:'下架资源'}[action]
      run('UPDATE ops.cases SET outcome=?,resolution=?,closed=?,reviewer=? WHERE id=?',action,reason,now,actor.id,c.id)
      const state={answer:'answered',reject:'rejected',restore:'restored',hide:'hidden'}[action]
      event(c.id,state,'staff',reason,now)
      notify(c.owner,'case','请求已处理 · '+label,reason,'#rights')
      audit(actor,'处理申诉与版权请求',c.id,label)
    })
    const records=rows('SELECT * FROM ops.cases ORDER BY (closed IS NULL) DESC,sent DESC LIMIT 250')
    return {items:records.map(({reviewer,owner,...r})=>{
      const row=view(r),item=r.work&&publishing.lookup().get(r.work)
      return {...row,self:owner===actor.id||ownerOf(r.work)===actor.id,
        resource:item?{title:item.title,path:item.path,edition:item.work?.published,visible:publishing.visible(item.id)}:null}
    })}
  }
  return {submit,review}
}

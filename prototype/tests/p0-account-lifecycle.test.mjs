import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createSwanServer } from '../server.mjs'
import { openOperations } from '../src/operations.mjs'
import { termsVersion } from '../src/community-store.mjs'
import { boundedWork } from '../src/member-life.mjs'
import { mailService } from '../src/member-mail.mjs'

const item={title:'P0 测试组件',credit:'P0 Studio',description:'用于隔离验收',code:'<strong>P0</strong>',category:'cards',origin:'original',format:'html',license:'MIT',rights:true}
const status=n=>error=>error.status===n
const check=(ok,message,statusCode=400)=>{
  if(!ok)throw Object.assign(new Error(message),{status:statusCode})
}

async function fixture(t){
  const folder=await mkdtemp(join(tmpdir(),'swan-p0-'))
  const dbFile=join(folder,'swan.db'),opsFile=join(folder,'ops.db')
  const server=createSwanServer({database:dbFile,opsFile,site:join(folder,'blank-site'),dist:folder,
    libraryFile:':memory:',motionFile:':memory:',publicOrigin:'',cookieName:'swan_demo',demo:true})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  t.after(async()=>{
    if(server.listening){const done=once(server,'close');server.close();server.closeAllConnections();await done}
    await rm(folder,{recursive:true,force:true,maxRetries:3})
  })
  function client(){
    let cookie=''
    const call=async(path,body,expected=200,headers={})=>{
      const method=body===undefined?'GET':path.startsWith('/api/admin/')||path==='/api/state'||path==='/api/desk'?'PATCH':'POST'
      const response=await fetch(base+path,{method,headers:{'content-type':'application/json',origin:base,cookie,'x-swan-account':call.id||'',...headers},body:JSON.stringify(body)})
      if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
      const result=response.headers.get('content-type')?.includes('json')?await response.json():Buffer.from(await response.arrayBuffer())
      assert.equal(response.status,expected,method+' '+path+' '+(result.error||''))
      if(result.user?.id)call.id=result.user.id
      return result
    }
    return call
  }
  const signup=async name=>{
    const actor=client(),auth={name,password:randomUUID(),consent:termsVersion}
    await actor('/api/register',auth)
    return Object.assign(actor,{auth})
  }
  const guest=client(),admin=await signup('隔离测试站长')
  const tools=new DatabaseSync(dbFile)
  try{openOperations({db:tools,file:opsFile}).bootstrap(admin.id)}finally{tools.close()}
  await admin('/api/login',admin.auth)
  async function publish(actor,work={}){
    const post=await actor('/api/studio',{action:'submit',work:{...item,...work}})
    await admin('/api/admin/review',{action:'approve',...post})
    return post.id
  }
  const ops=fn=>{
    const db=new DatabaseSync(':memory:')
    db.prepare('ATTACH DATABASE ? AS ops').run(opsFile)
    try{db.exec('PRAGMA busy_timeout=4000');return fn(db)}finally{db.close()}
  }
  const main=fn=>{
    const db=new DatabaseSync(dbFile)
    try{db.exec('PRAGMA busy_timeout=4000');return fn(db)}finally{db.close()}
  }
  return {base,folder,dbFile,opsFile,server,client,guest,signup,admin,publish,ops,main}
}

test('P0 密码哈希并发有上限，超额请求快速拒绝',async()=>{
  let active=0,peak=0
  const work=value=>new Promise(resolve=>{
    active++;peak=Math.max(peak,active)
    setTimeout(()=>{active--;resolve(value*2)},12)
  })
  const run=boundedWork(work,{concurrency:2,waiting:2})
  const outcomes=await Promise.allSettled(Array.from({length:6},(_,i)=>run(i)))
  assert.equal(peak,2)
  assert.equal(outcomes.filter(row=>row.status==='fulfilled').length,4)
  const rejected=outcomes.filter(row=>row.status==='rejected')
  assert.equal(rejected.length,2)
  assert.ok(rejected.every(row=>row.reason.status===503))
})

test('P0 SMTP 未接受时不报告成功，投递统计可核对且撤销后释放验证码限频',async()=>{
  function mailFixture(accepted=true){
    const settings={},sent=[],closed=[]
    const owner={id:'owner'}
    const ctx={opsFile:':memory:',demo:false,check,
      config:(id,initial)=>settings[id]||initial,put:(key,value)=>{settings[key]=value},
      text:value=>String(value||'').trim(),role:(actor,admin)=>check(actor===owner&&admin,'限站长',403),
      active:()=>true,get:(sql,value)=>value==='bound@example.org'?{owner:'owner'}:null,
      audit:()=>{},run:()=>{}}
    const mail=mailService(ctx,{resolve:async()=>({address:'93.184.216.34'}),transport:()=>({
      sendMail:async message=>{sent.push(message);return {accepted:accepted?[message.to.address]:[]}},
      close:()=>closed.push(true),
    })})
    mail.configure(owner,{host:'mail.example.org',login:'sender',from:'hello@example.org',password:'temporary-test-value',enabled:true,port:465})
    return {mail,settings,sent,closed}
  }
  const success=mailFixture(true)
  const address='new@example.org'
  assert.deepEqual(await success.mail.issue('bind',address,'member','browser'),{ok:true,expires:600,resend:60})
  assert.equal(success.mail.settings().delivery.last,'accepted')
  assert.equal(typeof success.mail.settings().delivery.accepted,'number')
  const code=success.sent[0].text.match(/\d{6}/)[0]
  assert.equal(success.mail.verify('bind',address,code,'member'),'member')
  assert.match(success.settings.smtp.password,/^v2\./)
  success.mail.invalidate('member')
  await success.mail.issue('bind',address,'member','browser')
  assert.equal(success.sent.length,2)
  assert.equal(success.closed.length,2)
  success.settings.smtp.host='other-mail.example.org'
  await assert.rejects(success.mail.issue('bind','aad-check@example.org','other-member','browser'),status(503))
  assert.equal(success.sent.length,2)
  assert.equal(success.mail.settings().delivery.last,'failed')
  const failed=mailFixture(false)
  await assert.rejects(failed.mail.issue('bind',address,'member','browser'),status(503))
  assert.equal(failed.mail.settings().delivery.last,'failed')
  assert.equal(typeof failed.mail.settings().delivery.failed,'number')
  assert.equal(failed.mail.settings().delivery.accepted,null)
})

test('P0 邮箱验证码与密码找回一次性生效，未知地址不暴露账号存在',async t=>{
  const {guest,client,signup,ops,main}=await fixture(t)
  const creator=await signup('待测成员')
  const address='p0-member@example.org',password=creator.auth.password
  const otherDevice=client()
  await otherDevice('/api/login',creator.auth)
  const sent=await creator('/api/account',{action:'bindCode',address,password})
  assert.match(sent.demoCode,/^\d{6}$/)
  await creator('/api/account',{action:'bindCode',address,password},429)
  await creator('/api/account',{action:'bind',address,password,code:'000000'},400)
  const bound=await creator('/api/account',{action:'bind',address,password,code:sent.demoCode})
  assert.equal(bound.address,address)
  await creator('/api/account',{action:'bind',address,password,code:sent.demoCode},400)
  const stored=ops(db=>db.prepare('SELECT owner,address,verified FROM ops.emails WHERE owner=?').get(creator.id))
  assert.equal(stored.address,address)
  assert.equal(JSON.stringify(stored).includes(sent.demoCode),false)
  const audits=ops(db=>db.prepare('SELECT action,detail FROM ops.audit ORDER BY id DESC LIMIT 20').all())
  assert.equal(JSON.stringify(audits).includes(address),false)
  assert.equal(JSON.stringify(audits).includes(sent.demoCode),false)
  assert.equal(main(db=>Number(db.prepare('SELECT length(password_hash) n FROM accounts WHERE id=?').get(creator.id).n)),64)
  const unknown=await guest('/api/reset',{action:'request',address:'missing-p0@example.org'})
  assert.deepEqual(unknown,{ok:true,expires:600,resend:60})
  const known=await guest('/api/reset',{action:'request',address})
  assert.match(known.demoCode,/^\d{6}$/)
  const replacement=randomUUID()
  await guest('/api/reset',{action:'reset',address,code:'111111',password:replacement},400)
  await guest('/api/reset',{action:'reset',address,code:known.demoCode,password:replacement})
  await guest('/api/reset',{action:'reset',address,code:known.demoCode,password:replacement},400)
  await otherDevice('/api/account',undefined,401)
  await creator('/api/account',undefined,401)
  await creator('/api/login',creator.auth,401)
  await creator('/api/login',{...creator.auth,password:replacement})
  const bystander=await signup('隔离旁观者')
  assert.ok(bystander.id)
})

test('P0 注销会阻断未结订单、退款、结算、审核、举报、案件及正负余额',async t=>{
  const {signup,ops}=await fixture(t)
  const creator=await signup('阻断测试者')
  const other=await signup('交易对手')
  const password=creator.auth.password,confirm=creator.auth.name
  const blocked=async expected=>{
    const state=(await creator('/api/account')).closure
    assert.equal(state.canClose,false)
    for(const [key,count] of Object.entries(expected))assert.equal(state.blockers[key],count,key)
    await creator('/api/account',{action:'close',password,confirm,understood:true},409)
    return state
  }
  let post=await creator('/api/studio',{action:'submit',work:item})
  await blocked({reviews:1})
  ops(db=>db.prepare('DELETE FROM ops.works WHERE id=?').run(post.id))
  ops(db=>db.prepare("INSERT INTO ops.badges(owner,status,proof,note,reason,updated,reviewer) VALUES(?,'pending','https://example.org/a','note','',?,NULL)").run(creator.id,Date.now()))
  await blocked({reviews:1})
  ops(db=>db.prepare('DELETE FROM ops.badges WHERE owner=?').run(creator.id))
  const stamp=Date.now()
  ops(db=>db.prepare(`INSERT INTO ops.orders
    (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
    VALUES('order-pending',?,?,'sku-pending','待付款','component',300,100,0,?,NULL,NULL,NULL,'','pending',1,'')`)
    .run(creator.id,other.id,stamp))
  await blocked({orders:1})
  ops(db=>db.prepare("UPDATE ops.orders SET state='cancelled' WHERE id='order-pending'").run())
  ops(db=>db.prepare(`INSERT INTO ops.orders
    (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
    VALUES('order-refund',?,?,'sku-refund','退款中','component',300,100,0,?,?,NULL,NULL,'','refunding',1,'')`)
    .run(other.id,creator.id,stamp,stamp))
  await blocked({orders:1})
  ops(db=>db.prepare("UPDATE ops.orders SET state='refunded' WHERE id='order-refund'").run())
  ops(db=>db.prepare("INSERT INTO ops.settlements(id,seller,amount,sent,decided,state,note) VALUES('payout-pending',?,100,?,NULL,'pending','')").run(creator.id,stamp))
  await blocked({payouts:1})
  ops(db=>db.prepare("UPDATE ops.settlements SET state='rejected',decided=? WHERE id='payout-pending'").run(stamp))
  ops(db=>db.prepare(`INSERT INTO ops.reports(ticket,work,reporter,reason,note,sent,closed,edition)
    VALUES('report-p0','missing-work',?,'spam','待查',?,NULL,1)`).run(creator.id,stamp))
  await blocked({reports:1})
  ops(db=>db.prepare("UPDATE ops.reports SET closed=? WHERE ticket='report-p0'").run(stamp))
  ops(db=>db.prepare(`INSERT INTO ops.cases
    (id,kind,owner,work,subject,evidence,detail,sent,resolution,outcome,closed,reviewer)
    VALUES('case-p0','privacy',?,'','等待处理','','请协助',?,NULL,NULL,NULL,NULL)`).run(creator.id,stamp))
  await blocked({cases:1})
  ops(db=>db.prepare("UPDATE ops.cases SET closed=?,outcome='answer' WHERE id='case-p0'").run(stamp))
  ops(db=>db.prepare(`INSERT INTO ops.orders
    (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
    VALUES('order-earned',?,?,'sku-earned','已付款','component',300,100,0,?,?,NULL,NULL,'','paid',1,'')`)
    .run(other.id,creator.id,stamp,stamp))
  const earned=await blocked({balance:100,earnings:100,debt:0})
  assert.equal(earned.blockers.balance,100)
  ops(db=>db.prepare("INSERT INTO ops.settlements(id,seller,amount,sent,decided,state,note) VALUES('payout-done',?,100,?,?,'done','')").run(creator.id,stamp,stamp))
  let ready=(await creator('/api/account')).closure
  assert.equal(ready.canClose,true)
  assert.equal(ready.blockers.balance,0)
  ops(db=>db.prepare("INSERT INTO ops.settlements(id,seller,amount,sent,decided,state,note) VALUES('payout-debt',?,150,?,?,'done','')").run(creator.id,stamp,stamp))
  const debt=await blocked({balance:-150,earnings:0,debt:150})
  assert.equal(debt.blockers.debt,150)
  ops(db=>db.prepare("DELETE FROM ops.settlements WHERE id='payout-debt'").run())
  ready=(await creator('/api/account')).closure
  assert.equal(ready.canClose,true)
})

test('P0 注销支持邮箱与凭证撤销、到期复核，并清理个人资料且去标识化财务记录',async t=>{
  const {signup,admin,guest,publish,ops,main}=await fixture(t)
  const creator=await signup('待注销作者')
  const other=await signup('交易买家')
  const work=await publish(creator)
  const password=creator.auth.password,address='lifecycle-p0@example.org',now=Date.now()
  const bind=await creator('/api/account',{action:'bindCode',address,password})
  await creator('/api/account',{action:'bind',address,password,code:bind.demoCode})
  await creator('/api/account',{action:'recoveryKey',password})
  const board='board-p0',section='section-p0'
  ops(db=>{
    db.prepare("INSERT INTO ops.profiles(owner,handle,nickname,bio,url,theme,avatar,updated) VALUES(?,?,?,?,?,?,NULL,?)")
      .run(creator.id,'p0creator','P0 作者','待删除简介','','iris',now)
    db.prepare("INSERT INTO ops.albums VALUES(?,?,?,?,?,?)").run('album-p0',creator.id,'私有专辑','仅在账号内',JSON.stringify([work]),now)
    db.prepare("INSERT INTO ops.album_meta VALUES(?,?,'public',?)").run('album-p0',creator.id,now)
    db.prepare("INSERT INTO ops.follows VALUES(?,?,?)").run(other.id,creator.id,now)
    db.prepare("INSERT INTO ops.follows VALUES(?,?,?)").run(creator.id,other.id,now)
    db.prepare("INSERT INTO ops.profile_growth(owner,cover,layout,pinned,skills,links,visibility,updated) VALUES(?,'','editorial','[]','[]','[]','public',?)").run(creator.id,now)
    db.prepare("INSERT INTO ops.work_likes VALUES(?,?,?)").run(work,other.id,now)
    db.prepare("INSERT INTO ops.work_comments VALUES('comment-a',?,?,'','作者回复',?,?,0,'visible','','')").run(work,creator.id,now,now)
    db.prepare("INSERT INTO ops.work_comments VALUES('comment-b',?,?,'','访客评论',?,?,0,'visible','','')").run(work,other.id,now,now)
    db.prepare("INSERT INTO ops.work_comments VALUES('comment-c',?,?,'comment-a','回复评论',?,?,0,'visible','','')").run(work,other.id,now,now)
    db.prepare("INSERT INTO ops.comment_reports VALUES('creport-p0','comment-b',?,'other','待查',?,NULL,'','')").run(creator.id,now)
    db.prepare("INSERT INTO ops.social_rate VALUES(?,'follow',?)").run(creator.id,now)
    db.prepare("INSERT INTO ops.social_notices VALUES(?,?,'follow',?)").run(creator.id,other.id,now)
    db.prepare("INSERT INTO ops.project_boards VALUES(?,?,?,?,?,?,?,?,1,?,?)").run(board,creator.id,'P0 私有项目板','设计记录','private',null,'lagoon','',now,now)
    db.prepare("INSERT INTO ops.project_board_sections VALUES(?,?,?,?,0,?,?)").run(section,board,'第一节','',now,now)
    db.prepare("INSERT INTO ops.project_board_items VALUES(?,?,?,?,0,?,?)").run(board,work,section,'备注',now,now)
    db.prepare("INSERT INTO ops.public_collections VALUES(?,?,?,?,'portfolio','public','published',?,?,NULL,'','')").run('collection-p0',creator.id,'作者专题','私有描述',now,now)
    db.prepare("INSERT INTO ops.public_collections VALUES(?,?,?,?,'portfolio','public','published',?,?,NULL,'','')").run('collection-other',other.id,'他人专题','',now,now)
    db.prepare("INSERT INTO ops.collection_items VALUES(?,?,?,0,?)").run('collection-p0',work,'',now)
    db.prepare("INSERT INTO ops.collection_items VALUES(?,?,?,0,?)").run('collection-other',work,'',now)
    db.prepare("INSERT INTO ops.challenges VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run('challenge-p0',creator.id,'作者挑战','','','', 'published',now-1000,now+86400000,0,now,now,now)
    db.prepare("INSERT INTO ops.challenges VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run('challenge-other',other.id,'他人挑战','','','', 'published',now-1000,now+86400000,0,now,now,now)
    db.prepare("INSERT INTO ops.challenge_entries(id,challenge,work,owner,note,state,created,reviewed,reviewer,reason,featured) VALUES(?,?,?,?,?,'approved',?,?,?,?,0)").run('entry-p0','challenge-p0',work,other.id,'参赛',now,now,creator.id,'')
    db.prepare("INSERT INTO ops.challenge_entries(id,challenge,work,owner,note,state,created,reviewed,reviewer,reason,featured) VALUES(?,?,?,?,?,'approved',?,?,?,?,0)").run('entry-other','challenge-other',work,creator.id,'参赛',now,now,'','')
    db.prepare("INSERT INTO ops.feedback(id,owner,kind,title,resource,url,assigned,candidate,status,created,updated,waiting,revision) VALUES(?,?,'idea','注销前反馈','','',NULL,NULL,'closed',?,?,NULL,1)").run('feedback-p0',creator.id,now,now)
    db.prepare(`INSERT INTO ops.orders
      (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
      VALUES('order-earned',?,?,'sku-finance','可复用组件','component',300,100,0,?,?,NULL,NULL,?,'paid',1,?)`)
      .run(other.id,creator.id,now,now,'私密拒绝原因','私密订单备注')
    db.prepare(`INSERT INTO ops.orders
      (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
      VALUES('order-bought',?,?,'sku-bought','购买组件','component',300,100,0,?,?,NULL,NULL,'','paid',1,'')`)
      .run(creator.id,other.id,now,now)
    db.prepare("INSERT INTO ops.settlements VALUES('settlement-p0',?,100,?,?,'done',?)").run(creator.id,now,now,'私密结算备注')
    db.prepare("INSERT INTO ops.market_orders_extra(orderId,listPrice,campaignDiscount,couponDiscount,couponCode,refunded,refundCut,requested,requestedCut,reason,meta,updated) VALUES('order-earned',300,0,0,'',0,0,0,0,?,'{}',?)").run('私密退款原因',now)
    db.prepare("INSERT INTO ops.market_redemptions(id,code,orderId,buyer,state,discount,usedAt,created) VALUES(1,'P0CODE','order-earned',?,'used',0,?,?)").run(creator.id,now,now)
    db.prepare("INSERT INTO ops.market_ledger(eventKey,kind,actor,owner,orderId,refId,amount,cut,note,created) VALUES('ledger-p0','sale',?,?,'order-earned','',300,100,?,?)").run(creator.id,creator.id,'私密账本备注',now)
    db.prepare("INSERT INTO ops.market_idempotency VALUES('order',?,'token-p0','{}',?)").run(creator.id,now)
  })
  const exported=await creator('/api/account',{action:'export',password})
  assert.equal(exported.projectBoards[0].title,'P0 私有项目板')
  assert.equal(JSON.stringify(exported).includes('private-token'),false)
  const initial=(await creator('/api/account')).closure
  assert.equal(initial.canClose,true,JSON.stringify(initial.blockers))
  const closeCode=await creator('/api/account',{action:'closeCode',password})
  const scheduled=await creator('/api/account',{action:'close',password,code:closeCode.demoCode,confirm:creator.auth.name,understood:true})
  assert.equal(scheduled.signedOut,true)
  assert.equal(scheduled.pending.graceHours,24)
  assert.ok(Math.abs(scheduled.pending.dueAt-now-24*3600000)<30000)
  await guest('/api/community?item='+work,undefined,404)
  await creator('/api/login',{...creator.auth,password},401)
  const waiting=ops(db=>db.prepare('SELECT * FROM ops.deletion_requests WHERE owner=?').get(creator.id))
  assert.ok(waiting&&waiting.login===creator.auth.name)
  assert.notEqual(Buffer.from(waiting.token_hash).toString('utf8'),scheduled.pending.cancelToken)
  assert.equal(Buffer.from(waiting.token_hash).length,32)
  assert.equal(ops(db=>db.prepare('SELECT disabled FROM ops.people WHERE id=?').get(creator.id).disabled),1)
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.member_recovery WHERE owner=?').get(creator.id).n),0)
  assert.equal(main(db=>db.prepare('SELECT count(*) n FROM sessions WHERE account=?').get(creator.id).n),0)
  assert.equal((await admin('/api/admin/feedback?scope=all')).total,0)
  const cancelledCode=await guest('/api/reset',{action:'cancelCloseCode',name:creator.auth.name,address})
  assert.match(cancelledCode.demoCode,/^\d{6}$/)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.audit WHERE actorId=? AND action='请求发送撤销注销验证码'").get(creator.id).n),1)
  await guest('/api/reset',{action:'cancelCloseCode',name:creator.auth.name,address},429)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.audit WHERE actorId=? AND action='请求发送撤销注销验证码'").get(creator.id).n),1)
  const unknownCancel=await guest('/api/reset',{action:'cancelCloseCode',name:creator.auth.name,address:'missing-cancel@example.invalid'})
  assert.equal(unknownCancel.ok,true)
  assert.equal(unknownCancel.demoCode,undefined)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.audit WHERE actorId=? AND action='请求发送撤销注销验证码'").get(creator.id).n),1)
  await guest('/api/reset',{action:'cancelClose',name:creator.auth.name,address,code:cancelledCode.demoCode})
  await creator('/api/login',creator.auth)
  assert.equal((await guest('/api/community?item='+work)).title,item.title)
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.deletion_requests WHERE owner=?').get(creator.id).n),0)
  const again=await creator('/api/account',{action:'closeCode',password})
  const second=await creator('/api/account',{action:'close',password,code:again.demoCode,confirm:creator.auth.name,understood:true})
  assert.ok(second.pending.cancelToken.length>=40)
  await guest('/api/reset',{action:'cancelClose',token:'invalid-'+'x'.repeat(48)},400)
  ops(db=>db.prepare(`INSERT INTO ops.orders
    (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,ends,returned,refused,state,edition,note)
    VALUES('order-grace',?,?,'sku-grace','冷静期新订单','component',300,100,0,?,NULL,NULL,NULL,'','pending',1,'')`)
    .run(creator.id,other.id,Date.now()))
  ops(db=>db.prepare('UPDATE ops.deletion_requests SET due=0 WHERE owner=?').run(creator.id))
  await guest('/api/policy')
  const deferred=ops(db=>db.prepare('SELECT due FROM ops.deletion_requests WHERE owner=?').get(creator.id))
  assert.ok(deferred&&deferred.due>Date.now()+20*3600000)
  assert.ok(ops(db=>db.prepare("SELECT count(*) n FROM ops.audit WHERE action='暂缓永久注销' AND target=?").get(creator.id)).n>=1)
  ops(db=>db.prepare("UPDATE ops.orders SET state='cancelled' WHERE id='order-grace'").run())
  ops(db=>db.prepare('UPDATE ops.deletion_requests SET due=0 WHERE owner=?').run(creator.id))
  await guest('/api/policy')
  assert.equal(main(db=>db.prepare('SELECT count(*) n FROM accounts WHERE id=?').get(creator.id).n),0)
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.people WHERE id=?').get(creator.id).n),0)
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.works WHERE owner=?').get(creator.id).n),0)
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.editions WHERE id=?').get(work).n),0)
  const tables=[['emails','owner'],['profiles','owner'],['albums','owner'],['album_meta','owner'],['profile_growth','owner'],['follows','follower'],['follows','target'],['work_likes','owner'],['work_comments','owner'],['social_rate','owner'],['social_notices','actor'],['project_boards','owner'],['project_board_sections','board'],['project_board_items','board'],['public_collections','owner'],['challenge_entries','owner'],['challenges','owner'],['feedback','owner'],['deletion_requests','owner']]
  for(const [table,column] of tables){
    const value=column==='board'?board:column==='follower'||column==='target'?creator.id:creator.id
    assert.equal(ops(db=>db.prepare(`SELECT count(*) n FROM ops.${table} WHERE ${column}=?`).get(value).n),0,table+'.'+column)
  }
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.comment_reports WHERE reporter=?').get(creator.id).n),0)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.collection_items WHERE work=?").get(work).n),0)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.collection_items WHERE collection='collection-p0'").get().n),0)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.public_collections WHERE id='collection-other'").get().n),1)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.challenges WHERE id='challenge-other'").get().n),1)
  assert.equal(ops(db=>db.prepare("SELECT count(*) n FROM ops.challenge_entries WHERE id='entry-p0'").get().n),0)
  const sold=ops(db=>db.prepare("SELECT * FROM ops.orders WHERE id='order-earned'").get())
  assert.match(sold.seller,/^closed-[a-f0-9]{24}$/)
  assert.equal(sold.buyer,other.id)
  assert.equal(sold.cut,100);assert.equal(sold.price,300);assert.equal(sold.state,'paid')
  assert.equal(sold.note,'');assert.equal(sold.refused,'')
  const bought=ops(db=>db.prepare("SELECT * FROM ops.orders WHERE id='order-bought'").get())
  assert.match(bought.buyer,/^closed-[a-f0-9]{24}$/)
  assert.equal(bought.seller,other.id)
  const settlement=ops(db=>db.prepare("SELECT * FROM ops.settlements WHERE id='settlement-p0'").get())
  assert.match(settlement.seller,/^closed-[a-f0-9]{24}$/)
  assert.equal(settlement.amount,100);assert.equal(settlement.state,'done');assert.equal(settlement.note,'')
  assert.equal(ops(db=>db.prepare("SELECT reason FROM ops.market_orders_extra WHERE orderId='order-earned'").get().reason),'')
  assert.match(ops(db=>db.prepare("SELECT buyer FROM ops.market_redemptions WHERE code='P0CODE'").get().buyer),/^closed-[a-f0-9]{24}$/)
  const ledger=ops(db=>db.prepare("SELECT * FROM ops.market_ledger WHERE eventKey='ledger-p0'").get())
  assert.match(ledger.actor,/^closed-[a-f0-9]{24}$/);assert.match(ledger.owner,/^closed-[a-f0-9]{24}$/);assert.equal(ledger.note,'')
  assert.equal(ops(db=>db.prepare('SELECT count(*) n FROM ops.market_idempotency WHERE owner=?').get(creator.id).n),0)
  const audit=ops(db=>db.prepare('SELECT actorId,actor,target FROM ops.audit').all())
  assert.ok(audit.some(row=>row.actorId==='closed'))
  assert.equal(JSON.stringify(audit).includes(creator.auth.name),false)
  assert.equal(JSON.stringify(audit).includes(address),false)
})

test('P0 版权投诉、反通知、个人数据请求有编号、时间线、权限隔离和审计',async t=>{
  const {guest,signup,admin,publish,ops}=await fixture(t)
  const viewer=await signup('权利请求者'),author=await signup('原创作者')
  const work=await publish(author)
  const claim={action:'submit',kind:'copyright',work,subject:'权属核查',evidence:'javascript:alert(1)',detail:'请核查授权链条与来源。',confirm:true}
  await viewer('/api/rights',claim,400)
  await viewer('/api/rights',{...claim,evidence:'https://example.org/evidence'})
  const initial=(await viewer('/api/rights')).items[0]
  assert.match(initial.number,/^[A-F0-9]{8}$/)
  assert.equal(initial.status,'open')
  assert.deepEqual(initial.timeline.map(event=>event.state),['received'])
  assert.equal(initial.timeline[0].actor,'member')
  await viewer('/api/rights',{...claim,evidence:'https://example.org/evidence'},409)
  const staffCases=await admin('/api/admin/cases')
  const staffClaim=staffCases.items.find(row=>row.id===initial.id)
  assert.ok(staffClaim.resource?.edition)
  assert.equal(JSON.stringify(staffCases).includes(viewer.id),false)
  await admin('/api/admin/cases',{id:initial.id,action:'hide',reason:'权属尚待核实',edition:0},409)
  await admin('/api/admin/cases',{id:initial.id,action:'hide',reason:'权属尚待核实',edition:staffClaim.resource.edition})
  const hidden=(await viewer('/api/rights')).items.find(row=>row.id===initial.id)
  assert.equal(hidden.status,'hidden')
  assert.deepEqual(hidden.timeline.map(event=>event.state),['received','hidden'])
  assert.equal(hidden.timeline[1].actor,'staff')
  await admin('/api/admin/cases',{id:initial.id,action:'hide',reason:'重复',edition:staffClaim.resource.edition},409)
  await guest('/api/community?item='+work,undefined,404)
  const appeal={action:'submit',kind:'appeal',work,subject:'恢复上架申诉',evidence:'https://example.org/license',detail:'该版本由本人创作，请核对提交历史和许可。',confirm:true}
  await author('/api/rights',appeal)
  const appealRow=(await author('/api/rights')).items.find(row=>row.subject===appeal.subject)
  await admin('/api/admin/cases',{id:appealRow.id,action:'restore',reason:'授权记录完整',edition:staffClaim.resource.edition})
  const restored=(await author('/api/rights')).items.find(row=>row.id===appealRow.id)
  assert.equal(restored.status,'restored')
  assert.deepEqual(restored.timeline.map(event=>event.state),['received','restored'])
  assert.equal((await guest('/api/community?item='+work)).title,item.title)
  const privacy={action:'submit',kind:'privacy',work:'',subject:'个人数据导出',evidence:'',detail:'请协助核对我的个人数据。',confirm:true}
  const first=await viewer('/api/rights',privacy)
  const withdrawnId=first.items.find(row=>row.subject===privacy.subject).id
  const withdrawn=await viewer('/api/rights',{action:'withdraw',id:withdrawnId})
  assert.deepEqual(withdrawn.items.find(row=>row.id===withdrawnId).timeline.map(event=>event.state),['received','withdrawn'])
  await viewer('/api/rights',{action:'withdraw',id:withdrawnId},409)
  const second=await viewer('/api/rights',privacy)
  const answeredId=second.items.find(row=>row.subject===privacy.subject).id
  await admin('/api/admin/cases',{id:answeredId,action:'answer',reason:'请查收账号导出。'})
  const answered=(await viewer('/api/rights')).items.find(row=>row.id===answeredId)
  assert.equal(answered.status,'answered')
  assert.deepEqual(answered.timeline.map(event=>event.state),['received','answered'])
  const own=await admin('/api/rights',privacy)
  const ownId=own.items.find(row=>row.subject===privacy.subject).id
  const selfRow=(await admin('/api/admin/cases')).items.find(row=>row.id===ownId)
  assert.equal(selfRow.self,true)
  await admin('/api/admin/cases',{id:ownId,action:'answer',reason:'不应自审'},403)
  const exported=await viewer('/api/account',{action:'export',password:viewer.auth.password})
  assert.ok(exported.tickets.some(ticket=>ticket.id===answeredId&&ticket.timeline.some(event=>event.state==='answered')))
  assert.ok(ops(db=>db.prepare("SELECT count(*) n FROM ops.audit WHERE action='处理申诉与版权请求'").get().n)>=3)
})

test('P0 一般反馈返回可搜索编号，状态与管理员处理写入审计',async t=>{
  const {signup,admin,guest}=await fixture(t)
  const creator=await signup('反馈测试者')
  await guest('/api/feedback',undefined,401)
  const created=await creator('/api/feedback',{action:'create',kind:'other',title:'编号与状态验证',message:'请确认编号、状态和处理记录。'})
  assert.match(created.number,/^[A-F0-9]{8}$/)
  assert.equal(created.number,created.id.slice(-8).toUpperCase())
  const mine=await creator('/api/feedback')
  assert.equal(mine.items[0].number,created.number)
  assert.equal(mine.items[0].status,'open')
  assert.equal(mine.selected.number,created.number)
  const search=await admin('/api/admin/feedback?q='+created.number.toLowerCase())
  assert.equal(search.total,1)
  const revision=search.selected.revision
  await admin('/api/admin/feedback',{action:'reply',id:created.id,revision,message:'已收到，将按排期核查。'})
  const replied=(await creator('/api/feedback?item='+created.id)).selected
  assert.equal(replied.status,'replied')
  assert.equal(replied.messages.at(-1).message,'已收到，将按排期核查。')
  const audit=await admin('/api/admin/audit')
  assert.ok(audit.items.some(row=>row.action==='收到运营回复'&&row.target===created.id))
})

test('P0 细粒度客服接手反馈后仍显示处理人，不会因旧角色字段被误判为空',async t=>{
  const {signup,admin,ops}=await fixture(t)
  const member=await signup('反馈提交者'),support=await signup('细粒度客服')
  ops(db=>{
    db.prepare("INSERT INTO ops.staff_access(account,roles,revision,assigned_by,assigned_at) VALUES(?,?,?,?,?)")
      .run(support.id,JSON.stringify(['support']),1,admin.id,Date.now())
  })
  const created=await member('/api/feedback',{action:'create',kind:'idea',title:'细粒度角色待办',message:'请客服确认这一进程。',resource:''})
  const before=await support('/api/admin/feedback')
  assert.equal(before.selected.handler,null)
  await support('/api/admin/feedback',{action:'claim',id:created.id,revision:before.selected.revision})
  const after=await support('/api/admin/feedback?item='+created.id)
  assert.equal(after.selected.handler,support.auth.name)
  assert.equal(after.selected.mine,true)
  assert.equal(after.selected.status,'active')
})

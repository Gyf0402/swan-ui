import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { pairedBackup } from '../src/paired-backup.mjs'
import { generateBackupKey } from '../src/backup-signing.mjs'
import { join } from 'node:path'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createCanvas } from '@napi-rs/canvas'
import { createSwanServer } from '../server.mjs'
import { openOperations } from '../src/operations.mjs'
import { canonical } from '../src/curation.mjs'
import { termsVersion } from '../src/community-store.mjs'
const testItem={title:'星海面板',credit:'Studio Blue',description:'颜色和层次',code:'<strong>Layer</strong>',category:'cards',origin:'original',format:'html',license:'MIT',rights:true}
const cover=()=>createCanvas(160,100).toDataURL('image/png')
async function fixture(t, demo=true) {
  const folder=await mkdtemp(join(tmpdir(),'swan-platform-'))
  let dbFile=join(folder,'person.db'),opsFile=join(folder,'ops.db')
  let server,base
  const stop=async()=>{
    if(server?.listening){
      const done=once(server,'close');server.close();server.closeAllConnections();await done
    }
  }
  async function restart(restored){
    await stop()
    if(restored){dbFile=join(restored,'swan.db');opsFile=join(restored,'ops.db')}
    server=createSwanServer({database:dbFile,opsFile,site:join(folder,'blank-site'),dist:folder,
      libraryFile:':memory:',motionFile:':memory:',publicOrigin:'',cookieName:demo?'swan_demo':'test_session',demo})
    server.listen(0,'127.0.0.1');await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port
  }
  t.after(async()=>{await stop();await rm(folder,{recursive:true,force:true,maxRetries:3})})
  await restart()
  function client(){
    let cookie=''
    const call=async(path,body,status=200,headers={})=>{
      const method=body===undefined?'GET':path.startsWith('/api/admin/')||path==='/api/state'||path==='/api/desk'?'PATCH':'POST'
      const response=await fetch(base+path,{method,headers:{'content-type':'application/json',origin:base,cookie,'x-swan-account':call.id||'',...headers},body:JSON.stringify(body)})
      if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
      const json=response.headers.get('content-type')?.includes('json')
      const result=json?await response.json():Buffer.from(await response.arrayBuffer())
      assert.equal(response.status,status,method+' '+path+' '+(result.error||''))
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
  const admin=await signup('社区运营组')
  const tools=new DatabaseSync(dbFile)
  try{openOperations({db:tools,file:opsFile}).bootstrap(admin.id)}finally{tools.close()}
  await admin('/api/login',admin.auth)
  const creator=await signup('账号勿公开')
  async function publish(work={},actor=creator,extra={}){
    const post=await actor('/api/studio',{action:'submit',work:{...testItem,...work},...extra})
    await admin('/api/admin/review',{action:'approve',...post})
    return post.id
  }
  async function certify(){
    await creator('/api/network',{action:'profile',nickname:'Studio Blue',bio:'Private labels never shown',theme:'iris'})
    await creator('/api/network',{action:'apply',proof:'https://example.org/portfolio',note:'证明'})
    const [{profile,updated}]=(await admin('/api/admin/badges')).items
    await admin('/api/admin/badges',{action:'approve',handle:profile.handle,updated})
    return profile.handle
  }
  return {guest:client(),creator,admin,signup,client,publish,restart,certify,folder,dbFile,opsFile,stop}
}

test('登录弹窗复用的公开设置仅在演示部署中显示体验入口',async t=>{
  for (const demo of [false, true]) {
    const {guest}=await fixture(t,demo)
    const settings=await guest('/api/publication')
    assert.equal(settings.demo,demo)
    assert.equal(settings.demo,(await guest('/api/policy')).demo)
  }
})

test('真实服务隔离演示支付和测试码。邮件授权码加密保存，不返回到站长界面',async t=>{
  assert.throws(()=>createSwanServer({demo:true,database:':memory:',publicOrigin:'https://swan.example.org',cookieName:'swan_demo'}))
  const {guest,admin,creator,restart}=await fixture(t,false)
  assert.equal((await guest('/api/policy')).demo,false)
  await guest('/api/reset',{action:'request',address:'trial@example.org'},503)
  await creator('/api/market',undefined,403)
  await creator('/api/admin/delivery',undefined,403)
  await admin('/api/admin/business',{action:'approve',id:'x'},403)
  const password=randomUUID()
  const smtp={action:'smtp',currentPassword:admin.auth.password,enabled:false,port:465,host:'smtp.example.org',login:'trial',from:'trial@example.org',password}
  await admin('/api/admin/delivery',{...smtp,currentPassword:'bad'},403)
  const result=await admin('/api/admin/delivery',smtp)
  assert.equal(result.mail.configured,true)
  assert.ok(!JSON.stringify(result).includes(password))
  await restart()
  const next=await admin('/api/admin/delivery')
  assert.equal(next.mail.host,smtp.host)
  assert.equal(next.mail.configured,true)
  await admin('/api/admin/delivery',{...smtp,password:'',enabled:true,host:'mail.example.org'},400)
  await admin('/api/admin/delivery',{...smtp,password:'',enabled:true})
  assert.equal((await guest('/api/policy')).email,true)
})

test('邮箱验证、验证码限次、密码重置与撤销全部会话、注销和数据导出',async t=>{
  const {creator,admin,guest,client,publish}=await fixture(t)
  const other=client()
  await other('/api/login',creator.auth)
  const path='/api/account',password=creator.auth.password,address='river@example.org'
  const id=await publish()
  const {demoCode}=await creator(path,{action:'bindCode',address,password})
  assert.match(demoCode,/^\d{6}$/)
  await creator(path,{action:'bindCode',address,password},429)
  await creator(path,{action:'bind',address,password,code:'no'},400)
  assert.equal((await creator(path,{action:'bind',address,password,code:demoCode})).address,address)
  await creator(path,{action:'bind',address,password,code:demoCode},400)
  const info=await creator(path,{action:'export',password})
  assert.equal(info.works[0].id,id)
  assert.ok(!JSON.stringify(info).includes(password))
  assert.equal((await creator(path)).consent.version,termsVersion)
  await other(path,{action:'close',password,confirm:creator.auth.name,understood:true},400)
  const code=(await guest('/api/reset',{address,action:'request'})).demoCode
  const replacement=randomUUID()
  await guest('/api/reset',{action:'reset',address,code,password:replacement})
  await guest('/api/reset',{action:'reset',address,code,password:replacement},400)
  await creator(path,undefined,401)
  await other(path,undefined,401)
  await creator('/api/login',creator.auth,401)
  await creator('/api/login',{...creator.auth,password:replacement})
  const newer=randomUUID()
  await creator(path,{action:'password',password:replacement,next:newer})
  await creator(path,undefined,401)
  await creator('/api/login',{...creator.auth,password:newer})
  const close=await creator(path,{action:'closeCode',password:newer})
  await creator(path,{action:'close',password:newer,code:close.demoCode,confirm:creator.auth.name,understood:true})
  await guest('/api/community?item='+id,undefined,404)
  await creator('/api/login',{...creator.auth,password:newer},401)
  await admin(path,{action:'close',password:admin.auth.password,confirm:admin.auth.name,understood:true},409)
})

test('作品集只收自己的上线项目，关注与消息隔离，作者可见收藏汇总和认证',async t=>{
  const {creator,admin,guest,signup,publish,certify,restart}=await fixture(t)
  const profile=await certify()
  const fan=await signup('订阅者')
  const link='/api/creator?id='+profile
  const info=await guest(link)
  assert.equal(info.certified,true)
  assert.ok(!JSON.stringify(info).includes(creator.auth.name))
  await creator('/api/network',{action:'follow',handle:profile,follow:true},400)
  await fan('/api/network',{action:'follow',handle:profile,follow:true})
  await fan('/api/network',{action:'follow',handle:profile,follow:true})
  assert.equal((await fan(link)).followers,1)
  const id=await publish()
  const {items}=await fan('/api/inbox')
  assert.equal(items[0].target,'/community?item='+id)
  assert.equal((await admin('/api/inbox')).unread,0)
  await admin('/api/inbox',{action:'read',id:items[0].id})
  assert.equal((await fan('/api/inbox')).unread,1)
  assert.equal((await fan('/api/inbox',{action:'readAll'})).unread,0)
  const newAlbum={action:'album',title:'作品系列',items:[id]}
  await fan('/api/network',newAlbum,400)
  await creator('/api/network',newAlbum)
  assert.equal((await guest(link)).albums[0].items[0],id)
  await creator('/api/state',{save:id})
  await fan('/api/desk',{action:'save',id})
  const insights=await creator('/api/insights')
  assert.equal(insights.total,1)
  assert.equal(insights.series[29],1)
  assert.ok(!JSON.stringify(insights).includes(fan.id))
  await creator('/api/network',{action:'profile',theme:'night',nickname:'Snow',avatar:cover()})
  await restart()
  const page=await guest(link)
  assert.equal(page.nickname,'Snow')
  const avatar=await guest(page.avatar)
  assert.equal(avatar.toString('ascii',8,12),'WEBP')
  await admin('/api/admin/resources',{ids:[id],published:false})
  assert.equal((await guest(link)).albums.length,0)
  assert.equal((await creator('/api/insights')).total,0)
  await admin('/api/admin/users',{id:creator.id,disabled:true})
  await guest(link,undefined,404)
  await guest(page.avatar,undefined,404)
})

test('版权举证、驳回、自有作品申诉与恢复上架的权限和隐私',async t=>{
  const {creator,admin,guest,publish,signup}=await fixture(t)
  const id=await publish(),viewer=await signup('举证者')
  const claim={action:'submit',kind:'copyright',work:id,subject:'授权核查',evidence:'https://example.org/case',detail:'请检查署名',confirm:true}
  await guest('/api/rights',claim,401)
  const first=(await viewer('/api/rights',claim)).items[0]
  await viewer('/api/rights',claim,409)
  await viewer('/api/admin/cases',undefined,403)
  const cases=(await admin('/api/admin/cases')).items
  const hide={id:first.id,action:'hide',reason:'已核实',edition:cases[0].resource.edition}
  await admin('/api/admin/cases',{...hide,edition:0},409)
  await admin('/api/admin/cases',hide)
  await guest('/api/community?item='+id,undefined,404)
  assert.equal((await creator('/api/rights')).items.length,0)
  const appeal={...claim,kind:'appeal',subject:'已获得授权'}
  await viewer('/api/rights',appeal,400)
  const counter=(await creator('/api/rights',appeal)).items[0]
  await admin('/api/admin/cases',{...hide,action:'restore',id:counter.id})
  assert.equal((await guest('/api/community?item='+id)).title,testItem.title)
  assert.equal((await creator('/api/rights')).items[0].outcome,'restore')
})

test('来源目录、链接去重、排除草稿、审核流程及下架自动移出编辑精选',async t=>{
  const {guest,creator,admin}=await fixture(t)
  const desk='/api/admin/curate'
  await creator(desk,undefined,403)
  const inbox=await admin(desk)
  assert.ok(inbox.total>=380)
  assert.equal(inbox.channels.length,3)
  assert.ok((await guest('/api/discover')).items.length>=5)
  await admin(desk,{action:'channel',name:'Mica',url:'https://mica.example.org'})
  const {id}=(await admin(desk)).channels.find(r=>r.name==='Mica')
  await admin(desk,{action:'sync',id},400)
  const source='https://mica.example.org/item/?b=1&utm_campaign=spring&a=2#x'
  const duplicate='https://mica.example.org/item?a=2&b=1'
  assert.equal(canonical(source),duplicate)
  await admin(desk,{action:'candidate',id,title:'Stone',source})
  await admin(desk,{action:'candidate',id,title:'Stone 2',source:duplicate},409)
  const record=(await admin(desk+'?channel='+id)).items[0]
  await admin(desk,{action:'omit',id:record.id})
  assert.equal((await admin(desk+'?channel='+id)).items.length,0)
  await admin(desk,{action:'reopen',id:record.id})
  const submitted=await admin(desk,{action:'submit',id:record.id,cover:cover(),author:'Mica',rights:true,description:'演示收录'})
  await guest('/api/community?item='+submitted.work,undefined,404)
  await creator('/api/studio',{action:'submit',work:{...testItem,origin:'find',source:duplicate,author:'Mica'},cover:cover()},409)
  const queue=await admin('/api/admin/review')
  const work=queue.items.find(x=>x.id===submitted.work)
  await admin('/api/admin/review',{action:'approve',id:work.id,version:work.version})
  await admin(desk,{action:'pick',id:work.id,note:'本周推荐'})
  assert.equal((await guest('/api/discover')).items[0].id,work.id)
  await admin('/api/admin/resources',{ids:[work.id],published:false})
  assert.ok(!(await guest('/api/discover')).items.some(x=>x.id===work.id))
})

test('普通用户推荐与选题库同步，已上线版本在更新审核期间保留原链接',async t=>{
  const {admin,creator,restart}=await fixture(t)
  const desk='/api/admin/curate'
  const sources=(await admin(desk)).items.slice(0,3)
  const [a,b,c]=sources
  const inbox=async()=>new Map((await admin(desk+'?state=submitted')).items.map(s=>[s.id,s.work]))
  const recommend=(row,existing={})=>creator('/api/studio',{action:'submit',...existing,
    work:{...testItem,origin:'find',author:'设计组',source:row.source+'?utm_source=example#start'},cover:cover()})
  let article=await recommend(a)
  assert.equal((await inbox()).get(a.id),article.id)
  article=await creator('/api/studio',{action:'withdraw',...article})
  assert.equal((await inbox()).size,0)
  article=await recommend(a,article)
  const decide=async action=>{
    await admin('/api/admin/review',{action,id:article.id,version:article.version,reason:'核对来源'})
    article.version++
  }
  await decide('approve')
  article=await recommend(b,article)
  assert.equal((await inbox()).size,2)
  await restart()
  await decide('reject')
  assert.deepEqual([...(await inbox()).keys()],[a.id])
  article=await recommend(b,article)
  await decide('approve')
  assert.deepEqual([...(await inbox()).keys()],[b.id])
  await creator('/api/studio',{action:'unpublish',...article})
  assert.equal((await inbox()).size,0)
  await admin(desk,{action:'omit',id:c.id})
  await recommend(c)
  assert.equal((await inbox()).size,0)
  await admin(desk,{action:'reopen',id:c.id},409)
})

test('模拟商品的封面公开，源码、定价、退款、续期、收益和结算由服务器判定',async t=>{
  const {creator,admin,guest,signup,publish,certify,restart}=await fixture(t)
  const product={...testItem,format:'code',code:'export const preview = true',price:1990,ai:true,included:true}
  await creator('/api/studio',{action:'submit',work:product,cover:cover()},403)
  await certify()
  const id=await publish(product,creator,{cover:cover()})
  const buyer=await signup('购买者')
  const page='/api/community?item='+id,path='/api/market',desk='/api/admin/business'
  const preview=page+'&preview=1'
  assert.equal((await guest(page)).code,undefined)
  assert.equal((await creator(page)).code,product.code)
  await guest(preview,undefined,404)
  await buyer(preview,undefined,404)
  await guest('/api/showcase/'+id+'/preview',undefined,404)
  await guest('/api/ai/item?id='+id,undefined,404)
  await buyer(desk,undefined,403)
  const buy={action:'order',sku:id,expected:1990}
  await creator(path,buy,409)
  await buyer(path,{...buy,expected:1},409)
  const draft=await buyer(path,buy)
  assert.equal((await buyer(path,buy)).id,draft.id)
  const pay={action:'pay',id:draft.id,confirmDemo:true}
  await admin(path,pay,404)
  await buyer(path,{...pay,confirmDemo:false},400)
  await buyer(path,pay)
  await buyer(path,pay)
  assert.equal((await buyer(page)).code,product.code)
  assert.equal((await admin(page)).code,undefined)
  assert.match((await buyer(preview)).prefix,/Content-Security-Policy/)
  await admin(preview,undefined,404)
  const balance=(await creator(path)).balance
  assert.equal(balance.sold,1)
  assert.equal(balance.available,1592)
  await restart()
  assert.equal((await buyer(page)).code,product.code)
  await buyer(path,{action:'refund',id:draft.id,note:'试用'})
  assert.equal((await creator(path)).balance.available,0)
  await admin(desk,{type:'refund',id:draft.id,action:'approve'})
  await admin(desk,{type:'refund',id:draft.id,action:'approve'},409)
  assert.equal((await buyer(page)).code,undefined)
  await buyer(preview,undefined,404)
  assert.equal((await creator(path)).balance.earned,0)
  const plan=await buyer(path,{action:'order',sku:'monthly',expected:2900})
  await buyer(path,{...pay,id:plan.id})
  assert.equal((await buyer(page)).code,product.code)
  assert.match((await buyer(preview)).prefix,/Content-Security-Policy/)
  await buyer(path,{action:'order',sku:'yearly',expected:24900},409)
  await buyer(path,{action:'refund',id:plan.id,note:'会员试用'})
  await admin(desk,{type:'refund',id:plan.id,action:'approve'})
  assert.equal((await buyer(page)).code,undefined)
  await buyer(preview,undefined,404)
  const again=await buyer(path,buy)
  await buyer(path,{...pay,id:again.id})
  const payout=(await creator(path,{action:'withdraw',amount:1592})).payouts[0]
  await creator(path,{action:'withdraw',amount:1592},409)
  await admin(desk,{type:'payout',action:'approve',id:payout.id})
  assert.equal((await creator(path)).balance.settled,1592)
  assert.equal((await creator(path)).balance.available,0)
  await buyer(path,{action:'refund',id:again.id,note:'已结算后退款'})
  await admin(desk,{type:'refund',id:again.id,action:'approve'})
  assert.equal((await creator(path)).balance.available,-1592)
  await creator(path,{action:'withdraw',amount:1592},409)
  await admin(desk,{action:'settings',monthly:3200,yearly:26900,share:85,min:100,max:19900})
  assert.equal((await buyer(path)).settings.share,85)
})

test('注册需确认当前政策版本，旧版本不可代替，账号信号不带作品或邮箱',async t=>{
  const {guest}=await fixture(t,false)
  await guest('/api/login',{preview:'creator'},400)
  await guest('/api/login',{preview:'operator'},400)
  const auth={name:'新用户',password:randomUUID()}
  await guest('/api/register',auth,400)
  await guest('/api/register',{...auth,consent:'expired'},400)
  await guest('/api/register',{...auth,consent:(await guest('/api/policy')).version})
  const record=await guest('/api/account')
  assert.equal(record.consent.version,termsVersion)
  assert.ok(record.consent.agreed>0)
  const summary=await guest('/api/desk?summary=1')
  assert.deepEqual(Object.keys(summary).sort(),['id','revision','unread'])
  assert.equal(summary.id,guest.id)
})

test('付费作品修改不会意外变成免费，确认后仍需重审，公开版本保持隔离',async t=>{
  const {creator,admin,guest,publish,certify}=await fixture(t)
  await certify()
  const product={...testItem,format:'code',code:'const isReleased = true',price:1200,license:'reference'}
  const id=await publish(product,creator,{cover:cover()})
  const url='/api/community?item='+id
  const prior=await creator('/api/studio?item='+id)
  const free={action:'submit',id,version:prior.version,work:{...product,price:0,license:'MIT'}}
  await creator('/api/studio',free,400)
  await creator('/api/studio',{...free,action:'save'},400)
  assert.equal((await guest(url)).code,undefined)
  const update=await creator('/api/studio',{...free,confirmFree:true})
  assert.equal((await guest(url)).code,undefined)
  await admin('/api/admin/review',{...update,action:'approve'})
  assert.equal((await guest(url)).code,product.code)
})

test('反馈按账号隔离，支持接手、用户跟进、重新打开、通知、导出和注销清除',async t=>{
  const {creator,guest,admin,signup}=await fixture(t)
  const another=await signup('其他用户')
  const path='/api/feedback',staff='/api/admin/feedback'
  const form={action:'create',kind:'preview',title:'窄屏组件预览',resource:'card',message:'切换到小屏时预览很小。'}
  await guest(path,undefined,401)
  await creator(staff,undefined,403)
  await creator(path,form,409,{'x-swan-account':'expired'})
  await creator(path,{...form,resource:'private-not-found'},409)
  const {id}=await creator(path,form)
  await creator(path,form,409)
  await another(path+'?item='+id,undefined,404)
  await another(path,{id,action:'close',revision:1},404)
  assert.equal((await another(path)).total,0)
  const initial=await admin(staff+'?q='+encodeURIComponent('窄屏'))
  assert.equal(initial.total,1)
  assert.equal(initial.selected.resource.id,'card')
  assert.equal(JSON.stringify(initial).includes(creator.auth.name),false)
  const act=(action,revision,message)=>({action,id,revision,message})
  await admin(staff,act('claim',1))
  await admin(staff,act('reply',1,'过期的操作'),409)
  assert.equal((await admin(staff+'?scope=mine')).total,1)
  await admin(staff,act('reply',2,'请补充手机宽度'))
  assert.equal((await admin(staff)).total,0)
  const own=await creator(path)
  assert.equal(own.selected.messages.length,2)
  assert.equal(own.selected.status,'replied')
  assert.equal(Object.hasOwn(own.selected,'handler'),false)
  assert.equal(JSON.stringify(own).includes(admin.auth.name),false)
  assert.equal((await creator('/api/inbox')).items[0].target,'#feedback='+id)
  await creator(path,act('follow',3,'宽度为 375 像素'))
  assert.equal((await admin(staff)).selected.status,'active')
  await admin(staff,act('resolve',4,'已适配'))
  await admin(staff,act('reply',5,'再次提交'),409)
  await creator(path,act('follow',5,'还有一处'))
  await creator(path,act('close',6))
  const password=creator.auth.password
  const dump=await creator('/api/account',{action:'export',password})
  assert.equal(dump.feedback[0].notes.length,5)
  await creator('/api/account',{action:'close',password,understood:true,confirm:creator.auth.name})
  assert.equal((await admin(staff+'?scope=all')).total,0)
  assert.equal(JSON.stringify(await admin('/api/admin/audit')).includes('请补充手机宽度'),false)
})

test('反馈多人协作避免抢单与自审，待办统计与认领状态同步',async t=>{
  const {creator,admin,signup}=await fixture(t)
  const editor=await signup('复核运营')
  await admin('/api/admin/users',{id:editor.id,role:'editor'})
  await editor('/api/login',editor.auth)
  const today='/api/admin/today',staff='/api/admin/feedback'
  await creator(today,undefined,403)
  await editor('/api/admin/readiness',undefined,403)
  await admin(today,{},405)
  const old=await editor(today)
  assert.ok(!old.queue.some(q=>q.key==='payouts'))
  const {id}=await creator('/api/feedback',{action:'create',kind:'other',title:'兼容问题',message:'我的浏览器'})
  const a=(action,revision)=>({id,action,revision,message:'补充说明'})
  await editor(staff,a('claim',1))
  assert.equal((await editor(today)).metrics.mine,1)
  await admin(staff,a('reply',2),409)
  await admin(staff,a('release',2))
  await editor(staff,a('reply',2),409)
  await admin(staff,a('reply',3))
  assert.equal((await editor(today)).total,old.total)
  const own=await editor('/api/feedback',{action:'create',kind:'idea',title:'创意',message:'更多来源'})
  await editor(staff,{...own,action:'claim',revision:1},403)
  await admin(staff,{...own,action:'resolve',revision:1,message:'收到'})
  assert.equal((await admin(staff+'?scope=closed')).total,1)
})

test('采纳推荐只进候选池，去掉跟踪参数并与已有来源去重，不自动发布或访问任意域名',async t=>{
  const {creator,admin}=await fixture(t)
  const path='/api/feedback',staff='/api/admin/feedback',pool='/api/admin/curate'
  const form={action:'create',kind:'recommend',title:'极简资源',message:'值得参考的导航',url:'https://www.studio.example/nav/?utm_medium=test#more'}
  for(const url of ['file:///example','https://127.0.0.1/x','https://foo.example/page?token=t','http://example.com']){
    await creator(path,{...form,url},400)
  }
  const {id}=await creator(path,form)
  const accept={id,action:'accept',revision:1,message:'已采纳为选题，后续审核。'}
  await admin(staff,accept,409)
  await admin(pool,{action:'channel',name:'Design Studio',url:'https://studio.example/'})
  const before=await admin(pool)
  await admin(staff,accept)
  assert.equal((await admin(pool)).total,before.total+1)
  const [entry]=(await admin(pool+'?q=studio.example')).items
  assert.equal(entry.source,'https://www.studio.example/nav')
  assert.equal(entry.state,'new')
  assert.equal(entry.note,'')
  const record=(await creator(path)).selected
  assert.ok(record.accepted&&record.status==='closed')
  const other=await creator(path,{...form,url:'https://studio.example/nav?ref=abc'})
  await admin(staff,{...accept,id:other.id},409)
  assert.equal((await admin(staff+'?scope=recommend')).total,1)
  assert.equal((await admin(pool)).total,before.total+1)
})

test('上线检查区分演示与生产，人工确认有并发保护，配置变化作废，重启可追溯',async t=>{
  const {admin,restart,guest,creator}=await fixture(t)
  const path='/api/admin/readiness'
  const result=await admin(path)
  assert.equal(result.demo,true)
  await creator(path,undefined,403)
  assert.deepEqual(await guest('/api/health',undefined,503),{ok:false})
  const service=(await admin(path)).runtime
  assert.equal(service.errors,1)
  assert.equal(service.healthy,false)
  assert.ok(service.size>0&&service.free>0)
  assert.ok(!JSON.stringify(service).includes('swan-platform'))
  assert.equal(result.entries.find(e=>e.id==='mail').status,'blocked')
  assert.equal(result.entries.find(e=>e.id==='origin').status,'blocked')
  const pick=all=>all.manual.find(e=>e.id==='filing')
  const mark={id:'filing',confirmed:true,signature:pick(result).signature,previous:0}
  await admin(path,{...mark,id:'mail'},400)
  const ok=pick(await admin(path,mark))
  assert.equal(ok.status,'pass')
  await admin(path,mark,409)
  await restart()
  await admin('/api/login',admin.auth)
  assert.equal(pick(await admin(path)).status,'pass')
  await admin('/api/admin/delivery',{action:'policy',contact:'hello@example.org',operator:'主办方'})
  assert.equal(pick(await admin(path)).status,'changed')
  await admin(path,{...mark,previous:ok.confirmed},409)
  const item=pick(await admin(path))
  assert.equal(pick(await admin(path,{...mark,confirmed:false,previous:item.confirmed,signature:item.signature})).status,'todo')
})

test('首页专题从精选排期，隐藏草稿与未到期专题，审批范围变化立即生效',async t=>{
  const {admin,creator,guest}=await fixture(t,false)
  const path='/api/admin/features',feed='/api/discover'
  const before=await guest(feed)
  assert.equal(before.feature,null)
  const ids=before.items.slice(0,4).map(x=>x.id).reverse()
  const now=Date.now(),hour=3600000
  const form={title:'这款新专题只对运营可见',summary:'访客看不到草稿',tone:'sea',items:ids,starts:now+hour,ends:now+2*hour}
  await creator(path,undefined,403)
  const {id}=await admin(path,{...form,action:'draft'})
  assert.equal(JSON.stringify(await guest(feed)).includes('访客看不到草稿'),false)
  const schedule={...form,action:'schedule'}
  await admin(path,{...schedule,items:[...ids,ids[0]]},400)
  await admin(path,{...schedule,items:ids.slice(0,2)},400)
  await admin(path,{...schedule,items:[...ids,'bad']},409)
  await admin(path,{...schedule,tone:'script'},400)
  await admin(path,{...schedule,id,revision:1})
  assert.equal((await guest(feed)).feature,null)
  await admin(path,schedule,409)
  await admin(path,{...schedule,id,revision:1},409)
  const live={...schedule,starts:now-1000,ends:now+hour,title:'本期新作',summary:'内容'}
  const cur=await admin(path,live)
  assert.deepEqual((await guest(feed)).feature.items,ids)
  await admin(path,{action:'remove',id:cur.id,revision:1},409)
  await admin('/api/admin/resources',{ids:ids.slice(0,1),published:false})
  assert.deepEqual((await guest(feed)).feature.items,ids.slice(1))
  await admin('/api/admin/curate',{action:'unpick',id:ids[1]})
  assert.equal((await guest(feed)).feature,null)
  const staff=await admin(path)
  assert.equal(staff.entries.find(row=>row.id===cur.id).missing,2)
  await admin(path,{action:'pause',id:cur.id,revision:1})
  await admin(path,{action:'remove',id:cur.id,revision:2})
  assert.equal((await admin(path)).entries.length,1)
})

test('专题按服务端时间切换，开始包含边界，结束自动撤下，网站无需重启',async()=>{
  const {editions}=await import('../src/editorial.mjs')
  const db=new DatabaseSync(':memory:')
  try{
    db.exec("ATTACH ':memory:' AS ops; CREATE TABLE ops.features(id,title,summary,tone,items,starts,ends,scheduled,updated,revision)")
    db.exec(`INSERT INTO ops.features VALUES('future','新专题','','iris','["a","b","c"]',5000,9000,1,0,1)`)
    let now=1000
    const {discover}=editions({get:(q,...args)=>db.prepare(q).get(...args)},{spots:()=>['a','b','c'].map(id=>({id}))},()=>now)
    assert.equal(discover().refreshIn,4)
    assert.equal(discover().feature,null)
    now=5000
    assert.equal(discover().feature.title,'新专题')
    now=9000
    assert.equal(discover().feature,null)
    assert.equal(discover().refreshIn,null)
  }finally{db.close()}
})

test('成对备份 · 真实 HTTP 恢复后保留站长、作品、收藏及反馈，不接受旧会话',async t=>{
  const {creator,admin,client,publish,dbFile,opsFile,folder,restart,stop}=await fixture(t)
  const id=await publish()
  await admin('/api/desk',{action:'save',id})
  const note=await creator('/api/feedback',{action:'create',kind:'idea',title:'一封建议',message:'更多可组合的卡片'})
  const dir=join(folder,"同批副本 % #'"),target=join(folder,'恢复')
  const run=(...args)=>{
    const out=spawnSync(process.execPath,['--no-warnings',join(import.meta.dirname,'../src/paired-backup.mjs'),...args],
      {windowsHide:true,encoding:'utf8'})
    assert.equal(out.status,0,out.stderr)
    assert.doesNotMatch(out.stdout+out.stderr,/社区运营组|账号勿公开|person\.db|更多可组合/)
  }
  // Back up committed records in the WAL with the service open.
  run('backup',dbFile,opsFile,dir)
  run('verify',dir)
  assert.deepEqual((await readdir(dir)).sort(),['accounts.snapshot','manifest.json','operations.snapshot'])
  const manifest=await readFile(join(dir,'manifest.json'),'utf8')
  assert.doesNotMatch(manifest,/person\.db|@|账号勿公开|一封建议|smtp|swan-platform/)
  await creator('/api/feedback',{action:'close',id:note.id,revision:1})
  await stop()
  run('restore',dir,target)
  assert.deepEqual((await readdir(target)).sort(),['ops.db','swan.db'])
  await restart(target)
  assert.deepEqual(await admin('/api/me'),{user:null})
  assert.deepEqual(await creator('/api/me'),{user:null})
  const signed=await admin('/api/login',admin.auth)
  assert.equal(signed.user.role,'owner')
  assert.equal((await admin('/api/admin/feedback')).selected.id,note.id)
  const m=client()
  await m('/api/login',creator.auth)
  assert.equal((await m('/api/feedback')).selected.status,'open')
  assert.equal((await m('/api/insights')).total,1)
  assert.ok(JSON.stringify(await m('/api/studio?item='+id)).includes(testItem.title))
})

test('成对备份 · 拒绝混批、损坏、附属文件、孤立运营记录和覆盖目标',async t=>{
  const {dbFile,opsFile,folder,signup,stop}=await fixture(t)
  const first=join(folder,'first'),second=join(folder,'second'),next=join(folder,'next')
  const backup=dir=>pairedBackup(['backup',dbFile,opsFile,dir])
  const recover=dir=>pairedBackup(['restore',dir,next])
  backup(first)
  assert.throws(()=>backup(first),/已占用/)
  assert.throws(()=>pairedBackup(['restore',first,folder]),/已占用/)
  assert.throws(()=>pairedBackup(['backup',dbFile,dbFile,next]),/两份不同/)
  const other=await signup('另一个用户')
  await stop()
  backup(second)
  const filename='operations.snapshot'
  await copyFile(join(second,filename),join(first,filename))
  assert.throws(()=>recover(first),/混用/)
  await writeFile(join(second,filename+'-wal'),'sidecar')
  assert.throws(()=>recover(second),/独立/)
  await writeFile(join(second,filename),'invalid')
  assert.throws(()=>recover(second),/损坏/)
  assert.throws(()=>pairedBackup(['verify',folder]),/清单/)
  const db=new DatabaseSync(dbFile)
  try{db.prepare('DELETE FROM accounts WHERE id=?').run(other.id)}finally{db.close()}
  assert.throws(()=>backup(next),/不匹配/)
  assert.ok(!(await readdir(folder)).includes('next'))
})

test('成对备份签名 · 外部 HMAC 验真、同长度篡改、跨批次与旧格式兼容',async t=>{
  const saved={key:process.env.SWAN_BACKUP_HMAC_KEY,file:process.env.SWAN_BACKUP_HMAC_KEY_FILE}
  delete process.env.SWAN_BACKUP_HMAC_KEY
  delete process.env.SWAN_BACKUP_HMAC_KEY_FILE
  t.after(()=>{
    for(const [name,value] of [['SWAN_BACKUP_HMAC_KEY',saved.key],['SWAN_BACKUP_HMAC_KEY_FILE',saved.file]]){
      if(value===undefined)delete process.env[name]
      else process.env[name]=value
    }
  })
  const {dbFile,opsFile,folder,stop}=await fixture(t)
  await stop()
  const keyFile=join(folder,'backup-hmac.key')
  const generated=generateBackupKey({keyFile})
  assert.equal(generated.algorithm,'HMAC-SHA256')
  assert.match(generated.keyId,/^[0-9a-f]{16}$/)
  const keyText=(await readFile(keyFile,'utf8')).trim()
  assert.equal(keyText.length,64)

  const signed=join(folder,'signed-pair')
  const created=pairedBackup(['backup',dbFile,opsFile,signed],{keyFile,strict:true})
  assert.equal(created.verification.mode,'hmac_sha256')
  assert.equal(created.verification.authentic,true)
  assert.equal(created.compatibilityOnly,false)
  assert.equal(created.verification.keyId,generated.keyId)
  const manifestText=await readFile(join(signed,'manifest.json'),'utf8')
  assert.ok(!manifestText.includes(keyText))
  const manifest=JSON.parse(manifestText)
  assert.equal(manifest.signature.algorithm,'HMAC-SHA256')
  assert.equal(manifest.signature.value.length,64)

  const withoutKey=pairedBackup(['verify',signed])
  assert.equal(withoutKey.verification.mode,'compatibility_only')
  assert.equal(withoutKey.verification.warning,'backup_signature_key_missing')
  assert.equal(withoutKey.compatibilityOnly,true)
  assert.throws(()=>pairedBackup(['verify',signed],{strict:true}),error=>error.code==='backup_signature_key_required')
  const verified=pairedBackup(['verify',signed],{keyFile,strict:true})
  assert.equal(verified.verification.authentic,true)
  assert.equal(verified.signature.value,manifest.signature.value)

  const tampered=join(folder,'tampered-signature')
  await cp(signed,tampered,{recursive:true})
  const broken=JSON.parse(await readFile(join(tampered,'manifest.json'),'utf8'))
  broken.signature.value=(broken.signature.value[0]==='0'?'1':'0')+broken.signature.value.slice(1)
  await writeFile(join(tampered,'manifest.json'),JSON.stringify(broken,null,2)+'\n')
  assert.throws(()=>pairedBackup(['verify',tampered],{keyFile}),error=>error.code==='backup_signature_invalid')
  const blocked=join(folder,'blocked-restore')
  assert.throws(()=>pairedBackup(['restore',tampered,blocked],{keyFile,strict:true}),error=>error.code==='backup_signature_invalid')
  await assert.rejects(()=>readdir(blocked),/ENOENT/)

  const signer=new DatabaseSync(dbFile)
  try{signer.prepare("UPDATE accounts SET name='第二批次内容'").run()}finally{signer.close()}
  const second=join(folder,'signed-second')
  pairedBackup(['backup',dbFile,opsFile,second],{keyFile,strict:true})
  const mixed=join(folder,'mixed-batch')
  await cp(signed,mixed,{recursive:true})
  await copyFile(join(second,'manifest.json'),join(mixed,'manifest.json'))
  assert.throws(()=>pairedBackup(['verify',mixed],{keyFile}),/混用|损坏/)
  const mixedSnapshot=join(folder,'mixed-snapshot')
  await cp(signed,mixedSnapshot,{recursive:true})
  await copyFile(join(second,'accounts.snapshot'),join(mixedSnapshot,'accounts.snapshot'))
  assert.throws(()=>pairedBackup(['verify',mixedSnapshot],{keyFile}),/混用|损坏/)

  const legacy=join(folder,'legacy-pair'),legacyTarget=join(folder,'legacy-restored')
  pairedBackup(['backup',dbFile,opsFile,legacy])
  const legacyManifest=JSON.parse(await readFile(join(legacy,'manifest.json'),'utf8'))
  assert.equal(Object.hasOwn(legacyManifest,'signature'),false)
  const legacyRead=pairedBackup(['verify',legacy])
  assert.equal(legacyRead.compatibilityOnly,true)
  assert.equal(legacyRead.verification.warning,'backup_signature_key_missing')
  pairedBackup(['restore',legacy,legacyTarget])
  assert.deepEqual((await readdir(legacyTarget)).sort(),['ops.db','swan.db'])
  assert.throws(()=>pairedBackup(['verify',legacy],{strict:true}),error=>error.code==='backup_signature_key_required')
  assert.throws(()=>pairedBackup(['verify',legacy],{keyFile,strict:true}),error=>error.code==='backup_signature_required')
  const strictLegacyTarget=join(folder,'legacy-strict-blocked')
  assert.throws(()=>pairedBackup(['restore',legacy,strictLegacyTarget],{keyFile,strict:true}),error=>error.code==='backup_signature_required')
  await assert.rejects(()=>readdir(strictLegacyTarget),/ENOENT/)
})

test('批量选题 · 无外站访问，预检可多来源去重、拒收私密链接，写入前复查冲突',async t=>{
  const {admin,creator,guest}=await fixture(t,false)
  const url='/api/admin/curate'
  await admin(url,{action:'channel',name:'新站',url:'https://wanted.example.org'})
  const before=await admin(url),live=await guest('/api/discover')
  const catalog=before.channels.find(c=>c.name==='新站')
  const lines=['https://wanted.example.org/button/?ref=share\t光影按钮\t动效很自然',
    'https://wanted.example.org/button#top\t重复','https://reactbits.dev/components/synthetic-waves',
    'https://wanted.example.org/cover?token=test-private','https://notknown.example.org/x',
    'https://127.0.0.1/a','not-a-link',before.items[0].source,'https://wanted.example.org/third'].join('\r\n')
  const dry={action:'inspect',lines}
  await creator(url,dry,403)
  const plan=await admin(url,dry)
  assert.equal((await admin(url)).total,before.total)
  assert.deepEqual(plan.entries.map(v=>v.state),['new','duplicate','new','invalid','unknown','invalid','invalid','duplicate','new'])
  assert.equal(plan.entries[0].note,'动效很自然')
  assert.equal(plan.entries[0].source,'https://wanted.example.org/button')
  assert.equal(plan.entries[2].title,'synthetic waves')
  assert.ok(!JSON.stringify(plan).includes('test-private'))
  const commit={action:'batch',signature:plan.signature,selected:[1,3],lines}
  await admin(url,{...commit,selected:[1,1]},400)
  await admin(url,{...commit,selected:[1,2]},409)
  await admin(url,{...commit,lines:lines.replace('光影按钮','未确认标题')},409)
  await admin(url,{...commit,selected:{}},400)
  assert.equal((await admin(url)).total,before.total)
  assert.equal((await admin(url,commit)).added,2)
  assert.equal((await admin(url)).total,before.total+2)
  assert.deepEqual((await guest('/api/discover')).items,live.items)
  await admin(url,commit,409)
  const next=await admin(url,dry)
  await admin(url,{action:'channel',id:catalog.id,name:catalog.name,url:catalog.url,active:false})
  await admin(url,{...commit,signature:next.signature,selected:[9]},409)
  assert.equal((await admin(url,dry)).entries[8].state,'unknown')
  await admin(url,{...dry,lines:'https://example.org/\n'.repeat(101)},400)
  await admin(url,{action:'candidate',id:'reactbits',title:'隐私',source:'https://reactbits.dev/sample?signature=test-private'},400)
})

test('相关推荐跟随上架、下架和新作品，管理支持置顶、排除、恢复、并发保护和审计',async t=>{
  const {creator,admin,guest,publish,dbFile,opsFile}=await fixture(t)
  const editor='/api/admin/recommend'
  const board=editor+'?id=card',feed='/api/related?id=card'
  await guest(editor,undefined,401)
  await creator(board,undefined,403)
  await creator(editor,{action:'pin',id:'card',target:'tabs',version:0},403)
  await guest('/api/related?id=missing',undefined,404)
  const old=await admin(board)
  assert.equal(old.settings.window,14)
  assert.ok(old.items.length)
  const q=await admin(editor+'?find=1&q='+encodeURIComponent('按钮'))
  assert.ok(q.results.some(r=>r.id==='button'))
  await admin(editor,{action:'policy',window:180,version:0,strict:true},400)
  await admin(editor,{action:'pin',id:'card',target:'card',version:0},400)
  await admin(editor,{action:'pin',id:'card',target:'switch',version:0})
  assert.equal((await guest(feed)).items[0].item.id,'switch')
  assert.equal((await guest(feed)).items[0].reason,'pin')
  await admin(editor,{action:'pin',id:'card',target:'slider',version:0},409)
  await admin(editor,{action:'hide',id:'card',target:'switch',version:1})
  assert.ok(!(await guest(feed)).items.some(p=>p.item.id==='switch'))
  assert.equal((await admin(board)).excluded[0].id,'switch')
  await admin(editor,{action:'restore',id:'card',target:'switch',version:2})
  assert.equal((await admin(board)).excluded.length,0)
  const id=await publish({title:'新款天气卡片',tags:'卡片, 天气',code:'<p>private-view-content</p>'})
  const after=await guest(feed)
  assert.ok(after.recent.some(r=>r.item.id===id&&r.fresh))
  assert.ok(!JSON.stringify(after).includes('private-view-content'))
  const popular=await guest('/api/gallery?group=creator&sort=latest')
  assert.equal(popular.items[0].id,id)
  assert.ok(!JSON.stringify(popular).includes('private-view-content'))
  await admin(editor,{action:'pin',id:'card',target:id,version:3})
  assert.equal((await guest(feed)).items[0].item.id,id)
  await admin('/api/admin/resources',{ids:[id],published:false})
  assert.equal((await guest('/api/gallery?group=creator')).items.length,0)
  assert.ok(!(await guest(feed)).items.some(r=>r.item.id===id))
  assert.ok(!(await guest(feed)).recent.some(r=>r.item.id===id))
  assert.deepEqual((await admin(board)).unavailable,[id])
  await guest('/api/related?id='+id,undefined,404)
  await admin(editor,{action:'pin',id:'card',target:id,version:4},409)
  await admin(editor,{action:'restore',id:'card',target:id,version:4})
  await admin(editor,{action:'policy',window:0,strict:true,version:5})
  assert.deepEqual((await guest(feed)).recent,[])
  assert.equal((await admin(board)).settings.strict,true)
  const db=new DatabaseSync(opsFile,{readOnly:true})
  try{assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action IN ('置顶相关推荐','排除相关推荐','恢复自动推荐','调整推荐策略')").get().n,6)}finally{db.close()}
})


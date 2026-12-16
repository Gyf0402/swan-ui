import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createSwanServer } from '../server.mjs'
import { openOperations } from '../src/operations.mjs'
import { day,termsVersion } from '../src/community-store.mjs'
import { pairedBackup } from '../src/paired-backup.mjs'

const users='/api/admin/users?view=accounts'
const staff='/api/admin/member',account='/api/account',reset='/api/reset'
const item=id=>staff+'?id='+encodeURIComponent(id)
async function fixture(t,demo=true){
  const root=await mkdtemp(join(tmpdir(),'swan-admin-member-'))
  const files={database:join(root,'swan.db'),opsFile:join(root,'ops.db')}
  const server=createSwanServer({...files,site:join(root,'public'),dist:join(root,'dist'),
    libraryFile:':memory:',motionFile:':memory:',publicOrigin:'',cookieName:demo?'swan_demo':'member_test',demo})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  const db=new DatabaseSync(files.database)
  const roles=openOperations({db,file:files.opsFile})
  t.after(async()=>{
    db.close()
    const drained=once(server,'close')
    server.close()
    server.closeAllConnections()
    await drained
    await rm(root,{recursive:true,force:true,maxRetries:3})
  })
  function client(){
    let cookie=''
    const call=async(path,body,status=200,headers={})=>{
      const method=body===undefined?'GET':path.startsWith('/api/admin/')?'PATCH':'POST'
      const response=await fetch(base+path,{method,body:JSON.stringify(body),headers:{
        'Content-Type':'application/json','X-Swan-Account':call.id||'',origin:base,cookie,...headers
      }})
      if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
      if(path.startsWith('/api/admin'))assert.equal(response.headers.get('cache-control'),'no-store')
      const data=await response.json()
      if(data.user)call.id=data.user.id
      assert.ok([].concat(status).includes(response.status),method+' '+path+' '+response.status+' '+(data.error||''))
      return data
    }
    return call
  }
  async function signup(name){
    const member=client()
    member.auth={name,password:randomUUID(),consent:termsVersion}
    await member('/api/register',member.auth)
    return member
  }
  const owner=await signup('模拟站长')
  roles.bootstrap(owner.id)
  await owner('/api/login',owner.auth)
  const person=await signup('创作测试')
  async function command(person,action,data={},status=200){
    const current=await owner(item(person.id))
    return owner(staff,{id:person.id,action,revision:current.revision,...data},status)
  }
  return {db,files,root,owner,person,client,signup,command}
}

test('站长账户页 · 按余额、待结算、即将过期与退款状态筛选，金额与创作者账本一致',async t=>{
  const {db,owner,person,signup}=await fixture(t)
  const paid=await signup('付费成员'),expired=await signup('过期成员'),refund=await signup('退款成员')
  for(const user of [paid,expired,refund]){
    const sku='monthly'
    const {id}=await user('/api/market',{action:'order',sku,expected:2900})
    await user('/api/market',{id,action:'pay',confirmDemo:true})
    if(user!==refund){
      const end=Date.now()+day*(user===expired?-1:2)
      db.prepare('UPDATE ops.orders SET ends=?,paid=?,created=? WHERE id=?').run(end,end-30*day,end-30*day,id)
    }else{
      await user('/api/market',{id,action:'refund',note:'测试'})
      const waiting=await owner(item(user.id))
      assert.equal(waiting.membership.refunding,true)
      await owner('/api/admin/business',{action:'approve',id,type:'refund'})
    }
  }
  const fakeSale=(cut,state='paid')=>db.prepare(`INSERT INTO ops.orders(id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,state,edition)
    VALUES(?,?,?,?,'模拟组件','component',?, ?,0,?,?,?,0)`).run(randomUUID(),paid.id,person.id,randomUUID(),cut*2,cut,Date.now(),Date.now(),state)
  fakeSale(1999)
  fakeSale(11,'refunding')
  fakeSale(100,'refunded')
  const settlement=db.prepare('INSERT INTO ops.settlements VALUES(?,?,?,?,NULL,?,?)')
  settlement.run(randomUUID(),person.id,100,Date.now(),'done','')
  settlement.run(randomUUID(),person.id,600,Date.now(),'pending','')
  const list=await owner(users+'&sort=balance&order=desc')
  assert.deepEqual(list.counts,{total:5,pro:1,soon:1,credit:1,pending:1})
  assert.equal(list.items[0].id,person.id)
  const status=await owner(item(person.id))
  const snapshot=await person('/api/market')
  assert.equal(status.funds.available,1299)
  assert.equal(list.items[0].balance,snapshot.balance.available)
  assert.equal(status.funds.hold,11)
  assert.equal(status.funds.pending,600)
  assert.equal(status.funds.spent,0)
  assert.equal((await owner(item(paid.id))).funds.spent,6920)
  assert.equal((await owner(item(refund.id))).funds.returned,2900)
  for(const [term,who] of [['plan=soon',paid],['plan=active',paid],['plan=expired',expired],['plan=refunded',refund],
    ['wallet=pending',person],['wallet=credit',person],['wallet=hold',person]]){
    const result=await owner(users+'&'+term)
    assert.equal(result.total,1,term)
    assert.equal(result.items[0].id,who.id,term)
  }
  assert.equal((await owner(users+'&plan=none')).total,2)
  assert.equal((await owner(users+'&wallet=spent')).total,2) // expiry does not reverse the purchase
  assert.equal((await owner(users+'&plan=active&wallet=credit')).total,0)
  assert.equal((await owner(users+'&sort=spent&order=desc')).items[0].id,paid.id)
  assert.equal((await owner(users+'&sort=ends&plan=active')).items[0].id,paid.id)
  await owner(users+'&plan=x',undefined,400)
  await owner(users+'&wallet=foo',undefined,400)
  db.prepare("UPDATE ops.orders SET state='refunded' WHERE seller=?").run(person.id)
  assert.equal((await owner(users+'&wallet=debt')).items[0].balance,-700)
  assert.equal((await owner(item(person.id))).funds.available,(await person('/api/market')).balance.available)
  await person(users,undefined,403)
  await person(item(owner.id),undefined,403)
  await owner('/api/admin/users',{id:person.id,role:'editor'})
  await person('/api/login',person.auth)
  await person(users,undefined,403)
  await person(item(paid.id),undefined,403)
  await person(staff,{action:'signOut',id:paid.id},403)
})

test('站长发起重置 · 已验证邮箱、仅收件人可见、限流、禁止改收件人与会话全部失效',async t=>{
  const {owner,person,client,command}=await fixture(t)
  const address='test-member@example.org',password=person.auth.password
  const first=await person(account,{action:'bindCode',address,password})
  await person(account,{action:'bind',password,address,code:first.demoCode})
  const second=client()
  await second('/api/login',person.auth)
  const state=await owner(item(person.id))
  assert.ok(state.recovery.delivery)
  assert.equal(state.sessions,2)
  assert.equal(JSON.stringify(state).includes(address),false)
  const payload={action:'send',id:person.id,revision:state.revision}
  await owner(staff,{...payload,address:'wrong@example.org'},400)
  await owner(staff,payload,409,{'x-swan-account':person.id})
  const receipt=await owner(staff,payload)
  assert.equal(receipt.code,undefined)
  assert.equal(receipt.demoCode,undefined)
  assert.equal(receipt.demoResetCode,undefined)
  const code=(await person(account)).demoResetCode
  assert.match(code,/^\d{6}$/)
  assert.ok(!(await owner(account)).demoResetCode)
  assert.ok(!JSON.stringify(await owner('/api/admin/audit')).includes(address))
  assert.ok(!JSON.stringify(await person(account,{action:'export',password})).includes('demoResetCode'))
  await command(person,'send',{},429)
  const next=randomUUID(),visitor=client()
  await visitor(reset,{action:'reset',address,code,password:next})
  await visitor(reset,{action:'reset',address,code,password:next},400)
  assert.equal((await person('/api/me')).user,null)
  assert.equal((await second('/api/me')).user,null)
  await person('/api/login',person.auth,401)
  await person('/api/login',{name:person.auth.name,password:next})
  await owner(staff,{...payload,action:'signOut'},409)
  await command(person,'signOut')
  assert.equal((await person('/api/me')).user,null)
  await command(owner,'signOut',{},403)
  await command(owner,'send',{},403)
  await owner('/api/admin/users',{id:person.id,disabled:true})
  await command(person,'send',{},403)
})

test('无邮箱账户 · 历史账号无凭据不可跳过，离线恢复码仅一次、站长批准、撤销、失效与并发冲突',async t=>{
  const {owner,person,client,command,db}=await fixture(t,false)
  const visitor=client()
  const dir=await owner(users)
  assert.equal(dir.demo,false)
  assert.equal(dir.items[0].balance,null)
  assert.equal((await owner(item(person.id))).funds,null)
  const approval={confirmed:true,currentPassword:owner.auth.password}
  await command(person,'authorize',approval,409)
  await command(person,'send',{},409)
  await person(account,{action:'recoveryKey',password:randomUUID()},403)
  await owner(account,{action:'recoveryKey',password:owner.auth.password},403)
  const {key}=await person(account,{action:'recoveryKey',password:person.auth.password})
  assert.match(key,/^(?:[A-Z2-9]{4}-){5}[A-Z2-9]{4}$/)
  const masked=await owner(item(person.id))
  assert.equal(masked.recovery.authorized,null)
  assert.ok(!JSON.stringify(masked).includes(key))
  assert.ok(!JSON.stringify(await person(account)).includes(key))
  assert.ok(!JSON.stringify(await person(account,{action:'export',password:person.auth.password})).includes(key))
  await command(person,'authorize',{confirmed:true,currentPassword:randomUUID()},403)
  await command(person,'authorize',{...approval,confirmed:false},400)
  const fresh={name:person.auth.name,password:randomUUID(),code:key.toLowerCase(),action:'recover'}
  await visitor(reset,fresh,400)
  const auth=await command(person,'authorize',approval)
  assert.ok(auth.recovery.authorized>Date.now())
  await command(person,'cancel')
  await visitor(reset,fresh,400)
  await command(person,'authorize',approval)
  await owner('/api/admin/users',{id:person.id,disabled:true})
  await owner('/api/admin/users',{id:person.id,disabled:false})
  await visitor(reset,fresh,400)
  await command(person,'authorize',approval)
  const race=await Promise.all([visitor(reset,fresh,[200,400,409]),client()(reset,fresh,[200,400,409])])
  assert.equal(race.filter(r=>r.ok).length,1)
  assert.equal((await person('/api/me')).user,null)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ops.member_recovery').get().n,0)
  await visitor(reset,fresh,400)
  await person('/api/login',person.auth,401)
  await person('/api/login',{name:fresh.name,password:fresh.password})
  const audit=JSON.stringify(await owner('/api/admin/audit'))
  for(const value of [key,fresh.password,owner.auth.password,person.auth.password])assert.ok(!audit.includes(value))
})

test('离线恢复凭据 · 仅保存摘要，重发和主动删除使前码失效，恢复数据库不会复活旧码',async t=>{
  const {person,owner,db,root,files,client,command}=await fixture(t)
  const password=person.auth.password
  const issue=()=>person(account,{action:'recoveryKey',password})
  const first=await issue()
  await command(person,'authorize',{confirmed:true})
  const second=await issue()
  assert.equal((await owner(item(person.id))).recovery.authorized,null)
  const grant=await command(person,'authorize',{confirmed:true})
  assert.ok(grant.recovery.authorized)
  const attempt=(code)=>client()(reset,{action:'recover',name:person.auth.name,code,password:randomUUID()},400)
  await attempt(first.key)
  const stored=db.prepare('SELECT * FROM ops.member_recovery').get()
  assert.equal(stored.digest.length,32)
  assert.ok(!JSON.stringify(stored).includes(second.key))
  const batch=join(root,'batch'),target=join(root,'restored')
  pairedBackup(['backup',files.database,files.opsFile,batch])
  pairedBackup(['restore',batch,target])
  const restored=new DatabaseSync(join(target,'ops.db'),{readOnly:true})
  try{assert.equal(restored.prepare('SELECT COUNT(*) n FROM member_recovery').get().n,0)}
  finally{restored.close()}
  await person(account,{action:'revokeKey',password})
  await attempt(second.key)
  const third=await issue()
  db.prepare('UPDATE ops.member_recovery SET expires=?').run(Date.now()-1)
  assert.equal((await person(account)).recovery.expiry,null)
  assert.equal((await owner(item(person.id))).recovery.expiry,null)
  await command(person,'authorize',{confirmed:true},409)
  await attempt(third.key)
})

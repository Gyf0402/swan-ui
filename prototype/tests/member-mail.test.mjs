import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mailService } from '../src/member-mail.mjs'
import { authGuard,clientAddress } from '../src/request-guard.mjs'

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
const status=n=>err=>err.status===n

test('代理开启时只使用 Caddy 覆盖的单个有效地址，直连忽略外来请求头',()=>{
  const req={socket:{remoteAddress:'::ffff:172.20.0.10'},headers:{'x-forwarded-for':'203.0.113.4','x-swan-client-ip':'2001:db8::1'}}
  assert.equal(clientAddress(req,false),'172.20.0.10')
  assert.equal(clientAddress(req,true),'2001:db8::1')
  req.headers['x-swan-client-ip']='192.0.2.1,192.0.2.2'
  assert.equal(clientAddress(req,true),'172.20.0.10')
  delete req.headers['x-swan-client-ip']
  assert.equal(clientAddress(req,true),'172.20.0.10')
})

test('登录冷却区分账号和访客，成功后重置，过期后自动释放',()=>{
  let time=500
  const limit=authGuard(check,()=>time)
  const sign=()=>limit.login('one','member',false)
  for(let i=0;i<8;i++)sign()
  assert.throws(sign,status(429))
  limit.login('two','member',false)
  limit.login('one','someone',false)
  time+=600001
  for(let i=0;i<9;i++)sign()()
  for(let i=0;i<8;i++)limit.proof('user')
  assert.throws(()=>limit.proof('user'),status(429))
  time+=600001
  limit.proof('user')()
})

function fixture({address='93.184.216.34',accepted=true}={}){
  const settings={},audit=[],sent=[],connections=[],closed=[]
  const owner={id:'owner'}
  const password=randomUUID()
  const ctx={
    opsFile:':memory:',demo:false,check,
    config:(id,initial)=>settings[id]||initial,
    put:(key,value)=>{settings[key]=value},
    text:v=>String(v||'').trim(),
    role:(actor,admin)=>check(actor===owner&&admin,'限站长',403),
    active:()=>true,
    get:(sql,value)=>value==='bound@example.org'?{owner:'owner'}:null,
    audit:(...args)=>audit.push(args),run:(...args)=>audit.push(args),
  }
  const mail=mailService(ctx,{
    resolve:async(host,{family})=>{
      assert.equal(host,'mail.example.org')
      assert.equal(family,4)
      return {address}
    },
    transport:info=>{
      connections.push(info)
      return {sendMail:async message=>{sent.push(message);return {accepted:accepted?[message.to.address]:[]}},close:()=>closed.push(true)}
    }
  })
  const smtp={host:'mail.example.org',login:'sender',from:'hello@example.org',password,enabled:true,port:465}
  const configure=(data={})=>mail.configure(owner,{...smtp,...data})
  return {mail,configure,password,sent,connections,closed,settings,audit}
}

test('模拟 SMTP 465 和 587，要求 TLS、校验证书、隐藏授权码，验证码限用途且只可核销一次',async()=>{
  for(const port of [465,587]){
    const {mail,configure,password,connections,sent,closed,settings,audit}=fixture()
    const view=configure({port})
    assert.equal(view.configured,true)
    assert.equal(Object.hasOwn(view,'password'),false)
    assert.equal(JSON.stringify({view,settings,audit}).includes(password),false)
    assert.throws(()=>configure({host:'other.example.org',port,password:''}),status(400))
    assert.equal(configure({port,password:''}).configured,true)
    const address='new@example.org'
    const result=await mail.issue('bind',address,'member','browser')
    assert.deepEqual(result,{ok:true,expires:600,resend:60})
    const c=connections[0]
    assert.equal(c.secure,port===465)
    assert.equal(c.requireTLS,true)
    assert.equal(c.tls.servername,'mail.example.org')
    assert.equal(c.tls.rejectUnauthorized,true)
    assert.equal(c.tls.minVersion,'TLSv1.2')
    assert.equal(c.auth.pass,password)
    assert.equal(c.disableUrlAccess&&c.disableFileAccess,true)
    assert.equal(sent[0].to.address,address)
    assert.equal(closed.length,1)
    const code=sent[0].text.match(/\d{6}/)[0]
    assert.throws(()=>mail.verify('reset',address,code),status(400))
    assert.throws(()=>mail.verify('bind',address,code,'another'),status(400))
    assert.equal(mail.verify('bind',address,code,'member'),'member')
    assert.throws(()=>mail.verify('bind',address,code,'member'),status(400))
    await assert.rejects(mail.issue('bind',address,'member','browser'),status(429))
  }
})

test('DNS 指向内网或模拟投递未被接受时停止发送，失败验证码不可用',async()=>{
  for(const address of ['127.0.0.1','10.0.0.5','192.168.1.2','169.254.169.254','100.94.0.2','172.19.70.1']){
    const {mail,configure,sent,connections}=fixture({address})
    configure()
    await assert.rejects(mail.issue('bind','sample@example.org','member','browser'),status(503))
    assert.equal(sent.length+connections.length,0)
  }
  const {mail,configure,sent,closed}=fixture({accepted:false})
  configure()
  const address='member@example.org'
  await assert.rejects(mail.issue('bind',address,'member','browser'),status(503))
  assert.equal(closed.length,1)
  assert.throws(()=>mail.verify('bind',address,sent[0].text.match(/\d{6}/)[0],'member'),status(400))
})

test('找回入口对已绑定和未知邮箱给出同一回复，密码变更使已有验证码失效',async()=>{
  const {mail,configure,sent}=fixture()
  configure()
  const known=await mail.issue('reset','bound@example.org','','browser')
  const unknown=await mail.issue('reset','unknown@example.org','','browser')
  assert.deepEqual(known,unknown)
  assert.equal(sent.length,1)
  mail.invalidate('owner')
  assert.throws(()=>mail.verify('reset','bound@example.org',sent[0].text.match(/\d{6}/)[0]),status(400))
})

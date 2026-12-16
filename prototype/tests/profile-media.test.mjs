import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {createSwanServer} from '../server.mjs'
import {openOperations} from '../src/operations.mjs'
import {termsVersion} from '../src/community-store.mjs'

const image=(width,height,format='webp',color='#3579cc')=>{
  const canvas=createCanvas(width,height)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle=color
  ctx.fillRect(0,0,width,height)
  return canvas.toDataURL('image/'+format,.86)
}
const bytes=url=>Buffer.from(url.split(',')[1],'base64')
const data=(format,content)=>'data:image/'+format+';base64,'+Buffer.from(content).toString('base64')
const save=(actor,fields,status)=>actor('/api/network',{action:'profile',...fields},status)

async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'swan-profile-media-'))
  const database=join(root,'swan.db'),opsFile=join(root,'ops.db')
  let server,base
  async function stop(){
    if(!server?.listening)return
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
  async function restart(){
    await stop()
    server=createSwanServer({database,opsFile,site:join(root,'blank'),dist:root,
      libraryFile:':memory:',motionFile:':memory:',publicOrigin:'',autoSources:false})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port
  }
  t.after(async()=>{await stop();await rm(root,{force:true,recursive:true,maxRetries:3})})
  await restart()
  function client(){
    let cookie=''
    async function request(path,body,expected=200,headers={},method=body===undefined?'GET':path.startsWith('/api/admin/')?'PATCH':'POST'){
      const response=await fetch(base+path,{method,headers:{origin:base,cookie,'x-swan-account':call.id||'',
        'content-type':'application/json',...headers},body:JSON.stringify(body)})
      if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
      assert.equal(response.status,expected,method+' '+path)
      return response
    }
    async function call(...args){
      const result=await (await request(...args)).json()
      if(result.user?.id)call.id=result.user.id
      return result
    }
    call.read=async(path,expected=200,method='GET')=>{
      const response=await request(path,undefined,expected,{},method)
      const raw=Buffer.from(await response.arrayBuffer())
      if(expected!==200)return
      assert.equal(response.headers.get('content-type'),'image/webp')
      assert.equal(response.headers.get('cache-control'),'no-store')
      assert.equal(response.headers.get('x-content-type-options'),'nosniff')
      assert.equal(response.headers.get('cross-origin-resource-policy'),'same-origin')
      if(method==='HEAD'){
        assert.equal(raw.length,0)
        return Number(response.headers.get('content-length'))
      }
      assert.equal(raw.toString('ascii',8,12),'WEBP')
      return raw
    }
    return call
  }
  async function signup(name,admin=false) {
    const actor=client()
    actor.auth={name,password:randomUUID(),consent:termsVersion}
    await actor('/api/register',actor.auth)
    if(admin){
      const db=new DatabaseSync(database)
      try{openOperations({db,file:opsFile}).bootstrap(actor.id)}finally{db.close()}
      await actor('/api/login',actor.auth)
    }
    return actor
  }
  function ops(fn){
    const db=new DatabaseSync(opsFile)
    try{return fn(db)}finally{db.close()}
  }
  return {guest:client(),signup,restart,ops}
}

test('头像与主页背景一起保存，分开更新和移除，普通响应只包含图片地址，个人导出包含图片',async t=>{
  const {signup,guest,restart}=await fixture(t)
  const owner=await signup('图片账户'),reader=await signup('关注账户')
  const saved=await save(owner,{nickname:'独立设计师',avatar:image(512,512),cover:image(1920,480,'jpeg')})
  const {avatar,handle}=saved.profile,{cover}=saved.growth
  assert.match(avatar,/^\/api\/avatar\/[0-9a-f]{20}\?v=\d+$/)
  assert.match(cover,/^\/api\/profile-cover\/[0-9a-f]{20}\?v=\d+$/)
  const avatarBytes=await guest.read(avatar),coverBytes=await guest.read(cover)
  for(const [url,content,w,h] of [[avatar,avatarBytes,512,512],[cover,coverBytes,1920,480]]){
    const decoded=await loadImage(content)
    assert.deepEqual([decoded.width,decoded.height],[w,h])
    assert.equal(await guest.read(url,200,'HEAD'),content.length)
    await guest.read(url,405,'POST')
  }
  await restart()
  const login=await owner('/api/login',owner.auth)
  const page=await guest('/api/creator?id='+handle)
  assert.equal(page.avatar,avatar)
  assert.equal(page.cover,cover)
  assert.equal(page.growth.cover,cover)
  await reader('/api/network',{action:'follow',handle,follow:true})
  const feed=await reader('/api/network'),desk=await owner('/api/desk')
  assert.equal(feed.following[0].avatar,avatar)
  assert.equal(desk.access.avatar,avatar)
  assert.ok(!JSON.stringify(feed).includes(cover))
  for(const result of [saved,page,login,feed,desk,await owner('/api/network')])
    assert.doesNotMatch(JSON.stringify(result),/data:image\//)
  const edited=await save(owner,{bio:'保留两张图片'})
  assert.deepEqual(await guest.read(edited.profile.avatar),avatarBytes)
  assert.deepEqual(await guest.read(edited.growth.cover),coverBytes)
  const exported=await owner('/api/account',{action:'export',password:owner.auth.password})
  assert.deepEqual(bytes(exported.profile.avatar),avatarBytes)
  assert.deepEqual(bytes(exported.profileGrowth.cover),coverBytes)
  const replaced=await save(owner,{avatar:image(512,512,'jpeg','#b56f27')})
  assert.notEqual(replaced.profile.avatar,edited.profile.avatar)
  assert.notDeepEqual(await guest.read(replaced.profile.avatar),avatarBytes)
  assert.deepEqual(await guest.read(replaced.growth.cover),coverBytes)
  const cleared=await save(owner,{cover:null})
  assert.equal(cleared.growth.cover,'')
  await guest.read(cover,404)
  await owner.read(cleared.profile.avatar)
  const removed=await save(owner,{avatar:null})
  assert.equal(removed.profile.avatar,'')
  await guest.read(avatar,404)
  assert.equal((await owner('/api/desk')).access.avatar,'')
})

test('仅本人能修改图片，隐藏、审核、停用与注销状态立即约束已有链接',async t=>{
  const {signup,guest,ops}=await fixture(t)
  const owner=await signup('隐私测试账户'),other=await signup('旁观者'),admin=await signup('审核账户',true)
  const media={avatar:image(384,384,'png'),cover:image(960,600,'png')}
  await save(guest,{nickname:'访客',...media},401)
  const saved=await save(owner,{nickname:'头像作者',...media})
  const {avatar,handle}=saved.profile,cover=saved.growth.cover
  const urls=[avatar,cover]
  await other('/api/network',{action:'profile',avatar:null},409,{'x-swan-account':owner.id})
  for(const target of [{owner:owner.id},{id:owner.id},{handle}])await save(other,{...target,avatar:null,cover:null},403)
  const work=await owner('/api/studio',{action:'submit',work:{title:'尺寸实验',credit:'独立作者',
    description:'演示公开状态',code:'<b>Sample</b>',category:'cards',origin:'original',format:'html',license:'MIT',rights:true}})
  await admin('/api/admin/review',{action:'approve',id:work.id,version:work.version})
  assert.equal((await guest('/api/community?item='+work.id)).avatar,avatar)
  await owner('/api/network',{action:'apply',proof:'https://example.org/portfolio',note:'申请'})
  await save(owner,{visibility:'hidden'})
  const review=(await admin('/api/admin/badges')).items[0]
  assert.equal(review.profile.avatar,'')
  await admin('/api/admin/badges',{action:'approve',handle,updated:review.updated})
  assert.ok(!(await guest('/api/community?item='+work.id)).avatar)
  await guest('/api/creator?id='+handle,undefined,404)
  assert.equal((await owner('/api/creator?id='+handle)).mine,true)
  for(const url of urls){
    await guest.read(url,404)
    await other.read(url,404)
    await admin.read(url,404,'HEAD')
    await owner.read(url)
  }
  await owner.read((await owner('/api/desk')).access.avatar)
  await save(owner,{visibility:'public'})
  for(const url of urls)await guest.read(url)
  await admin('/api/admin/users',{id:owner.id,disabled:true})
  for(const url of urls)await owner.read(url,404)
  await save(owner,{avatar:null},401)
  await admin('/api/admin/users',{id:owner.id,disabled:false})
  await owner('/api/login',owner.auth)
  const close=()=>owner('/api/account',{action:'close',confirm:owner.auth.name,password:owner.auth.password,understood:true})
  const first=await close()
  for(const url of urls)await guest.read(url,404)
  await guest('/api/reset',{action:'cancelClose',token:first.pending.cancelToken})
  for(const url of urls)await guest.read(url)
  await owner('/api/login',owner.auth)
  await close()
  ops(db=>db.prepare('UPDATE deletion_requests SET due=0 WHERE owner=?').run(owner.id))
  await guest('/api/policy')
  for(const url of urls)await guest.read(url,404)
  ops(db=>{
    assert.equal(db.prepare('SELECT 1 FROM profiles WHERE owner=?').get(owner.id),undefined)
    assert.equal(db.prepare('SELECT 1 FROM profile_growth WHERE owner=?').get(owner.id),undefined)
  })
})

test('格式、体积、像素或实际内容不合规时，两张图片和文字都保持原样',async t=>{
  const {signup}=await fixture(t)
  const owner=await signup('格式测试账户')
  const before=await save(owner,{nickname:'原名',avatar:image(512,512),cover:image(1920,480)})
  const png=image(160,100,'png'),webp=image(512,512),jpeg=image(512,512,'jpeg')
  const svg='<svg xmlns="http://www.w3.org/2000/svg"></svg>'
  const html='<html><body>not an image</body></html>'
  const invalid=['https://example.org/cover.jpg','/api/avatar/'+before.profile.handle,'data:text/html;base64,AAAA',
    data('svg+xml',svg),data('webp',svg),data('jpeg',html),data('png',html),data('webp',bytes(jpeg)),
    data('jpeg',bytes(webp)),data('png',bytes(png).subarray(0,-12)),data('webp',bytes(webp).subarray(0,-8)),
    data('jpeg',bytes(jpeg).subarray(0,-2)),webp+'!',{},123]
  for(const avatar of invalid)await save(owner,{nickname:'无效',avatar},400)
  for(const cover of invalid.slice(0,8))await save(owner,{cover},400)
  await save(owner,{avatar:image(513,512)},400)
  await save(owner,{cover:image(1921,480,'jpeg')},400)
  await save(owner,{cover:image(1920,481,'webp')},400)
  await save(owner,{avatar:data('jpeg',Buffer.alloc(256*1024+1))},413)
  await save(owner,{cover:data('webp',Buffer.alloc(768*1024+1))},413)
  await save(owner,{nickname:'不应保存',avatar:image(512,512,'jpeg','#db7400'),cover:'https://example.org/image'},400)
  const after=await owner('/api/network')
  assert.deepEqual(after.profile,before.profile)
  assert.deepEqual(after.growth,before.growth)
})

test('旧版头像 BLOB 与封面数据地址无需重写即可读取、保留及清除',async t=>{
  const {signup,restart,guest,ops}=await fixture(t)
  const owner=await signup('历史图片账户')
  const avatar=bytes(image(160,100)),cover=image(960,600),handle='1a'.repeat(10)
  ops(db=>{
    db.prepare('INSERT INTO profiles VALUES(?,?,?,?,?,?,?,?)').run(owner.id,handle,'老用户','','','mint',avatar,1234)
    db.prepare('INSERT INTO profile_growth(owner,cover,updated) VALUES(?,?,?)').run(owner.id,cover,1234)
  })
  await restart()
  const prior=await guest('/api/creator?id='+handle)
  assert.equal(prior.avatar,'/api/avatar/'+handle+'?v=1234')
  assert.deepEqual(await guest.read(prior.avatar),avatar)
  assert.deepEqual(await guest.read(prior.cover),bytes(cover))
  await save(owner,{nickname:'更名'})
  ops(db=>assert.equal(db.prepare('SELECT cover FROM profile_growth WHERE owner=?').get(owner.id).cover,cover))
  const result=await save(owner,{cover:'',avatar:''})
  assert.equal(result.growth.cover,'')
  assert.equal(result.profile.avatar,'')
  await guest.read(prior.avatar,404)
  await guest.read(prior.cover,404)
})

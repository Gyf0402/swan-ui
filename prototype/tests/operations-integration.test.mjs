import { termsVersion } from '../src/community-store.mjs'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openLibrary } from '../src/snapshot-store.mjs'
import { openMotion } from '../src/motion-store.mjs'

const root = await mkdtemp(join(tmpdir(), 'swan-ops-api-'))
after(() => rm(root, { recursive:true, force:true, maxRetries:3 }))
process.env.SWAN_ASSET_DIR = join(root, 'preview-assets')
delete process.env.SWAN_ASSET_BASE
const { createSwanServer } = await import('../server.mjs')
const host = 'swan.example.org'
const origin = 'https://' + host
const component = {id:'21st-'+'3'.repeat(20),title:'Test waveform',category:'buttons',image:true}
const example = {id:'ms-'+'4'.repeat(20),title:'Test portfolio',category:'Portfolio',html:true}
const builtins = [
  ['button','/components/button'],
  ['sample-tier-pricing','/components/tier-pricing'],
  ['scene-login','/inspiration/login'],
]

async function fixture(t) {
  const dir = await mkdtemp(join(root, 'case-'))
  const options = {
    publicOrigin:origin, webSources:'21st,motionsites', publicSources:'21st,motionsites',
    site:join(dir,'site'), dist:join(dir,'dist'), database:join(dir,'accounts.db'), opsFile:join(dir,'ops.db'),
    libraryFile:join(dir,'library.db'), motionFile:join(dir,'motion.db'),
  }
  const paths = ['/', '/components', '/sites', '/docs/ai', '/components/card',
    ...builtins.flatMap(([,path]) => [path, '/ja'+path])]
  for (const path of [...paths,'/admin','/404','/ja/404']) {
    const file = join(options.site, path === '/' ? 'index.html' : path + '.html')
    await mkdir(dirname(file),{recursive:true})
    await writeFile(file,'<title>'+path+'</title>')
  }
  await writeFile(join(options.site,'sitemap.xml'),'<urlset>' +
    paths.map(path => '<url><loc>'+origin+path+'</loc></url>').join('')+'</urlset>')
  openLibrary(options.libraryFile).close()
  openMotion(options.motionFile).close()
  const library = new DatabaseSync(options.libraryFile)
  try {
    library.prepare('INSERT INTO components VALUES(?,?,?,?,?,1)').run(component.id,JSON.stringify(component),
      JSON.stringify({files:[{path:'demo.js',content:'export default 1'}]}),'image/png',Buffer.from('test'))
  } finally { library.close() }
  const motion = new DatabaseSync(options.motionFile)
  try {
    motion.prepare('INSERT INTO motion VALUES(?,?,?,?,1)').run(example.id,JSON.stringify(example),'Test prompt','')
    motion.prepare('INSERT INTO motion_html VALUES(?,?)').run(example.id,'<main>Test portfolio</main>')
  } finally { motion.close() }

  let server
  async function close() {
    if (!server?.listening) return
    const done = once(server,'close')
    server.close()
    await done
  }
  async function restart() {
    await close()
    server = createSwanServer(options)
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }
  t.after(close)
  await restart()

  function client() {
    let cookie,account
    return async function call(path, { data, method = data ? 'POST' : 'GET', status = 200, headers = {} } = {}) {
      const req = request({
        host:'127.0.0.1',port:server.address().port,path,method,
        headers:{host,origin,'content-type':'application/json',...cookie && {cookie},
          ...account && method==='PATCH' && {'x-swan-account':account},...headers},
      })
      req.end(JSON.stringify(path==='/api/register'?{consent:termsVersion,...data}:data))
      const [res] = await once(req,'response')
      const text = Buffer.concat(await res.toArray()).toString('utf8')
      if(Array.isArray(status)) assert.ok(status.includes(res.statusCode),method+' '+path+' '+res.statusCode)
      else assert.equal(res.statusCode,status,method+' '+path)
      if (res.headers['set-cookie']) {
        const issued = res.headers['set-cookie'][0]
        assert.match(issued,/; Secure\b/)
        cookie = issued.split(';')[0]
      }
      if (path.startsWith('/api/admin/')) assert.equal(res.headers['cache-control'],'no-store')
      const result=res.headers['content-type']?.startsWith('application/json') ? JSON.parse(text) : text
      if(result?.user?.id)account=result.user.id
      return result
    }
  }
  const admin = client()
  const account = {name:'演练站长',password:randomUUID()}
  await admin('/api/register',{data:account})
  await admin('/api/admin/overview',{status:403})
  const cli = spawnSync(process.execPath,[join(import.meta.dirname,'../src/operations.mjs'),'bootstrap',account.name],{
    env:{...process.env,SWAN_DB:options.database,SWAN_OPS:options.opsFile},windowsHide:true,encoding:'utf8',
  })
  assert.equal(cli.status,0,cli.stderr)
  assert.deepEqual(await admin('/api/me'),{user:null})
  const loggedIn = await admin('/api/login',{data:account})
  assert.equal(loggedIn.user.role,'owner')
  return {admin,client,visitor:client(),restart,options}
}

const update = (data,status=200) => ({method:'PATCH',data,status})

test('公网运营 · 注册不授予管理权，站长可分配运营、停用和恢复用户，变更记录可追溯', async t => {
  const {admin,visitor,client} = await fixture(t)
  const member = client()
  const data = {name:'测试运营',password:randomUUID()}
  const {user} = await member('/api/register',{data})
  for (const section of ['overview','users','resources','audit','settings']) {
    await visitor('/api/admin/'+section,{status:401})
    await member('/api/admin/'+section,{status:403})
  }
  await member('/api/admin/resources',update({ids:['button'],published:false},403))
  const target = (await admin('/api/admin/users?q='+encodeURIComponent(data.name))).items[0]
  assert.equal(target.id,user.id)
  assert.ok(target.created && target.lastLogin)
  assert.deepEqual(Object.keys(target).sort(),['created','disabled','id','lastLogin','name','role','saved','self'])
  await admin('/api/admin/users',update({id:user.id,role:'editor'}))
  assert.deepEqual(await member('/api/me'),{user:null})
  assert.equal((await member('/api/login',{data})).user.role,'editor')
  await member('/api/admin/users',{status:403})
  await member('/api/admin/settings',{status:403})
  await member('/api/admin/invitations',{status:403})
  await member('/api/admin/invitations',update({action:'issue',capacity:1,days:1},403))
  await member('/api/admin/resources',update({ids:['button'],published:false}))
  const log = await admin('/api/admin/audit?q='+encodeURIComponent(data.name))
  assert.equal(log.items[0].actor,data.name)
  assert.equal(log.items[0].action,'下架资源')
  await admin('/api/admin/users',update({id:user.id,disabled:true}))
  await member('/api/admin/resources',{status:401})
  await member('/api/login',{data,status:403})
  assert.equal((await admin('/api/admin/overview')).disabled,1)
  await admin('/api/admin/users',update({id:user.id,disabled:false}))
  assert.equal((await member('/api/login',{data})).user.role,'editor')
  assert.equal((await member('/api/admin/overview')).users,2)
})

test('公网运营 · 上下架同步更新六类资源、公开索引、多语言详情、站点地图与 AI，重启后仍生效', async t => {
  const {admin,visitor,restart} = await fixture(t)
  const ids = [...builtins.map(([id]) => id), component.id, example.id]
  const original = await visitor('/api/ai/overview')
  assert.equal(original.counts['21st'],1)
  assert.equal(original.counts.motionsites,1)
  const verify = async (published,revision) => {
    const status = published ? 200 : 404
    const publication = await visitor('/api/publication')
    assert.equal(publication.revision,revision)
    assert.deepEqual(new Set(publication.hidden),new Set(published ? [] : builtins.map(([id]) => id)))
    const managed = await admin('/api/admin/resources?size=50')
    assert.deepEqual(new Set(managed.sources),new Set(['glass','community','project','inspiration','21st','motionsites']))
    for (const id of ids) assert.equal(managed.items.find(row => row.id === id)?.published,published)
    const sitemap = await visitor('/sitemap.xml')
    assert.ok(sitemap.includes(origin+'/components/card'))
    for (const [,path] of builtins) {
      for (const prefix of ['', '/ja']) {
        await visitor(prefix+path,{status})
        assert.equal(sitemap.includes('<loc>'+origin+prefix+path+'</loc>'),published)
      }
    }
    for (const [route,item,asset,source] of [
      ['/api/21st',component,'/image','21st'], ['/api/sites',example,'/source','motionsites'],
    ]) {
      assert.equal((await visitor(route)).length, Number(published))
      await visitor(route+'/'+item.id,{status})
      await visitor(route+'/'+item.id+asset,{status})
      const search = await visitor('/api/ai/search?source='+source)
      assert.deepEqual(search.items.map(row=>row.id),published ? [item.id] : [])
    }
    const after = await visitor('/api/ai/overview')
    const changed = managed.items.filter(row => ids.includes(row.id))
    for (const source of managed.sources) assert.equal(after.counts[source],
      original.counts[source] - (published ? 0 : changed.filter(row => row.source === source).length))
    for (const id of ids) await visitor('/api/ai/item?id='+id,{status})
    const mcp = await visitor('/mcp',{data:{
      jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'swan_get',arguments:{id:'button'}},
    }})
    assert.equal(mcp.result.isError,!published)
    assert.equal((await admin('/api/admin/overview')).unpublished,published ? 0 : ids.length)
  }
  await verify(true,0)
  await admin('/api/admin/resources',update({ids,published:false}))
  await verify(false,1)
  await visitor('/api/visit',{data:{path:'/components/button',mobile:false,start:true},status:400})
  await restart()
  await verify(false,1)
  await admin('/api/admin/resources',update({ids,published:true}))
  await verify(true,2)
  const audit = await admin('/api/admin/audit?q='+encodeURIComponent('资源'))
  assert.equal(audit.total,ids.length*2)
})

test('公网运营 · 匿名访问按天聚合、合并语言路径，遵守 DNT、统计和注册开关，拒收后台及查询地址', async t => {
  const {admin,visitor,options} = await fixture(t)
  const visit = (path, mobile, start, status = 204, headers) =>
    visitor('/api/visit',{data:{path,mobile,start},status,headers})
  const stats = async () => (await admin('/api/admin/overview?days=90')).stats
  await visit('/components/button',false,true)
  await visit('/ja/components/button',true,false)
  await visit('/',true,true,204,{dnt:'1'})
  for (const invalid of ['/admin','/dashboard','/404','/ja/404','/components?q=sample','/api/admin/users']) {
    await visit(invalid,true,true,400)
  }
  const point = await stats()
  assert.equal(point.series.length,90)
  assert.deepEqual(point.top,[{
    path:'/components/button', views:2, starts:1, mobile:1, daily:point.series,
    series:point.series.map(p=>p.views), prior:null,
  }])
  assert.equal(point.views,2)
  assert.equal(point.mobile,1)
  assert.equal(point.starts,1)
  const db = new DatabaseSync(options.opsFile,{readOnly:true})
  try {
    const cols = db.prepare('PRAGMA table_info(pageviews)').all().map(row=>row.name).sort()
    assert.deepEqual(cols,['day','device','path','starts','views'])
  } finally { db.close() }
  const settings = {registration:false,analytics:false,announcement:'周末暂停注册'}
  assert.deepEqual(await admin('/api/admin/settings',update(settings)),settings)
  const publication = await visitor('/api/publication')
  for (const [k,v] of Object.entries(settings)) assert.equal(publication[k],v)
  await visit('/components/button',true,true)
  assert.equal((await stats()).views,2)
  const data = {name:'访客测试',password:randomUUID()}
  await visitor('/api/register',{data,status:403})
  const open = {registration:true,analytics:true,announcement:''}
  await admin('/api/admin/settings',update(open))
  await visitor('/api/register',{data})
  await visit('/',false,true)
  assert.equal((await stats()).views,3)
  const log = await admin('/api/admin/audit?q='+encodeURIComponent('更新网站配置'))
  assert.equal(log.total,2)
})

test('使用统计仅接收固定栏目和动作，遵守 DNT、GPC 及全站关闭设置，拒收用户内容',async t=>{
  const {admin,visitor,options}=await fixture(t)
  const send=(data,status=204,headers)=>visitor('/api/engagement',{data,status,headers})
  const load=()=>admin('/api/admin/engagement?days=30')
  const hit={area:'components',event:'found'}
  await visitor('/api/admin/engagement',{status:401})
  await admin('/api/admin/engagement?days=15',{status:400})
  await admin('/api/admin/engagement',update({},405))
  for(const data of [{...hit,q:'搜索词'},{...hit,account:'abc'}, {...hit,area:'admin'},{...hit,area:'__proto__'},
    {...hit,event:'freeform'}, {...hit,area:'home'},{}])await send(data,400)
  await send(hit,403,{origin:'https://foreign.example.com'})
  await send(hit,204,{dnt:'1'})
  await send(hit,204,{'sec-gpc':'1'})
  assert.equal((await load()).rows.length,0)
  await send(hit)
  await send(hit)
  await send({area:'docs',event:'setup'})
  await send({area:'docs',event:'related_open'},400)
  await send({area:'components',event:'related_open',id:'button'},400)
  await send({area:'components',event:'related_view'},204,{dnt:'1'})
  for(const event of ['related_view','related_open','fresh_view','fresh_open'])await send({area:'components',event})
  const result=await load()
  assert.deepEqual(result.rows.filter(r=>/^(related|fresh)_/.test(r.event)).map(r=>r.n),[1,1,1,1])
  assert.equal(result.rows.find(r=>r.event==='found').n,2)
  assert.equal(result.rows.length,6)
  await admin('/api/admin/settings',update({registration:true,analytics:false,announcement:''}))
  await send({area:'components',event:'related_open'})
  await send(hit)
  assert.deepEqual((await load()).rows,result.rows)
  assert.equal((await load()).enabled,false)
  const store=new DatabaseSync(options.opsFile,{readOnly:true})
  try{assert.deepEqual(store.prepare('PRAGMA table_info(engagement)').all().map(r=>r.name),['day','area','event','n'])}
  finally{store.close()}
})

test('账号切换 · 拒绝旧管理页的资源上下架、权限及网站设置操作，保持原有状态',async t=>{
  const {admin,client}=await fixture(t)
  const member=client()
  const {user}=await member('/api/register',{data:{name:'第二个运营账号',password:randomUUID()}})
  const before=await admin('/api/admin/settings')
  for(const account of ['',user.id]){
    const stale=data=>({...update(data,409),headers:{'x-swan-account':account}})
    await admin('/api/admin/settings',stale({...before,registration:false}))
    await admin('/api/admin/resources',stale({ids:['button'],published:false}))
    await admin('/api/admin/users',stale({id:user.id,role:'editor'}))
  }
  assert.deepEqual(await admin('/api/admin/settings'),before)
  await member('/api/admin/overview',{status:403})
  await member('/components/button')
})

test('邀请试运营 · 口令仅一次可见，失败不占名额，并发注册、过期和关闭均受服务端限制',async t=>{
  const {admin,visitor,client,options,restart}=await fixture(t)
  const path='/api/admin/invitations'
  const settings='/api/admin/settings'
  const config={registration:true,announcement:'',analytics:true}
  const issue={action:'issue',capacity:1,days:7}
  await visitor(path,{status:401})
  await admin(path,update(issue,409))
  await admin(settings,update({...config,inviteOnly:true,previousMode:'open'}))
  await admin(settings,update(config,409))
  await admin(settings,update({...config,inviteOnly:false,previousMode:'closed'},409))
  assert.equal((await visitor('/api/publication')).inviteOnly,true)
  assert.equal((await admin('/api/admin/readiness')).entries.find(v=>v.id==='register').status,'review')
  for(const invalid of [{days:0},{capacity:1000},{capacity:1.2},{days:80},{extra:1}])
    await admin(path,update({...issue,...invalid},400))
  const batch=await admin(path,update(issue))
  const code=batch.issued.code
  assert.match(code,/^(?:[A-Z2-9]{5}-){3}[A-Z2-9]{5}$/)
  assert.equal(batch.seats,1)
  assert.equal((await admin('/api/admin/readiness')).entries.find(v=>v.id==='register').status,'pass')
  for(const url of [path,settings,'/api/publication','/api/admin/audit']){
    const payload=JSON.stringify(await admin(url))
    assert.ok(!payload.includes(code)&&!payload.includes('digest')&&!payload.includes('"issued":'))
  }
  const testAccount={name:'邀请测试',password:randomUUID()}
  const signup=(name,invitation,status=403)=>client()('/api/register',{data:{...testAccount,name,invitation},status})
  for(const invalid of [null,undefined,'X'.repeat(20),'',{},7])await signup(testAccount.name,invalid)
  await signup('演练站长',code,409)
  assert.equal((await admin(path)).seats,1)
  const results=await Promise.all(['新用户甲','新用户乙'].map(name=>signup(name,code.replaceAll('-',' ').toLowerCase(),[200,403])))
  assert.equal(results.filter(result=>result.user).length,1)
  assert.equal(results.filter(result=>result.error?.includes('邀请码')).length,1)
  assert.equal((await admin('/api/admin/users?q='+encodeURIComponent('新用户'))).items.length,1)
  assert.equal((await admin(path)).seats,0)
  await signup('耗尽名额',code)
  await admin(path,update({action:'revoke',id:batch.issued.id},409))
  const another=(await admin(path,update({...issue,capacity:5}))).issued
  await signup('使用前两位',another.code,200)
  assert.equal((await admin(path)).seats,4)
  await admin(path,update({action:'revoke',id:another.id}))
  await signup('已撤回',another.code)
  const expired=(await admin(path,update(issue))).issued
  const store=new DatabaseSync(options.opsFile)
  try{
    const row=store.prepare('SELECT digest FROM invitation_batches WHERE id=?').get(expired.id)
    assert.match(row.digest,/^[a-f0-9]{64}$/)
    store.prepare('UPDATE invitation_batches SET expires=? WHERE id=?').run(Date.now()-100,expired.id)
  }finally{store.close()}
  await signup('已过期',expired.code)
  const old=(await admin(path,update(issue))).issued.code
  await restart()
  assert.equal((await admin(path)).seats,1)
  await admin(settings,update({...config,registration:false,previousMode:'invite'}))
  await signup('完全关闭',old)
  await admin(settings,update({...config,inviteOnly:true,previousMode:'closed'}))
  await signup('再次开启',old)
  assert.equal((await admin(path)).seats,0)
  await admin(settings,update({...config,previousMode:'invite'}))
  await signup('公开注册',undefined,200)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openOperations } from '../src/operations.mjs'

const owner = {id:'a', name:'站长'}
const staff = {id:'b', name:'LiLei'}
const member = {id:'c', name:'小周'}
const check = (ok,message,status) => {
  if (!ok) throw Object.assign(new Error(message),{status})
}
const rejects = (fn,status) => assert.throws(fn, err => err.status === status)

function fixture(t, disk = false) {
  const root = disk && mkdtempSync(join(tmpdir(),'swan-operations-'))
  const path = name => disk ? join(root,name) : ':memory:'
  const db = new DatabaseSync(path('users.db'))
  t.after(() => {
    db.close()
    if (disk) rmSync(root, {recursive:true, force:true, maxRetries:3})
  })
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, login TEXT, state TEXT);" +
    "CREATE TABLE sessions (account TEXT);" +
    "INSERT INTO sessions VALUES('a'),('b'),('b'),('c')")
  const insert = db.prepare('INSERT INTO accounts VALUES(?,?,?,?)')
  function add({id,name}) {
    insert.run(id, name, name.toLowerCase(), JSON.stringify({saved:['button','tabs'], recent:['private']}))
  }
  for (const person of [owner,staff,member]) add(person)
  const ops = openOperations({db, file:path('ops.db'), check})
  const resources = Array.from({length:25}, (_,i) => ({
    id:'demo-'+i, title:'示例 '+i, category:'buttons', author:'测试作者',
    path:'/components/demo-'+i, source:i < 20 ? 'glass' : 'community', internal:'private',
  }))
  function call(name, {actor = owner, data, method = data ? 'PATCH' : 'GET', query = {}} = {}) {
    return ops.handle({path:'/api/admin/'+name,actor,data,method,params:new URLSearchParams(query),
      catalog:() => resources, stats:days => ({days})})
  }
  function cli(exit, ...args) {
    const r = spawnSync(process.execPath, [join(import.meta.dirname,'../src/operations.mjs'),...args], {
      windowsHide:true, encoding:'utf8',
      env:{...process.env, SWAN_DB:path('users.db'), SWAN_OPS:path('ops.db')},
    })
    assert.equal(r.status,exit,r.stdout+r.stderr)
  }
  return {db,ops,call,add,resources,path,cli,root}
}

test('首次注册不提权，初始化仅支持现有账号且不能重复，原有登录失效', t => {
  const {db,ops,call} = fixture(t)
  ops.signIn('a',true)
  assert.equal(ops.role('a'),'user')
  for (const endpoint of ['overview','settings','users','audit','resources']) {
    rejects(() => call(endpoint,{actor:null}),401)
    rejects(() => call(endpoint,{actor:{...owner,role:'owner'}}),403)
  }
  rejects(() => ops.bootstrap('missing'),404)
  ops.bootstrap('a')
  assert.equal(ops.role('a'),'owner')
  assert.equal(db.prepare("SELECT 1 FROM sessions WHERE account='a'").get(),undefined)
  rejects(() => ops.bootstrap('b'),409)
  rejects(() => call('overview',{method:'PATCH',data:{}}),405)
  rejects(() => call('settings',{method:'POST',data:{}}),405)
  rejects(() => call('missing'),404)
  assert.equal(call('audit').total,1)
  assert.deepEqual(db.prepare('SELECT name FROM main.sqlite_schema WHERE type=? ORDER BY name').all('table')
    .map(row => row.name),['accounts','sessions'])
})

test('仅所有者可修改用户与设置，停用账户立即失效，启用后恢复原角色', t => {
  const {db,ops,call} = fixture(t)
  ops.bootstrap('a')
  const update = (id,patch,actor = owner) => call('users',{actor,data:{id,...patch}})
  for (const invalid of [{role:'owner'},{role:'admin'},{disabled:1},{disabled:true,role:'editor'},{}]) {
    rejects(() => update('b',invalid),400)
  }
  rejects(() => update('a',{disabled:true}),403)
  rejects(() => update('a',{role:'editor'}),403)
  rejects(() => update('gone',{disabled:true}),404)
  update('b',{role:'editor'})
  assert.equal(ops.role('b'),'editor')
  assert.equal(db.prepare("SELECT 1 FROM sessions WHERE account='b'").get(),undefined)
  db.exec("INSERT INTO sessions VALUES('b')")
  for (const endpoint of ['users','settings']) rejects(() => call(endpoint,{actor:staff}),403)
  rejects(() => update('c',{disabled:true},staff),403)
  for (const endpoint of ['overview','audit','resources']) call(endpoint,{actor:staff})
  update('b',{disabled:true})
  assert.equal(ops.disabled('b'),true)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sessions WHERE account='b'").get().n,0)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sessions WHERE account='c'").get().n,1)
  rejects(() => ops.signIn('b',false),403)
  rejects(() => call('resources',{actor:staff}),403)
  rejects(() => call('resources',{actor:staff,data:{ids:['demo-0'],published:false}}),403)
  assert.equal(call('overview').disabled,1)
  update('b',{disabled:false})
  ops.signIn('b',false)
  assert.equal(ops.role('b'),'editor')
  assert.equal(ops.disabled('b'),false)
  update('b',{role:'user'})
  rejects(() => call('overview',{actor:staff}),403)
  assert.equal(call('audit').total,5)
})

test('用户列表按权限、状态、姓名和分页筛选，旧账户未知注册时间保留为空，不返回私人列表', t => {
  const {ops,call,add} = fixture(t)
  ops.bootstrap('a')
  ops.signIn('b',true)
  ops.signIn('c',false)
  for (let i = 0; i < 11; i++) add({id:'test-'+i,name:'其他用户'+i})
  const get = query => call('users',{query})
  const first = get({q:'ＬＩＬｅｉ'})
  assert.equal(first.total,1)
  const b = first.items[0]
  assert.equal(b.id,'b')
  assert.equal(b.saved,2)
  assert.ok(Number.isSafeInteger(b.created) && b.lastLogin >= b.created)
  assert.deepEqual(Object.keys(b).sort(),['created','disabled','id','lastLogin','name','role','saved','self'])
  const c = get({q:'小周'}).items[0]
  assert.equal(c.created,null)
  assert.ok(c.lastLogin)
  assert.equal(get({role:'owner'}).items[0].self,true)
  assert.equal(get({role:'user'}).total,13)
  assert.equal(get({status:'active',sort:'name',order:'asc'}).total,14)
  assert.equal(get({status:'disabled'}).total,0)
  assert.equal(get({sort:'lastLogin',size:20}).items.length,14)
  assert.equal(get({page:2}).items.length,4)
  assert.equal(get({page:33}).page,2)
  for (const query of [{sort:'unavailable'},{role:'admin'},{size:99},{page:-1},{q:'x'.repeat(161)}]) {
    rejects(() => get(query),400)
  }
})

test('资源批量上下架只接受可管理的来源，去重、维护版本、每次真实变化留痕', t => {
  const {ops,call} = fixture(t)
  ops.bootstrap('a')
  call('users',{data:{id:'b',role:'editor'}})
  const update = (ids,published) => call('resources',{data:{ids,published},actor:{...staff,name:'伪造'}})
  rejects(() => update(['demo-2','unavailable'],false),404)
  rejects(() => update([],false),400)
  rejects(() => update(Array(101).fill('demo-2'),false),400)
  rejects(() => update(['demo-2'],'false'),400)
  assert.equal(ops.hidden().size,0)
  assert.equal(ops.revision(),0)
  update(['demo-2','demo-21','demo-2'],false)
  update(['demo-2','demo-21'],false)
  assert.deepEqual(ops.hidden(),new Set(['demo-2','demo-21']))
  assert.equal(ops.revision(),1)
  const list = query => call('resources',{query})
  assert.deepEqual(list({source:'community'}).sources,['glass','community'])
  assert.equal(list({source:'glass',status:'hidden'}).items[0].id,'demo-2')
  assert.equal(list({q:'demo-21'}).items[0].published,false)
  assert.equal(list({q:'测试作者'}).total,25)
  assert.equal(list({status:'published',sort:'title',order:'desc'}).items[0].id,'demo-24')
  assert.equal(list({q:'示例',page:2,size:20}).items.length,5)
  assert.equal(list({source:'21st'}).total,0)
  assert.equal('internal' in list({}).items[0],false)
  rejects(() => list({source:'unavailable'}),400)
  const view = call('overview',{query:{days:30}})
  assert.deepEqual(view.stats,{days:30})
  assert.equal(view.users,3)
  assert.equal(view.unpublished,2)
  assert.equal(view.resources,25)
  assert.equal(view.recent[0].actor,'LiLei')
  assert.equal(call('audit',{query:{q:'下架'}}).total,2)
  assert.equal(call('audit',{query:{q:'demo-2',sort:'time',order:'asc'}}).items[0].target,'示例 2')
  rejects(() => call('overview',{query:{days:180}}),400)
  update(['demo-21'],true)
  assert.equal(ops.revision(),2)
  assert.equal(call('overview').unpublished,1)
})

test('配置修改校验、去重和审计，事务失败不保存任何部分修改', t => {
  const {db,ops,call} = fixture(t)
  ops.bootstrap('a')
  const base = {registration:true,analytics:true,announcement:''}
  assert.deepEqual(ops.config(),base)
  const save = data => call('settings',{data})
  for (const patch of [{registration:1},{analytics:'on'},{announcement:'a'.repeat(161)},{foo:true}]) {
    rejects(() => save({...base,...patch}),400)
  }
  const edited = {registration:false,analytics:false,announcement:'新功能已上线'}
  assert.deepEqual(save({...edited,announcement:' 新功能已上线 '}),edited)
  assert.deepEqual(call('settings'),edited)
  save(edited)
  assert.equal(call('audit').total,2)
  db.exec("CREATE TRIGGER ops.block BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'busy'); END")
  assert.throws(() => save(base),/busy/)
  assert.deepEqual(ops.config(),edited)
  assert.throws(() => call('resources',{data:{ids:['demo-2'],published:false}}),/busy/)
  assert.equal(ops.hidden().size,0)
  assert.equal(ops.revision(),0)
  assert.throws(() => call('users',{data:{id:'b',disabled:true}}),/busy/)
  assert.equal(ops.disabled('b'),false)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sessions WHERE account='b'").get().n,2)
})

test('命令行按现有用户名初始化，单独备份恢复权限、配置、上下架、日志和访问统计', t => {
  const {db,ops,call,path,cli,root} = fixture(t,true)
  const file = path('ops.db')
  const backup = path('backup.db')
  const restored = path('restored.db')
  cli(1,'bootstrap','Missing')
  cli(0,'bootstrap','站长')
  cli(1,'bootstrap','LiLei')
  assert.equal(ops.role('a'),'owner')
  call('users',{data:{id:'b',role:'editor'}})
  call('settings',{data:{registration:false,analytics:true,announcement:'公告'}})
  call('resources',{data:{ids:['demo-10'],published:false}})
  db.exec('CREATE TABLE ops.pageviews (n INTEGER); INSERT INTO ops.pageviews VALUES(42)')
  cli(0,'backup',file,backup)
  const before = readFileSync(backup)
  cli(1,'backup',file,backup)
  assert.deepEqual(readFileSync(backup),before)
  cli(1,'restore',file,restored)
  cli(1,'backup',path('users.db'),restored)
  writeFileSync(path('other.db-wal'),'reserved')
  cli(1,'restore',backup,path('other.db'))
  cli(0,'restore',backup,restored)
  cli(1,'restore',backup,restored)
  const snapshot = new DatabaseSync(restored,{readOnly:true})
  try {
    assert.equal(snapshot.prepare("SELECT role FROM people WHERE id='b'").get().role,'editor')
    assert.equal(snapshot.prepare('SELECT n FROM pageviews').get().n,42)
    assert.equal(snapshot.prepare('SELECT count(*) AS n FROM audit').get().n,4)
    assert.equal(snapshot.prepare('SELECT announcement FROM settings').get().announcement,'公告')
    assert.equal(snapshot.prepare('SELECT id FROM hidden').get().id,'demo-10')
    assert.equal(snapshot.prepare("SELECT name FROM sqlite_schema WHERE name IN ('sessions','accounts')").get(),undefined)
  } finally { snapshot.close() }
  assert.equal(readdirSync(root).some(name => name.endsWith('.tmp')),false)
})

test('运营恢复后保留邀请注册门槛，已发口令全部作废', t=>{
  const {call,path,cli}=fixture(t,true)
  cli(0,'bootstrap','站长')
  call('settings',{data:{registration:true,inviteOnly:true,previousMode:'open',announcement:'',analytics:true}})
  for(let i=0;i<12;i++) call('invitations',{data:{action:'issue',capacity:5,days:3}})
  rejects(()=>call('invitations',{data:{action:'issue',capacity:1,days:1}}),409)
  assert.equal(call('invitations').seats,60)
  cli(0,'backup',path('ops.db'),path('backup.db'))
  cli(0,'restore',path('backup.db'),path('restored.db'))
  const restored=new DatabaseSync(path('restored.db'),{readOnly:true})
  try {
    assert.equal(restored.prepare('SELECT COUNT(*) n FROM invitation_gate').get().n,1)
    assert.equal(restored.prepare('SELECT registration FROM settings').get().registration,0)
    assert.equal(restored.prepare('SELECT COUNT(*) n FROM invitation_batches WHERE revoked IS NULL').get().n,0)
    assert.equal(call('invitations').seats,60)
  }finally{restored.close()}
})

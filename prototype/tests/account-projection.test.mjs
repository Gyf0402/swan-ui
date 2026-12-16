import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { openOperations } from '../src/operations.mjs'
import { opsRoles } from '../src/ops-roles.mjs'
import { accountUser } from '../src/account-projection.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}

function fixture(t) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,login TEXT,name TEXT,salt BLOB,password_hash BLOB,state TEXT);
    CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER,account TEXT);`)
  const ops=openOperations({db,file:':memory:',check})
  for(const [id,base] of [['user','user'],['owner','owner'],['editor','editor'],['auditor','user'],['cleared','editor']]){
    db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)').run(id,id,id,Buffer.alloc(0),Buffer.alloc(0),'{}')
    db.prepare('INSERT INTO ops.people(id,role) VALUES(?,?)').run(id,base)
  }
  let joined=0,base=0
  const counted={
    exec:sql=>db.exec(sql),
    prepare(sql){
      const statement=db.prepare(sql)
      if(/WHERE a\.id=\?/.test(sql)&&/LEFT JOIN ops\.staff_access/.test(sql)){
        return {get(...args){joined++;return statement.get(...args)}}
      }
      return statement
    },
  }
  const roles=opsRoles({db:counted,check})
  for(const [id,assigned] of [['auditor',['auditor']],['cleared',[]]]){
    db.prepare('INSERT INTO ops.staff_access VALUES(?,?,?,?,?)').run(id,JSON.stringify(assigned),1,'owner',1)
  }
  const oldOps={role(id){base++;return ops.role(id)}}
  return {db,roles,oldOps,reset(){joined=base=0},counts:()=>({joined,base})}
}

function previousUser(account,roles,ops,desk){
  const role=roles.isStaff(account.id)?(ops.role(account.id)==='owner'?'owner':'editor'):ops.role(account.id)
  return {id:account.id,name:account.name,...((desk||role!=='user')&&{role}),
    roles:roles.roles(account.id),permissions:roles.permissions(account.id),staff:roles.isStaff(account.id)}
}

test('五类账号的两种响应与原实现完全一致，投影仅查询一次角色',t=>{
  const f=fixture(t)
  for(const id of ['user','owner','editor','auditor','cleared'])for(const desk of [false,true]){
    const account={id,name:id,login:'private@example.org',state:'{}'}
    f.reset()
    const expected=previousUser(account,f.roles,f.oldOps,desk)
    assert.deepEqual(f.counts(),{joined:4,base:1})
    f.reset()
    const actual=accountUser(account,f.roles,{includeUserRole:desk})
    assert.deepEqual(actual,expected,`${id}, desk=${desk}`)
    assert.deepEqual(f.counts(),{joined:1,base:0})
    assert.deepEqual(Object.keys(actual).sort(),['id','name',...(desk||id!=='user'?['role']:[]),'roles','permissions','staff'].sort())
  }
})

test('两次组装之间角色改变时读取新结果，不跨请求缓存',t=>{
  const f=fixture(t),account={id:'auditor',name:'auditor'}
  const first=accountUser(account,f.roles)
  assert.equal(first.staff,true)
  assert.deepEqual(first.roles,['auditor'])
  f.db.prepare("UPDATE ops.staff_access SET roles='[]',revision=revision+1 WHERE account=?").run(account.id)
  const second=accountUser(account,f.roles)
  assert.deepEqual(second,{id:account.id,name:account.name,roles:[],permissions:[],staff:false})
  assert.deepEqual(f.counts(),{joined:2,base:0})
  assert.deepEqual(first.roles,['auditor'])
})

test('desk 与普通账号响应均接入投影，权限判断保留独立',()=>{
  const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8')
  assert.match(server,/user:accountUser\(actor,platform\.roles,\{includeUserRole:true\}\)/)
  assert.match(server,/user:accountUser\(row,platform\.roles\)/)
  assert.match(server,/check\(platform\.roles\.isStaff\(actor\.id\)/)
  assert.match(server,/platform\.authorizeStaff\(actor,req\.method,path,data\)/)
})

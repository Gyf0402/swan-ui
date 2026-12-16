import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { day } from './community-store.mjs'

// A printed key belongs to the person who generated it. Support can only
// authorize its use, never inspect it or choose a replacement password.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const hash=(owner,key)=>createHash('sha256').update(owner+'|'+key).digest()
const refused='恢复码无效或站长尚未确认，请核对后重试。'
export function offlineRecovery(ctx){
  const {db,run,get,ops,notify,active,guard,check}=ctx
  db.exec(`CREATE TABLE IF NOT EXISTS ops.member_recovery (
    owner TEXT PRIMARY KEY, digest BLOB NOT NULL, saved INTEGER NOT NULL,
    expires INTEGER NOT NULL, revision TEXT NOT NULL
  ) STRICT`)
  const grants=new Map()
  const find=id=>get('SELECT * FROM ops.member_recovery WHERE owner=?',id)
  const cancel=id=>{grants.delete(id)}
  const revoke=id=>{
    cancel(id)
    run('DELETE FROM ops.member_recovery WHERE owner=?',id)
  }
  function status(id) {
    const item=find(id),grant=grants.get(id),now=Date.now()
    if(grant&&(grant.expires<=now||grant.revision!==item?.revision))cancel(id)
    const current=item?.expires>now
    return {issued:current?item.saved:null,expiry:current?item.expires:null,authorized:grants.get(id)?.expires||null}
  }
  function issue(id) {
    check(active(id)&&ops.role(id)!=='owner','该账号不能使用人工协助恢复。',403)
    const raw=Array.from(randomBytes(24),b=>alphabet[b%32]).join('')
    const now=Date.now(),expiry=now+180*day
    cancel(id)
    run('INSERT OR REPLACE INTO ops.member_recovery VALUES(?,?,?,?,?)',id,hash(id,raw),now,expiry,randomUUID())
    notify(id,'account','已生成新的恢复码','上一份恢复码已失效。请将新码离线妥善保管。','#security')
    return {key:raw.match(/.{4}/g).join('-'),expiry}
  }
  function authorize(id) {
    const item=find(id), now=Date.now()
    check(item&&item.expires>now,'用户尚未配置有效恢复码。',409)
    check(!status(id).authorized,'本次验证尚未结束。',409)
    grants.set(id,{expires:Math.min(now+15*60000,item.expires),revision:item.revision})
  }
  function verify(input,peer) {
    const clear=guard.proof('manual-reset:'+peer)
    const name=typeof input.name==='string'?input.name.normalize('NFKC').trim().toLowerCase():''
    const id=get('SELECT id FROM main.accounts WHERE login=?',name)?.id||''
    const raw=typeof input.code==='string'&&input.code.length<=72?input.code.normalize('NFKC').toUpperCase().replace(/[\s-]/g,''):''
    const record=find(id)
    const matches=timingSafeEqual(hash(id,raw),record?.digest||Buffer.alloc(32))
    const granted=status(id).authorized
    check(matches&&granted&&active(id)&&ops.role(id)!=='owner',refused)
    const grant=grants.get(id)
    clear()
    return {id,confirm(){
      check(active(id)&&ops.role(id)!=='owner'&&status(id).authorized&&grants.get(id)===grant,refused)
    }}
  }
  return {issue,revoke,cancel,authorize,status,verify}
}

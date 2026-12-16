import { isIP } from 'node:net'
import { createHmac, randomBytes } from 'node:crypto'

// Only the bundled reverse proxy sets this header. Direct servers use their
// socket, even if a request carries an arbitrary X-Forwarded-For chain.
export function clientAddress(req, useProxy) {
  const value = useProxy && req.headers['x-swan-client-ip']
  const address = typeof value==='string' && isIP(value) ? value : req.socket.remoteAddress || ''
  return address.startsWith('::ffff:') && isIP(address.slice(7))===4 ? address.slice(7) : address
}

export function authGuard(check,now=Date.now) {
  const salt=randomBytes(32),buckets=new Map()
  let cleanAt=0
  function spend(key,count,ms) {
    const time=now()
    if(time>=cleanAt){
      for(const [id,item] of buckets)if(item.until<=time)buckets.delete(id)
      cleanAt=time+30000
    }
    const id=createHmac('sha256',salt).update(key).digest('base64url')
    let item=buckets.get(id)
    if(!item||item.until<=time){
      check(buckets.size<50000,'请求繁忙，请稍后再试。',429)
      item={left:count,until:time+ms}
      buckets.set(id,item)
    }
    check(item.left>0,'操作过于频繁，请稍后再试。',429)
    item.left--
    return ()=>{if(buckets.get(id)===item)buckets.delete(id)}
  }
  return {
    login(peer,name,signup){
      spend('all|'+peer,60,60000)
      if(signup){
        spend('register|'+peer,25,600000)
        return ()=>{}
      }
      // Failed attempts are scoped to a login and network together. A success
      // clears that counter but still counts towards the short burst limit.
      return spend('login|'+peer+'|'+name,8,600000)
    },
    proof(owner){return spend('proof|'+owner,8,600000)},
    stats(peer){spend('stats|'+peer,360,60000)},
  }
}

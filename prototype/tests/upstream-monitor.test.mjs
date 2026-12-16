import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rm } from 'node:fs/promises'
import test from 'node:test'
import { createSwanServer } from '../server.mjs'
import { upstreamMonitor } from '../src/upstream-monitor.mjs'

const first = 'a'.repeat(40)
const second = 'b'.repeat(40)
function fixture(t,request) {
  const dir = mkdtempSync(join(tmpdir(),'swan-monitor-'))
  const manifest = join(dir,'upstream.json')
  const pin=revision=>writeFileSync(manifest,JSON.stringify({repository:'https://github.com/bilalgursen/liquid-glass',revision}))
  pin(first)
  const logs=[]
  let check, interval
  const monitor=upstreamMonitor({
    manifest, enabled:true,request,log:message=>logs.push(message),
    schedule(fn,period) {
      check=fn
      interval=period
      return {unref(){}}
    },
  })
  t.after(async()=>{monitor.close();await rm(dir,{recursive:true,force:true})})
  return {monitor,pin,logs,tick:()=>check(),period:()=>interval}
}

test('仅本地启用时异步检查并每 24 小时核对一次，读取状态不额外联网',async t=>{
  let calls=0
  const task=fixture(t,async (url,opts)=>{
    calls++
    assert.equal(url,'https://api.github.com/repos/bilalgursen/liquid-glass/commits/HEAD')
    assert.ok(opts.signal instanceof AbortSignal)
    return Response.json({sha:second})
  })
  const monitor=task.monitor
  const checking=monitor.start()
  assert.equal(monitor.status().status,'checking')
  await checking
  assert.equal(task.period(),86_400_000)
  assert.equal(monitor.status().latest,second)
  assert.equal(monitor.status().updateAvailable,true)
  assert.equal(monitor.status().pin,first)
  assert.ok(Date.parse(monitor.status().checkedAt))
  assert.ok(task.logs[0].includes('/compare/'+first+'...'+second))
  monitor.start()
  monitor.status().pin='invalid'
  assert.equal(monitor.status().pin,first)
  assert.equal(calls,1)
  task.pin(second)
  await task.tick()
  assert.equal(monitor.status().status,'current')
  assert.equal(monitor.status().updateAvailable,false)
  assert.equal(calls,2)
  monitor.close()
  await task.tick()
  assert.equal(calls,2)
})

test('网络异常、超时、非法响应和缺少基线时不会沿用已同步结果',async t=>{
  const steps=[
    ()=>Response.json({sha:first}), ()=>Response.json({sha:'invalid'}),
    ()=>{throw new DOMException('timeout','TimeoutError')},
    ()=>new Response(null,{status:403}), ()=>{throw new Error('offline')},
  ]
  const {monitor,tick,pin}=fixture(t,async()=>steps.shift()())
  await monitor.start()
  assert.equal(monitor.status().status,'current')
  while(steps.length) {
    await tick()
    assert.equal(monitor.status().status,'offline')
    assert.equal(monitor.status().updateAvailable,null)
    assert.equal(monitor.status().latest,null)
  }
  pin(null)
  await tick()
  assert.equal(monitor.status().status,'unavailable')
  assert.equal(monitor.status().checkedAt,null)
})

test('关闭服务时停止未完成的请求，禁用模式不建立定时器',async t=>{
  const {monitor,logs}=fixture(t,(_,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(options.signal.reason))
  }))
  const done=monitor.start()
  monitor.close()
  await done
  assert.equal(logs.length,0)
  const disabled=upstreamMonitor({request:assert.fail,schedule:assert.fail})
  disabled.start()
  assert.equal(disabled.status().status,'disabled')
  disabled.close()
})

test('本机测试服务与公网模式的状态接口只读且不发起上游检查',async t=>{
  for (const domain of ['', 'ui.example.org']) {
    const server=createSwanServer({database:':memory:',publicOrigin:domain?'https://'+domain:''})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    const port=server.address().port
    const get=method=>new Promise((resolve,reject)=>{
      const req=request({method,port,host:'127.0.0.1',headers:{host:domain||'127.0.0.1:'+port},path:'/api/upstream/liquid-glass'},res=>{
        let raw=''
        res.setEncoding('utf8')
        res.on('data',part=>{raw+=part})
        res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}))
      })
      req.on('error',reject).end()
    })
    const result=await get('GET')
    assert.equal(result.status,200)
    const {pin}=result.data
    assert.deepEqual(result.data,{pin,status:'disabled',checkedAt:null,latest:null,updateAvailable:null})
    assert.equal((await get('POST')).status,405)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { asyncEngine, asyncGlass } from '../scripts/async-glass.ts'

const path = '/src/components/liquid-glass/engine.ts'
const source = readFileSync(new URL('..' + path, import.meta.url), 'utf8')
const patched = asyncEngine(source)

test('上游引擎与着色器必须保持原样。只处理站点客户端，不处理源码、原文、服务端或未经复核的更新', () => {
  const notices=[]
  const transform=(name, id, text=source) => asyncGlass().transform.call({
    environment:{name},warn:note=>notices.push(note)
  },text,id)
  assert.ok(patched, 'Review scripts/async-glass.ts against the new upstream version')
  assert.equal(transform('client',path).code,patched)
  assert.equal(transform('client',String.raw`D:\site\src\components\liquid-glass\engine.ts`).code,patched)
  assert.equal(transform('client',path+'?raw'),undefined)
  assert.equal(transform('ssr',path),undefined)
  assert.equal(transform('client',path,source+'\n// Next upstream commit'),undefined)
  assert.equal(notices.length,1)
  assert.equal(asyncEngine(source.replace(/\r?\n/g,'\r\n')),patched)
  const shader=s=>s.slice(0,s.indexOf('function createEngine()')).replace(/\r\n/g,'\n')
  assert.equal(shader(patched),shader(source))
})

test('只对邻近同层镜片检查融合，列表静态回退不响应鼠标光照', () => {
  assert.ok(patched.includes('if (b === a) continue'))
  assert.ok(patched.includes('if (k > 0.05 && !a.host.contains(b.host) && !b.host.contains(a.host) && plane(a.host) === plane(b.host))'))
  assert.ok(patched.includes("host.closest('dialog,[role=\"dialog\"]"))
  assert.ok(patched.includes("closest?.('.sw-poster[inert]')"))
  assert.ok(patched.includes('still || stills.has(v)'))
  assert.ok(patched.includes('relight && !stills.has(v)'))
})

test('缩放修正仅用于列表静态回退，交互触发器继续按原始条件测量', () => {
  const popup = '/src/components/liquid-glass/glass-popup.tsx'
  const original = readFileSync(new URL('..' + popup, import.meta.url), 'utf8')
  const notices = []
  const transform = (name, id, text=original) => asyncGlass().transform.call({
    environment:{name}, warn:note=>notices.push(note)
  },text,id)
  const code = transform('client',popup).code
  assert.ok(code.includes("poster = !!el.closest('.sw-poster[inert] .sw-sample')"))
  assert.ok(code.includes('!poster && sc === 1 && stretch.x === 1 && stretch.y === 1 ? r'))
  assert.equal(transform('ssr',popup),undefined)
  assert.equal(transform('client',popup+'?raw'),undefined)
  assert.equal(transform('client',popup,original+'\n// upstream'),undefined)
  assert.equal(notices.length,1)
})

// Observe the scheduling contract without needing a graphics driver on CI.
function renderer({parallel=true,success=true,webgl=true,card=false,software=false}={}) {
  const frames=[],timers=[],checks=[],samplers=[]
  const state={done:false,stopped:false,readable:0,validated:0,freed:0}
  const ignore=()=>{}
  const gl=new Proxy({
    LINK_STATUS:35714, COMPILE_STATUS:35713,
    getExtension:name=>name==='KHR_parallel_shader_compile'&&parallel?{COMPLETION_STATUS_KHR:37297}:null,
    getProgramParameter(_program,parameter) {
      checks.push(parameter)
      if(parameter===37297)return state.done
      assert.ok(!parallel||state.done,'a cold LINK_STATUS would stall the main thread')
      return success
    },
    getShaderParameter:()=>true,
    getAttribLocation:()=>0,
    getUniformLocation(_prog,name) {
      assert.ok(!parallel||state.done,'a sampler queried before the link finished')
      samplers.push(name)
    },
    createTexture:()=>({}),createProgram:()=>({}),createShader:()=>({}),createFramebuffer:()=>({}),
    FRAMEBUFFER_COMPLETE:36053,
    checkFramebufferStatus(){state.validated++;return 36053},
    deleteTexture(){state.freed++},
    isContextLost:()=>state.stopped,
  },{get:(object,key)=>key in object?object[key]:ignore})
  const runtime={
    window:{
      setTimeout:fn=>timers.push(fn),addEventListener:ignore,
      frameElement:{hasAttribute:key=>card && key==='data-swan-card'},
      matchMedia:()=>({matches:false,addEventListener:ignore}),
    },
    document:{
      documentElement:{addEventListener:ignore},
      createElement:()=>({
        getContext(kind,opts) {
          if(kind==='webgl2')return webgl && !(software && opts.failIfMajorPerformanceCaveat) ? gl : null
          if(opts?.willReadFrequently)state.readable++
          return {}
        },
        addEventListener:ignore,
      }),
      addEventListener:ignore,
    },
    MutationObserver:class { observe(){} },
    requestAnimationFrame:fn=>frames.push(fn),
    performance:{now:()=>0},
  }
  const js=stripTypeScriptTypes(patched).replace(/^export /gm,'')
  runInNewContext(js+'\nglobalThis.getEngine=getGlassEngine',runtime)
  return {engine:runtime.getEngine(),get:runtime.getEngine,checks,samplers,frames,timers,state}
}

test('临时卡片在软件渲染时使用上游样式回退，硬件和详情页不受影响',()=>{
  assert.equal(renderer({software:true,card:true}).engine,null)
  assert.ok(renderer({software:true}).engine)
  assert.ok(renderer({card:true}).engine)
})

test('编译期间为按钮与滑块保留交互驱动，不同步等待 GPU，完成后绑定原有采样器',()=>{
  const {engine,get,frames,timers,checks,samplers,state}=renderer()
  assert.equal(get(),engine)
  assert.deepEqual(checks,[])
  assert.deepEqual(samplers,[])
  assert.ok(state.readable>=3,'Reflection thumbnail, glance and color probe should be CPU-readable')
  let ticks=0
  engine.drive(()=>{ticks++;return false})
  for(const callback of frames.splice(0))callback(16)
  assert.equal(ticks,1)
  assert.deepEqual(checks,[37297])
  assert.deepEqual(samplers,[])
  state.done=true
  timers.shift()()
  assert.deepEqual(checks,[37297,37297,35714,35714])
  assert.deepEqual(samplers,['uBack','uFront','uAround','uFrostPic','uFrostPass','uWas','uNext','uMix'])
  assert.equal(state.validated,1)
  assert.equal(state.freed,1)
  assert.equal(timers.length,0)
  assert.equal(get(),engine)
})

test('无 WebGL2、无并行编译扩展、编译错误和 context lost 均可安全回退',()=>{
  assert.equal(renderer({webgl:false}).engine,null)
  const sync=renderer({parallel:false})
  assert.deepEqual(sync.checks,[35714])
  assert.equal(sync.samplers.length,5)
  assert.equal(renderer({parallel:false,success:false}).engine,null)
  const fail=renderer({success:false})
  fail.state.done=true
  fail.frames.shift()()
  assert.equal(fail.get(),null)
  assert.deepEqual(fail.samplers,[])
  const lost=renderer()
  lost.state.stopped=true
  lost.frames.shift()()
  assert.deepEqual(lost.checks,[])
  assert.equal(lost.timers.length,0)
})

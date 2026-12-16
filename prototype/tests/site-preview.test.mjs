import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createSitePreviewCompiler, SitePreviewError, defaultSitePreviewCompiler,
  sitePolicy, sitePreview,
} from '../src/site-preview.mjs'
import { assetPolicy } from '../src/frame-layout.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
async function until(check, limit = 200) {
  for (let i = 0; i < limit; i++) {
    if (check()) return
    await tick()
  }
  throw new Error('测试等待条件超时。')
}

test('网站预览只允许本地媒体与离线脚本，不再放行任意 HTTPS 外联', () => {
  const directives = sitePolicy.split('; ')
  assert.ok(directives.includes('sandbox allow-scripts'))
  assert.ok(directives.includes("default-src 'none'"))
  assert.ok(directives.includes("frame-ancestors 'self'"))
  assert.ok(directives.includes("form-action 'none'"))
  assert.ok(directives.includes("base-uri 'none'"))
  for (const type of ['img','media','font','connect']) assert.ok(directives.includes(type+'-src data: blob:'))
  assert.ok(directives.includes("style-src 'unsafe-inline'"))
  assert.ok(directives.includes('worker-src blob:'))
  assert.ok(directives.includes("navigate-to 'none'"))
  assert.doesNotMatch(sitePolicy, /https?:\/\/|(^|[ ;])\*/)
  assert.equal(sitePolicy.includes("'unsafe-eval'"), false)
  const script = directives.find(rule=>rule.startsWith('script-src '))
  assert.ok(script.includes("'unsafe-inline'"))
  assert.doesNotMatch(script, /https:|data:|'unsafe-eval'|'self'|\*/)
  const runtime = assetPolicy(sitePolicy, 'https://swan.example.com', 'https://assets.example.com/swan/')
  for (const rule of runtime.split('; ').filter(rule => /^(?:img|media|font|connect)-src /.test(rule))) {
    const origins = rule.match(/https?:\/\/[^\s;]+/g) || []
    assert.ok(origins.every(origin => origin.startsWith('https://swan.example.com/preview-assets/') ||
      origin === 'https://assets.example.com/swan/'))
  }
})

test('网站预览使用本地样式和动效依赖，保留原始图片链接和正文', async () => {
  const sample = '<!doctype html><title>Scene</title><script src="https://cdn.tailwindcss.com"></script>'+
    '<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js"></script>'+
    '<main class="grid p-4"><img src="https://images.example.org/scene.jpg">Hello</main>'
  const html = await sitePreview(sample)
  assert.match(html,/\.p-4\s*\{/)
  assert.match(html,/\.grid\s*\{/)
  assert.match(html,/gsap/i)
  assert.match(html,/https:\/\/images.example.org\/scene.jpg/)
  assert.match(html,/Hello/)
  assert.doesNotMatch(html,/<script\b[^>]* src=/i)
  assert.equal(await sitePreview(sample), html)
})

test('网站预览只解析白名单包和内嵌模块，JSX 可离线转译', async () => {
  const child = Buffer.from('export const label = "Swan gallery"').toString('base64')
  const html = await sitePreview('<script type="importmap">'+JSON.stringify({imports:{part:'data:text/javascript;base64,'+child}})+'</script>'+
    '<script type="module">import {Vector2} from "three"; import {label} from "part"; window.scene=[new Vector2(),label]</script>'+
    '<script type="text/babel">const demo=<button>Save</button></script>')
  assert.doesNotMatch(html,/importmap|data:text\/javascript|<button>|text\/babel/)
  assert.match(html,/React\.createElement/)
  assert.match(html,/Swan gallery/)
  assert.match(html,/window.scene/)
})

test('网站预览隔离不可用脚本，个别依赖缺失时原页面仍在', async () => {
  const html=await sitePreview('<base href="https://example.com/"><meta http-equiv="refresh" content="1">'+
    '<script src="https://example.com/action.js"></script>'+
    '<script type="module">import unavailable from "./missing"; console.log(unavailable)</script>'+
    '<script>window.sample="inline"</script><main>Content</main>')
  assert.doesNotMatch(html, /http-equiv|<base\b|example.com|\.\/missing/)
  assert.match(html,/window.sample="inline"/)
  assert.match(html,/<main>Content<\/main>/)
})

test('只为作品集滚动带补齐缺失的装饰图，不替换真实作品或其他页面图片', async () => {
  const gif='https://motionsites.ai/assets/hero-space-voyage-preview-eECLH3Yc.gif'
  const project='https://images.example.org/project.jpg'
  const html=await sitePreview('<div id="marqueeRow2"></div><script>function createMarqueeTiles(){return ["'+gif+'"]}</script><img src="'+project+'">')
  assert.ok(html.includes(project))
  assert.ok(!html.includes(gif))
  const uri = html.match(/data:image\/svg\+xml;base64,([\w/+=]+)/)[1]
  assert.match(Buffer.from(uri,'base64').toString(),/Space Voyage/)
  assert.ok((await sitePreview('<img src="'+gif+'">')).includes(gif))
})

test('同输入并发只编译一次，完成后的结果进入 LRU 缓存', async () => {
  let calls = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const compiler = createSitePreviewCompiler({
    compile: async html => {
      calls++
      await gate
      return '<main>'+html+'</main>'
    },
  })
  const first = compiler.preview('<p>same</p>')
  const second = compiler.preview('<p>same</p>')
  await until(() => calls === 1)
  release()
  assert.deepEqual(await Promise.all([first, second]), ['<main><p>same</p></main>', '<main><p>same</p></main>'])
  assert.equal(calls, 1)
  assert.equal(await compiler.preview('<p>same</p>'), '<main><p>same</p></main>')
  assert.equal(calls, 1)
  assert.equal(compiler.stats().coalesced, 1)
  assert.equal(compiler.stats().hits, 1)
  assert.equal(compiler.stats().stored, 1)
})

test('不同站点并发受限，队列满时返回有状态码的可公开错误', async () => {
  let active = 0
  let peak = 0
  const releases = []
  const compiler = createSitePreviewCompiler({
    maxConcurrent: 2, maxQueue: 1, queueTimeoutMs: 0,
    compile: async html => {
      active++
      peak = Math.max(peak, active)
      await new Promise(resolve => releases.push(resolve))
      active--
      return '<p>'+html+'</p>'
    },
  })
  const first = compiler.preview('a')
  const second = compiler.preview('b')
  const third = compiler.preview('c')
  await until(() => releases.length === 2)
  assert.equal(peak, 2)
  assert.equal(compiler.stats().queued, 1)
  await assert.rejects(compiler.preview('d'), error => {
    assert.ok(error instanceof SitePreviewError)
    assert.equal(error.code, 'compile_busy')
    assert.equal(error.status, 503)
    assert.equal(error.expose, true)
    return true
  })
  releases.shift()()
  await until(() => releases.length === 2)
  assert.equal(peak, 2)
  while (releases.length) releases.shift()()
  assert.deepEqual(await Promise.all([first, second, third]), ['<p>a</p>', '<p>b</p>', '<p>c</p>'])
  await until(() => compiler.stats().active === 0)
})

test('编译超时会中止等待且工作槽保持到真实任务结束', async () => {
  let release
  const compiler = createSitePreviewCompiler({
    maxConcurrent: 1, taskTimeoutMs: 15,
    compile: () => new Promise(resolve => { release = resolve }),
  })
  await assert.rejects(compiler.preview('slow'), error => {
    assert.equal(error.code, 'compile_timeout')
    assert.equal(error.status, 504)
    assert.equal(error.retryAfter, 1)
    return true
  })
  assert.equal(compiler.stats().active, 1)
  release('<p>late</p>')
  await until(() => compiler.stats().active === 0)
})

test('排队超时与编译异常都会清理等待状态，后续请求仍可重试', async () => {
  let release
  const queued = createSitePreviewCompiler({
    maxConcurrent: 1, maxQueue: 1, queueTimeoutMs: 12, taskTimeoutMs: 0,
    compile: () => new Promise(resolve => { release = resolve }),
  })
  const running = queued.preview('running')
  await until(() => typeof release === 'function')
  const waiting = queued.preview('waiting')
  await assert.rejects(waiting, error => {
    assert.equal(error.code, 'compile_queue_timeout')
    assert.equal(error.status, 503)
    return true
  })
  release('<main>done</main>')
  assert.equal(await running, '<main>done</main>')
  await until(() => queued.stats().active === 0 && queued.stats().queued === 0)

  let calls = 0
  const retry = createSitePreviewCompiler({
    compile: async () => {
      calls++
      if (calls === 1) throw new Error('first build failed')
      return '<main>retried</main>'
    },
  })
  await assert.rejects(retry.preview('same'), /first build failed/)
  assert.equal(retry.stats().inflight, 0)
  assert.equal(retry.stats().active, 0)
  assert.equal(await retry.preview('same'), '<main>retried</main>')
  assert.equal(calls, 2)
})

test('取消单个等待不终止其他调用方共享的编译', async () => {
  let calls = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const compiler = createSitePreviewCompiler({
    compile: async () => { calls++; await gate; return '<main>ready</main>' },
  })
  const controller = new AbortController()
  const cancelled = compiler.preview('shared', {signal: controller.signal})
  const live = compiler.preview('shared', {signal: new AbortController().signal})
  await until(() => calls === 1)
  controller.abort()
  await assert.rejects(cancelled, error => error.code === 'compile_aborted' && error.status === 499)
  release()
  assert.equal(await live, '<main>ready</main>')
  assert.equal(calls, 1)
})

test('输入、输出和缓存都有明确上限并维持 LRU 淘汰', async () => {
  const oversizedInput = createSitePreviewCompiler({maxInputBytes: 1024})
  await assert.rejects(oversizedInput.preview('x'.repeat(1025)), error => {
    assert.equal(error.code, 'input_too_large')
    assert.equal(error.status, 413)
    return true
  })
  const oversizedOutput = createSitePreviewCompiler({
    maxOutputBytes: 1024,
    compile: async () => '<main>'+'x'.repeat(1025)+'</main>',
  })
  await assert.rejects(oversizedOutput.preview('small'), error => {
    assert.equal(error.code, 'result_too_large')
    assert.equal(error.status, 413)
    return true
  })
  const calls = new Map()
  const bounded = createSitePreviewCompiler({
    maxCacheEntries: 2, maxCacheBytes: 512,
    compile: async html => {
      calls.set(html, (calls.get(html) || 0) + 1)
      return '<main>'+html+'</main>'
    },
  })
  await bounded.preview('a')
  await bounded.preview('b')
  await bounded.preview('a')
  await bounded.preview('c')
  assert.equal(bounded.stats().cacheEntries, 2)
  assert.equal(bounded.stats().evictions, 1)
  await bounded.preview('a')
  await bounded.preview('b')
  assert.equal(calls.get('a'), 1)
  assert.equal(calls.get('b'), 2)
  assert.equal(calls.get('c'), 1)
})

test('源码作用域隔离缓存并清理默认编译器内存', async () => {
  let calls = 0
  const compiler = createSitePreviewCompiler({compile: async () => { calls++; return '<main>ok</main>' }})
  await compiler.preview('same', {scope:'/sites?item=one'})
  await compiler.preview('same', {scope:'/sites?item=two'})
  await compiler.preview('same', {scope:'/sites?item=one'})
  assert.equal(calls, 2)
  assert.equal(compiler.stats().hits, 1)
  compiler.clear()
  assert.equal(compiler.stats().cacheEntries, 0)
  defaultSitePreviewCompiler.clear()
})

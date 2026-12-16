import { termsVersion } from '../src/community-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createSwanServer } from '../server.mjs'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'swan-workspace-'))
  const options = {dist: dir, site: join(dir,'site'), database: join(dir, 'test.db'), roadmap: join(dir,'roadmap.json')}
  await writeFile(join(dir, 'index.html'), '<title>首页</title>')
  await writeFile(join(dir, 'dashboard.html'), '<title>工作台</title>')
  let server
  const close = async () => {
    if (!server?.listening) return
    const stopped = once(server, 'close')
    server.close()
    await stopped
  }
  const open = async () => {
    await close()
    server = createSwanServer(options)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
  }
  const origin = () => 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    await close()
    await rm(dir, {recursive:true, force:true, maxRetries:3})
  })
  await open()
  function client() {
    let cookie
    let account
    return async (action, data, extra = {}) => {
      const headers = {'Content-Type':'application/json', Origin:origin(), ...extra}
      if (cookie) headers.Cookie = cookie
      const method = action === 'me' ? 'GET' : action === 'state' ? 'PATCH' : 'POST'
      if (cookie && account && extra['X-Swan-Account'] === undefined) headers['X-Swan-Account'] = account
      const resp = await fetch(origin() + '/api/' + action, {headers, method, body:JSON.stringify(action==='register'?{consent:termsVersion,...data}:data)})
      const result = await resp.json()
      assert.equal(resp.status, 200, result.error)
      if (result.user?.id) account = result.user.id
      if (action === 'logout') account = null
      const nextCookie = resp.headers.get('set-cookie')
      if (nextCookie) cookie = nextCookie.split(';')[0]
      return result
    }
  }
  return {origin, client, restart:open,roadmap:options.roadmap,site:options.site}
}

test('多语言文档、组件依赖和用户工作台共用本机地址',async t=>{
  const f=await fixture(t)
  await mkdir(join(f.site,'ja','docs'),{recursive:true})
  await writeFile(join(f.site,'index.html'),'<html lang="zh">')
  await writeFile(join(f.site,'ja','docs','button.html'),'ボタン')
  await writeFile(join(f.site,'ja','404.html'),'ページが見つかりません')
  await writeFile(join(f.site,'kit.js'),'void 0')
  await f.restart()
  const read=path=>fetch(f.origin()+path)
  assert.equal(await (await read('/')).text(),'<html lang="zh">')
  assert.equal(await (await read('/ja/docs/button?preview=1')).text(),'ボタン')
  assert.equal(await (await read('/ja/docs/button.html')).text(),'ボタン')
  assert.match((await read('/kit.js')).headers.get('content-type'),/javascript/)
  assert.match(await (await read('/dashboard')).text(),/工作台/)
  assert.equal((await read('/ja/missing')).status,404)
  assert.equal((await read('/api/me')).status,200)
})

// Include non-UTF-8 bytes so a text conversion would break the range checks.
const filmBytes = Buffer.from([0, 0xff, 0x80, 3, 0, 5, 6, 0x90, 8, 9])

async function filmFixture(t) {
  const f = await fixture(t)
  const dir = join(f.site, 'film')
  await mkdir(dir, {recursive:true})
  await writeFile(join(f.site, 'index.html'), '<title>首页</title>')
  await writeFile(join(f.site, '404.html'), '未找到页面')
  await writeFile(join(dir, 'swan-ui.mp4'), filmBytes)
  await writeFile(join(dir, 'swan-ui.zh.vtt'), 'WEBVTT\n\n00:00.000 --> 00:01.000\n天鹅\n')
  await writeFile(join(dir, 'swan-ui.txt'), '天鹅')
  await writeFile(join(dir, 'swan-ui.webp'), 'poster')
  await f.restart()
  return (ext, options) => fetch(f.origin() + '/film/swan-ui.' + ext, options)
}

test('宣传片、字幕、文字稿和封面使用对应媒体类型并支持缓存校验', async t => {
  const read = await filmFixture(t)
  for (const [ext, mime] of [
    ['mp4', 'video/mp4'], ['zh.vtt', 'text/vtt; charset=utf-8'],
    ['txt', 'text/plain; charset=utf-8'], ['webp', 'image/webp']
  ]) {
    const response = await read(ext + '?v=1')
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), mime)
    assert.match(response.headers.get('cache-control'), /^public, max-age=\d+/)
    const body = Buffer.from(await response.arrayBuffer())
    if (ext === 'zh.vtt') assert.match(body.toString(), /^WEBVTT[\s\S]*天鹅/)
    if (ext === 'mp4') assert.deepEqual(body, filmBytes)
    const head = await read(ext, {method:'HEAD'})
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), String(body.length))
    assert.equal(await head.text(), '')
    const etag = response.headers.get('etag')
    assert.ok(etag)
    assert.equal((await read(ext, {headers:{'If-None-Match':etag}})).status, 304)
  }
  const missing = await read('missing.mp4')
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')
  assert.equal((await read('mp4', {method:'POST'})).status, 405)
})

test('宣传片拖动进度时支持首尾、开放和越界字节范围', async t => {
  const read = await filmFixture(t)
  const head = await read('mp4', {method:'HEAD', headers:{Range:'bytes=0-1'}})
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  assert.equal(head.headers.get('content-length'), '10')
  const etag = head.headers.get('etag')
  for (const [range, start, end] of [
    ['0-1',0,1], ['3-3',3,3], ['6-',6,9], ['-3',7,9], ['-30',0,9], ['8-30',8,9]
  ]) {
    const response = await read('mp4', {headers:{Range:'bytes=' + range, 'If-Range':etag}})
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('content-type'), 'video/mp4')
    assert.equal(response.headers.get('content-range'), `bytes ${start}-${end}/10`)
    assert.equal(response.headers.get('content-length'), String(end - start + 1))
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), filmBytes.subarray(start, end + 1))
  }
  for (const range of ['10-', '8-7', '-0', '-', '0-1,3-4']) {
    const response = await read('mp4', {headers:{Range:'bytes=' + range}})
    assert.equal(response.status, 416)
    assert.equal(response.headers.get('content-range'), 'bytes */10')
    assert.equal(await response.text(), '')
  }
  const changed = await read('mp4', {headers:{Range:'bytes=5-', 'If-Range':'"old"'}})
  assert.equal(changed.status, 200)
  assert.deepEqual(Buffer.from(await changed.arrayBuffer()), filmBytes)
})

test('上新清单保存后无需重启即可显示新进展',async t=>{
  const f=await fixture(t)
  for(const status of ['planned','active','done']){
    const tasks=[{name:'体验示例',status}]
    await writeFile(f.roadmap,JSON.stringify(tasks))
    const resp=await fetch(f.origin()+'/api/roadmap')
    assert.equal(resp.status,200)
    assert.deepEqual(await resp.json(),tasks)
  }
})

test('文档和工作台共用真实组件的收藏、最近浏览和登录状态', async t => {
  const f = await fixture(t)
  const client = f.client()
  const account = { name: '组件收藏测试', password: randomUUID() }
  await client('register', account)
  await client('state', {visit:'date-reel'})
  await client('state', {visit:'dialog', bookmark:'dialog'})
  const state = await client('state', {visit:'date-reel', bookmark:'dropdown-menu'})
  assert.deepEqual(state.state.saved, ['dropdown-menu', 'dialog'])
  assert.deepEqual(state.state.recent, ['date-reel', 'dialog'])
  await client('logout')
  assert.deepEqual((await client('login', account)).state, state.state)
  assert.deepEqual((await client('state', {bookmark:'dialog'})).state.saved, ['dropdown-menu'])
})

test('社区组件与灵感共用收藏和历史，热门只给出足够多人收藏的条目', async t => {
  const f = await fixture(t)
  const popular = async () => (await fetch(f.origin() + '/api/popular')).json()
  const accounts = [f.client(), f.client(), f.client()]
  for (const client of accounts) {
    await client('register', { name: randomUUID().slice(0, 12), password: randomUUID() })
    assert.deepEqual((await client('me')).state.saved, [])
    assert.deepEqual(await popular(), [])
    await client('state', {visit:'sample-glass-sign-in', bookmark:'sample-glass-sign-in'})
  }
  const a = accounts[0]
  const {state} = await a('state', {visit:'scene-login', bookmark:'scene-login'})
  assert.deepEqual(state.recent, ['scene-login', 'sample-glass-sign-in'])
  assert.deepEqual(state.saved, state.recent)
  assert.deepEqual(await popular(), ['sample-glass-sign-in'])
  await a('state', {bookmark:'sample-glass-sign-in'})
  assert.deepEqual(await popular(), [])
})

test('首页与工作台各自显示对应页面', async t => {
  const f = await fixture(t)
  for (const path of ['/', '/index.html', '/dashboard', '/dashboard/', '/dashboard.html?view=saved']) {
    const resp = await fetch(f.origin() + path)
    assert.equal(resp.status, 200)
    assert.match(resp.headers.get('content-type'), /^text\/html/)
    const title = path.startsWith('/dashboard') ? '工作台' : '首页'
    assert.equal(await resp.text(), '<title>' + title + '</title>')
  }
})

test('两个账号的收藏、最近、免费资源与显示设置分开保存，退出后可重新登录', async t => {
  const f = await fixture(t)
  const a = f.client(), b = f.client()
  const first = {name:'天鹅测试甲', password:randomUUID()}
  const second = {name:'天鹅测试乙', password:randomUUID()}
  const initial = {saved:[], recent:[], resources:['glass','studio'], preferences:{}}
  assert.deepEqual(await a('me'), {user:null})
  const aInitial = await a('register', first)
  assert.equal(aInitial.user.name, first.name)
  assert.deepEqual(aInitial.state, initial)
  const aNext = await a('state', {saved:['tabs'], resources:['glass','studio','orbit'], preferences:{dark:true, order:['studio','glass','orbit']}})
  const aLast = await a('state', {recent:['button','switch'], preferences:{expanded:false}})
  assert.deepEqual(aLast.state, {...aNext.state, recent:['button','switch'], preferences:{...aNext.state.preferences, expanded:false}})
  const bInitial = await b('register', second)
  assert.notEqual(aInitial.user.id, bInitial.user.id)
  assert.deepEqual(bInitial.state, initial)
  const bNew = await b('state', {saved:['dune'], recent:['aqua'], resources:['slider'], preferences:{pinned:true}})
  assert.deepEqual(await a('me'), aLast)
  assert.deepEqual(await b('me'), bNew)
  assert.deepEqual(await a('logout'), {user:null})
  assert.deepEqual(await a('me'), {user:null})
  await f.restart()
  assert.deepEqual(await b('me'), bNew)
  assert.deepEqual(await a('login', first), aLast)
  const reduced = await a('state', {resources:['glass','studio']})
  assert.deepEqual(reduced.state.resources, initial.resources)
  assert.deepEqual(reduced.state.saved, ['tabs'])
  assert.deepEqual(await b('me'), bNew)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createSwanServer } from '../server.mjs'
import { compileStats } from '../src/compile-service.mjs'
import { termsVersion } from '../src/community-store.mjs'
import { readProject } from '../../liquid-glass/src/site/space/lab-project.ts'

const path = '/api/generation'
const work = {title:'Mock buttons', format:'code', origin:'original', kind:'component',
  code:'export default function App(){return <button>Test</button>}'}

async function fixture(t, enabled) {
  const previous = {SWAN_GENERATION:process.env.SWAN_GENERATION, NODE_ENV:process.env.NODE_ENV}
  let app
  try {
    if (enabled) process.env.SWAN_GENERATION = 'mock'
    else delete process.env.SWAN_GENERATION
    process.env.NODE_ENV = 'test'
    app = createSwanServer({database:':memory:',opsFile:':memory:',libraryFile:':memory:',
      motionFile:':memory:',publicOrigin:'',webSources:'',publicSources:''})
  } finally {
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => new Promise(resolve => app.close(resolve)))
  const origin = 'http://127.0.0.1:' + app.address().port
  let cookie = '', id = ''
  function request(url, body, extra) {
    return fetch(origin + url, {method:body ? 'POST' : 'GET',
      headers:{cookie,origin,'Content-Type':'application/json','X-Swan-Account':id,...extra},
      body:JSON.stringify(body)})
  }
  async function api(url, body, status = 200, extra) {
    const res = await request(url, body, extra)
    assert.equal(res.status, status, url)
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    return res.json()
  }
  await api(path, undefined, 401)
  const auth = await api('/api/register', {name:'MockAuthor',password:randomUUID(),consent:termsVersion})
  id = auth.user.id
  return {api,request}
}

test('generation HTTP is disabled by default, never added to the read-only AI or MCP routes', async t => {
  const {api} = await fixture(t, false)
  assert.deepEqual(await api(path), {enabled:false})
  await api(path + '?sources=1', undefined, 404)
  await api(path, {action:'start'}, 404)
  await api('/api/ai/generation', undefined, 404)
  await api('/api/ai/search', {action:'start'}, 405)
})

test('generation HTTP streams real phases, cancels, rejects, expires and writes only a confirmed version', async t => {
  const clock = Date.now
  let jump = 0
  t.mock.method(Date, 'now', () => clock() + jump)
  const {api,request} = await fixture(t, true)
  const saved = await api('/api/studio', {action:'save',work})
  const current = () => api('/api/studio?item=' + saved.id)
  const config = await api(path)
  assert.equal(config.enabled, true)
  const {sources} = await api(path + '?sources=1&locale=en')
  const source = sources.find(item => item.id === 'button')
  assert.equal(source.license, 'MIT')
  const input = {action:'start', id:saved.id, version:saved.version, key:randomUUID(),
    source:source.id, edition:source.edition, goal:'focus',locale:'en'}
  await api(path, input, 409, {'X-Swan-Account':'other'})
  await api(path, input, 403, {origin:'https://other.invalid'})
  const first = await api(path, input)
  assert.equal((await api(path, input)).task, first.task)
  assert.equal((await api(path)).usage.used, 1)
  const events = task => request(path + '?task=' + task + '&events=1')
  const progress = await events(first.task)
  assert.match(progress.headers.get('content-type'), /ndjson/)
  const reader = progress.body.pipeThrough(new TextDecoderStream()).getReader()
  const packet = await reader.read()
  assert.match(packet.value, /queued/)
  assert.ok(!packet.done)
  assert.equal((await api(path, {action:'cancel',task:first.task})).phase, 'cancelled')
  let rest = ''
  for (;;) {
    const {done,value} = await reader.read()
    if (done) break
    rest += value
  }
  assert.match(rest, /cancelled/)
  assert.doesNotMatch(packet.value + rest, /button|cookie|password|App|MockAuthor/i)
  async function ready() {
    const {task} = await api(path, {...input,key:randomUUID()})
    const lines = (await (await events(task)).text()).trim().split('\n').map(row => JSON.parse(row))
    assert.deepEqual(lines.map(r => r.phase), ['queued','generating','compiling','ready'])
    const result = await api(path + '?task=' + task)
    assert.deepEqual(result.source, source)
    assert.ok(result.deps.includes('react'))
    assert.equal(result.patch.path, 'swan-suggestion.css')
    assert.match(result.patch.added, /focus-visible/)
    assert.doesNotMatch(JSON.stringify(result), /function App|runtimeId|__swanGuard/)
    return result
  }
  const before = compileStats().workerTasks
  const discarded = await ready()
  assert.ok(compileStats().workerTasks > before, 'Generation must compile in a worker even with local previews')
  const confirm = ({task,proof}) => ({action:'confirm',task,proof})
  assert.equal((await api(path, {action:'reject',task:discarded.task})).phase, 'rejected')
  await api(path, confirm(discarded), 409)
  const late = await ready()
  jump += 310000
  await api(path, confirm(late), 410)
  assert.equal((await current()).version, 1)
  const next = await ready()
  await api(path, {...confirm(next),code:'unreviewed'}, 400)
  await api(path, {...confirm(next),proof:randomUUID()}, 403)
  assert.equal((await current()).code, work.code)
  const submitted = await api(path, confirm(next))
  assert.equal(submitted.saved.version, 2)
  assert.deepEqual(await api(path, confirm(next)), submitted)
  const draft = await current()
  assert.equal(draft.status, 'draft')
  assert.equal(draft.code, submitted.code)
  const files = readProject(draft.code).files
  assert.equal(files[0].content, work.code)
  assert.deepEqual(files[1], {path:next.patch.path,content:next.patch.added})
  const old = await api('/api/studio', {action:'history',id:saved.id,revision:1})
  assert.equal(old.code, work.code)
  const restored = await api('/api/studio', {action:'save',id:saved.id,version:2,work:{...work,code:old.code}})
  assert.equal(restored.version, 3)
  assert.equal((await current()).code, work.code)
})

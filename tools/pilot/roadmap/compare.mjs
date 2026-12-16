// Run the original Node handler and the optional Go reader sequentially on loopback.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { checkRoutes } from './routes.mjs'

const cwd = import.meta.dirname
const url = 'http://127.0.0.1:4553/api/roadmap'
const windows = process.platform === 'win32'
const contentType = 'application/json; charset=utf-8'
const tasks = Array.from({ length: 14 }, (_, i) => ({
  status: ['planned', 'done', 'active'][i % 3], ignored: i, name: ' 项目 <' + (14 - i) + '> & 🦢 ',
}))
const raw = JSON.stringify(tasks)
const projection = tasks.map(({ name, status }) => ({ name, status }))
const invalid = { error: '进展清单暂时不可用' }
const absent = { error: '未找到页面' }
const cases = [
  ['正常', raw, 200, projection],
  ['BOM', '\uFEFF' + raw, 200, projection],
  ['空数组', '[]', 503, invalid],
  ['无效状态', '[{"name":"A","status":"done"},{"name":"B","status":"unknown"}]', 503, invalid],
  ['空白标题', '[{"name":"　\uFEFF","status":"active"}]', 503, invalid],
  ['字段大小写', '[{"Name":"A","status":"planned"}]', 503, invalid],
  ['非字符串', '[{"name":1,"status":"done"}]', 503, invalid],
  ['非数组', '{}', 503, invalid],
  ['语法错误', '[', 500, { error: '服务暂时不可用，请稍后重试' }],
  ['缺文件', null, 503, { error: '请先运行 npm run build 生成页面' }],
  ['恢复文件', raw, 200, projection],
  ...['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'].map(method =>
    [method, raw, 404, method === 'HEAD' ? null : absent, method]),
]

async function request(method = 'GET') {
  const response = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(5000) })
  return {
    status: response.status,
    type: response.headers.get('content-type'),
    cache: response.headers.get('cache-control'),
    body: await response.text(),
  }
}

async function contracts(file) {
  const results = []
  for (const [label, input, status, expected, method] of cases) {
    if (input === null) await rm(file)
    else await writeFile(file, input)
    const response = await request(method)
    // Comparing the JSON text also detects extra fields and key or array reordering.
    assert.deepEqual(response, {
      status, type: contentType, cache: 'no-store', body: expected ? JSON.stringify(expected) : '',
    }, label)
    results.push(response)
  }
  return results
}

// Query the server PID only. Keep the OS command outside the measured interval.
function rssMiB(pid) {
  const bytes = windows
    ? Number(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(Get-Process -Id ' + pid + ').WorkingSet64'], { windowsHide: true }))
    : Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)])) * 1024
  assert.ok(Number.isFinite(bytes) && bytes > 0, '无法读取服务进程内存')
  return +(bytes / 2 ** 20).toFixed(2)
}

async function benchmark(pid, expected) {
  const warmup = 50, count = 1000
  for (let i = 0; i < warmup; i++) assert.deepEqual(await request(), expected)
  const before = rssMiB(pid)
  let errors = 0
  const latency = []
  for (let i = 0; i < count; i++) {
    const start = performance.now()
    try {
      const response = await request()
      latency.push(performance.now() - start)
      assert.deepEqual(response, expected)
    } catch (error) {
      if (!errors++) console.error(error.message)
      if (errors >= 10) throw Error('错误过多，停止测量')
    }
  }
  const after = rssMiB(pid)
  latency.sort((a, b) => a - b)
  const quantile = q => +latency[Math.ceil(q * latency.length) - 1].toFixed(3)
  return { warmup, count, errors, errorRate: errors / count,
    p50ms: quantile(.5), p95ms: quantile(.95), rssBeforeMiB: before, rssAfterMiB: after }
}

async function run(name, command, args, file) {
  const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  const closed = new Promise(resolve => child.once('close', resolve))
  const lines = createInterface({ input: child.stdout })
  try {
    await once(child, 'spawn')
    const ready = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(20000) }).then(([line]) => line),
      closed.then(code => { throw Error(name + ' 未能启动，退出码 ' + code) }),
    ])
    // Wait for this exact child to bind. Never probe another listener on a busy port.
    assert.equal(ready, url)
    const responses = await contracts(file)
    const stats = await benchmark(child.pid, responses[0])
    console.log(JSON.stringify({ name, cases: responses.length, ...stats }))
    assert.equal(stats.errors, 0)
    return responses
  } finally {
    lines.close()
    child.kill()
    await closed
  }
}

console.log(checkRoutes())
const dir = await mkdtemp(join(tmpdir(), 'swan-53-'))
try {
  const file = join(dir, 'roadmap.json')
  const binary = join(dir, windows ? 'roadmap.exe' : 'roadmap')
  const go = args => execFileSync('go', args, { cwd, windowsHide: true, encoding: 'utf8' })
  console.log(process.version, go(['version']).trim())
  go(['build', '-buildvcs=false', '-o', binary, '.'])
  const node = await run('Node', process.execPath, ['node-server.mjs', file], file)
  const other = await run('Go', binary, ['-file', file], file)
  assert.deepEqual(other, node)
  console.log('两端响应一致，试验进程已停止。')
  // Verify the unmodified site after stopping Go. Use the original test fixtures
  // and isolate the preview directory before the application imports run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^SWAN_/i.test(key)))
  Object.assign(env, { NODE_ENV: 'test', TMP: dir, TEMP: dir, TMPDIR: dir, SWAN_ASSET_DIR: join(dir, 'assets') })
  execFileSync(process.execPath, ['--test', 'prototype/tests/server.test.mjs'], {
    cwd: join(cwd, '../../..'), env, stdio: 'inherit', windowsHide: true,
  })
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

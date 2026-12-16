import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  RequestCapacityError,
  RATE_LIMIT_PROFILES,
  createConcurrencyGate,
  createLimitSet,
  createTokenBucketLimiter,
  enforceRateLimit,
  rateLimitHeaders,
  trustedClientKey,
} from '../src/request-limits.mjs'
import {
  PERMISSIONS_POLICY,
  applySecurityHeaders,
  contentSecurityPolicy,
  inlineScriptHashes,
  securityHeaders,
} from '../src/security-headers.mjs'

const secret = Buffer.alloc(32, 7)
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

test('令牌桶允许突发、连续补充，拒绝请求不消耗令牌', () => {
  let time = 1_000
  const limiter = createTokenBucketLimiter({
    capacity: 3,
    refillPerSecond: 1,
    secret,
    now: () => time,
  })
  for (let i = 0; i < 3; i++) {
    const decision = limiter.consume('198.51.100.7')
    assert.equal(decision.allowed, true)
    assert.equal(decision.remaining, 2 - i)
  }
  const denied = limiter.consume('198.51.100.7')
  assert.equal(denied.allowed, false)
  assert.equal(denied.remaining, 0)
  assert.equal(denied.retryAfterMs, 1000)
  assert.equal(limiter.consume('198.51.100.7').allowed, false)
  time += 999
  assert.equal(limiter.consume('198.51.100.7').allowed, false)
  time += 1
  const recovered = limiter.consume('198.51.100.7')
  assert.equal(recovered.allowed, true)
  assert.equal(recovered.remaining, 0)
})

test('限流分区独立，成本超限和非法输入会明确失败', () => {
  let time = 0
  const limiter = createTokenBucketLimiter({
    capacity: 5,
    refillPerSecond: 2,
    secret,
    now: () => time,
  })
  limiter.consume('client', {scope: 'ai', cost: 3})
  assert.equal(limiter.peek('client', {scope: 'ai'}).tokens, 2)
  assert.equal(limiter.peek('client', {scope: 'mcp'}), null)
  const denied = limiter.consume('client', {scope: 'ai', cost: 3})
  assert.equal(denied.allowed, false)
  assert.equal(denied.retryAfterMs, 500)
  assert.equal(limiter.consume('client', {scope: 'mcp', cost: 4}).allowed, true)
  assert.throws(() => limiter.consume('client', {cost: 6}), /超出允许范围/)
  assert.throws(() => limiter.consume('', {}), /限流键.*无效/)
  assert.throws(() => limiter.consume('client', {scope: 'bad\nscope'}), /限流分区.*无效/)
  assert.equal(limiter.peek('client', {scope: 'ai'}).tokens, 2)
})

test('高频新键会受内存上限约束，并把已恢复条目优先清理', () => {
  let time = 0
  const limited = createTokenBucketLimiter({
    capacity: 2,
    refillPerSecond: 1,
    maxEntries: 3,
    secret,
    now: () => time,
  })
  for (let i = 0; i < 5; i++) limited.consume(`client-${i}`)
  assert.equal(limited.size, 3)
  assert.equal(limited.stats().evictions, 2)
  assert.match(limited.limit.toString(), /function|limit/)
  assert.equal(JSON.stringify(limited.stats()).includes('client-'), false)

  time = 10_000
  for (let i = 0; i < 3; i++) limited.consume(`fresh-${i}`)
  assert.equal(limited.stats().evictions, 2, '已恢复条目应先被清理，不应额外淘汰')
  assert.equal(limited.size, 3)
})

test('限流配置集、Retry-After 和标准限流头可独立使用', () => {
  let time = 0
  const limits = createLimitSet({
    short: {capacity: 1, refillPerSecond: 0.25, maxEntries: 10},
    other: {capacity: 2, refillPerSecond: 1, maxEntries: 10},
  }, {secret, now: () => time})
  const first = limits.consume('short', 'visitor-1')
  assert.equal(first.allowed, true)
  const second = limits.consume('short', 'visitor-1')
  const headers = limits.headers('short', second, time)
  assert.equal(headers['RateLimit-Limit'], '1')
  assert.equal(headers['RateLimit-Remaining'], '0')
  assert.equal(headers['RateLimit-Reset'], '4')
  assert.equal(headers['Retry-After'], '4')
  assert.throws(() => limits.consume('missing', 'visitor-1'), /未知的限流配置/)
  assert.equal(limits.consume('other', 'visitor-1').allowed, true)
  assert.equal(limits.stats().short.denied, 1)
  assert.ok(Object.keys(RATE_LIMIT_PROFILES).includes('ai'))
})

test('enforceRateLimit 输出可被现有请求错误处理识别的 429', () => {
  const decision = {
    allowed: false,
    limit: 10,
    remaining: 0,
    resetAt: 2000,
    retryAfterMs: 1001,
  }
  assert.throws(() => enforceRateLimit(decision), error => {
    assert.ok(error instanceof RequestCapacityError)
    assert.equal(error.status, 429)
    assert.equal(error.code, 'rate_limited')
    assert.equal(error.retryAfter, 2)
    assert.equal(error.expose, true)
    return true
  })
  assert.deepEqual(rateLimitHeaders({...decision, allowed: true, retryAfterMs: 0}, 0), {
    'RateLimit-Limit': '10',
    'RateLimit-Remaining': '0',
    'RateLimit-Reset': '2',
  })
})

test('客户端键沿用 Caddy 信任边界，直连时忽略伪造请求头', () => {
  const req = {
    socket: {remoteAddress: '::ffff:192.0.2.50'},
    headers: {'x-forwarded-for': '203.0.113.8', 'x-swan-client-ip': '198.51.100.2'},
  }
  assert.equal(trustedClientKey(req, false, 'ai'), 'ai|192.0.2.50')
  assert.equal(trustedClientKey(req, true, 'ai'), 'ai|198.51.100.2')
  req.headers['x-swan-client-ip'] = '198.51.100.2, 203.0.113.1'
  assert.equal(trustedClientKey(req, true, 'ai'), 'ai|192.0.2.50')
  const limits = createLimitSet()
  assert.equal(limits.consume('ai', trustedClientKey(req, false, 'ai')).allowed, true)
})

test('并发闸门限制活动数、排队上限，释放后按 FIFO 继续', async () => {
  const gate = createConcurrencyGate({maxActive: 1, maxQueue: 1, queueTimeoutMs: 200})
  let release
  let entered = false
  const first = gate.run(() => new Promise(resolve => {
    entered = true
    release = resolve
  }))
  await delay(0)
  assert.equal(entered, true)
  let secondEntered = false
  const second = gate.run(async () => {
    secondEntered = true
    return 'second'
  })
  await assert.rejects(
    gate.run(() => 'third'),
    error => error.code === 'gate_busy' && error.status === 503 && error.retryAfter === 1,
  )
  assert.equal(gate.active, 1)
  assert.equal(gate.queued, 1)
  release('first')
  assert.equal(await first, 'first')
  assert.equal(await second, 'second')
  assert.equal(secondEntered, true)
  assert.equal(gate.stats().peakActive, 1)
  assert.equal(gate.stats().admitted, 2)
  assert.equal(gate.stats().rejected, 1)
})

test('任务异常仍释放槽位，队列超时会清理等待者', async () => {
  const gate = createConcurrencyGate({maxActive: 1, maxQueue: 1, queueTimeoutMs: 15})
  await assert.rejects(gate.run(() => { throw new Error('boom') }), /boom/)
  assert.equal(gate.active, 0)
  let release
  const holder = gate.run(() => new Promise(resolve => { release = resolve }))
  await delay(0)
  await assert.rejects(
    gate.run(() => 'too late'),
    error => error.code === 'queue_timeout' && error.status === 503,
  )
  assert.equal(gate.queued, 0)
  release()
  await holder
  assert.equal(await gate.run(() => 3), 3)
  assert.equal(gate.stats().taskTimedOut, 0)
  assert.equal(gate.stats().queueTimedOut, 1)
})

test('排队取消、服务关闭和任务超时均返回结构化状态', async () => {
  const gate = createConcurrencyGate({
    maxActive: 1,
    maxQueue: 1,
    queueTimeoutMs: 500,
    taskTimeoutMs: 20,
  })
  let finish
  const holder = gate.run(() => new Promise(resolve => { finish = resolve }), {timeoutMs: 20})
  await delay(0)
  const abort = new AbortController()
  const queued = gate.run(() => 'never', {signal: abort.signal})
  abort.abort()
  await assert.rejects(queued, error => error.code === 'request_aborted' && error.status === 499)
  await assert.rejects(holder, error => error.code === 'task_timeout' && error.status === 504)
  assert.equal(gate.active, 1, '无法强制取消的底层任务仍应占用槽位直到真正结束')
  finish('done')
  await delay(0)
  assert.equal(gate.active, 0)
  assert.equal(await gate.run(() => 'ok', {timeoutMs: 100}), 'ok')

  let release
  const active = gate.run(() => new Promise(resolve => { release = resolve }))
  await delay(0)
  const waiting = gate.run(() => 'waiting')
  gate.shutdown()
  await assert.rejects(waiting, error => error.code === 'gate_closed' && error.status === 503)
  await assert.rejects(gate.run(() => 'closed'), error => error.code === 'gate_closed')
  release()
  await active
  assert.equal(gate.stats().taskTimedOut, 1)
})

test('内联脚本哈希忽略 JSON-LD 和外部脚本，并按原文精确计算', () => {
  const first = 'const a = 1;\nconsole.log(a)'
  const second = ' self.$R = {}; '
  const json = '{"@type":"WebSite"}'
  const html = [
    `<script>${first}</script>`,
    `<script type="application/ld+json">${json}</script>`,
    '<script type="module" src="/assets/app.js"></script>',
    `<SCRIPT TYPE='module'>${second}</SCRIPT>`,
  ].join('')
  const digest = value => `'sha256-${createHash('sha256').update(value, 'utf8').digest('base64')}'`
  assert.deepEqual(inlineScriptHashes(html).sort(), [digest(first), digest(second)].sort())
  assert.equal(inlineScriptHashes(html).includes(digest(json)), false)
  assert.throws(() => inlineScriptHashes(null), /HTML 内容无效/)

  const normalized = 'a\0b\r\nc\rd'
  const parsed = 'a\uFFFDb\nc\nd'
  assert.deepEqual(inlineScriptHashes(`<script>${normalized}</script>`), [digest(parsed)])
})

test('CSP 兼容模式保护外部资源并保留实时 srcdoc 预览，严格模式只放行哈希', () => {
  const html = '<script>const safe = true</script><script type="application/ld+json">{}</script>'
  const hash = inlineScriptHashes(html)[0]
  const compatibility = contentSecurityPolicy({html})
  assert.match(compatibility, /script-src 'self' 'unsafe-inline'/)
  assert.match(compatibility, /script-src-attr 'unsafe-inline'/)
  assert.match(compatibility, /object-src 'none'/)
  assert.match(compatibility, /connect-src 'self'/)
  assert.match(compatibility, /frame-ancestors 'none'/)
  assert.equal(compatibility.includes('unsafe-eval'), false)
  assert.equal(compatibility.includes('sha256-'), false)

  const strict = contentSecurityPolicy({html, mode: 'strict'})
  assert.match(strict, new RegExp(`script-src 'self' ${hash.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  assert.match(strict, /script-src-attr 'none'/)
  assert.equal(strict.includes("'unsafe-inline'\n"), false)
  assert.equal(strict.includes("script-src 'self' 'unsafe-inline'"), false)
  const report = contentSecurityPolicy({html, mode: 'report-only', reportUri: 'https://swan.example.com/csp'})
  assert.match(report, /report-uri https:\/\/swan\.example\.com\/csp/)
  assert.throws(() => contentSecurityPolicy({mode: 'loose'}), /CSP 模式无效/)
  assert.throws(() => contentSecurityPolicy({scriptHashes: ['not-a-hash']}), /脚本哈希格式无效/)
})

test('安全响应头只在生产 HTTPS 启用 HSTS，并保留预览路由专用策略', () => {
  const local = securityHeaders({secure: false, production: false})
  assert.equal(local['X-Content-Type-Options'], 'nosniff')
  assert.equal(local['X-Frame-Options'], 'DENY')
  assert.equal(local['Referrer-Policy'], 'no-referrer')
  assert.equal(local['Permissions-Policy'], PERMISSIONS_POLICY)
  assert.equal(local['Strict-Transport-Security'], undefined)
  assert.equal(local['Content-Security-Policy'], undefined)

  const production = securityHeaders({html: '<script>ok()</script>', secure: true, production: true})
  assert.equal(
    production['Strict-Transport-Security'],
    'max-age=31536000; includeSubDomains',
  )
  assert.match(production['Content-Security-Policy'], /upgrade-insecure-requests/)
  assert.equal(production['Cross-Origin-Resource-Policy'], 'same-origin')
  assert.equal(production['Origin-Agent-Cluster'], '?1')
  assert.match(production['Permissions-Policy'], /camera=\(\)/)
  assert.match(production['Permissions-Policy'], /clipboard-write=\(self\)/)
  assert.match(production['Permissions-Policy'], /payment=\(\)/)

  const stored = new Map([['Content-Security-Policy', 'preview-only'], ['X-Frame-Options', 'SAMEORIGIN']])
  const response = {
    getHeader: name => stored.get(name),
    setHeader: (name, value) => stored.set(name, value),
  }
  applySecurityHeaders(response, {html: '<script>x()</script>', secure: true, production: true})
  assert.equal(stored.get('Content-Security-Policy'), 'preview-only')
  assert.equal(stored.get('X-Frame-Options'), 'SAMEORIGIN')
  assert.equal(stored.get('Strict-Transport-Security'), 'max-age=31536000; includeSubDomains')
  applySecurityHeaders(response, {html: '<script>x()</script>'}, {overwrite: true})
  assert.notEqual(stored.get('Content-Security-Policy'), 'preview-only')
})

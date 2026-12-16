import { createHmac, randomBytes } from 'node:crypto'
import { clientAddress } from './request-guard.mjs'

const positiveInteger = (value, name) => {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${name} 必须是正整数。`)
  }
  return value
}

const boundedInteger = (value, name, maximum) => {
  positiveInteger(value, name)
  if (value > maximum) throw new RangeError(`${name} 超出允许范围。`)
  return value
}

const positiveNumber = (value, name) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} 必须是正数。`)
  }
  return value
}

const plainKey = (value, name = '限流键') => {
  if (typeof value !== 'string' || !value || value.length > 2048 ||
      /[\x00-\x1f\x7f]/.test(value)) {
    throw new TypeError(`${name} 无效。`)
  }
  return value
}

const secretBuffer = value => {
  if (value == null) return randomBytes(32)
  if (Buffer.isBuffer(value) && value.length >= 16) return Buffer.from(value)
  if (typeof value === 'string' && Buffer.byteLength(value, 'utf8') >= 16) {
    return Buffer.from(value, 'utf8')
  }
  throw new RangeError('限流密钥至少需要 16 字节。')
}

export class RequestCapacityError extends Error {
  constructor(code, message, status = 503, retryAfter = null) {
    super(message)
    this.name = 'RequestCapacityError'
    this.code = code
    this.status = status
    this.expose = true
    if (Number.isSafeInteger(retryAfter) && retryAfter > 0) {
      this.retryAfter = retryAfter
    }
  }
}

export function rateLimitHeaders(decision, now = Date.now()) {
  if (!decision || typeof decision !== 'object' || !Number.isFinite(decision.resetAt)) {
    throw new TypeError('限流结果无效。')
  }
  const reset = Math.max(0, Math.ceil((decision.resetAt - now) / 1000))
  const headers = {
    'RateLimit-Limit': String(decision.limit),
    'RateLimit-Remaining': String(Math.max(0, decision.remaining)),
    'RateLimit-Reset': String(reset),
  }
  if (!decision.allowed) {
    headers['Retry-After'] = String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000)))
  }
  return headers
}

export function enforceRateLimit(decision, message = '请求过于频繁，请稍后再试。') {
  if (decision?.allowed) return decision
  const retryAfter = Math.max(1, Math.ceil((decision?.retryAfterMs || 1000) / 1000))
  throw new RequestCapacityError('rate_limited', message, 429, retryAfter)
}

// Keys are hashed with HMAC before they enter the bucket map. Callers must
// provide a trusted canonical key, normally from clientAddress(req, proxy).
export function createTokenBucketLimiter({
  capacity = 60,
  refillPerSecond = 1,
  maxEntries = 50_000,
  secret,
  now = Date.now,
} = {}) {
  capacity = boundedInteger(capacity, 'capacity', 1_000_000)
  refillPerSecond = positiveNumber(refillPerSecond, 'refillPerSecond')
  maxEntries = boundedInteger(maxEntries, 'maxEntries', 1_000_000)
  if (typeof now !== 'function') throw new TypeError('now 必须是函数。')
  const keySecret = secretBuffer(secret)
  const buckets = new Map()
  let cleanedAt = 0
  let evictions = 0
  let denied = 0
  let allowed = 0
  const refillMs = capacity / refillPerSecond * 1000

  const identity = (scope, key) => createHmac('sha256', keySecret)
    .update(plainKey(scope, '限流分区'))
    .update('\0')
    .update(plainKey(key))
    .digest('hex')

  function prune(time, force = false) {
    if (!force && time - cleanedAt < Math.min(30_000, Math.max(1000, refillMs))) return
    cleanedAt = time
    for (const [id, bucket] of buckets) {
      if (bucket.updated + refillMs <= time) buckets.delete(id)
    }
  }

  function limit(scope, key, cost = 1) {
    cost = boundedInteger(cost, 'cost', capacity)
    const time = now()
    if (!Number.isFinite(time)) throw new TypeError('时钟返回值无效。')
    const id = identity(scope, key)
    prune(time)
    let bucket = buckets.get(id)
    if (!bucket) {
      if (buckets.size >= maxEntries) {
        prune(time, true)
        while (buckets.size >= maxEntries) {
          const oldest = buckets.keys().next().value
          buckets.delete(oldest)
          evictions++
        }
      }
      bucket = {tokens: capacity, updated: time}
    } else {
      const elapsed = Math.max(0, time - bucket.updated)
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerSecond / 1000)
      bucket.updated = time
      // Refresh LRU order without exposing or retaining the raw key.
      buckets.delete(id)
    }
    buckets.set(id, bucket)

    const enough = bucket.tokens + 1e-9 >= cost
    let retryAfterMs = 0
    if (enough) {
      bucket.tokens = Math.max(0, bucket.tokens - cost)
      allowed++
    } else {
      retryAfterMs = Math.max(1, Math.ceil((cost - bucket.tokens) / refillPerSecond * 1000))
      denied++
    }
    return {
      allowed: enough,
      limit: capacity,
      remaining: Math.floor(bucket.tokens),
      resetAt: time + Math.ceil(Math.max(0, capacity - bucket.tokens) / refillPerSecond * 1000),
      retryAfterMs,
      cost,
    }
  }

  return {
    limit,
    consume(key, options = {}) {
      return limit(options.scope ?? 'default', key, options.cost ?? 1)
    },
    peek(key, {scope = 'default'} = {}) {
      const bucket = buckets.get(identity(scope, key))
      return bucket ? {
        tokens: Math.max(0, Math.floor(bucket.tokens)),
        limit: capacity,
        updated: bucket.updated,
      } : null
    },
    clear() {
      buckets.clear()
    },
    get size() {
      return buckets.size
    },
    stats() {
      return {size: buckets.size, maxEntries, allowed, denied, evictions}
    },
  }
}

export const RATE_LIMIT_PROFILES = Object.freeze({
  ai: Object.freeze({capacity: 30, refillPerSecond: 0.5, maxEntries: 50_000}),
  mcp: Object.freeze({capacity: 30, refillPerSecond: 0.25, maxEntries: 50_000}),
  downloads: Object.freeze({capacity: 20, refillPerSecond: 0.2, maxEntries: 50_000}),
  previews: Object.freeze({capacity: 60, refillPerSecond: 1, maxEntries: 80_000}),
  login: Object.freeze({capacity: 20, refillPerSecond: 0.2, maxEntries: 50_000}),
})

export function createLimitSet(profiles = RATE_LIMIT_PROFILES, options = {}) {
  if (!profiles || typeof profiles !== 'object') throw new TypeError('限流配置无效。')
  const limiters = new Map()
  for (const [name, profile] of Object.entries(profiles)) {
    if (!/^[a-z][a-z0-9_-]{0,31}$/i.test(name)) throw new TypeError('限流配置名称无效。')
    limiters.set(name, createTokenBucketLimiter({...options, ...profile}))
  }
  const pick = name => {
    const limiter = limiters.get(name)
    if (!limiter) throw new RangeError('未知的限流配置。')
    return limiter
  }
  return {
    consume(name, key, {scope = '', cost = 1} = {}) {
      return pick(name).limit(scope || name, key, cost)
    },
    headers(name, decision, now) {
      pick(name)
      return rateLimitHeaders(decision, now)
    },
    enforce(name, key, options = {}) {
      const decision = this.consume(name, key, options)
      enforceRateLimit(decision)
      return decision
    },
    stats() {
      return Object.fromEntries([...limiters].map(([name, limiter]) => [name, limiter.stats()]))
    },
    clear() {
      for (const limiter of limiters.values()) limiter.clear()
    },
  }
}

// Uses the same trust rule as authentication: the proxy header is ignored
// unless Caddy trust was explicitly enabled for a public deployment.
export function trustedClientKey(req, useProxy = false, scope = 'default') {
  const address = clientAddress(req, useProxy) || 'unknown'
  return plainKey(scope, '限流分区') + '|' + address
}

export function createConcurrencyGate({
  maxActive = 2,
  maxQueue = 16,
  queueTimeoutMs = 2000,
  taskTimeoutMs = 30_000,
} = {}) {
  maxActive = boundedInteger(maxActive, 'maxActive', 10_000)
  maxQueue = Number.isSafeInteger(maxQueue) && maxQueue >= 0 && maxQueue <= 100_000
    ? maxQueue : (() => { throw new RangeError('maxQueue 无效。') })()
  for (const [name, value] of [['queueTimeoutMs', queueTimeoutMs], ['taskTimeoutMs', taskTimeoutMs]]) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} 无效。`)
  }

  const waiters = []
  let active = 0
  let closed = false
  const counters = {admitted: 0, rejected: 0, queueTimedOut: 0, taskTimedOut: 0, aborted: 0, peakActive: 0}

  function removeWaiter(waiter) {
    const index = waiters.indexOf(waiter)
    if (index >= 0) waiters.splice(index, 1)
    if (waiter.timer) clearTimeout(waiter.timer)
    waiter.timer = null
    if (waiter.abortHandler && waiter.signal) {
      waiter.signal.removeEventListener('abort', waiter.abortHandler)
    }
    waiter.abortHandler = null
  }

  function makeRelease() {
    let released = false
    return () => {
      if (released) return
      released = true
      active--
      pump()
    }
  }

  function dispatch(waiter) {
    removeWaiter(waiter)
    active++
    counters.admitted++
    counters.peakActive = Math.max(counters.peakActive, active)
    waiter.resolve(makeRelease())
  }

  function pump() {
    while (!closed && active < maxActive && waiters.length) {
      dispatch(waiters.shift())
    }
  }

  function acquire({signal} = {}) {
    if (closed) {
      counters.rejected++
      return Promise.reject(new RequestCapacityError('gate_closed', '服务正在维护，请稍后再试。', 503, 2))
    }
    if (signal?.aborted) {
      counters.aborted++
      return Promise.reject(new RequestCapacityError('request_aborted', '请求已取消。', 499))
    }
    if (active < maxActive) {
      active++
      counters.admitted++
      counters.peakActive = Math.max(counters.peakActive, active)
      return Promise.resolve(makeRelease())
    }
    if (waiters.length >= maxQueue) {
      counters.rejected++
      return Promise.reject(new RequestCapacityError('gate_busy', '当前任务较多，请稍后再试。', 503, 1))
    }
    return new Promise((resolve, reject) => {
      const waiter = {resolve, reject, timer: null, signal, abortHandler: null}
      waiters.push(waiter)
      if (signal) {
        waiter.abortHandler = () => {
          if (!waiters.includes(waiter)) return
          removeWaiter(waiter)
          counters.aborted++
          reject(new RequestCapacityError('request_aborted', '请求已取消。', 499))
        }
        signal.addEventListener('abort', waiter.abortHandler, {once: true})
      }
      if (queueTimeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          if (!waiters.includes(waiter)) return
          removeWaiter(waiter)
          counters.queueTimedOut++
          counters.rejected++
          reject(new RequestCapacityError('queue_timeout', '当前任务较多，请稍后再试。', 503, 1))
        }, queueTimeoutMs)
        waiter.timer.unref?.()
      }
    })
  }

  async function run(task, {signal, timeoutMs = taskTimeoutMs} = {}) {
    if (typeof task !== 'function') throw new TypeError('task 必须是函数。')
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0) throw new RangeError('timeoutMs 无效。')
    const release = await acquire({signal})
    const controller = new AbortController()
    const taskPromise = Promise.resolve().then(() => task({
      signal: controller.signal,
      aborted: () => controller.signal.aborted,
    }))
    // Always attach settlement handlers so timeout or cancellation cannot
    // create an unhandled rejection. The slot remains occupied until the work
    // actually settles, since JavaScript promises cannot be force-cancelled.
    taskPromise.then(() => release(), () => release())

    let timer
    let externalAbort
    const guards = []
    if (timeoutMs > 0) {
      guards.push(new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          counters.taskTimedOut++
          reject(new RequestCapacityError('task_timeout', '任务处理超时，请稍后重试。', 504, 1))
        }, timeoutMs)
        timer.unref?.()
      }))
    }
    if (signal) {
      guards.push(new Promise((_, reject) => {
        externalAbort = () => {
          controller.abort(signal.reason)
          counters.aborted++
          reject(new RequestCapacityError('request_aborted', '请求已取消。', 499))
        }
        if (signal.aborted) externalAbort()
        else signal.addEventListener('abort', externalAbort, {once: true})
      }))
    }
    try {
      return await (guards.length ? Promise.race([taskPromise, ...guards]) : taskPromise)
    } finally {
      if (timer) clearTimeout(timer)
      if (externalAbort && signal) signal.removeEventListener('abort', externalAbort)
    }
  }

  function shutdown() {
    if (closed) return
    closed = true
    for (const waiter of [...waiters]) {
      removeWaiter(waiter)
      counters.rejected++
      waiter.reject(new RequestCapacityError('gate_closed', '服务正在维护，请稍后再试。', 503, 2))
    }
  }

  return {
    acquire,
    run,
    shutdown,
    get active() {
      return active
    },
    get queued() {
      return waiters.length
    },
    stats() {
      return {maxActive, maxQueue, active, queued: waiters.length, closed, ...counters}
    },
  }
}

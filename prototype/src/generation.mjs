import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { digest, locales, mockSuggestion, reference, references } from './generation-model.mjs'

const active = phase => ['queued','generating','compiling'].includes(phase)
const day = 86_400_000
const keys = (body, expected) => Object.keys(body).length === expected.length &&
  expected.every(name => Object.hasOwn(body, name))

// Mock units are counted at acceptance. Keep the idempotency key as a digest,
// never persist a prompt, cookie, reference, source file or generated result.
function usageLedger(db, quota, now) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.generation_usage (
      owner TEXT NOT NULL,
      request TEXT NOT NULL, fingerprint TEXT NOT NULL,
      task TEXT NOT NULL UNIQUE, started INTEGER NOT NULL,
      PRIMARY KEY(owner, request)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.generation_day ON generation_usage(owner,started);
    CREATE TRIGGER IF NOT EXISTS ops.generation_clear AFTER DELETE ON people
    BEGIN DELETE FROM generation_usage WHERE owner=OLD.id; END;
  `)
  const count = db.prepare('SELECT count(*) AS n FROM ops.generation_usage WHERE owner=? AND started>=?')
  const lookup = db.prepare('SELECT fingerprint, task FROM ops.generation_usage WHERE owner=? AND request=?')
  const insert = db.prepare(`INSERT OR IGNORE INTO ops.generation_usage
    SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM ops.generation_usage WHERE owner=? AND started>=?) < ?`)
  const midnight = time => time - time % day
  return {
    usage(owner) {return {used:count.get(owner, midnight(now())).n, quota}},
    find(owner, key) {return lookup.get(owner, digest(key))},
    reserve(owner, key, fingerprint, task) {
      const time = now()
      return insert.run(owner, digest(key), fingerprint, task, time, owner, midnight(time), quota).changes
    },
  }
}

// Replayed and live events have the same small, source-free shape. Task detail
// requires a separate authenticated read that rechecks permissions.
async function stream(job, member, res, check) {
  check(job.listeners.size < 4, '此任务的进度连接过多。', 429)
  res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8',
    'Cache-Control':'private, no-store', 'X-Accel-Buffering':'no'})
  await new Promise(resolve => {
    function done() {
      res.off('close', done)
      job.listeners.delete(write)
      if (!res.writableEnded) res.end()
      resolve()
    }
    function write(event) {
      try {
        if (res.destroyed || member().id !== job.owner) return done()
        res.write(JSON.stringify(event) + '\n')
        if (!active(event.phase)) done()
      } catch {done()}
    }
    res.once('close', done)
    job.listeners.add(write)
    for (const event of job.events) {
      if (!job.listeners.has(write)) break
      write(event)
    }
  })
}

export function openGeneration({db, studio, publishing, check, enabled = false,
  quota = 12, timeoutMs = 15000, reviewMs = 300000, stepMs = 550, now = Date.now}) {
  const jobs = new Map()
  const ledger = enabled ? usageLedger(db, quota, now) : null
  let closed = false

  function stage(job, phase, reason) {
    if (!active(phase)) {
      clearTimeout(job.deadline)
      job.controller.abort()
      if (phase !== 'ready') {
        job.result = undefined
        job.signature = undefined
      }
    }
    job.phase = phase
    job.reason = reason
    const event = {task:job.task, phase, ...(reason && {reason})}
    if (!active(phase) && phase !== 'ready') job.events = []
    job.events.push(event)
    for (const write of job.listeners) write(event)
  }
  function expire(job) {
    if (job.phase === 'ready' && now() >= job.expires) stage(job, 'expired')
    if (active(job.phase) && now() >= job.limit) stage(job, 'failed', 'timeout')
  }
  function prune() {
    for (const [id,job] of jobs) {
      expire(job)
      if (job.cleanup <= now()) jobs.delete(id)
    }
  }
  function get(actor, task) {
    const job = jobs.get(task)
    check(job?.owner === actor.id, '未找到生成任务。', 404)
    expire(job)
    return job
  }
  function draft(actor, job) {
    const work = studio.privateWork(actor, job.id)
    check(work.version === job.version && work.status !== 'pending', '请先刷新当前草稿。', 409)
    check(work.format === 'code' && work.code?.trim(), '请先保存源码草稿。', 400)
    return work
  }
  function material(job) {
    const current = reference(publishing, job.selection, check)
    check(current.signature === job.signature, '来源已变更，请重新选择。', 409)
    return current
  }
  function review(job, actor) {
    try {
      const work = draft(actor, job)
      const source = material(job)
      return {work, source}
    } catch (error) {
      stage(job, 'failed', error.status === 403 ? 'denied' : 'changed')
      throw error
    }
  }
  function view(job, actor) {
    expire(job)
    const current = job.phase === 'ready' ? review(job, actor) : null
    const data = {task:job.task, phase:job.phase, usage:ledger.usage(actor.id)}
    if (current) {
      const {patch, deps, proof} = job.result
      return {...data, patch, deps, proof, source:current.source.info, expires:job.expires}
    }
    return {...data, reason:job.reason, issue:job.issue}
  }
  async function run(job, member) {
    const {signal} = job.controller
    try {
      await delay(stepMs, undefined, {signal})
      expire(job)
      if (signal.aborted) return
      stage(job, 'generating')
      // Read on demand after the queue wait. Recheck the session, version and
      // current grant immediately before passing the selection to the model.
      const {work,source} = review(job, member())
      const result = mockSuggestion(work.code, source, job.goal, check)
      await delay(stepMs, undefined, {signal})
      expire(job)
      if (signal.aborted) return
      const actor = member()
      review(job, actor)
      stage(job, 'compiling')
      const checked = await studio.compile(actor, {format:'code',code:result.code}, {signal,validateOnly:true})
      expire(job)
      if (signal.aborted) return
      review(job, member())
      if (checked.issue) {
        const {kind,file,line,column} = checked.issue
        job.issue = {kind,file,line,column}
        return stage(job, 'failed', 'compile')
      }
      if (!Array.isArray(checked.deps)) return stage(job, 'failed', 'compile')
      job.result = {...result, deps:checked.deps, proof:randomUUID()}
      job.expires = now() + reviewMs
      stage(job, 'ready')
      job.deadline = setTimeout(() => expire(job), reviewMs)
      job.deadline.unref()
    } catch (error) {
      if (!signal.aborted) stage(job, 'failed', error.reason === 'timeout' ? 'timeout' :
        error.status === 400 ? 'project' : error.status === 429 ? 'busy' :
        error.status === 401 || error.status === 403 ? 'denied' : 'unavailable')
    }
  }
  function start(member, body) {
    const actor = member()
    const {id,version,key,source,edition,goal,locale} = body
    check(keys(body, ['action','id','version','key','source','edition','goal','locale']) &&
      typeof id === 'string' && Number.isSafeInteger(version) && typeof key === 'string' &&
      /^[a-zA-Z0-9_-]{16,80}$/.test(key) && typeof source === 'string' && Number.isSafeInteger(edition) &&
      ['focus','controls'].includes(goal) && locales.includes(locale), '请检查生成选项。')
    const fingerprint = digest(JSON.stringify([id,version,source,edition,goal,locale]))
    const prior = ledger.find(actor.id, key)
    if (prior) {
      check(prior.fingerprint === fingerprint, '此请求编号已用于其他任务。', 409)
      check(jobs.has(prior.task), '任务已过期。', 410)
      return view(get(actor, prior.task), actor)
    }
    prune()
    check(jobs.size < 512, '生成服务繁忙。', 503)
    const selection = {id:source, edition, locale}
    draft(actor, {id,version})
    const {signature} = reference(publishing, selection, check)
    const task = randomUUID()
    check(ledger.reserve(actor.id, key, fingerprint, task), '今日模拟额度已用完。', 429)
    const limit = now() + timeoutMs
    const job = {owner:actor.id, id, version, task, selection, signature, goal, limit,
      controller:new AbortController(), events:[], listeners:new Set(), cleanup:limit + reviewMs + 60000}
    jobs.set(task, job)
    stage(job, 'queued')
    job.deadline = setTimeout(() => stage(job, 'failed', 'timeout'), timeoutMs)
    job.deadline.unref()
    void run(job, member)
    return view(job, actor)
  }
  function confirm(job, actor, body) {
    check(keys(body, ['action','task','proof']), '请先查看文件差异。')
    check(job.phase !== 'expired', '任务已过期。', 410)
    check(job.phase === 'ready' || job.phase === 'applied', '任务无法写入。', 409)
    if (job.phase === 'applied') {
      check(body.proof === job.proof, '请先查看文件差异。', 403)
      const work = studio.privateWork(actor, job.id)
      check(work.version === job.saved.version, '草稿已更新。', 409)
      return {saved:job.saved, code:work.code}
    }
    check(body.proof === job.result.proof, '请先查看文件差异。', 403)
    const {work} = review(job, actor)
    const {code,proof} = job.result
    // No client-supplied content enters the write. Studio handles ownership,
    // version conflicts, previous-source history and the draft transaction.
    const saved = studio.save(actor, {action:'save', id:job.id, version:job.version, work:{...work,code}})
    job.saved = saved
    job.proof = proof
    stage(job, 'applied')
    return {saved, code}
  }
  return {
    close() {
      closed = true
      for (const job of jobs.values()) stage(job, 'cancelled')
      jobs.clear()
    },
    handle(member, body, params, res) {
      const actor = member()
      check(!closed, '生成服务暂不可用。', 503)
      if (!body && !params.size) return enabled ? {enabled:true,usage:ledger.usage(actor.id)} : {enabled:false}
      check(enabled, '未启用生成试点。', 404)
      if (!body) {
        if (params.get('sources') === '1') {
          const locale = params.get('locale') || 'zh'
          check(locales.includes(locale), '不支持此语言。')
          return {sources:references(publishing, locale), usage:ledger.usage(actor.id)}
        }
        const job = get(actor, params.get('task'))
        if (params.get('events') === '1') return stream(job, member, res, check)
        return view(job, actor)
      }
      if (body.action === 'start') return start(member, body)
      check(['cancel','reject','confirm'].includes(body.action), '不支持此操作。')
      const job = get(actor, body.task)
      if (body.action === 'confirm') return confirm(job, actor, body)
      check(keys(body, ['action','task']), '生成选项无效。')
      if (body.action === 'cancel' && (active(job.phase) || job.phase === 'ready')) stage(job, 'cancelled')
      if (body.action === 'reject' && job.phase === 'ready') stage(job, 'rejected')
      return view(job, actor)
    },
  }
}

import { readFileSync } from 'node:fs'

const repository = 'https://github.com/bilalgursen/liquid-glass'
const endpoint = 'https://api.github.com/repos/bilalgursen/liquid-glass/commits/HEAD'
const day = 24 * 60 * 60 * 1000
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)

function readPin(file) {
  try {
    const data = JSON.parse(readFileSync(file,'utf8'))
    return data.repository === repository && sha(data.revision) ? data.revision : null
  } catch {
    return null
  }
}

// This is a passive, process-local status cache. A visitor cannot trigger
// a remote request. Only the direct development server enables the timer.
export function upstreamMonitor({
  enabled = false,
  manifest = new URL('../../liquid-glass/upstream.json',import.meta.url),
  request = fetch,
  log = console.info,
  schedule = setInterval,
} = {}) {
  const closed = new AbortController()
  const empty = {latest:null,checkedAt:null,updateAvailable:null}
  let cache = {...empty,pin:readPin(manifest),status:enabled?'checking':'disabled'}
  let timer

  async function check() {
    if (closed.signal.aborted) return
    const pin = readPin(manifest)
    if (!pin) {
      cache = {...empty,pin,status:'unavailable'}
      log('Liquid Glass UI 来源清单不可用，已跳过本次检查')
      return
    }
    cache = {...empty,pin,status:'checking'}
    try {
      const signal = AbortSignal.any([closed.signal,AbortSignal.timeout(12_000)])
      const response = await request(endpoint,{signal,redirect:'error',headers:{Accept:'application/vnd.github+json'}})
      if (!response.ok) throw new Error('GitHub request failed')
      const {sha:latest} = await response.json()
      if (!sha(latest)) throw new Error('Missing revision')
      signal.throwIfAborted()
      const updateAvailable = latest !== pin
      cache = {pin,latest,checkedAt:new Date().toISOString(),updateAvailable,status:updateAvailable?'update':'current'}
      log(updateAvailable
        ? 'Liquid Glass UI 上游有变化，请核对 ' + repository + '/compare/' + pin + '...' + latest
        : 'Liquid Glass UI 上游与来源清单一致 ' + pin.slice(0,8))
    } catch {
      if (closed.signal.aborted) return
      cache = {...empty,pin,status:'offline',checkedAt:new Date().toISOString()}
      log('Liquid Glass UI 上游检查失败，无法确认最新版本，24 小时后重试')
    }
  }

  return {
    start() {
      if (!enabled || timer || closed.signal.aborted) return
      timer = schedule(check,day)
      timer.unref()
      return check()
    },
    status:()=>({...cache}),
    close() {
      clearInterval(timer)
      closed.abort()
    },
  }
}

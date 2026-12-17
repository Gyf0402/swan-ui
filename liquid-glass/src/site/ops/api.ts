import { siteWrite } from '../write-policy.ts'

export async function readOpsResponse<T>(response:Response, fallback:string, onRejected?:()=>void): Promise<T> {
  const result: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    onRejected?.()
    const message = result && typeof result === 'object' && 'error' in result && result.error
    throw new Error(typeof message === 'string' && message.trim() ? message : fallback)
  }
  if (result === null) throw new Error(fallback)
  return result as T
}

export function opsFetch(path:string, init:RequestInit) {
  const options = init.method && init.method !== 'GET' ? { ...init, ...siteWrite } : init
  return fetch(path, options).catch(() => { throw new Error('连接失败，请检查网络后重试') })
}

export async function request<T>(path:string, data?:unknown, account?:string): Promise<T> {
  const response = await opsFetch(path, {
    cache:'no-store', mode:'same-origin', redirect:'error',
    ...(data === undefined ? {} : {method:'PATCH', body:JSON.stringify(data),
      headers:{'Content-Type':'application/json','X-Swan-Account':account ?? ''}}),
  })
  return readOpsResponse<T>(response, '服务暂时不可用', () => {
    // The session guard already owns /api/me failures. Triggering another
    // check here would invalidate its own result and retry without a bound.
    const session = path.split(/[?#]/, 1)[0] === '/api/me'
    if (!session && (response.status === 401 || ([403,409].includes(response.status) && path.startsWith('/api/admin/')))) {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('swan-role-check'))
    }
  })
}

export function createAdminSessionGuard<T>(
  fetchSession: () => Promise<{ user: T | null }>,
  onUser: (user: T | null) => void,
  onFatalError: (failed: boolean) => void,
) {
  let seq = 0
  let ready = false
  let alive = true
  return {
    set(next: T | null) {
      seq += 1
      ready = true
      onUser(next)
      onFatalError(false)
    },
    async check() {
      const id = ++seq
      try {
        const session = await fetchSession()
        if (!alive || id !== seq) return
        ready = true
        onUser(session.user)
        onFatalError(false)
      } catch {
        if (!alive || id !== seq) return
        if (!ready) onFatalError(true)
      }
    },
    dispose() {
      alive = false
      seq += 1
    },
  }
}

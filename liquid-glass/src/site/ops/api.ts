export async function request<T>(path:string, data?:unknown, account?:string): Promise<T> {
  const response = await fetch(path, {
    cache:'no-store', mode:'same-origin', redirect:'error',
    ...(data === undefined ? {} : {method:'PATCH', body:JSON.stringify(data),
      headers:{'Content-Type':'application/json','X-Swan-Account':account ?? ''}}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 || ([403,409].includes(response.status) && path.startsWith('/api/admin/'))) {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('swan-role-check'))
    }
    throw new Error((result && typeof result === 'object' && 'error' in result && typeof result.error === 'string' && result.error) || '服务暂时不可用')
  }
  if (result === null) throw new Error('服务暂时不可用')
  return result as T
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

export async function request<T>(path:string, data?:unknown, account?:string): Promise<T> {
  const response = await fetch(path, {
    cache:'no-store', mode:'same-origin', redirect:'error',
    ...(data === undefined ? {} : {method:'PATCH', body:JSON.stringify(data),
      headers:{'Content-Type':'application/json','X-Swan-Account':account ?? ''}}),
  })
  const result = await response.json()
  if (!response.ok) {
    if (response.status === 401 || ([403,409].includes(response.status) && path.startsWith('/api/admin/'))) {
      window.dispatchEvent(new Event('swan-role-check'))
    }
    throw new Error(result.error || '服务暂时不可用')
  }
  return result
}

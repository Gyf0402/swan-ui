// Called only by the owner of a fresh --check-site fixture. Inspect the
// returned frame as text. Never load the document or run any of its scripts.
import { writeProject } from '../../../liquid-glass/src/site/space/lab-project.ts'

function check(ok, code) {
  if (!ok) throw Object.assign(new Error('Studio preview check failed'), { code: 'SITE_STUDIO_' + code })
}

function project(label, closingTag = 'b') {
  return { format: 'code', code: writeProject({
    entry: 'src/App.tsx',
    files: [
      { path: 'src/App.tsx', content: "import Badge from './Badge'\nimport './badge.css'\nexport default () => <Badge />" },
      { path: 'src/Badge.tsx', content: [
        "import { clsx } from 'clsx'",
        "const label: string = '" + label + "'",
        "export default () => <b className={clsx('studio-badge')}>{label}</" + closingTag + '>',
      ].join('\n') },
      { path: 'src/badge.css', content: '.studio-badge { letter-spacing: 7px }' },
    ],
  }) }
}

function counters(stats) {
  let value
  try { value = stats() } catch { check(false, 'STATS') }
  const { started, completed, lost, active } = value ?? {}
  check([started, completed, lost].every(n => Number.isSafeInteger(n) && n >= 0) && active === 0, 'STATS')
  return { started, completed, lost }
}

export async function verifyStudio({ site, stats }) {
  const port = typeof site === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(site)?.[1]
  check(port >= 1024 && port <= 65535 && !['4186', '4196'].includes(port), 'ORIGIN')
  const before = counters(stats)
  function jobs(count) {
    const now = counters(stats)
    check(now.started === before.started + count && now.completed === before.completed + count &&
      now.lost === before.lost, 'JOBS')
  }

  async function request(path, status, data, session) {
    const headers = { Origin: site, 'Sec-Fetch-Site': 'same-origin', ...session }
    if (data) headers['Content-Type'] = 'application/json'
    let response, body
    try {
      response = await fetch(site + '/api/' + path, {
        method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data),
        redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(35000),
      })
      body = await response.json()
    } catch {
      // Network and JSON parser errors can contain request or response data.
      check(false, 'RESPONSE')
    }
    check(response.status === status && response.headers.get('x-swan-handler') === 'node' &&
      response.headers.get('content-type')?.split(';')[0] === 'application/json' &&
      body && typeof body === 'object' && !Array.isArray(body), 'HTTP')
    if (status >= 400) check(Object.keys(body).length === 1 && typeof body.error === 'string' && body.error, 'DENIED')
    const cookies = response.headers.getSetCookie()
    check(cookies.length === (path === 'login' || path === 'logout' ? 1 : 0), 'COOKIE')
    return { body, cookie: cookies[0] }
  }

  const policy = await request('policy', 200)
  check(policy.body.demo === true, 'DEMO')
  const draft = project('PilotOne')
  const preview = async (data, session, status = 200) => (await request('studio/preview', status, data, session)).body
  await preview(draft, undefined, 401)
  jobs(0)

  const { body: { user }, cookie } = await request('login', 200, { preview: 'creator' })
  const name = 'swan_site_' + port + '='
  check(cookie.startsWith(name) && /;\s*HttpOnly\b/i.test(cookie) && /;\s*SameSite=Strict\b/i.test(cookie) &&
    /;\s*Path=\/api;/i.test(cookie) && /^[\w-]+$/.test(cookie.slice(name.length).split(';')[0]), 'COOKIE')
  check(typeof user?.id === 'string' && /^[\w-]+$/.test(user.id) && user.staff === false, 'CREATOR')
  const session = { Cookie: cookie.split(';')[0], 'X-Swan-Account': user.id }
  const tokens = new Set(), nonces = new Set()
  function frame(value, label) {
    const { token, prefix, suffix, runtimeId } = value
    check(!value.issue && typeof prefix === 'string' && typeof suffix === 'string' &&
      typeof runtimeId === 'string' && /^[a-f0-9]{64}$/.test(runtimeId), 'FRAME')
    const nonce = /script-src 'nonce-([A-Za-z0-9+/=]+)'/.exec(prefix)?.[1]
    check(nonce && !nonces.has(nonce) && prefix.includes('<script nonce="' + nonce + '">') &&
      suffix.includes('<script nonce="' + nonce + '">') && prefix.includes("connect-src 'none'"), 'NONCE')
    check(typeof token === 'string' && /^[a-f0-9]{36}$/.test(token) && !tokens.has(token) &&
      suffix.includes('"token":"' + token + '"'), 'TOKEN')
    nonces.add(nonce)
    tokens.add(token)
    check(/\.studio-badge\s*\{\s*letter-spacing:\s*7px/.test(prefix) &&
      ['src/App.tsx', 'src/Badge.tsx', 'src/badge.css', '"clsx":"clsx"', label].every(s => suffix.includes(s)), 'PROJECT')
  }

  try {
    const html = await preview({ format: 'html', code: '<b>Passive</b>' }, session)
    check(Object.keys(html).length === 1 && typeof html.preview === 'string' &&
      html.preview.includes('<b>Passive</b>') && html.preview.includes("default-src 'none'") &&
      !/<script\b/i.test(html.preview), 'HTML')
    await preview({ format: 'html', code: '<script></script>' }, session, 400)
    jobs(0)

    const first = await preview(draft, session)
    frame(first, 'PilotOne')
    check(typeof first.runtime === 'string' && first.runtime.length > 10000 && first.runtime.includes('clsx'), 'RUNTIME')
    jobs(1)

    const known = first.runtimeId
    await preview(draft, { Cookie: session.Cookie }, 409)
    const again = await preview({ ...draft, known }, session)
    frame(again, 'PilotOne')
    check(again.runtimeId === known && !Object.hasOwn(again, 'runtime'), 'KNOWN')
    const stale = await preview({ ...draft, known: (known[0] === '0' ? '1' : '0') + known.slice(1) }, session)
    frame(stale, 'PilotOne')
    check(stale.runtimeId === known && stale.runtime === first.runtime, 'STALE')
    jobs(1)

    const broken = await preview(project('PilotOne', 'span'), session)
    const { issue } = broken
    check(Object.keys(broken).length === 1 && issue?.kind === 'syntax' && issue.file === 'src/Badge.tsx' &&
      issue.line === 3 && Number.isSafeInteger(issue.column) && issue.column > 0, 'DIAGNOSTIC')
    jobs(2)

    const changed = await preview({ ...project('PilotTwo'), known }, session)
    frame(changed, 'PilotTwo')
    check(changed.runtimeId === known && !Object.hasOwn(changed, 'runtime') && !changed.suffix.includes('PilotOne'), 'EDIT')
    jobs(3)
  } finally {
    const logout = await request('logout', 200, {}, session)
    check(logout.body.user === null && logout.cookie.startsWith(name + ';') &&
      /;\s*Max-Age=0\b/i.test(logout.cookie), 'LOGOUT')
  }
  // Replay the original cookie and account header against a warm cache.
  await preview(draft, session, 401)
  jobs(3)
}

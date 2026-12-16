import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSwanServer } from '../server.mjs'
import { termsVersion } from '../src/community-store.mjs'

const host = 'swan.example.org'
const origin = 'https://' + host
const staffRoles = ['owner', 'editor', 'reviewer', 'finance', 'support', 'auditor']

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'swan-security-role-matrix-'))
  const options = {
    publicOrigin: origin,
    site: join(root, 'site'),
    dist: join(root, 'dist'),
    database: join(root, 'accounts.db'),
    opsFile: join(root, 'ops.db'),
    libraryFile: ':memory:',
    motionFile: ':memory:',
  }
  await mkdir(options.site, { recursive: true })
  await mkdir(options.dist, { recursive: true })
  for (const [name, title] of [['index.html', '首页'], ['admin.html', '运营后台'], ['404.html', '未找到']])
    await writeFile(join(options.site, name), `<!doctype html><title>${title}</title>`)
  let server = createSwanServer(options)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    if (server.listening) {
      const closed = once(server, 'close')
      server.close()
      await closed
    }
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })

  function client() {
    let cookie = ''
    let account = ''
    async function call(path, {
      method = 'GET', data, headers = {}, accountHeader = true,
    } = {}) {
      const outgoing = {
        host,
        origin,
        ...(cookie ? { cookie } : {}),
      }
      if (data !== undefined) outgoing['content-type'] = 'application/json'
      if (method !== 'GET' && account && accountHeader) outgoing['x-swan-account'] = account
      for (const [key, value] of Object.entries(headers)) {
        const name = key.toLowerCase()
        if (value === null) delete outgoing[name]
        else outgoing[name] = String(value)
      }
      const req = request({
        host: '127.0.0.1',
        port: server.address().port,
        path,
        method,
        headers: outgoing,
      })
      if (data !== undefined) req.end(JSON.stringify(data))
      else req.end()
      const [res] = await once(req, 'response')
      const text = Buffer.concat(await res.toArray()).toString('utf8')
      const isJson = String(res.headers['content-type'] || '').startsWith('application/json')
      const body = isJson && text ? JSON.parse(text) : text
      const issued = res.headers['set-cookie']?.[0]
      if (issued) {
        const pair = issued.split(';')[0]
        const value = pair.slice(pair.indexOf('=') + 1)
        cookie = /max-age=0/i.test(issued) || !value ? '' : pair
      }
      if (body?.user?.id) account = body.user.id
      return { status: res.statusCode, headers: res.headers, body, text }
    }
    return { call, clear: () => { cookie = ''; account = '' }, id: () => account }
  }
  return { root, options, visitor: client(), client }
}

function assertOk(response, message) {
  assert.equal(response.status, 200, `${message}: ${response.status} ${response.text.slice(0, 240)}`)
  return response
}

async function provision(f) {
  const ownerAccount = { name: '安全测试站长', password: randomUUID() }
  const owner = f.client()
  assertOk(await owner.call('/api/register', {
    method: 'POST', data: { consent: termsVersion, ...ownerAccount },
  }), '注册临时站长')
  const boot = spawnSync(process.execPath, [
    join(import.meta.dirname, '../src/operations.mjs'), 'bootstrap', ownerAccount.name,
  ], {
    env: { ...process.env, SWAN_DB: f.options.database, SWAN_OPS: f.options.opsFile },
    encoding: 'utf8', windowsHide: true,
  })
  assert.equal(boot.status, 0, boot.stderr || boot.stdout)
  owner.clear()
  const login = assertOk(await owner.call('/api/login', {
    method: 'POST', data: ownerAccount,
  }), '站长重新登录')
  const ownerId = login.body.user.id

  const definitions = [
    ['editor', '内容编辑', 'editor'],
    ['reviewer', '内容审核', 'reviewer'],
    ['finance', '演示财务', 'finance'],
    ['support', '用户客服', 'support'],
    ['auditor', '只读审计', 'auditor'],
    ['user', '普通成员', null],
    ['disabled', '停用成员', null],
  ]
  const accounts = {}
  const clients = { owner }
  for (const [key, name, role] of definitions) {
    const password = randomUUID()
    const member = f.client()
    const registered = assertOk(await member.call('/api/register', {
      method: 'POST', data: { consent: termsVersion, name, password },
    }), `注册${name}`)
    accounts[key] = { account: { name, password }, id: registered.body.user.id, role }
    clients[key] = member
  }

  const roster = assertOk(await owner.call('/api/admin/roles?view=staff&size=50'), '读取角色名册')
  assert.equal(roster.body.counts.owners, 1)
  for (const [key, record] of Object.entries(accounts)) {
    if (!record.role) continue
    const current = roster.body.items.find(item => item.id === record.id)
    assert.ok(current, `名册包含${record.account.name}`)
    assert.equal(current.revision, 0)
    assertOk(await owner.call('/api/admin/roles', {
      method: 'PATCH', data: { id: record.id, roles: [record.role], previous: current.revision },
    }), `指派${record.role}`)
    clients[key].clear()
    const signedIn = assertOk(await clients[key].call('/api/login', {
      method: 'POST', data: record.account,
    }), `${record.role} 重新登录`)
    assert.deepEqual(signedIn.body.user.roles, [record.role])
    assert.equal(signedIn.body.user.staff, true)
    const profile = assertOk(await clients[key].call('/api/me'), `${record.role} 查询身份`)
    assert.equal(profile.body.user.id, record.id)
    assert.deepEqual(profile.body.user.roles, [record.role])
  }
  clients.user.clear()
  const userLogin = assertOk(await clients.user.call('/api/login', {
    method: 'POST', data: accounts.user.account,
  }), '普通成员重新登录')
  assert.equal(userLogin.body.user.staff, false)
  return { ownerId, accounts, clients, roster }
}

test('细分运营角色在真实 HTTP 管理接口上保持最小权限，只有站长拥有最高权限', async t => {
  const f = await fixture(t)
  const { ownerId, accounts, clients } = await provision(f)
  const checker = () => {
    const failures = []
    return {
      expectStatus(label, actual, expected) {
        if (actual !== expected) failures.push(`${label}: 期望 ${expected}，实际 ${actual}`)
      },
      expectAllowed(label, response) {
        if ([401, 403, 500].includes(response.status))
          failures.push(`${label}: 授权通过后不应返回 ${response.status} ${response.text.slice(0, 120)}`)
      },
      done() { assert.deepEqual(failures, []) },
    }
  }

  const reads = [
    { path: '/api/admin/overview', allowed: staffRoles },
    { path: '/api/admin/engagement?days=7', allowed: staffRoles },
    { path: '/api/admin/today', allowed: staffRoles },
    { path: '/api/admin/roles?view=self', allowed: staffRoles },
    { path: '/api/admin/roles?view=staff&size=20', allowed: ['owner', 'auditor'] },
    { path: '/api/admin/audit', allowed: ['owner', 'editor', 'auditor'] },
    { path: '/api/admin/resources?size=20', allowed: ['owner', 'editor', 'reviewer', 'auditor'] },
    { path: '/api/admin/review', allowed: ['owner', 'editor', 'reviewer', 'auditor'] },
    { path: '/api/admin/badges', allowed: ['owner', 'editor', 'reviewer', 'auditor'] },
    { path: '/api/admin/recommend', allowed: ['owner', 'editor', 'reviewer', 'auditor'] },
    { path: '/api/admin/feedback', allowed: ['owner', 'editor', 'support', 'auditor'] },
    { path: '/api/admin/quality', allowed: ['owner', 'editor', 'reviewer', 'support', 'auditor'] },
    { path: '/api/admin/business', allowed: ['owner', 'finance', 'auditor'] },
    { path: '/api/admin/users', allowed: ['owner'] },
    { path: '/api/admin/settings', allowed: ['owner'] },
    { path: `/api/admin/member?id=${accounts.user.id}`, allowed: ['owner'] },
    { path: '/api/admin/health', allowed: ['owner'] },
  ]

  await t.test('访客 401，普通成员 403，细分角色按读权限放行', async () => {
    const check = checker()
    for (const item of reads) {
      const visitor = await f.visitor.call(item.path)
      check.expectStatus(`访客 GET ${item.path}`, visitor.status, 401)
      const ordinary = await clients.user.call(item.path)
      check.expectStatus(`普通成员 GET ${item.path}`, ordinary.status, 403)
      for (const role of staffRoles) {
        const response = await clients[role].call(item.path)
        if (item.allowed.includes(role)) check.expectAllowed(`${role} GET ${item.path}`, response)
        else check.expectStatus(`${role} GET ${item.path}`, response.status, 403)
      }
    }
    check.done()
  })

  await t.test('写操作按各自权限执行，只读角色和财务不能越权', async () => {
    const check = checker()
    const writes = [
      {
        label: '资源上下架', path: '/api/admin/resources', data: { ids: ['button'], published: false },
        allowed: ['owner', 'editor'],
      },
      {
        label: '投稿审核决定', path: '/api/admin/review',
        data: { id: 'missing-work', action: 'approve' },
        allowed: ['owner', 'editor', 'reviewer'],
      },
      {
        label: '推荐规则', path: '/api/admin/recommend', data: { action: 'policy' },
        allowed: ['owner', 'editor'],
      },
      {
        label: '反馈处理', path: '/api/admin/feedback', data: {},
        allowed: ['owner', 'editor', 'support'],
      },
      {
        label: '质量备注与处置', path: '/api/admin/quality', data: { action: 'note' },
        allowed: ['owner', 'editor', 'reviewer', 'support'],
      },
      {
        label: '演示商业设置', path: '/api/admin/business', data: { action: 'settings' },
        allowed: ['owner', 'finance'],
      },
    ]
    for (const item of writes) {
      for (const role of staffRoles) {
        const response = await clients[role].call(item.path, { method: 'PATCH', data: item.data })
        if (item.allowed.includes(role)) check.expectAllowed(`${role} PATCH ${item.label}`, response)
        else check.expectStatus(`${role} PATCH ${item.label}`, response.status, 403)
      }
    }
    // 恢复临时测试中下架的内置资源，后续检查仍在一致状态。
    assertOk(await clients.owner.call('/api/admin/resources', {
      method: 'PATCH', data: { ids: ['button'], published: true },
    }), '恢复内置资源')
    check.done()
  })

  await t.test('账号绑定头与同源限制同时保护管理写请求', async () => {
    const check = checker()
    const before = assertOk(await clients.owner.call('/api/admin/settings'), '读取管理配置')
    const attempt = { announcement: 'security-regression-must-not-write' }
    const missing = await clients.owner.call('/api/admin/settings', {
      method: 'PATCH', data: attempt, accountHeader: false,
    })
    check.expectStatus('缺少账号绑定头', missing.status, 409)
    const wrong = await clients.owner.call('/api/admin/settings', {
      method: 'PATCH', data: attempt, headers: { 'x-swan-account': 'not-the-current-account' },
    })
    check.expectStatus('错误账号绑定头', wrong.status, 409)
    const foreign = await clients.owner.call('/api/admin/settings', {
      method: 'PATCH', data: attempt, headers: { origin: 'https://evil.example' },
    })
    check.expectStatus('外部 Origin', foreign.status, 403)
    const cross = await clients.owner.call('/api/admin/settings', {
      method: 'PATCH', data: attempt, headers: { 'sec-fetch-site': 'cross-site' },
    })
    check.expectStatus('跨站 Fetch Metadata', cross.status, 403)
    const after = assertOk(await clients.owner.call('/api/admin/settings'), '再次读取管理配置')
    assert.equal(after.body.announcement, before.body.announcement)
    assertOk(await clients.owner.call('/api/me'), '失败请求后会话仍有效')
    check.done()
  })

  await t.test('站长唯一且不可被指派，财务无法分配角色，停用后立即拒绝访问', async () => {
    const check = checker()
    const assignOwner = await clients.owner.call('/api/admin/roles', {
      method: 'PATCH', data: { id: accounts.user.id, roles: ['owner'], previous: 0 },
    })
    check.expectStatus('禁止指派 owner', assignOwner.status, 400)

    const selfDemote = await clients.owner.call('/api/admin/roles', {
      method: 'PATCH', data: { id: ownerId, roles: ['auditor'], previous: 0 },
    })
    check.expectStatus('站长不能修改自己', selfDemote.status, 403)

    const financeAssign = await clients.finance.call('/api/admin/roles', {
      method: 'PATCH', data: { id: accounts.user.id, roles: ['auditor'], previous: 0 },
    })
    check.expectStatus('财务禁止分配角色', financeAssign.status, 403)

    const roster = assertOk(await clients.owner.call('/api/admin/roles?view=staff&size=50'), '复查角色名册')
    assert.equal(roster.body.counts.owners, 1)
    assert.deepEqual(roster.body.items.find(item => item.id === accounts.user.id).roles, [])
    assert.equal(accounts.user.id !== ownerId, true)

    assertOk(await clients.owner.call('/api/admin/users', {
      method: 'PATCH', data: { id: accounts.disabled.id, disabled: true },
    }), '停用测试账号')
    const denied = await clients.disabled.call('/api/admin/overview')
    assert.ok([401, 403].includes(denied.status), `停用会话应被拒绝，实际 ${denied.status}`)
    const relogin = await clients.disabled.call('/api/login', {
      method: 'POST', data: accounts.disabled.account,
    })
    check.expectStatus('停用账号重新登录', relogin.status, 403)
    check.done()
  })
})

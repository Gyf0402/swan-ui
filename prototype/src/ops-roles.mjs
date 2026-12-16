const ORDER = ['editor', 'reviewer', 'finance', 'support', 'auditor']

export const PERMISSION_CATALOG = Object.freeze([
  {id:'dashboard.read',label:'查看运营概览'},
  {id:'analytics.read',label:'查看访问与转化统计'},
  {id:'audit.read',label:'查看操作审计'},
  {id:'content.read',label:'查看内容与来源'},
  {id:'content.edit',label:'编辑内容、精选与专题'},
  {id:'review.read',label:'查看投稿审核'},
  {id:'review.decide',label:'处理投稿与版权审核'},
  {id:'trust.manage',label:'管理认证与申诉'},
  {id:'quality.read',label:'查看质量队列'},
  {id:'quality.note',label:'补充质量备注'},
  {id:'quality.manage',label:'指派与处置质量事项'},
  {id:'recommend.read',label:'查看推荐策略与解释'},
  {id:'recommend.manage',label:'调整推荐规则'},
  {id:'support.read',label:'查看反馈收件箱'},
  {id:'support.manage',label:'回复与处理反馈'},
  {id:'finance.read',label:'查看演示订单与结算'},
  {id:'finance.manage',label:'处理演示退款与结算'},
  {id:'finance.settings',label:'调整定价与分成'},
  {id:'roles.read',label:'查看团队成员与权限'},
  {id:'roles.manage',label:'变更团队成员权限'},
  {id:'members.read',label:'查看账号资料'},
  {id:'members.manage',label:'管理账号与重置密码'},
  {id:'settings.manage',label:'管理站点与上线配置'},
])

export const ROLE_CATALOG = Object.freeze([
  {
    id:'editor', label:'内容编辑', summary:'维护内容、来源、专题、推荐与审核结论',
    permissions:['dashboard.read','analytics.read','audit.read','content.read','content.edit',
      'review.read','review.decide','trust.manage','quality.read','quality.note','quality.manage',
      'recommend.read','recommend.manage','support.read','support.manage'],
  },
  {
    id:'reviewer', label:'审核员', summary:'处理投稿、申诉与质量队列，不修改推荐规则或站点配置',
    permissions:['dashboard.read','analytics.read','content.read','review.read','review.decide',
      'trust.manage','quality.read','quality.note','quality.manage','recommend.read'],
  },
  {
    id:'finance', label:'财务', summary:'核对演示订单与结算，不可指派权限或审批本人的款项',
    permissions:['dashboard.read','analytics.read','finance.read','finance.manage','finance.settings'],
  },
  {
    id:'support', label:'客服', summary:'处理反馈与质量备注，不改变角色、推荐或财务状态',
    permissions:['dashboard.read','analytics.read','support.read','support.manage','quality.read','quality.note'],
  },
  {
    id:'auditor', label:'只读审计', summary:'只读核对权限、审计记录、运营结论和规则证据',
    permissions:['dashboard.read','analytics.read','audit.read','content.read','review.read',
      'quality.read','recommend.read','support.read','finance.read','roles.read'],
  },
])

const ROLE_MAP = new Map(ROLE_CATALOG.map(role => [role.id, role]))
const PERMISSION_SET = new Set(PERMISSION_CATALOG.map(item => item.id))
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const MUTATION_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])
const OWNER_PATH = /^\/api\/admin\/(?:readiness|delivery|settings|invitations|member|users)$/

class GovernanceError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'GovernanceError'
    this.status = status
    this.expose = true
  }
}
const fallbackCheck = (ok, message, status = 400) => {
  if (!ok) throw new GovernanceError(message, status)
}
const clean = value => typeof value === 'string' ? value.normalize('NFKC').trim() : ''
const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index])
const ordered = values => ORDER.filter(id => values.includes(id))
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const actorIdOf = actor => typeof actor === 'string' ? actor : actor?.id

function parseRoles(raw) {
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? ordered([...new Set(value.filter(id => typeof id === 'string' && ROLE_MAP.has(id)))]) : []
  } catch {
    // A malformed row fails closed. It never becomes an implicit editor grant.
    return []
  }
}

function parseAllowed(params, allowed) {
  for (const key of params.keys()) {
    if (!allowed.includes(key)) throw new GovernanceError('请求包含未知的参数。', 400)
  }
}

function roleText(roles) {
  return roles.length ? roles.map(id => ROLE_MAP.get(id)?.label || id).join('、') : '无团队角色'
}

function clientRole(role) {
  return {
    id:role.id, label:role.label, summary:role.summary,
    permissions:[...role.permissions],
  }
}

export function assertStaffRequest(request, actor, expectedOrigin) {
  const method = String(request?.method || '').toUpperCase()
  if (READ_ONLY_METHODS.has(method)) return
  fallbackCheck(MUTATION_METHODS.has(method), '不支持此请求方式。', 405)
  fallbackCheck(actor?.id, '请先登录。', 401)
  const origin = request?.origin
  if (origin !== undefined && origin !== null) {
    let actual
    let expected
    try {
      actual = new URL(origin)
      expected = new URL(expectedOrigin || request?.expectedOrigin)
    } catch {
      fallbackCheck(false, '请求来源无效。', 403)
    }
    fallbackCheck(actual.origin === expected.origin && actual.pathname === '/' && !actual.search && !actual.hash,
      '请从本站发起此操作。', 403)
  } else if (!request?.sameOriginVerified) {
    // Browsers omit Origin for some same-origin mutations. Server-side fetch
    // metadata and Host validation can mark that case explicitly.
    fallbackCheck(request?.allowOmittedOrigin === true, '请求来源无法确认。', 403)
  }
  const fetchSite = request?.fetchSite ?? request?.headers?.['sec-fetch-site'] ?? request?.headers?.['Sec-Fetch-Site']
  if (fetchSite !== undefined) {
    fallbackCheck(['same-origin', 'none'].includes(String(fetchSite).toLowerCase()), '请从本站发起此操作。', 403)
  }
  const header = request?.accountHeader ?? request?.headers?.['x-swan-account'] ?? request?.headers?.['X-Swan-Account']
  fallbackCheck(header === actor.id, '当前账号已改变，请刷新页面。', 409)
}

export function requiredPermission(method, path, body) {
  const verb = String(method || 'GET').toUpperCase()
  const read = READ_ONLY_METHODS.has(verb)
  if (path === '/api/admin/roles') return read ? 'authenticated' : 'roles.manage'
  if (path === '/api/admin/quality') {
    if (read) return 'quality.read'
    return body?.action === 'note' ? 'quality.note' : 'quality.manage'
  }
  if (path === '/api/admin/overview' || path === '/api/admin/today') return 'dashboard.read'
  if (path === '/api/admin/engagement') return 'analytics.read'
  if (path === '/api/admin/audit') return 'audit.read'
  if (path === '/api/admin/resources') return read ? 'content.read' : 'content.edit'
  if (path === '/api/admin/curate' || path === '/api/admin/features' || path === '/api/admin/channels') {
    return read ? 'content.read' : 'content.edit'
  }
  if (path === '/api/admin/review') return read ? 'review.read' : 'review.decide'
  if (path === '/api/admin/badges' || path === '/api/admin/cases') {
    return read ? 'review.read' : 'trust.manage'
  }
  if (path === '/api/admin/recommend') return read ? 'recommend.read' : 'recommend.manage'
  if (path === '/api/admin/feedback') return read ? 'support.read' : 'support.manage'
  if (path === '/api/admin/business') {
    if (read) return 'finance.read'
    return body?.action === 'settings' ? 'finance.settings' : 'finance.manage'
  }
  if (OWNER_PATH.test(path)) return read && path === '/api/admin/users' ? 'members.read' : 'owner'
  if (path === '/api/admin/settings' || path === '/api/admin/invitations') return 'owner'
  if (path === '/api/admin/readiness' || path === '/api/admin/delivery') return 'owner'
  return 'owner'
}

export function opsRoles(ctx, options = {}) {
  const { db, ops, check = fallbackCheck, tx, audit } = ctx
  const now = options.now || Date.now
  const onAuthChanged = options.onAuthChanged || (() => {})
  const limits = {roleChange:{count:24, ms:60_000}, ...(options.limits || {})}
  const buckets = new Map()
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops.staff_access (
      account TEXT PRIMARY KEY,
      roles TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision>=1),
      assigned_by TEXT NOT NULL,
      assigned_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.staff_access_assigned ON staff_access(assigned_at,account);
  `)
  const accountById = db.prepare(`
    SELECT a.id,a.name,a.login,coalesce(p.role,'user') AS base,coalesce(p.disabled,0) AS disabled,
      s.roles AS explicit_roles,s.revision AS explicit_revision,s.assigned_by,s.assigned_at
    FROM main.accounts a
    LEFT JOIN ops.people p ON p.id=a.id
    LEFT JOIN ops.staff_access s ON s.account=a.id
    WHERE a.id=?`)
  const actorRow = db.prepare('SELECT id,name FROM main.accounts WHERE id=?')
  const accessRow = db.prepare('SELECT roles,revision,assigned_by,assigned_at FROM ops.staff_access WHERE account=?')
  const revokeSessions = db.prepare('DELETE FROM main.sessions WHERE account=?')
  const updateBase = db.prepare("UPDATE ops.people SET role='user' WHERE id=? AND role='editor'")
  const storeAccess = db.prepare(`INSERT INTO ops.staff_access(account,roles,revision,assigned_by,assigned_at)
    VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET roles=excluded.roles,revision=excluded.revision,
    assigned_by=excluded.assigned_by,assigned_at=excluded.assigned_at`)
  const bumpRevision = db.prepare('UPDATE ops.settings SET revision=revision+1 WHERE id=1')

  function spend(actor, task) {
    const policy = limits[task]
    if (!policy) return
    const time = now()
    for (const [key, bucket] of buckets) if (bucket.until <= time && buckets.size > 512) buckets.delete(key)
    const key = task + '|' + actor
    let bucket = buckets.get(key)
    if (!bucket || bucket.until <= time) {
      check(buckets.size <= 20_000, '请求繁忙，请稍后再试。', 429)
      bucket = {left:policy.count, until:time + policy.ms}
      buckets.set(key, bucket)
    }
    check(bucket.left > 0, '操作过于频繁，请稍后再试。', 429)
    bucket.left--
  }

  function effectiveFromRow(row) {
    if (!row) return null
    const base = ['owner', 'editor', 'user'].includes(row.base) ? row.base : 'user'
    const disabled = !!row.disabled
    const owner = base === 'owner'
    const explicit = row.explicit_roles !== null && row.explicit_roles !== undefined
    const legacyEditor = !owner && !explicit && base === 'editor'
    const roles = owner ? ['owner'] : explicit ? parseRoles(row.explicit_roles) : legacyEditor ? ['editor'] : []
    const permissions = owner ? ['*'] : [...new Set(ROLE_CATALOG.filter(role => roles.includes(role.id))
      .flatMap(role => role.permissions))]
    return {
      id:row.id, name:row.name, login:row.login, base, disabled, owner, legacyEditor,
      explicit, roles, permissions, staff:!disabled && (owner || roles.length > 0),
      revision:explicit ? Number(row.explicit_revision) : 0,
      assignedAt:explicit ? row.assigned_at : null, assignedBy:explicit ? row.assigned_by : null,
    }
  }

  function effective(account) {
    const id = actorIdOf(account)
    const row = typeof id === 'string' ? accountById.get(id) : null
    return effectiveFromRow(row)
  }

  function recordCan(record, permission) {
    if (!record || record.disabled || typeof permission !== 'string' || !permission || permission.length > 80) return false
    if (record.owner) return true
    if (permission === 'authenticated') return true
    if (permission === 'owner' || !PERMISSION_SET.has(permission)) return false
    return record.permissions.includes(permission)
  }

  function active(account) {
    const record = effective(account)
    return record && !record.disabled ? record : null
  }

  function can(account, permission) {
    return recordCan(active(account), permission)
  }

  function require(account, permission) {
    const record = effective(account)
    check(!!record, '请先登录。', 401)
    check(!record.disabled, '该账号已停用。', 403)
    check(can(record, permission), permission === 'owner' ? '仅站长可操作。' : '当前账号没有执行此操作的权限。', 403)
    return record
  }

  function byActor(account) {
    const id = actorIdOf(account)
    check(typeof id === 'string' && id.length > 0, '请先登录。', 401)
    const row = actorRow.get(id)
    check(row, '请先登录。', 401)
    return {id:row.id, name:row.name}
  }

  function labelMap(ids) {
    const map = new Map(PERMISSION_CATALOG.map(item => [item.id, item.label]))
    return ids.map(id => map.get(id) || id)
  }

  function clientMember(record, actor, {includeLogin = true} = {}) {
    if (!record) return null
    const roleLabels = record.owner ? ['站长'] : record.roles.map(id => ROLE_MAP.get(id)?.label || id)
    return {
      id:record.id, name:record.name, ...(includeLogin ? {login:record.login} : {}),
      base:record.base, disabled:record.disabled, owner:record.owner, legacyEditor:record.legacyEditor,
      explicit:record.explicit, staff:record.staff, roles:record.roles, roleLabels,
      permissions:record.permissions, permissionLabels:record.owner ? ['全部权限'] : labelMap(record.permissions),
      revision:record.revision, assignedAt:record.assignedAt, assignedBy:record.assignedBy,
      assignedByName:record.assignedBy ? actorRow.get(record.assignedBy)?.name || null : null,
      editable:can(actor, 'roles.manage') && !record.owner && !record.disabled &&
        actorIdOf(actor) !== record.id,
    }
  }

  function catalog() {
    return ROLE_CATALOG.map(clientRole)
  }

  function parseView(params) {
    const view = params.get('view') || 'self'
    check(['self', 'catalog', 'staff'].includes(view), '未知的角色视图。', 400)
    if (view === 'self' || view === 'catalog') parseAllowed(params, ['view'])
    else parseAllowed(params, ['view', 'q', 'page', 'size'])
    return view
  }

  function directory(actor, params) {
    const self = require(actor, 'roles.read')
    const q = clean(params.get('q'))
    const page = Number(params.get('page') || 1)
    const size = Number(params.get('size') || 20)
    check(q.length <= 64 && Number.isSafeInteger(page) && page >= 1 && [10, 20, 50].includes(size),
      '搜索或分页参数无效。', 400)
    const term = q.toLowerCase()
    const all = db.prepare(`
      SELECT a.id,a.name,a.login,coalesce(p.role,'user') AS base,coalesce(p.disabled,0) AS disabled,
        s.roles AS explicit_roles,s.revision AS explicit_revision,s.assigned_by,s.assigned_at
      FROM main.accounts a
      LEFT JOIN ops.people p ON p.id=a.id
      LEFT JOIN ops.staff_access s ON s.account=a.id
      ORDER BY CASE WHEN coalesce(p.role,'user')='owner' THEN 0
        WHEN s.account IS NOT NULL OR coalesce(p.role,'user')='editor' THEN 1 ELSE 2 END,
        a.name COLLATE NOCASE,a.id`).all()
    const records = all.map(effectiveFromRow).filter(Boolean)
    const visible = records
      .filter(row => self.owner || !self.explicit || row.staff)
      .filter(row => !term || [row.id, row.name, row.login].some(value => String(value || '').toLowerCase().includes(term)))
    const total = visible.length
    const pages = Math.max(1, Math.ceil(total / size))
    const current = Math.max(1, Math.min(page, pages))
    const items = visible.slice((current - 1) * size, current * size)
      .map(row => clientMember(row, actor, {includeLogin:self.owner}))
    const visibleScope = self.owner ? records : records.filter(row => row.owner || row.staff)
    const counts = visibleScope.reduce((sum, row) => {
      if (row.owner) sum.owners++
      else if (row.staff) sum.staff++
      if (row.explicit) sum.granular++
      if (row.legacyEditor) sum.legacyEditors++
      if (!row.owner && !row.staff) sum.users++
      return sum
    }, {owners:0, staff:0, granular:0, legacyEditors:0, users:0})
    return {items, total, page:current, pages, size, counts}
  }

  function read(actor, params = new URLSearchParams()) {
    const identity = byActor(actor)
    const view = parseView(params)
    const self = effective(identity.id)
    check(self && !self.disabled, '该账号已停用。', 403)
    const base = {
      self:clientMember(self, identity),
      catalog:catalog(), permissions:PERMISSION_CATALOG.map(item => ({...item})),
      canManage:can(identity, 'roles.manage'), canReadDirectory:can(identity, 'roles.read'),
    }
    if (view !== 'staff') return base
    return {...base, ...directory(identity, params)}
  }

  function normalizeRoles(value, checkFn) {
    checkFn(Array.isArray(value) && value.length <= ORDER.length, '请选择有效的团队角色。', 400)
    checkFn(value.every(id => typeof id === 'string' && ROLE_MAP.has(id)), '包含未知或不可指派的角色。', 400)
    checkFn(new Set(value).size === value.length, '角色列表不能重复。', 400)
    return ordered(value)
  }

  function save(actor, body) {
    const identity = byActor(actor)
    const principal = require(identity, 'roles.manage')
    check(plain(body), '请输入有效的角色变更。', 400)
    check(Object.keys(body).sort().join(',') === 'id,previous,roles', '角色变更只能包含账号、角色和版本。', 400)
    const targetId = typeof body.id === 'string' ? body.id.trim() : ''
    check(/^[A-Za-z0-9_-]{1,128}$/.test(targetId), '账号标识无效。', 400)
    check(Number.isSafeInteger(body.previous) && body.previous >= 0, '角色版本无效。', 400)
    const next = normalizeRoles(body.roles, check)
    spend(identity.id, 'roleChange')
    let hookRecord = null
    let changed = false
    const result = tx(() => {
      const target = effective(targetId)
      check(target, '未找到该账号。', 404)
      check(targetId !== identity.id, '不能修改自己的团队权限。', 403)
      check(!target.owner, '站长的最高权限不能通过团队角色修改或指派。', 403)
      check(!target.disabled, '该账号已停用，不能分配团队角色。', 409)
      check(target.revision === body.previous, '该成员权限已发生变化，请刷新后再保存。', 409)
      const alreadyExplicit = target.explicit
      if (alreadyExplicit && same(target.roles, next)) return {unchanged:true, record:target}
      if (!target.legacyEditor && !alreadyExplicit && next.length === 0) {
        return {unchanged:true, record:target}
      }
      const prior = target.roles
      const revision = alreadyExplicit ? target.revision + 1 : 1
      const time = now()
      if (target.base === 'editor') updateBase.run(targetId)
      storeAccess.run(targetId, JSON.stringify(next), revision, identity.id, time)
      revokeSessions.run(targetId)
      bumpRevision.run()
      const detail = alreadyExplicit
        ? `${roleText(prior)} → ${roleText(next)}；已撤销现有登录`
        : target.legacyEditor
          ? `旧版运营身份 → ${roleText(next)}；已撤销现有登录`
          : `${roleText(prior)} → ${roleText(next)}；已撤销现有登录`
      audit(identity, '变更团队角色', target.name, detail)
      changed = true
      hookRecord = effective(targetId)
      return {unchanged:false, record:hookRecord, previous:prior}
    })
    if (changed) {
      try { onAuthChanged(targetId, hookRecord) } catch { /* sessions are already revoked */ }
    }
    const member = clientMember(result.record, identity, {includeLogin:principal.owner})
    return {
      ok:true, unchanged:result.unchanged, member,
      ...(result.previous ? {previous:result.previous} : {}),
    }
  }

  function handle(actor, body, params = new URLSearchParams(), request) {
    if (!body) return read(actor, params)
    if (request) {
      const identity = byActor(actor)
      assertStaffRequest(request, identity, request.expectedOrigin || options.expectedOrigin)
    }
    return save(actor, body)
  }

  function financeTarget(data) {
    if (!plain(data)) return null
    if (!['approve', 'deny'].includes(data.action) || !['refund', 'payout'].includes(data.type)) return null
    if (typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{4,128}$/.test(data.id)) {
      check(false, '财务申请标识无效。', 400)
    }
    if (data.type === 'refund') {
      const row = db.prepare('SELECT buyer,seller FROM ops.orders WHERE id=?').get(data.id)
      return row && {type:'refund', buyer:row.buyer, seller:row.seller}
    }
    const row = db.prepare('SELECT seller FROM ops.settlements WHERE id=?').get(data.id)
    return row && {type:'payout', seller:row.seller, buyer:null}
  }

  function assertFinanceDecision(actor, data) {
    const identity = byActor(actor)
    require(identity, 'finance.manage')
    const target = financeTarget(data)
    if (!target) return
    check(target.buyer !== identity.id, '不能审批与自己有关的退款申请。', 403)
    check(target.seller !== identity.id, '不能审批本人的收益或结算申请。', 403)
  }

  function assertFinanceSettings(actor) {
    return require(byActor(actor), 'finance.settings')
  }

  function summary(actor) {
    const identity = byActor(actor)
    const record = effective(identity.id)
    if (!record || record.disabled) return null
    return clientMember(record, identity, {includeLogin:true})
  }

  function staffWith(permission) {
    if (typeof permission !== 'string' || !PERMISSION_SET.has(permission)) return []
    return db.prepare(`
      SELECT a.id,a.name,a.login,coalesce(p.role,'user') AS base,coalesce(p.disabled,0) AS disabled,
        s.roles AS explicit_roles,s.revision AS explicit_revision,s.assigned_by,s.assigned_at
      FROM main.accounts a
      LEFT JOIN ops.people p ON p.id=a.id
      LEFT JOIN ops.staff_access s ON s.account=a.id
      ORDER BY a.name COLLATE NOCASE,a.id`).all()
      .map(effectiveFromRow).filter(row => row && row.staff && recordCan(row, permission))
      .map(row => ({id:row.id, name:row.name, roles:row.roles,
        roleLabels:row.owner ? ['站长'] : row.roles.map(id => ROLE_MAP.get(id)?.label || id)}))
  }

  return {
    effective, can, require, isStaff:account => !!active(account)?.staff,
    roles:account => effective(account)?.roles || [], permissions:account => effective(account)?.permissions || [],
    summary, staffWith, directory, read, save, handle, assertFinanceDecision, assertFinanceSettings,
  }
}

export const roleIds = Object.freeze([...ORDER])
export const permissionIds = Object.freeze(PERMISSION_CATALOG.map(item => item.id))

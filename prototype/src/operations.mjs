import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { invitations } from './invitations.mjs'

const appId = 0x53574f50 // SWOP
const backupId = 0x53574f42 // SWOB
const version = 1
const sources = ['glass', 'community', 'project', 'creator', 'inspiration', '21st', 'motionsites']
const compareTitle = new Intl.Collator('zh', { numeric:true, sensitivity:'base' }).compare
const own = (o,k) => Object.hasOwn(o,k)
const normalize = s => String(s ?? '').normalize('NFKC').toLowerCase().trim()

class OperationError extends Error {}
function requireCondition(ok, message) {
  if (!ok) throw new OperationError(message)
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

// Keep the account schema and its existing backups independent of operations.
// An empty database is initialized only once. Reject unrelated files before writing.
function attach(db, file) {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive:true, mode:0o700})
  db.prepare('ATTACH DATABASE ? AS ops').run(file)
  const id = db.prepare('PRAGMA ops.application_id').get().application_id
  if (id === appId) {
    requireCondition(db.prepare('PRAGMA ops.user_version').get().user_version === version, '运营库版本不匹配。')
    return
  }
  requireCondition(!id && !db.prepare('SELECT 1 FROM ops.sqlite_schema LIMIT 1').get(), '请指定独立的运营数据库。')
  transaction(db, () => db.exec(`
    PRAGMA ops.application_id=${appId};
    PRAGMA ops.user_version=${version};
    CREATE TABLE ops.people (
      id TEXT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('owner','editor','user')),
      disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)), created INTEGER, lastLogin INTEGER
    ) STRICT;
    CREATE UNIQUE INDEX ops.one_owner ON people(role) WHERE role='owner';
    CREATE TABLE ops.settings (
      id INTEGER PRIMARY KEY CHECK(id=1), registration INTEGER NOT NULL, analytics INTEGER NOT NULL,
      announcement TEXT NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
    INSERT INTO ops.settings VALUES(1,1,1,'',0);
    CREATE TABLE ops.hidden (id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE ops.audit (
      id INTEGER PRIMARY KEY, actorId TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      target TEXT NOT NULL, detail TEXT NOT NULL, time INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX ops.audit_time ON audit(time,id);
  `))
}

export function openOperations({db, file, check = requireCondition, hooks={}}) {
  attach(db, file)
  const profile = db.prepare('SELECT role,disabled FROM ops.people WHERE id=?')
  const account = db.prepare('SELECT id,name FROM main.accounts WHERE id=?')
  const revoke = db.prepare('DELETE FROM main.sessions WHERE account=?')
  const updateProfile = db.prepare('INSERT INTO ops.people(id,role,disabled) VALUES(?,?,?) ' +
    'ON CONFLICT(id) DO UPDATE SET role=excluded.role,disabled=excluded.disabled')
  const login = db.prepare('INSERT INTO ops.people(id,created,lastLogin) VALUES(?,?,?) ' +
    'ON CONFLICT(id) DO UPDATE SET lastLogin=excluded.lastLogin')
  const getConfig = db.prepare('SELECT registration,analytics,announcement FROM ops.settings WHERE id=1')
  const getRevision = db.prepare('SELECT revision FROM ops.settings WHERE id=1')
  const hiddenRows = db.prepare('SELECT id FROM ops.hidden')
  const hide = db.prepare('INSERT OR IGNORE INTO ops.hidden VALUES(?)')
  const publish = db.prepare('DELETE FROM ops.hidden WHERE id=?')
  const insertAudit = db.prepare('INSERT INTO ops.audit(actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?)')
  const audit = (by, action, target, detail) => insertAudit.run(by.id, by.name, action, target, detail, Date.now())
  const invites = invitations(db,check,audit)
  const role = id => profile.get(id)?.role ?? 'user'
  const disabled = id => !!profile.get(id)?.disabled
  const hidden = () => new Set(hiddenRows.all().map(row => row.id))
  const revision = () => getRevision.get().revision
  function config() {
    const row = getConfig.get()
    const inviteOnly = !row.registration && invites.active()
    return {registration:!!row.registration || inviteOnly, analytics:!!row.analytics, announcement:row.announcement,
      ...inviteOnly && {inviteOnly:true}}
  }
  function admit(code,claim=false) {
    const gate=config()
    check(gate.registration,'本站已暂停注册',403)
    if (gate.inviteOnly) invites.admit(code,claim)
  }

  function signIn(id, signup) {
    check(!disabled(id), '该账户已停用，请联系管理员', 403)
    const now = Date.now()
    login.run(id, signup ? now : null, now)
  }

  function bootstrap(id) {
    return transaction(db, () => {
      const owner = account.get(id)
      check(owner && !disabled(id), '请选择已注册且可用的账户', 404)
      check(!db.prepare("SELECT 1 FROM ops.people WHERE role='owner'").get(), '已设置站长', 409)
      updateProfile.run(id, 'owner', 0)
      revoke.run(id)
      audit({id:'cli',name:'服务器控制台'}, '初始化站长', owner.name, '已撤销原有登录')
      return {ok:true}
    })
  }

  function filters(params) {
    function one(name, allowed, fallback) {
      const v = params.get(name)
      if (!v || v === 'all') return fallback
      check(allowed.includes(v), '不支持该筛选或排序选项', 400)
      return v
    }
    const q = normalize(params.get('q'))
    const page = Number(params.get('page') || 1)
    const size = Number(params.get('size') || 10)
    check(q.length <= 160 && Number.isSafeInteger(page) && page >= 1 && [10,20,50].includes(size),
      '搜索词或分页参数无效', 400)
    const paginate = (total, fetch) => {
      const current = Math.max(1, Math.min(page, Math.ceil(total / size)))
      return {items:fetch((current - 1) * size), total, page:current, size}
    }
    // Only fixed sort expressions enter SQL. All user-provided values are bound.
    const order = fallback => one('order',['asc','desc'],fallback) === 'asc' ? 'ASC' : 'DESC'
    function query(fields, from, terms, values, sort) {
      const base = from + (terms.length ? ' WHERE ' + terms.join(' AND ') : '')
      const total = db.prepare('SELECT count(*) AS n ' + base).get(...values).n
      return paginate(total, offset => db.prepare('SELECT ' + fields + ' ' + base +
        ' ORDER BY ' + sort + ' LIMIT ? OFFSET ?').all(...values,size,offset))
    }
    return {one, q, size, order, paginate, query}
  }

  const members = 'FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id'
  function users(params, actor) {
    if(params.get('view')==='accounts'&&hooks.memberDirectory)return hooks.memberDirectory(params,actor,filters(params))
    const {q, one, query, order} = filters(params)
    const status = one('status',['active','disabled'])
    const group = one('role',['owner','editor','user'])
    const sort = one('sort',['name','created','lastLogin'],'created')
    const column = {name:'a.login',created:'p.created',lastLogin:'p.lastLogin'}[sort]
    const direction = order(sort === 'name' ? 'asc' : 'desc')
    const terms = [], values = []
    if (q) { terms.push('(instr(a.login,?) OR instr(a.id,?))'); values.push(q,q) }
    if (status) { terms.push('coalesce(p.disabled,0)=?'); values.push(Number(status === 'disabled')) }
    if (group) { terms.push("coalesce(p.role,'user')=?"); values.push(group) }
    const result = query("a.id,a.name,coalesce(p.role,'user') AS role,p.disabled,p.created,p.lastLogin," +
      "coalesce(json_array_length(a.state,'$.saved'),0) AS saved", members, terms, values,
      column + ' ' + direction + ' NULLS LAST, a.rowid DESC')
    result.items = result.items.map(row => ({...row, disabled:!!row.disabled, self:actor.id === row.id}))
    return result
  }

  function resources(params, catalog) {
    const {q,one,size,order,paginate} = filters(params)
    const source = one('source',sources)
    const status = one('status',['published','hidden'])
    const sort = one('sort',['title'])
    const blocked = hidden()
    const all = catalog()
    const list = all.filter(row => (!source || row.source === source) &&
      (!status || blocked.has(row.id) === (status === 'hidden')) &&
      (!q || [row.id,row.title,row.author,row.category].some(s => normalize(s).includes(q))))
    if (sort) {
      const dir = order('asc') === 'ASC' ? 1 : -1
      list.sort((a,b) => dir * compareTitle(a.title,b.title))
    }
    const result = paginate(list.length, offset => list.slice(offset,offset+size)
      .map(({id,title,source,category,author,path}) => ({id,title,source,category,author,path,published:!blocked.has(id)})))
    result.sources = [...new Set(all.map(row => row.source))]
    return result
  }

  function history(params) {
    const {q,one,query,order} = filters(params)
    one('sort',['time'])
    const term = q ? ["instr(lower(actor||' '||action||' '||target||' '||detail),?)"] : []
    const dir = order('desc')
    return query('id,actor,action,target,detail,time', 'FROM ops.audit', term, q ? [q] : [], 'time '+dir+', id '+dir)
  }

  function overview(params, catalog, stats) {
    const days = Number(params.get('days') || 7)
    check([7,30,90].includes(days), '请选择 7、30 或 90 天', 400)
    const totals = db.prepare('SELECT count(*) AS users,coalesce(sum(p.disabled),0) AS disabled ' + members).get()
    const items = catalog()
    const blocked = hidden()
    const unpublished = items.reduce((n,row) => n + Number(blocked.has(row.id)),0)
    const recent = db.prepare('SELECT id,actor,action,target,detail,time FROM ops.audit ORDER BY time DESC,id DESC LIMIT 5').all()
    return {...totals, resources:items.length, unpublished, stats:stats(days), recent}
  }

  function updateMember(actor, data) {
    check(Object.keys(data).length === 2 && typeof data.id === 'string' &&
      (own(data,'disabled') || own(data,'role')), '一次只能修改权限或状态中的一项', 400)
    const user = account.get(data.id)
    check(user, '未找到该用户', 404)
    const prior = role(data.id)
    const wasDisabled = disabled(data.id)
    check(user.id !== actor.id && prior !== 'owner', '不能修改本人或站长的权限与状态', 403)
    if (own(data,'role')) {
      check(['user','editor'].includes(data.role), '只能设置用户或运营权限', 400)
      if (prior === data.role) return
      updateProfile.run(user.id, data.role, Number(wasDisabled))
      revoke.run(user.id)
      hooks.authChanged?.(user.id)
      audit(actor, '变更权限', user.name, data.role === 'editor' ? '用户 → 运营' : '运营 → 用户')
    } else {
      check(typeof data.disabled === 'boolean', '用户状态无效', 400)
      if (wasDisabled === data.disabled) return
      updateProfile.run(user.id, prior, Number(data.disabled))
      if (data.disabled) revoke.run(user.id)
      hooks.authChanged?.(user.id)
      db.exec('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
      audit(actor, data.disabled ? '停用账户' : '启用账户', user.name, data.disabled ? '已撤销原有登录' : '允许重新登录')
    }
  }

  function updateCatalog(actor, data, catalog) {
    check(Object.keys(data).length === 2 && Array.isArray(data.ids) && data.ids.length >= 1 &&
      data.ids.length <= 100 && data.ids.every(id => typeof id === 'string' && id.length) &&
      typeof data.published === 'boolean', '请选择 1 至 100 个资源并指定上架状态', 400)
    const items = new Map(catalog().map(row => [row.id,row]))
    const ids = new Set(data.ids)
    for (const id of ids) check(items.has(id), '列表中包含不可管理的资源，请刷新后重试', 404)
    let changed = false
    for (const id of ids) {
      const row = items.get(id)
      if (!(data.published ? publish : hide).run(id).changes) continue
      changed = true
      if(row.source==='creator')hooks.onVisibility?.(id,!data.published)
      audit(actor, data.published ? '上架资源' : '下架资源', row.title || id, row.source + ' · ' + id)
    }
    if (changed) db.exec('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
  }

  function updateConfig(actor, data) {
    const {registration,analytics,announcement,inviteOnly=false,previousMode} = data
    check(Object.keys(data).every(key=>['registration','analytics','announcement','inviteOnly','previousMode'].includes(key)) &&
      typeof registration === 'boolean' && typeof inviteOnly==='boolean' && (!inviteOnly || registration) && typeof analytics === 'boolean' &&
      typeof announcement === 'string' && [...announcement].length <= 160 &&
      !/[\x00-\x08\x0b-\x1f\x7f]/.test(announcement), '请确认两个开关状态，公告最长 160 字', 400)
    const old = config()
    const mode = old.inviteOnly?'invite':old.registration?'open':'closed'
    if (previousMode!==undefined || old.inviteOnly || inviteOnly)
      check(mode===previousMode,'注册方式已变化，请刷新后再保存。',409)
    const changes = []
    if (registration !== old.registration || inviteOnly !== !!old.inviteOnly) {
      changes.push(inviteOnly?'仅限邀请注册':registration?'开放注册':'暂停注册')
      if (old.inviteOnly) changes.push('已撤回剩余邀请')
      invites.setMode(inviteOnly)
    }
    if (analytics !== old.analytics) changes.push(analytics ? '开启统计' : '关闭统计')
    if (announcement.trim() !== old.announcement) changes.push(announcement.trim() ? '更新公告' : '撤下公告')
    if (changes.length) {
      db.prepare('UPDATE ops.settings SET registration=?,analytics=?,announcement=? WHERE id=1')
        .run(Number(registration&&!inviteOnly),Number(analytics),announcement.trim())
      audit(actor, '更新网站配置', '网站配置', changes.join('、'))
    }
    return config()
  }

  function handle({path,method,actor,params = new URLSearchParams(),data,catalog,stats,authorize}) {
    const run = () => {
      check(typeof actor?.id === 'string', '请先登录', 401)
      const by = account.get(actor.id)
      const access = role(actor.id)
      if (authorize) authorize({path,method,actor,data})
      else check(by && !disabled(actor.id) && ['owner','editor'].includes(access), '没有运营后台访问权限', 403)
      check(by && !disabled(actor.id), '没有运营后台访问权限', 403)
      const name = path.slice('/api/admin/'.length)
      check(path.startsWith('/api/admin/') && ['overview','users','resources','settings','invitations','audit'].includes(name),
        '未找到该功能', 404)
      if (!authorize && ['users','settings','invitations'].includes(name)) check(access === 'owner', '仅站长可操作', 403)
      if (method === 'GET') {
        if (name === 'invitations') return invites.handle(by,null,!!config().inviteOnly)
        if (name === 'overview') return overview(params,catalog,stats)
        if (name === 'users') return users(params,by)
        if (name === 'resources') return resources(params,catalog)
        if (name === 'audit') return history(params)
        return config()
      }
      check(method === 'PATCH' && ['users','resources','settings','invitations'].includes(name), '不支持此请求方式', 405)
      check(data && typeof data === 'object' && !Array.isArray(data), '请输入有效的修改内容', 400)
      if (name === 'users') updateMember(by,data)
      if (name === 'resources') updateCatalog(by,data,catalog)
      if (name === 'settings') return updateConfig(by,data)
      if (name === 'invitations') return invites.handle(by,data,!!config().inviteOnly)
      return {ok:true}
    }
    // Read permissions again inside the mutation transaction, never from the request body.
    return method === 'PATCH' ? transaction(db,run) : run()
  }

  return {role,disabled,signIn,config,hidden,revision,handle,bootstrap,admit,invitationSeats:invites.seats}
}

function requireNew(path) {
  requireCondition(!/-wal$|-shm$|-journal$/i.test(path) &&
    ['', '-wal','-shm','-journal'].every(suffix => !lstatSync(path + suffix,{throwIfNoEntry:false})),
    '备份或恢复目标已占用，请使用新路径。')
}

function checkStore(db, id) {
  requireCondition(db.prepare('PRAGMA application_id').get().application_id === id &&
    db.prepare('PRAGMA user_version').get().user_version === version &&
    db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' &&
    db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type='table' AND name IN ('people','settings','hidden','audit')").get().n === 4 &&
    db.prepare('SELECT 1 FROM settings WHERE id=1').get(), '运营库类型或完整性校验失败。')
}

export function checkOperationsCopy(db, restored) {
  checkStore(db, restored ? appId : backupId)
}

export function copyStore(source, destination, restore) {
  const target = resolve(destination)
  requireNew(target)
  const staged = join(dirname(target), '.ops-' + randomUUID() + '.tmp')
  closeSync(openSync(staged, 'wx', 0o600))
  try {
    const db = new DatabaseSync(resolve(source), {readOnly:true})
    try {
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000')
      checkStore(db, restore ? backupId : appId)
      // One SQLite snapshot includes all committed operations and page counters.
      db.prepare('VACUUM INTO ?').run(staged)
    } finally { db.close() }
    const result = new DatabaseSync(staged)
    try {
      // A restore must not reactivate a code revoked or exhausted after a backup.
      if (restore && result.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='invitation_batches'").get()) {
        result.exec('PRAGMA trusted_schema=OFF')
        result.prepare('UPDATE invitation_batches SET revoked=? WHERE revoked IS NULL AND used<capacity').run(Date.now())
      }
      if (restore && result.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='member_recovery'").get()) {
        result.exec('PRAGMA trusted_schema=OFF; DELETE FROM member_recovery')
      }
      result.exec('PRAGMA application_id=' + (restore ? appId : backupId))
      checkStore(result, restore ? appId : backupId)
    } finally { result.close() }
    const fd = openSync(staged, 'r+')
    try { fsyncSync(fd) } finally { closeSync(fd) }
    requireNew(target)
    linkSync(staged, target)
  } finally { unlinkSync(staged) }
}

function cli([task, first, second, ...extra]) {
  if (task === 'bootstrap' && first && !second && !extra.length) {
    const file = resolve(process.env.SWAN_DB || join(import.meta.dirname, '../.data/swan.db'))
    requireCondition(statSync(file,{throwIfNoEntry:false})?.isFile(), '请先启动应用并注册站长使用的账户。')
    const db = new DatabaseSync(file)
    try {
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000')
      const owner = db.prepare('SELECT id FROM accounts WHERE login=?').get(normalize(first))
      requireCondition(owner, '用户名不存在，请先注册此账户。')
      const ops = openOperations({ db, file:resolve(process.env.SWAN_OPS || join(dirname(file), 'ops.db')) })
      ops.bootstrap(owner.id)
    } finally { db.close() }
    console.log('站长已设置，请重新登录后访问 /admin。')
    return
  }
  if (['backup','restore'].includes(task) && first && second && !extra.length) {
    copyStore(first,second,task === 'restore')
    console.log(task === 'backup' ? '运营库已备份并通过校验。' : '运营库已恢复到新路径并通过校验。')
    return
  }
  throw new OperationError('用法：node src/operations.mjs bootstrap <已有用户名> 或 backup/restore <源文件> <新文件>')
}

if (import.meta.main) {
  try {
    cli(process.argv.slice(2))
  } catch (err) {
    console.error(err instanceof OperationError ? err.message : '操作失败，请核对文件类型、目录权限和磁盘空间。')
    process.exitCode = 1
  }
}

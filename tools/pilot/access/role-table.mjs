import { ROLE_CATALOG, permissionIds, requiredPermission } from '../../../prototype/src/ops-roles.mjs'
import { routes } from '../roadmap/routes.mjs'

const admin = routes.filter(route => route.path.startsWith('/api/admin/'))
const columns = [{ id: 'owner', label: '站长' }, ...ROLE_CATALOG, { id: 'user', label: '普通用户' }]

// Only describe checks here. The server evaluates them against the actual object.
function objectCheck(path, action) {
  switch (path) {
    case '/api/admin/roles': return '排除本人、站长和已停用的目标账号'
    case '/api/admin/users': return '排除本人及站长'
    case '/api/admin/member': return '排除本人、站长及停用账号'
    case '/api/admin/review': return ['approve', 'reject'].includes(action) ? '非站长不得自审投稿' : ''
    case '/api/admin/badges': return '禁止自审认证'
    case '/api/admin/quality':
      if (action === 'assign') return '指派给他人时，目标须已启用且具备 quality.manage'
      if (action === 'batch') return '逐项检查目标和版本，批量备注另需 quality.note，指派还需检查接收人'
      return ''
    case '/api/admin/cases': return '申诉人和相关作者回避'
    case '/api/admin/curate': return [
      'collectionReview', 'entryReview', 'commentModerate', 'commentReportReview', 'workReportReview',
    ].includes(action) ? '禁止自审' : ''
    case '/api/admin/feedback': return action === 'release'
      ? '排除本人反馈，限处理人或站长' : '不得处理自己的反馈'
    case '/api/admin/business': return ['approve', 'deny'].includes(action)
      ? '仅演示站，退款和结算不可自批' : ''
    default: return ''
  }
}

function describe(path, method, action) {
  const route = admin.find(row => row.path === path)
  const read = method === 'GET'
  const staffView = path === '/api/admin/roles' && read && action === 'view=staff'
  const known = route?.methods.includes(method) && (read ? !action || staffView
    : method === 'PATCH' && (route.actions.length ? route.actions.includes(action) : !action))
  // requiredPermission falls back to owner even for unknown routes.
  const permission = known && (staffView ? 'roles.read' : requiredPermission(method, path, { action }))
  const mapped = permission === 'owner' ? route.auth.split(' / ').includes('owner')
    : permission === 'authenticated' || permissionIds.includes(permission)
  const check = !read && objectCheck(path, action)
  let note = check ? '对象级：' + check : ''
  const report = path === '/api/admin/health' && method === 'PATCH'
  const preview = path === '/api/admin/curate' && action === 'inspect'
  if (report) note = '只读报告，探测可使用临时文件'
  if (preview) note = '仅预览导入内容，仍需编辑权限'
  if (path === '/api/admin/curate' && action === 'batch') note = '核对预览签名与选中链接后写入'
  if (path === '/api/admin/member' && action === 'authorize') note += '，需确认核验身份，非演示环境还需当前密码'
  if (path === '/api/admin/delivery' && ['test', 'smtp'].includes(action)) {
    note = '非演示环境还需当前密码' + (action === 'test' ? '，仅向站长已绑定的邮箱试发' : '')
  }
  const cells = columns.map(role => {
    if (!mapped) return '?'
    if (role.id === 'user') return '—'
    if (role.id === 'owner' || permission === 'authenticated' || role.permissions.includes(permission)) {
      return check ? '待核' : '✓'
    }
    return '—'
  })
  return [path, method, action || '—', read || report || preview ? '读' : '写', mapped ? permission : '未映射',
    ...cells, mapped ? note : '不可推断允许']
}

export function roleTable(inventory = admin) {
  const header = ['路径', '方法', '动作 / 视图', '读写', '所需权限', ...columns.map(role => role.label), '附加检查']
  const rows = []
  for (const { path, methods, actions } of inventory) {
    if (!path.startsWith('/api/admin/')) continue
    for (const method of methods) {
      const variants = method === 'GET' && path === '/api/admin/roles' ? ['', 'view=staff']
        : method === 'PATCH' && actions.length ? actions : ['']
      for (const action of variants) rows.push(describe(path, method, action))
    }
  }
  const key = row => row.slice(0, 3).join(' ')
  rows.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  const line = cells => '| ' + cells.join(' | ') + ' |'
  return [
    '# 后台角色与操作对照表',
    '',
    '仅展示启用账号的单角色路由要求，所有入口均需后台身份。实际授权由服务端判断。',
    '✓ 满足路由权限，待核表示还需对象级判断，— 表示缺少权限，? 表示未映射。读写列按业务意图区分，探测与其他副作用见附加检查。读操作仍须通过原请求方法的权限校验。',
    '',
    line(header), line(header.map(() => '---')), ...rows.map(line),
  ].join('\n')
}

if (import.meta.main) console.log(roleTable())

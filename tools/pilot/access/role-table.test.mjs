import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { routes } from '../roadmap/routes.mjs'
import { roleTable } from './role-table.mjs'

function parse(markdown) {
  return markdown.split('\n').filter(line => line.startsWith('| /'))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
}

const rows = parse(roleTable())
function row(name, method, action = '—') {
  const found = rows.find(([path, verb, variant]) =>
    path === '/api/admin/' + name && verb === method && variant === action)
  assert.ok(found, [name, method, action].join(' '))
  return found.slice(3, -1).join(' ')
}

// Fixed HTTP expectations from security-role-matrix.test.mjs, plus the note /
// resolve split from ops-roles.test.mjs. Do not recompute these via the catalog.
test('后台入口、名册、审计和站长配置的读权限', () => {
  assert.ok(roleTable().includes('| 站长 | 内容编辑 | 审核员 | 财务 | 客服 | 只读审计 | 普通用户 |'))
  assert.equal(row('roles', 'GET'), '读 authenticated ✓ ✓ ✓ ✓ ✓ ✓ —')
  assert.equal(row('roles', 'GET', 'view=staff'), '读 roles.read ✓ — — — — ✓ —')
  assert.equal(row('audit', 'GET'), '读 audit.read ✓ ✓ — — — ✓ —')
  assert.equal(row('settings', 'GET'), '读 owner ✓ — — — — — —')
})

test('按动作区分写权限，批量入口不能借用备注权限', () => {
  assert.equal(row('quality', 'PATCH', 'note'), '写 quality.note ✓ ✓ ✓ — ✓ — —')
  assert.equal(row('quality', 'PATCH', 'resolve'), '写 quality.manage ✓ ✓ ✓ — — — —')
  assert.equal(row('quality', 'PATCH', 'batch'), '写 quality.manage 待核 待核 待核 — — — —')
  assert.equal(row('quality', 'PATCH', 'assign'), '写 quality.manage 待核 待核 待核 — — — —')
  assert.equal(row('business', 'PATCH', 'settings'), '写 finance.settings ✓ — — ✓ — — —')
  assert.equal(row('settings', 'PATCH'), '写 owner ✓ — — — — — —')
  for (const cells of rows) {
    assert.equal(cells[11], '—', cells.join(' '))
    if (cells[3] === '写') assert.equal(cells[10], '—', cells.join(' '))
  }
})

test('财务回避和角色变更仍需对象级判断', () => {
  assert.equal(row('business', 'PATCH', 'approve'), '写 finance.manage 待核 — — 待核 — — —')
  assert.equal(row('roles', 'PATCH'), '写 roles.manage 待核 — — — — — —')
  assert.match(roleTable(), /对象级：.*不可自批/)
})

test('报告与导入预览保留实际 PATCH 门槛，并列出业务副作用和环境差异', () => {
  const note = (name, action = '—') => rows.find(([path, verb, variant]) =>
    path === '/api/admin/' + name && verb === 'PATCH' && variant === action).at(-1)
  assert.equal(row('health','PATCH'), '读 owner ✓ — — — — — —')
  assert.equal(row('curate','PATCH','inspect'), '读 content.edit ✓ ✓ — — — — —')
  assert.equal(row('curate','PATCH','batch'), '写 content.edit ✓ ✓ — — — — —')
  assert.match(note('curate','batch'), /预览签名/)
  assert.match(note('health'), /临时文件/)
  assert.match(note('roles'), /已停用/)
  assert.match(note('quality','assign'), /已启用.*quality.manage/)
  assert.match(note('quality','batch'), /逐项.*quality.note/)
  for (const step of ['smtp','test']) assert.match(note('delivery',step), /非演示环境.*当前密码/)
  assert.doesNotMatch(note('delivery','policy'), /密码/)
  assert.match(note('member','authorize'), /核验身份.*非演示环境.*当前密码/)
})

test('未知路径、方法和动作不继承默认权限，不输出输入记录', () => {
  const input = [
    { path: '/api/admin/unknown', methods: ['GET'], actions: [] },
    { path: '/api/admin/settings', methods: ['POST'], actions: [] },
    { path: '/api/admin/quality', methods: ['PATCH'], actions: ['unknown'] },
  ]
  const markdown = roleTable(input.map(route => ({ ...route, login: 'private-fixture', notes: 'private-data' })))
  assert.doesNotMatch(markdown, /private-/)
  const unknown = parse(markdown)
  assert.equal(unknown.length, 3)
  for (const cells of unknown) assert.equal(cells.slice(4).join(' '), '未映射 ? ? ? ? ? ? ? 不可推断允许')
})

test('覆盖后台清单，顺序与输入无关，命令只输出 Markdown', () => {
  const expected = []
  for (const { path, methods, actions } of routes) {
    if (!path.startsWith('/api/admin/')) continue
    for (const method of methods) {
      if (method === 'PATCH' && actions.length) {
        for (const action of actions) expected.push([path, method, action].join(' '))
      } else expected.push([path, method, '—'].join(' '))
    }
  }
  expected.push('/api/admin/roles GET view=staff')
  assert.deepEqual(rows.map(cells => cells.slice(0, 3).join(' ')), expected.sort())
  const reversed = routes.toReversed().map(route => ({
    ...route, methods: route.methods.toReversed(), actions: route.actions.toReversed(),
  }))
  const script = fileURLToPath(new URL('./role-table.mjs', import.meta.url))
  assert.equal(execFileSync(process.execPath, [script], { encoding: 'utf8' }), roleTable(reversed) + '\n')
})

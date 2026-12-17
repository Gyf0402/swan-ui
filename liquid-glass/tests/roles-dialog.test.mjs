import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'

const file = new URL('../src/site/ops/roles.tsx', import.meta.url)
const source = readFileSync(file, 'utf8')
const css = readFileSync(new URL('../src/site/ops/roles.css', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'roles.tsx', {
  jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' },
})
const strip = code => code.replace(/^import .*$/gm, '').replace(/^export /gm, '')

const member = (more = {}) => ({
  id: 'm-1', name: '林舟', login: 'linzhou', base: 'user', disabled: false,
  owner: false, legacyEditor: false, explicit: true, staff: true,
  roles: ['editor'], roleLabels: ['运营'], permissions: ['works'], permissionLabels: ['作品'],
  revision: 3, assignedAt: 1_700_000_000_000, assignedBy: 'owner', assignedByName: '站长',
  editable: true, ...more,
})
const role = { id: 'editor', label: '运营', summary: '作品与专题', permissions: ['works'] }

// A tiny hook runtime: the module renders into plain element records, so the row trigger,
// the sheet exits and the focus calls can be observed without a browser.
function render() {
  const slots = [], effects = []
  let cursor = 0
  const context = {
    element(type, props, ...children) { return { type, props: props ?? {}, children } },
    fragment: 'fragment',
    memo: Component => Component,
    createPortal: node => node,
    useEffect(fn) { effects.push(fn) },
    useCallback(fn) { return fn },
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initial
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next }]
    },
    useRef(initial) {
      const index = cursor++
      return (slots[index] ??= { current: initial ?? null })
    },
    GlassButton: 'GlassButton', GlassTabs: 'GlassTabs', GlassInput: 'GlassInput', Icon: 'Icon',
    Identity: 'Identity', State: 'State', PageTurn: 'PageTurn',
    dateTime: value => String(value), api: async () => ({}), useData: () => ({}),
    document: { body: { style: {} }, activeElement: null },
    HTMLElement: class {},
  }
  // `const MemberRow = memo(…)` is a lexical binding: publish it for the test.
  runInNewContext(`${strip(code)}\n;this.MemberRow = MemberRow;`, context)
  return {
    context,
    rerenderSheet(props) {
      cursor = 0
      effects.length = 0
      return context.RoleSheet(props)
    },
    runEffects() { for (const fn of effects) fn() },
    cleanup() { const cleanups = effects.map(fn => fn()); return () => cleanups.forEach(fn => fn?.()) },
  }
}

const nodes = value => {
  const out = []
  const walk = node => {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (!node || typeof node !== 'object') return
    out.push(node)
    walk(node.children)
  }
  walk(value)
  return out
}
const text = value => {
  if (Array.isArray(value)) return value.map(text).join('')
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (!value || typeof value !== 'object') return ''
  return text(value.children)
}
const dialogTrigger = tree => nodes(tree).find(node => node.props?.['aria-haspopup'] === 'dialog')

test('成员行触发项与弹窗退出控件同为小型 GlassButton，并由当前行的按钮打开本人', () => {
  const rows = [member(), member({ id: 'm-2', name: '周岚', roles: [], roleLabels: [] })]
  const calls = []
  for (const row of rows) {
    const runtime = render()
    const tree = runtime.context.MemberRow({
      member: row, self: member({ id: 'self' }), canManage: true,
      edit: (target, trigger) => calls.push({ target, trigger }),
    })
    const trigger = dialogTrigger(tree)
    assert.ok(trigger, '可编辑成员仍有触发项')
    assert.equal(trigger.type, 'GlassButton', '触发项复用弹窗的玻璃按钮封装，而不是裸 sn-button')
    assert.equal(trigger.props.className, 'or-member-trigger')
    assert.equal(trigger.props.material, 'tinted', '行内用 tinted，避免每行折射背景')
    assert.equal(trigger.props.pull, false, '表格行内不跟随指针拖动')
    assert.equal(trigger.props['aria-haspopup'], 'dialog', '保留弹层语义')
    assert.equal(text(trigger), row.roles.length ? '调整权限' : '分配职责', '沿用原文本，不新增文案')
    // Enter/Space on a native button fires click with the focused button as currentTarget.
    const element = { row: row.id }
    trigger.props.onClick({ currentTarget: element })
    assert.deepEqual(calls.at(-1), { target: row, trigger: element }, '只传当前行的成员及其按钮引用')
  }
  assert.equal(calls.length, 2)
  assert.notEqual(calls[0].target, calls[1].target)
})

test('Esc 与取消都只关闭弹层，关闭后焦点回到原行按钮', () => {
  const focused = []
  const trigger = { isConnected: true, focus() { focused.push('row') } }
  const closed = []
  const runtime = render()
  const tree = runtime.context.RoleSheet({
    member: member(), catalog: [role], account: 'owner', trigger,
    onClose: () => closed.push('close'), onSaved: () => closed.push('save'), notify() {},
  })
  const dialog = nodes(tree).find(node => node.props?.role === 'dialog')
  assert.ok(dialog, '弹层仍以 dialog 呈现')
  const closeControl = nodes(tree).find(node => node.type === 'GlassButton' && node.props?.['aria-label'] === '关闭权限编辑')
  const cancel = nodes(tree).find(node => node.type === 'GlassButton' && text(node) === '取消')
  assert.ok(closeControl && cancel, '弹窗退出控件保持玻璃按钮')
  const cleanup = runtime.cleanup()
  assert.deepEqual(focused, [], '未关闭前不抢走弹层内的焦点')
  dialog.props.onKeyDown({ key: 'Escape', preventDefault() {} })
  assert.deepEqual(closed, ['close'], 'Esc 关闭一次')
  cancel.props.onClick()
  assert.deepEqual(closed, ['close', 'close'], '取消同样只关闭')
  cleanup()
  assert.deepEqual(focused, ['row'], '关闭后焦点回到触发的行按钮')
})

test('从弹层拖到遮罩不关闭，按下遮罩时阻止默认聚焦并回到原行', () => {
  const events = []
  const runtime = render()
  const layer = runtime.context.RoleSheet({
    member: member(), catalog: [role], account: 'owner',
    trigger: { isConnected: true, focus() { events.push('focus') } },
    onClose: () => events.push('close'), onSaved: () => assert.fail('不应保存'), notify() {},
  })
  const cleanup = runtime.cleanup()
  const dialog = nodes(layer).find(node => node.props?.role === 'dialog')
  const backdrop = { button: 0, target: layer, currentTarget: layer, preventDefault() { events.push('prevent') } }
  layer.props.onMouseDown({ ...backdrop, target: dialog })
  layer.props.onMouseUp?.(backdrop)
  layer.props.onClick?.(backdrop)
  assert.deepEqual(events, [])
  layer.props.onMouseDown(backdrop)
  cleanup()
  assert.deepEqual(events, ['prevent', 'close', 'focus'])
})

test('保存过程中点击遮罩、按 Esc 或取消均不能提前退出', async () => {
  const pending = Promise.withResolvers()
  const runtime = render()
  runtime.context.api = () => pending.promise
  const events = []
  const props = {
    member: member({ legacyEditor: true }), catalog: [role], account: 'owner',
    onClose: () => events.push('close'), onSaved: () => events.push('save'), notify() {},
  }
  const initial = runtime.context.RoleSheet(props)
  nodes(initial).find(node => node.props?.className === 'or-primary').props.onClick()
  const busy = runtime.rerenderSheet(props)
  const controls = nodes(busy).filter(node => node.type === 'GlassButton' || node.type === 'input')
  assert.ok(controls.length && controls.every(node => node.props.disabled))
  busy.props.onMouseDown({ button: 0, target: busy, currentTarget: busy, preventDefault() {} })
  nodes(busy).find(node => node.props?.role === 'dialog').props.onKeyDown({ key: 'Escape', preventDefault() {} })
  controls.find(node => text(node) === '取消').props.onClick()
  assert.deepEqual(events, [])
  pending.resolve({})
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(events, ['save'])
})

test('本人、受保护成员和只读用户只保留原文本，不出现新的可操作入口', () => {
  const cases = [
    { member: member({ editable: false, owner: true }), self: member({ id: 'self' }), canManage: true, label: '受保护' },
    { member: member({ editable: false, id: 'self' }), self: member({ id: 'self' }), canManage: true, label: '本人不可改' },
    { member: member({ editable: false }), self: member({ id: 'self' }), canManage: false, label: '只读' },
  ]
  for (const item of cases) {
    const runtime = render()
    const tree = runtime.context.MemberRow({
      member: item.member, self: item.self, canManage: item.canManage, edit: () => assert.fail('不应打开弹层'),
    })
    assert.equal(dialogTrigger(tree), undefined, `${item.label}没有新的触发项`)
    assert.equal(nodes(tree).filter(node => node.type === 'GlassButton').length, 0, `${item.label}不铺玻璃控件`)
    assert.equal(text(tree).includes(item.label), true, `保留“${item.label}”原文`)
  }
})

test('紧凑表格与窄屏样式只作用于行内触发项，不再依赖 sn-button', () => {
  assert.match(css, /\.or-member-action \.or-member-trigger/)
  assert.doesNotMatch(css, /\.or-member-action \.sn-button/)
  assert.match(css, /\.or-member-action \.or-member-trigger \{[^}]*min-height: 32px/)
  const narrow = css.slice(css.indexOf('@container roles (width < 760px)'))
  assert.match(narrow, /\.or-member-action \.or-member-trigger \{ min-height: 34px/)
})

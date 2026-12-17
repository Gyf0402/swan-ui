import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'

// Exercise Roster's actual handlers without loading the admin app or WebGL.
const source = readFileSync(new URL('../src/site/ops/features.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source.slice(source.indexOf('const OrderLine=')), 'features.tsx', {
  jsx: { runtime: 'classic', pragma: 'element' },
})
const picks = Array.from({ length: 10 }, (_, i) => ({ id: String(i), title: '作品 ' + i, path: '/work/' + i }))
const roster = new Map(picks.map(pick => [pick.id, pick]))

function list(initial) {
  const refs = new Map()
  let key, effects, items = initial, nodes
  const render = runInNewContext(code + '\nRoster', {
    memo: component => component, useLayoutEffect: fn => effects.push(fn),
    useRef() {
      if (!refs.has(key)) refs.set(key, { current: null })
      return refs.get(key)
    },
    Toolbar: 'group', ToolbarButton: 'button-part', GlassButtonGroupItem: 'direction', GlassButtonGroupSeparator: 'rule',
    ViewLink: 'link', None: 'empty', Icon: 'icon',
    element(type, props, ...children) {
      if (typeof type === 'function') {
        key = props.key
        return type(props)
      }
      const node = { type, ...props, children: children.flat() }
      nodes.push(node)
      return node
    },
  })
  return () => {
    nodes = []
    effects = []
    render({ roster, items, select: next => { items = typeof next === 'function' ? next(items) : next } })
    for (const effect of effects) effect()
    const all = type => nodes.filter(n => n.type === type)
    const actions = label => all('button').filter(n => n['aria-label'].startsWith(label))
    return { items, groups: all('group'), remove: actions('移除'), add: actions('添加'), links: all('link') }
  }
}

test('空列表和单件列表保留添加链接，两个方向禁用，移除独立可用', () => {
  const render = list([])
  const empty = render()
  assert.equal(empty.groups.length, 0)
  assert.ok(empty.links.some(link => link.href === picks[0].path))
  empty.add[0].onClick()
  const one = render()
  assert.equal(one.groups.length, 1)
  const [up, separator, down] = one.groups[0].children
  assert.deepEqual([up.type, separator.type, down.type], ['direction', 'rule', 'direction'])
  assert.ok(up.disabled && down.disabled)
  for (const control of [up, down, one.remove[0]]) assert.match(control['aria-label'], /作品 0/)
  one.remove[0].onClick()
  assert.equal(render().items.length, 0)
})

test('九件封顶，排序不修改输入，移出精选的条目仍能定位并移除', () => {
  const initial = Object.freeze(['0', '1', '2', '3', 'missing', '4', '5', '6', '7'])
  const render = list(initial)
  const full = render()
  assert.equal(full.groups.length, 9)
  assert.equal(full.add.length, 2)
  assert.ok(full.add.every(action => action.disabled))
  assert.ok(full.groups[0].children[0].disabled && full.groups.at(-1).children.at(-1).disabled)
  full.groups[3].children[0].onClick({ detail: 1 })
  const next = render()
  assert.deepEqual([...next.items.slice(0, 3)], ['0', '1', '3'])
  assert.match(next.remove[4]['aria-label'], /第 5 件.*资源已不可用/)
  next.remove[4].onClick()
  const available = render()
  assert.deepEqual([...available.items], ['0', '1', '3', '2', '4', '5', '6', '7'])
  assert.ok(available.add.every(action => !action.disabled))
})

for (const [label, direction, boundary, order] of [
  ['上移', 0, 0, ['1', '0', '2']],
  ['下移', 2, 2, ['0', '2', '1']],
]) {
  test(`键盘${label}后焦点跟随同一件作品，抵达边界不再移动`, () => {
    const render = list(['0', '1', '2'])
    let focused = 0
    const target = { isConnected: true, focus() { focused++ }, scrollIntoView() {} }
    const event = { detail: 0, currentTarget: target }
    render().groups[1].children[direction].onClick(event)
    const result = render()
    assert.deepEqual([...result.items], order)
    assert.equal(focused, 1)
    const button = result.groups[boundary].children[direction]
    assert.equal(button['aria-label'], `${label} 第 ${boundary + 1} 件 · 作品 1`)
    assert.ok(button.disabled)
    button.onClick(event)
    assert.deepEqual([...render().items], order)
    assert.equal(focused, 1)
  })
}

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'
import { transformWithOxc } from 'vite'

// Exercise Curate's handlers with a new set of DOM nodes after each result.
const source = readFileSync(new URL('../src/site/ops/curation.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'curation.tsx', {
  jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' },
})
const script = new Script(code.replace(/^import .*$/gm, '').replace(/^export /gm, ''))

function fixture() {
  const nodes = [], slots = [], frames = []
  let cursor, data
  const document = { body: {}, getElementById: id => nodes.find(node => node.id === id) }
  const desk = { clear() {}, submit(_body, _notice, done) { done() } }
  const context = {
    document, URLSearchParams, requestAnimationFrame: fn => frames.push(fn),
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initial
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next }]
    },
    useRef: initial => slots[cursor++] ??= { current: initial },
    useId: () => 'curate', useEffect() {}, useDesk: () => ({ ...desk, data }),
    fragment: 'fragment', fields: () => ({}), categories: {},
    GlassButtonGroup: 'group', GlassButtonGroupItem: 'item', GlassButtonGroupSeparator: 'separator',
    GlassTabs: 'tabs', Icon: 'icon', DeskSearch: 'search', SwanSelect: 'select', ViewLink: 'link',
    PageTurn: 'pages', Pill: 'pill', None: 'empty', Dialog: 'dialog', FormActions: 'actions',
    element(type, props, ...children) {
      const node = {
        type, ...props, children,
        matches(selector) { return selector === ':enabled' && !this.disabled },
        focus() { document.activeElement = this },
      }
      if (props?.ref) props.ref.current = node
      nodes.push(node)
      return node
    },
  }
  script.runInNewContext(context)
  function render(ids, active = 1) {
    data = ids && {
      items: ids.map(id => ({ id, title: id, note: id, channel: 'test' })),
      total: ids.length, channels: [{ id: 'test', active }], picks: [], results: [],
    }
    cursor = nodes.length = 0
    context.Curate({ tab: 'curate' })
  }
  const find = type => nodes.find(node => node.type === type)
  const buttons = () => nodes.filter(node => node.children[0] === '整理送审')
  render(['a', 'b'])
  const original = buttons()[1]
  find('search').search('b')
  original.onClick({ currentTarget: original })
  render(undefined)
  assert.equal(find('dialog').title, '整理并送审')
  return {
    render, find, buttons, document, original,
    filters: () => nodes.find(node => node['aria-label'] === '候选池筛选'),
    finish(active = document.body) {
      document.activeElement = active
      for (const frame of frames.splice(0)) frame()
      return document.activeElement
    },
  }
}

test('搜索后取消送审，按候选 ID 恢复到重挂且已换位的按钮', () => {
  const view = fixture()
  view.render(['b', 'a'])
  view.find('actions').cancel()
  view.render(['b', 'a'])
  assert.equal(view.find('dialog'), undefined)
  assert.notEqual(view.buttons()[0], view.original)
  assert.equal(view.finish(), view.buttons()[0])
})

test('送审行已过滤、来源停用或仍在请求时，关闭后回到筛选区', () => {
  for (const [ids, active] of [[['a'], 1], [['b'], 0], [undefined, 1]]) {
    const view = fixture()
    view.render(ids, active)
    view.find('dialog').onClose()
    view.render(ids, active)
    assert.equal(view.finish(), view.filters())
  }
})

test('关闭后不抢走新的焦点，送审成功也不回焦即将移除的行', () => {
  const view = fixture()
  view.find('dialog').onClose()
  view.render(['b'])
  const search = view.find('search')
  assert.equal(view.finish(search), search)
  const submitted = fixture()
  submitted.find('form').onSubmit()
  submitted.render(['b'])
  assert.equal(submitted.find('dialog'), undefined)
  assert.equal(submitted.finish(), submitted.document.body)
})

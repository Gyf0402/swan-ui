import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES } from '../src/site/i18n.ts'
import { UI } from '../src/site/ui.ts'

const source = readFileSync(new URL('../src/site/changelog.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'changelog.tsx', { jsx: { runtime: 'classic', pragma: 'element' } })
const kinds = ['new', 'fix']
const releases = [{ source: 'site', version: 'test', anchor: 'synthetic', changes: [
  { kind: 'new', page: 'button' }, { kind: 'fix', page: 'button' }, { kind: 'fix', page: 'switch' },
] }]

function fixture(locale, search) {
  const navigation = []
  const scope = {
    UI, CHANGE_KINDS: kinds, RELEASES: releases, CATALOG: [], Fragment: 'fragment',
    SwanSelect: 'select', GlassButton: 'button', GlassTabs: 'tabs', NumberPop: 'number',
    HugeiconsIcon: 'icon', FileTextIcon: 'file', Toc: 'toc',
    localizedPath: path => path, useHydrated: () => true,
    useNavigate: () => next => navigation.push(next), useMemo: fn => fn(),
    element: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    changelogGroups: items => items.length ? [{ source: 'site', id: 'synthetic', releases: items }] : [],
  }
  const Page = runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nChangelogPage', scope)
  return { tree: Page({ locale, search }), navigation }
}

function all(node, predicate, ancestors = []) {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(child => all(child, predicate, ancestors))
  return [...(predicate(node) ? [{ node, ancestors }] : []),
    ...node.children.flatMap(child => all(child, predicate, [...ancestors, node]))]
}
const text = node => node == null || typeof node === 'boolean' ? '' :
  typeof node === 'object' ? (Array.isArray(node) ? node : node.children).map(text).join('') : String(node)

test('五语筛选、零结果与清空仅更新一个不受手机隐藏样式影响的完整播报区域', () => {
  for (const locale of LOCALES) for (const [search, shown] of [[{}, 3], [{ kind: 'fix' }, 2], [{ c: 'absent' }, 0], [{}, 3]]) {
    const { tree } = fixture(locale, search)
    const regions = all(tree, node => node.props['aria-live'] === 'polite')
    assert.equal(regions.length, 1)
    const { node, ancestors } = regions[0]
    assert.equal(node.props['aria-atomic'], true)
    assert.match(node.props.className, /\bsr-only\b/)
    for (const parent of [...ancestors, node]) {
      assert(!/(?:^|\s)(?:\S+:)?hidden(?:\s|$)/.test(parent.props.className ?? ''))
      assert.notEqual(parent.props['aria-hidden'], true)
    }
    const t = UI[locale].changelog
    const suffix = shown === 3 ? ` ${t.shown.unit}` : ` ${t.shown.of} 3 ${t.shown.unit}`
    assert.equal(text(node), shown + suffix)
    assert.equal(all(node, child => child.type === 'number').length, 0, '动画数字不得进入 live region')
    const visible = all(tree, child => child.type === 'p' && child.props['aria-hidden'] === true)
    assert.equal(visible.length, 1)
    assert.match(visible[0].node.props.className, /ml-auto.*max-sm:hidden/)
    assert.equal(all(visible[0].node, child => child.type === 'number')[0].node.props.value, shown)
  }
})

test('筛选继续复用当前控件与无滚动导航，播报内容不会获取键盘焦点', () => {
  const { tree, navigation } = fixture('zh', {})
  const tabs = all(tree, node => node.type === 'tabs')[0].node
  tabs.props.onValueChange('fix')
  assert.equal(navigation[0].search.kind, 'fix')
  assert.equal(navigation[0].replace, true)
  assert.equal(navigation[0].resetScroll, false)
  const status = all(tree, node => node.props['aria-live'])[0].node
  assert.equal(status.props.tabIndex, undefined)
  assert.equal(status.props.autoFocus, undefined)
})

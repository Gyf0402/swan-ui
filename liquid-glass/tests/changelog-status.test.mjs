import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { CATALOG, CHANGE_KINDS } from '../src/docs/directory.ts'
import { LOCALES } from '../src/site/i18n.ts'
import { UI } from '../src/site/ui.ts'

const source = readFileSync(new URL('../src/site/changelog.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'changelog.tsx', { jsx: { runtime: 'classic', pragma: 'element' } })
// Use the route's allowed component slugs and change kinds, with synthetic releases.
const catalog = CATALOG.filter(page => ['button', 'switch'].includes(page.slug))
const releases = [{ source: 'site', version: 'test', anchor: 'synthetic', changes: [
  { kind: 'new', page: 'button' }, { kind: 'fixed', page: 'button' }, { kind: 'fixed', page: 'switch' },
] }]

function fixture(locale) {
  let search = {}
  const scope = {
    UI, CHANGE_KINDS, RELEASES: releases, CATALOG: catalog, Fragment: 'fragment',
    SwanSelect: 'select', GlassButton: 'button', GlassTabs: 'tabs', NumberPop: 'number',
    HugeiconsIcon: 'icon', FileTextIcon: 'file', Toc: 'toc',
    localizedPath: path => path, useHydrated: () => true,
    useNavigate: () => next => {
      assert.equal(next.to, '.')
      assert.equal(next.replace, true)
      assert.equal(next.resetScroll, false)
      search = next.search
    },
    useMemo: fn => fn(),
    element: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    changelogGroups: items => items.length ? [{ source: 'site', id: 'synthetic', releases: items }] : [],
  }
  const Page = runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nChangelogPage', scope)
  const render = () => Page({ locale, search })
  const control = type => all(render(), node => node.type === type)[0].node
  return {
    render,
    kind(value) {
      const tabs = control('tabs')
      assert(tabs.props.options.some(option => option.value === value))
      tabs.props.onValueChange(value)
    },
    component(value) {
      const select = control('select')
      assert(all(select, node => node.type === 'option' && node.props.value === value).length)
      select.props.onValueChange(value)
    },
    clear() {
      const buttons = all(render(), node => node.type === 'button' && text(node) === UI[locale].changelog.clear)
      buttons.at(-1).node.props.onClick()
      assert.deepEqual(Object.keys(search), [])
    },
  }
}

function all(node, predicate, ancestors = []) {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(child => all(child, predicate, ancestors))
  return [...(predicate(node) ? [{ node, ancestors }] : []),
    ...node.children.flatMap(child => all(child, predicate, [...ancestors, node]))]
}
const text = node => node == null || typeof node === 'boolean' ? '' :
  typeof node === 'object' ? (Array.isArray(node) ? node : node.children).map(text).join('') : String(node)

for (const locale of LOCALES) test(`${locale} 筛选、零结果与清空保留一个手机可用的完整播报区域`, () => {
  const page = fixture(locale)
  const t = UI[locale].changelog
  function check(shown) {
    const tree = page.render()
    const regions = all(tree, node => node.props['aria-live'] === 'polite')
    assert.equal(regions.length, 1)
    const { node, ancestors } = regions[0]
    assert.equal(node.props['aria-atomic'], true)
    assert.match(node.props.className, /\bsr-only\b/)
    for (const parent of [...ancestors, node]) {
      assert(!/(?:^|\s)(?:\S+:)?hidden(?:\s|$)/.test(parent.props.className ?? ''))
      assert.notEqual(parent.props['aria-hidden'], true)
    }
    assert.equal(node.props.tabIndex, undefined)
    assert.equal(node.props.autoFocus, undefined)
    assert.equal(all(tree, child => child.type === 'p' && text(child) === t.empty).length, shown === 0 ? 1 : 0)
    const suffix = shown === 3 ? ` ${t.shown.unit}` : ` ${t.shown.of} 3 ${t.shown.unit}`
    assert.equal(text(node), shown + suffix)
    assert.equal(all(node, child => child.type === 'number').length, 0, '动画数字不得进入 live region')
    const visible = all(tree, child => child.type === 'p' && child.props['aria-hidden'] === true)
    assert.equal(visible.length, 1)
    assert.match(visible[0].node.props.className, /ml-auto.*max-sm:hidden/)
    assert.equal(all(visible[0].node, child => child.type === 'number')[0].node.props.value, shown)
  }
  check(3)
  page.kind('fixed')
  check(2)
  page.clear()
  check(3)
  // Choose the kind first. Once switch is selected, zero-count kinds are hidden.
  page.kind('new')
  check(1)
  page.component('switch')
  check(0)
  page.clear()
  check(3)
})

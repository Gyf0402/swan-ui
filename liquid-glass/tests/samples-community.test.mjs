import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { Children, createElement as h, isValidElement, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { runnerImport } from 'vite'

const locales = ['zh', 'en', 'ja', 'ko', 'tr']

async function sample(name) {
  const file = resolve(import.meta.dirname, '../src/community', name + '.tsx')
  const { module } = await runnerImport(file, { configFile: false })
  return module.default
}

test('QuickSwitch 多实例分别关联自己的列表与活动项，选项不占用 Tab 顺序', async () => {
  const QuickSwitch = await sample('QuickSwitch')
  const html = renderToStaticMarkup(h('main', null, ...locales.map(locale => h(QuickSwitch, { locale, key: locale }))))
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  const sections = [...html.matchAll(/<section>([\s\S]*?)<\/section>/g)]
  assert.equal(sections.length, locales.length)
  for (const [, section] of sections) {
    assert.match(section, /aria-expanded="true"/)
    const list = section.match(/aria-controls="([^"]+)"/)[1]
    const active = section.match(/aria-activedescendant="([^"]+)"/)[1]
    assert.ok(section.includes('role="listbox" id="' + list + '"'))
    assert.ok(section.includes('id="' + active + '" aria-selected="true"'))
    assert.equal(section.match(/role="option" tabindex="-1"/g).length, 4)
  }
})

test('QuickSwitch 无匹配和 Escape 均收起列表，重新聚焦、输入或方向键可恢复', async () => {
  const QuickSwitch = await sample('QuickSwitch')
  const type = value => input => input.onChange({ target: { value } })
  const press = (key, isComposing = false) => input => input.onKeyDown({ key, nativeEvent: { isComposing }, preventDefault() {} })
  const escape = press('Escape')

  // Replay input events across React renders, including events that leave the command unchanged.
  function render(...events) {
    function findInput(node) {
      if (!isValidElement(node)) return
      if (node.props.role === 'combobox') return node.props
      return Children.toArray(node.props.children).map(findInput).find(Boolean)
    }
    function Exercise() {
      const [step, advance] = useState(0)
      const view = QuickSwitch({ locale: 'en' })
      if (events[step]) {
        events[step](findInput(view))
        advance(step + 1)
      }
      return view
    }
    return renderToStaticMarkup(h(Exercise))
  }

  const missing = type('xyz')
  const empty = render(missing)
  const closed = render(missing, escape)
  for (const html of [empty, closed, render(type('Copy'), escape), render(escape, press('Enter'))]) {
    const list = html.match(/aria-controls="([^"]+)"/)[1]
    assert.ok(html.includes('role="listbox" id="' + list + '"'))
    assert.match(html, /role="listbox"[^>]* hidden=""/)
    assert.match(html, /aria-expanded="false"/)
    assert.doesNotMatch(html, /aria-activedescendant|role="option"/)
  }
  assert.match(empty, /role="status">No matches/)
  assert.match(closed, /value=""/)
  assert.doesNotMatch(closed, /role="status"/)
  assert.doesNotMatch(render(press('Enter'), escape), /role="status"/)

  const match = render(escape, type('Copy'), press('Escape', true))
  assert.match(match, /aria-expanded="true"/)
  assert.match(match, /value="Copy"/)
  assert.equal(match.match(/role="option"/g).length, 1)
  assert.match(render(escape, input => input.onFocus()), /aria-expanded="true"/)
  assert.match(render(escape, input => input.onClick()), /aria-expanded="true"/)
  assert.match(render(escape, press('ArrowDown')), /aria-activedescendant="[^"]+-command-1"/)
  assert.match(render(escape, press('ArrowUp')), /aria-activedescendant="[^"]+-command-4"/)
  assert.match(render(escape, press('ArrowUp'), press('ArrowDown'), press('Enter')), /✓ New canvas/)
})

test('GlassArcPricing 开关与文字共用一个原生按钮，初始状态和金额对应', async () => {
  const GlassArcPricing = await sample('GlassArcPricing')
  for (const locale of locales) {
    for (const defaultYearly of [true, false]) {
      const html = renderToStaticMarkup(h(GlassArcPricing, { locale, defaultYearly }))
      const billing = html.slice(html.indexOf('<div class="garc__billing">'))
      assert.equal(billing.match(/<button /g).length, 1)
      assert.match(billing, /<button type="button" role="switch"[^>]*>.*?<span>[^<]+<\/span><\/button>/)
      assert.ok(billing.includes('aria-checked="' + defaultYearly + '"'))
      assert.ok(billing.includes(defaultYearly ? '$144' : '$15'))
    }
  }
})

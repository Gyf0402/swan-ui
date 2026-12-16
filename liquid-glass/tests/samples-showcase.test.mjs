import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { arcHtml } from '../src/site/collection/showcase/arc.ts'
import { folioHtml } from '../src/site/collection/showcase/folio.ts'
import { tideHtml } from '../src/site/collection/showcase/tide.ts'

const locales = ['zh', 'en', 'ja', 'ko', 'tr']

// Run the self-contained preview script, including its delegated click handler.
function preview(html) {
  const events = {}
  const nodes = new Map()
  const node = () => ({
    dataset: {}, isConnected: true, addEventListener() {}, appendChild() {}, toggleAttribute() {},
    setAttribute(name, value) { this[name] = value },
    focus() { document.activeElement = this },
    closest() { return this },
    hasAttribute(name) { return name in this },
  })
  const get = selector => {
    if (!nodes.has(selector)) nodes.set(selector, node())
    return nodes.get(selector)
  }
  const document = {
    querySelector: get, querySelectorAll: () => [], createElement: node,
    addEventListener(type, fn) { events[type] = fn },
  }
  if (html.includes('data-folio-bag hidden')) get('[data-folio-bag]').hidden = true
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  runInNewContext(script, {
    document, parent: { postMessage() {} }, requestAnimationFrame() {},
    window: { addEventListener() {}, setTimeout: fn => fn() },
  })
  function click(selector, dataset = {}) {
    const target = get(selector)
    target.dataset = dataset
    target[selector.slice(1, -1)] = true
    events.click({ target })
  }
  return { get, click, focused: selector => document.activeElement === get(selector) }
}

test('弧线电台图例只显示一次选中时间范围的本地化文字', () => {
  for (const locale of locales) {
    const html = arcHtml(locale)
    const { get, click } = preview(html)
    const ranges = [...html.matchAll(/data-arc-range="(\d+)"[^>]*>([^<]+)<\/button>/g)]
    assert.deepEqual(ranges.map(match => match[1]), ['7', '30', '90'])
    assert.equal(get('#arc-range-label').textContent, ranges[1][2])
    for (const [, arcRange, label] of ranges) {
      click('[data-arc-range]', { arcRange })
      assert.equal(get('#arc-range-label').textContent, label)
    }
  }
})

test('折页版画序号和画面名称同步，移除、清空和关闭遮罩后焦点仍可用', () => {
  for (const locale of locales) {
    const { get, click, focused } = preview(folioHtml(locale))
    for (const folioPrint of ['0', '1', '2']) {
      click('[data-folio-print]', { folioPrint })
      assert.ok(get('#folio-print-index').textContent.endsWith('0' + (Number(folioPrint) + 1) + ' / 03'))
      assert.equal(get('#folio-showcase-view')['aria-label'], get('#folio-print-title').textContent)
      click('[data-folio-add]')
      assert.ok(focused('[data-folio-bag-close]'))
      click('[data-folio-bag]')
      assert.equal(get('[data-folio-bag]').hidden, true)
      assert.ok(focused('[data-folio-add]'))
    }
    click('[data-folio-bag-open]')
    click('[data-folio-qty]', { folioQty: '1', delta: '1' })
    assert.ok(focused('[data-folio-qty="1"][data-delta="1"]'))
    click('[data-folio-remove]', { folioRemove: '1' })
    assert.ok(focused('[data-folio-remove="1"]'))
    click('[data-folio-remove]', { folioRemove: '1' })
    assert.ok(focused('[data-folio-remove="0"]'))
    click('[data-folio-remove]', { folioRemove: '0' })
    assert.ok(focused('[data-folio-bag-close]'))
    click('[data-folio-bag-close]')
    assert.ok(focused('[data-folio-bag-open]'))
    click('[data-folio-add]')
    click('[data-folio-clear]')
    assert.ok(focused('[data-folio-bag-close]'))
  }
})

test('潮汐里的行程、手记、选岛和今日潮位均指向对应内容', () => {
  for (const locale of locales) {
    const html = tideHtml(locale)
    const links = section => [...section.matchAll(/href="(#[^"]+)"/g)].map(match => match[1])
    assert.deepEqual(links(html.match(/<nav [\s\S]*?<\/nav>/)[0]), ['#stay', '#plan', '#moments', '#stay'])
    assert.deepEqual(links(html.match(/<div class="hero-actions">[\s\S]*?<\/div>/)[0]), ['#stay', '#tide-now'])
    assert.match(html, /class="tide-card"[^>]*id="tide-now"[^>]*tabindex="-1"[\s\S]*?14:26/)
    assert.match(html, /id="stay"[^>]*>[\s\S]*?role="radiogroup"/)
    assert.match(html, /class="summary" id="plan"/)
    assert.match(html, /class="moments" id="moments"/)
  }
})

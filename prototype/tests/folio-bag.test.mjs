import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { folioHtml } from '../../liquid-glass/src/site/collection/showcase/folio.ts'

// Exercise the same inline script that runs in the preview and downloaded HTML.
function shop(locale = 'zh') {
  const nodes = new Map()
  const events = {}
  const get = selector => {
    if (!nodes.has(selector)) nodes.set(selector, {
      dataset: {}, innerHTML: '', setAttribute() {}, toggleAttribute() {}, focus() {},
      appendChild(item) { this.innerHTML += item.innerHTML },
    })
    return nodes.get(selector)
  }
  const document = {
    querySelector: get, querySelectorAll: () => [], createElement: () => ({}),
    addEventListener(type, fn) { events[type] = fn },
  }
  const script = folioHtml(locale).match(/<script>([\s\S]*?)<\/script>/)[1]
  runInNewContext(script, {
    document, parent: { postMessage() {} }, requestAnimationFrame() {},
    window: { addEventListener() {}, setTimeout: fn => fn() },
  })
  function click(action, dataset = {}) {
    const button = { dataset, hasAttribute: name => name === 'data-folio-' + action }
    events.click({ target: { closest: () => button } })
  }
  return {
    add: () => click('add'),
    close: () => click('bag-close'),
    adjust: (delta, index = 0) => click('qty', { folioQty: String(index), delta: String(delta) }),
    click,
    note: () => get('#folio-bag-note').textContent,
    added: () => get('#folio-add-status').textContent,
    totals: () => [
      get('[data-folio-count]').textContent,
      get('#folio-subtotal').textContent,
      ...Array.from(get('#folio-bag-items').innerHTML.matchAll(/<output>(\d+)<\/output>/g), match => match[1]),
    ],
  }
}

test('折页同一规格满 9 件后，重复加入和加号都保持数量与小计，减量后可再加入', () => {
  const bag = shop()
  bag.add()
  bag.adjust(-1)
  assert.deepEqual(bag.totals(), ['1', '¥780', '1'])
  for (let i = 1; i < 9; i++) bag.adjust(1)
  const full = ['9', '¥7,020', '9']
  assert.deepEqual(bag.totals(), full)
  bag.close()
  bag.add()
  assert.deepEqual(bag.totals(), full)
  assert.match(bag.added(), /9/)
  bag.adjust(1)
  assert.deepEqual(bag.totals(), full)
  assert.match(bag.note(), /9/)
  bag.adjust(-1)
  assert.deepEqual(bag.totals(), ['8', '¥6,240', '8'])
  assert.doesNotMatch(bag.note(), /9/)
  bag.close()
  bag.add()
  assert.deepEqual(bag.totals(), full)
  assert.equal(bag.added(), '已加入购物袋')
})

test('折页按版画、尺寸、画框分别计数，移除和清空后没有过期的上限提示', () => {
  const bag = shop()
  for (let i = 0; i < 11; i++) { bag.add(); bag.close() }
  bag.click('size', { folioSize: '0' })
  bag.add()
  assert.deepEqual(bag.totals(), ['10', '¥7,660', '9', '1'])
  assert.doesNotMatch(bag.note(), /9/)
  bag.close()
  bag.click('frame', { folioFrame: '0' })
  bag.add()
  bag.close()
  bag.click('print', { folioPrint: '1' })
  bag.add()
  assert.deepEqual(bag.totals(), ['12', '¥8,640', '9', '1', '1', '1'])
  bag.adjust(1)
  bag.click('remove', { folioRemove: '0' })
  assert.deepEqual(bag.totals(), ['3', '¥1,620', '1', '1', '1'])
  assert.doesNotMatch(bag.note(), /9/)
  bag.click('clear')
  assert.deepEqual(bag.totals(), ['0', '¥0'])
})

test('折页五种语言都说明上限，超量时不显示加入成功', () => {
  const messages = new Set()
  for (const locale of ['zh', 'en', 'ko', 'ja', 'tr']) {
    const bag = shop(locale)
    bag.add()
    const success = bag.added()
    for (let n = 1; n < 9; n++) bag.adjust(1)
    bag.close()
    bag.add()
    assert.notEqual(bag.added(), success)
    assert.equal(bag.added(), bag.note())
    assert.match(bag.note(), /9/)
    messages.add(bag.note())
  }
  assert.equal(messages.size, 5)
})

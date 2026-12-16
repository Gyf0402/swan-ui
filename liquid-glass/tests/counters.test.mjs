import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

// Compile only the two TSX entries in memory without starting the application.
async function component(path, imports = {}) {
  const source = readFileSync(new URL('../src/components/' + path, import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: 'automatic' } })
  const js = code.replace(/from "(.+?)"/g, (_, id) => `from "${imports[id] ?? import.meta.resolve(id)}"`)
  return 'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
}

const url = await component('liquid-glass/glass-counter.tsx')
const counter = await import(url)
const pop = await import(await component('ui/number-pop.tsx', { '../liquid-glass/glass-counter': url }))

test('preserves named exports, default exports and public motion settings', () => {
  assert.equal(counter.default, counter.GlassCounter)
  assert.equal(pop.default, pop.NumberPop)
  assert.equal(counter.REEL.ease.length, 4)
  assert.ok(counter.REEL.stepDur > 0)
})

for (const Component of [counter.GlassCounter, pop.NumberPop]) {
  test(`${Component.name} has a single accessible label matching every visible digit`, () => {
    for (const [value, locales, format] of [
      [-1234567.8, 'en-IN', { minimumFractionDigits: 2 }],
      [0.0725, 'de-DE', { style: 'percent', maximumFractionDigits: 2 }],
      [-52.3, 'ar-EG', { style: 'currency', currency: 'EGP' }],
      [314, 'en-u-nu-mathbold'],
      [1234, 'zh-CN', { notation: 'scientific' }],
      [NaN, 'ja-JP'],
      [Infinity, 'en-US'],
    ]) {
      const expected = new Intl.NumberFormat(locales, format).format(value)
      const html = renderToStaticMarkup(createElement(Component, { value, locales, format, className: 'readout' }))
      assert.match(html, /class="readout"/)
      const strings = html.split(/<span[^>]*aria-hidden="true"[^>]*>/).map(part => part.replace(/<[^>]+>/g, ''))
      assert.deepEqual(strings, [expected, expected])
    }
  })
}

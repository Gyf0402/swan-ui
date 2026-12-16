import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { createElement as h } from 'react'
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
    const list = section.match(/aria-controls="([^"]+)"/)[1]
    const active = section.match(/aria-activedescendant="([^"]+)"/)[1]
    assert.ok(section.includes('role="listbox" id="' + list + '"'))
    assert.ok(section.includes('id="' + active + '" aria-selected="true"'))
    assert.equal(section.match(/role="option" tabindex="-1"/g).length, 4)
  }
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

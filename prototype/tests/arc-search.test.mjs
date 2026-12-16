import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { arcHtml } from '../../liquid-glass/src/site/collection/showcase/arc.ts'

// Drive the same search and export handlers in the preview and standalone file.
function dashboard(locale) {
  const nodes = new Map()
  const rows = []
  const events = {}
  let csv
  const table = {
    set innerHTML(_) { rows.length = 0 },
    appendChild(row) { rows.push(row.index) },
  }
  const document = {
    querySelector(selector) {
      if (selector === '#arc-episodes') return table
      if (!nodes.has(selector)) nodes.set(selector, { addEventListener(type, fn) { events[type] = fn } })
      return nodes.get(selector)
    },
    querySelectorAll: () => [],
    createElement: () => ({
      setAttribute(name, value) { if (name === 'data-arc-episode') this.index = Number(value) },
      click() {}, remove() {},
    }),
    body: { appendChild() {} },
    addEventListener(type, fn) { events[type] = fn },
  }
  const script = arcHtml(locale).match(/<script>([\s\S]*?)<\/script>/)[1]
  runInNewContext(script, {
    document, Blob, parent: { postMessage() {} }, requestAnimationFrame() {},
    window: { addEventListener() {}, setTimeout() {} },
    URL: { createObjectURL(blob) { csv = blob; return 'blob:report' } },
  })
  function click(dataset) {
    const button = { dataset, hasAttribute: name => name === 'data-arc-report' && 'arcReport' in dataset }
    events.click({ target: { closest: () => button } })
  }
  return {
    search(value) {
      events.input({ target: { value } })
      return [...rows]
    },
    click,
    async report() {
      click({ arcReport: '' })
      return (await csv.text()).trim().split('\n').slice(1)
    },
  }
}

test('弧线的土耳其语节目名按页面语言匹配，列表和导出包含相同单集', async () => {
  const arc = dashboard('tr')
  arc.click({ arcSort: 'date' })
  assert.deepEqual(arc.search('şehir'), [2, 5])
  assert.deepEqual(arc.search('  ŞEHİR  '), [2, 5])
  assert.deepEqual(arc.search('ŞEHİR DİLİMLERİ'.normalize('NFD')), [2, 5])
  const report = await arc.report()
  assert.equal(report.length, 2)
  assert.match(report[0], /^"Bir sokağın on iki sesi","Şehir Dilimleri",/)
  assert.match(report[1], /^"Şemsiye tamircisi","Şehir Dilimleri",/)
  arc.click({ arcStatus: 'draft' })
  assert.deepEqual(await arc.report(), [])
  assert.deepEqual(arc.search(''), [4, 6])
})

test('弧线的土耳其语单集标题分别匹配带点和不带点的 I', () => {
  const arc = dashboard('tr')
  assert.deepEqual(arc.search('aralık'), [6])
  assert.deepEqual(arc.search('ARALIK'), [6])
  assert.deepEqual(arc.search('İKİDE'), [0])
  assert.deepEqual(arc.search('ARALİK'), [])
})

test('弧线保留英语的大小写规则和中日韩节目名搜索', () => {
  for (const [locale, query] of [['en', 'CITY SLICES'], ['zh', '城市切片'], ['ja', '街の切片'], ['ko', '도시 조각']]) {
    const arc = dashboard(locale)
    arc.click({ arcSort: 'date' })
    assert.deepEqual(arc.search(query), [2, 5])
    assert.equal(arc.search('  ').length, 7)
  }
})

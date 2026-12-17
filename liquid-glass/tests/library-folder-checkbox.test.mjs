import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// #247 — the archive dialog reuses the kit's glass Checkbox. Load the real component
// in memory (no dev server, no port) so the label/ARIA contract is the shipped one.
const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true },
})
test.after(() => server.close())

const { Checkbox } = await server.ssrLoadModule('/src/components/liquid-glass/controls/Checkbox.tsx')
const library = readFileSync(new URL('../src/site/space/library.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/site/space/workspace.css', import.meta.url), 'utf8')

const render = (props) => renderToStaticMarkup(createElement(Checkbox, props))
const text = (html) => html.replace(/<[^>]+>/g, '')
const tags = (html, name) => html.match(new RegExp('<' + name + '\\b[^>]*>', 'g')) ?? []
const declarations = (selector) => {
  const rule = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'))
  assert.ok(rule, `missing rule ${selector}`)
  return rule[1]
}
// The row markup exactly as the dialog builds it, up to its closing tag.
const row = library.match(/const include=[\s\S]*?<\/div>\n\s*\}\)\}/)?.[0] ?? ''

test('一行只有一个标签：Checkbox 自带 label 指向方框，名称与数量都在读屏名称里', () => {
  const name = 'A long folder name that wraps instead of being clipped'
  const count = '1,234 项'
  const html = render({ size: 'sm', label: name, description: count, checked: false })
  const label = html.match(/<label for="([^"]+)"[^>]*>([\s\S]*?)<\/label>/)
  const button = html.match(/<button id="([^"]+)"[^>]*>/)

  assert.ok(label && button, 'one <label for> and the checkbox button')
  assert.equal(label[1], button[1], 'the label points at the checkbox, not at the hidden input')
  assert.equal(tags(html, 'label').length, 1, 'no second label around the row')
  // Accessible name = both lines of the component's own label; the long name is not cut.
  assert.ok(text(label[2]).includes(name))
  assert.ok(text(label[2]).includes(count))

  // The form input is a hidden duplicate: aria-hidden, untabbable, no id to steal the label.
  const [input] = tags(html, 'input')
  assert.match(input, /type="checkbox"/)
  assert.match(input, /aria-hidden="true"/)
  assert.match(input, /tabindex="-1"/)
  assert.doesNotMatch(input, /\bid=/)
  assert.doesNotMatch(input, /\bname=/)
  assert.equal(tags(html, 'input').length, 1)
})

test('方框是原生 button，role=checkbox：键盘空格只有这一个焦点停靠点', () => {
  const html = render({ label: 'Design', checked: true })
  const [button] = tags(html, 'button')
  assert.match(button, /type="button"/)
  assert.match(button, /role="checkbox"/)
  assert.match(button, /aria-checked="true"/)
  assert.match(button, /tabindex="0"/)
  // A native button activates once on Space; the kit does not add a second key handler,
  // and the aria-hidden input is out of the tab order.
  assert.equal(tags(html, 'button').length, 1)
})

test('多选态：每行各自 aria-checked，行与行之间的 id 不重复', () => {
  const html = renderToStaticMarkup(
    createElement(
      'div',
      null,
      ...['glass', 'motion', 'type'].map((name, index) =>
        createElement(Checkbox, { key: name, size: 'sm', label: name, description: '3 items', checked: index !== 1 }),
      ),
    ),
  )
  const ids = tags(html, 'button').map((tag) => tag.match(/id="([^"]+)"/)[1])
  assert.equal(ids.length, 3)
  assert.equal(new Set(ids).size, 3)
  assert.deepEqual(
    tags(html, 'button').map((tag) => tag.match(/aria-checked="([^"]+)"/)[1]),
    ['true', 'false', 'true'],
  )
})

test('请求中禁用：pending 交给 Checkbox，整行不可点也不可聚焦', () => {
  const html = render({ label: 'Design', description: '0 项', checked: false, disabled: true })
  const [button] = tags(html, 'button')
  assert.match(button, /\bdisabled=""/)
  assert.match(button, /aria-disabled="true"/)
  assert.doesNotMatch(button, /tabindex="0"/)
  assert.match(html, /data-disabled/)
  // The count is still announced while disabled, so an empty folder reads "0 项".
  assert.ok(text(html).includes('0 项'))
})

test('归档弹窗改用 Checkbox：没有第二层 label、裸 input 或行级点击', () => {
  assert.ok(row, 'the folder map renders one row per folder')
  assert.match(row, /<div className="ws-file-row" key=\{f\.id\}>/)
  assert.match(row, /<Checkbox size="sm" label=\{f\.name\} description=\{folderCount\(locale,f\.items\.length\)\}/)
  assert.match(row, /checked=\{include\} disabled=\{pending\}/)
  assert.match(row, /onChange=\{next=>void mutate\(\{action:'file',id:modal\.id,folder:f\.id,include:next\}\)\}/)
  // One handler in the row and it is the Checkbox's: no onClick on the wrapper, which would
  // fire a second time when the label forwards the click to the box.
  assert.equal((row.match(/onChange=|onClick=/g) ?? []).length, 1)
  assert.doesNotMatch(row, /<label|<input|type="checkbox"/)
  const file = library.match(/\{modal\.action==='file'\?<>([\s\S]*?)<\/>:<form/)[1]
  assert.doesNotMatch(file, /<input|accent-color/)
})

test('失败恢复原状态：勾选是受控的，请求结束总会清掉乐观值与错误', () => {
  assert.match(row, /const include=moving\?\.folder===f\.id\?moving\.include:f\.items\.includes\(modal\.id!\)/)
  assert.match(library, /if \(payload\.action==='file'\)mark\(\{folder:String\(payload\.folder\),include:!!payload\.include\}\)/)
  assert.match(library, /finally\{mark\(undefined\)\}/)
  assert.match(library, /catch\(e\)\{say\(/)
  // Checkbox syncs its inner state back to the controlled prop, so clearing `moving`
  // re-renders the box as the folder was before the failed request.
  assert.match(library, /checked=\{include\}/)
})

test('数量的五语文案在归档行本地定义，且按语言格式化大数字', () => {
  assert.match(library, /new Intl\.NumberFormat\(locale\)\.format\(count\)/)
  for (const unit of ['项', 'items', '개', '件', 'öğe']) assert.ok(library.includes(unit), `missing ${unit}`)
  for (const locale of ['zh', 'en', 'ko', 'ja', 'tr']) {
    assert.ok(library.includes(locale + ':`${value}'), `missing ${locale} count text`)
  }
})

test('列表滚动、图层与焦点：长列表按需绘制，左侧留出玻璃盖和焦点环空间', () => {
  const list = declarations('.ws-file-list')
  assert.match(list, /max-height:44dvh/)
  assert.match(list, /overflow:auto/)
  assert.match(list, /overscroll-behavior:contain/)
  const line = declarations('.ws-file-list .ws-file-row')
  assert.match(line, /content-visibility:auto/)
  assert.match(line, /contain-intrinsic-size:auto 62px/)
  // 14px inline start: the cap hangs ~7px left of an 18px box, and the focus ring 2px more.
  assert.match(line, /padding:10px 3px 10px 14px/)
  assert.match(declarations('.ws-file-list .ws-file-row label'), /min-width:0/)
  // The old full-row <label> styling is gone with the raw input.
  assert.doesNotMatch(css, /\.ws-file-list label\{[^}]*cursor:pointer/)
  assert.doesNotMatch(css, /\.ws-file-list input\{/)
})

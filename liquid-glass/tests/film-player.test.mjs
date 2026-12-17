import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LANGUAGE_NAMES, LOCALES } from '../src/site/i18n.ts'

const source = readFileSync(new URL('../src/site/controls/film-player.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'film-player.tsx', { jsx: { runtime: 'classic', pragma: 'element' } })

// Run the real component and its handlers with synthetic tracks and a small hook
// host. No film, DOM library, network service or additional dependency is needed.
function fixture(initial = 'zh') {
  const slots = [], pending = []
  let cursor = 0, dirty = false, tree, locale = initial
  const tracks = LOCALES.map(language => ({ language, mode: 'disabled', activeCues: [{ text: `synthetic ${language}` }],
    listeners: new Set(), addEventListener(name, fn) { this.listeners.add(fn) },
    removeEventListener(name, fn) { this.listeners.delete(fn) } }))
  const video = { textTracks: tracks }
  const player = { current: video }
  const scope = {
    LOCALES, LANGUAGE_NAMES, SwanSelect: 'select', GlassButtonGroup: 'toolbar', GlassButtonGroupItem: 'button',
    window: { clearTimeout() {}, setTimeout() { return 1 } },
    document: { addEventListener() {}, removeEventListener() {} },
    element: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial } },
    useState(initial) {
      const index = cursor++
      slots[index] ??= { value: initial }
      return [slots[index].value, next => {
        const value = typeof next === 'function' ? next(slots[index].value) : next
        if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true }
      }]
    },
    useEffect(effect, deps) {
      const index = cursor++, previous = slots[index]
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
        slots[index] = { deps }
        pending.push(() => { previous?.cleanup?.(); slots[index].cleanup = effect() })
      }
    },
  }
  const Player = runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nFilmPlayer', scope)
  function render() {
    let attempts = 0
    do {
      assert(++attempts < 10, 'effects should settle')
      dirty = false; cursor = 0
      tree = Player({ player, locale, title: 'Synthetic film', sync() {}, failed() {} })
      while (pending.length) pending.shift()()
    } while (dirty)
    return tree
  }
  function nodes(node = tree) {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(child => nodes(child))
    return [node, ...node.children.flatMap(child => nodes(child))]
  }
  const control = () => nodes().find(node => node.props.className === 'film-cc')
  const selected = () => tracks.filter(track => track.mode === 'hidden').map(track => track.language)
  function key(options = {}) {
    const { blocked = '', ...overrides } = options
    const event = { key: 'c', target: { closest: selector => blocked && selector.includes(blocked) ? {} : null },
      preventDefault() { this.prevented = true }, ...overrides }
    tree.props.onKeyDown(event); render()
    return event
  }
  render()
  return { render, key, control, selected, tracks,
    select(value) { control().props.onValueChange(value); render() },
    changeLocale(next) { locale = next; render() },
    line: () => nodes().find(node => node.props.className === 'film-sub')?.children[0].children[0],
    dispose() { for (const slot of slots) slot?.cleanup?.() },
  }
}

test('C 开关及菜单关闭均恢复最近选择，字幕选项、文本和无障碍名称一致', () => {
  const player = fixture()
  assert.equal(player.control().props.value, 'zh')
  for (const language of ['ja', 'en']) {
    player.select(language)
    assert.equal(player.line(), `synthetic ${language}`)
    assert.deepEqual(player.selected(), [language])
    assert.equal(player.key().prevented, true)
    assert.equal(player.control().props.value, '')
    assert.equal(player.line(), undefined)
    assert.deepEqual(player.selected(), [])
    player.key()
    assert.equal(player.control().props.value, language)
    assert.match(player.control().props['aria-label'], new RegExp(LANGUAGE_NAMES[language]))
    assert.equal(player.line(), `synthetic ${language}`)
    player.select('')
    player.key({ key: 'C' })
    assert.equal(player.control().props.value, language)
  }
  player.dispose()
  assert(player.tracks.every(track => track.listeners.size === 0))
})

test('输入和字幕下拉控件、已处理事件及所有修饰键不会被 C 劫持', () => {
  const player = fixture()
  player.select('ja')
  for (const options of [{ blocked: 'input' }, { blocked: 'select' }, { blocked: 'textarea' },
    { blocked: 'contenteditable' }, { blocked: 'combobox' }, { blocked: 'listbox' },
    { defaultPrevented: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
    assert.equal(player.key(options).prevented, undefined, JSON.stringify(options))
    assert.equal(player.control().props.value, 'ja')
  }
  player.dispose()
})

test('页面语言改变或重新挂载时恢复各自页面默认语言，不共享播放器偏好', () => {
  const first = fixture()
  first.select('ja'); first.select('')
  first.changeLocale('tr')
  assert.equal(first.control().props.value, 'tr')
  first.key(); first.key()
  assert.equal(first.control().props.value, 'tr')
  first.changeLocale('zh')
  assert.equal(first.control().props.value, 'zh')
  const other = fixture('ko')
  assert.equal(other.control().props.value, 'ko')
  first.dispose(); other.dispose()
  const remounted = fixture('zh')
  assert.equal(remounted.control().props.value, 'zh')
  remounted.dispose()
})

import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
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
  const tracks = LOCALES.map(language => Object.assign(new EventTarget(), {
    language, mode: 'disabled', activeCues: [],
  }))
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
  function checkTracks(language) {
    for (const track of tracks) {
      const active = track.language === language
      assert.equal(track.mode, active ? 'hidden' : 'disabled')
      assert.equal(getEventListeners(track, 'cuechange').length, active ? 1 : 0)
    }
  }
  function cue(language, ...lines) {
    const track = tracks.find(item => item.language === language)
    track.activeCues = lines.map(text => ({ text }))
    track.dispatchEvent(new Event('cuechange'))
    render()
  }
  function key(options = {}) {
    const { path = ['button'], ...overrides } = options
    const event = { key: 'c', target: { closest: selector => selector.split(',').some(part => path.includes(part.trim())) ? {} : null },
      preventDefault() { this.prevented = true }, ...overrides }
    tree.props.onKeyDown(event); render()
    return event
  }
  render()
  return { key, control, checkTracks, cue,
    select(value) {
      assert(nodes(control()).some(node => node.type === 'option' && node.props.value === value))
      control().props.onValueChange(value)
      render()
    },
    changeLocale(next) { locale = next; render() },
    line: () => nodes().find(node => node.props.className === 'film-sub')?.children[0].children[0],
    dispose() {
      for (const slot of slots) slot?.cleanup?.()
      assert(tracks.every(track => getEventListeners(track, 'cuechange').length === 0))
    },
  }
}

test('C 开关及菜单关闭均恢复最近选择，字幕选项、文本和无障碍名称一致', () => {
  const player = fixture()
  assert.equal(player.control().props.value, 'zh')
  player.checkTracks('zh')
  for (const language of ['ja', 'en']) {
    player.select(language)
    player.checkTracks(language)
    player.cue(language, `synthetic ${language}`)
    assert.equal(player.line(), `synthetic ${language}`)
    player.cue('zh', 'inactive')
    assert.equal(player.line(), `synthetic ${language}`)
    assert.equal(player.key().prevented, true)
    assert.equal(player.control().props.value, '')
    player.checkTracks('')
    player.cue(language, 'while off')
    assert.equal(player.line(), undefined)
    player.key()
    player.checkTracks(language)
    assert.equal(player.control().props.value, language)
    assert.match(player.control().props['aria-label'], new RegExp(LANGUAGE_NAMES[language]))
    assert.equal(player.line(), 'while off')
    player.cue(language, 'first', 'second')
    assert.equal(player.line(), 'first\nsecond')
    player.cue(language)
    assert.equal(player.line(), undefined)
    player.select('')
    player.checkTracks('')
    player.key({ key: 'C' })
    assert.equal(player.control().props.value, language)
    player.checkTracks(language)
  }
  player.dispose()
})

test('输入和字幕下拉控件、已处理事件及所有修饰键不会被 C 劫持', () => {
  const player = fixture()
  player.select('ja')
  for (const options of [{ path: ['input'] }, { path: ['select'] }, { path: ['textarea'] },
    { path: ['span', '[contenteditable]'] }, { path: ['span', '[role=combobox]'] }, { path: ['[role=option]', '[role=listbox]'] },
    { defaultPrevented: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { key: 'C', shiftKey: true }]) {
    assert.equal(player.key(options).prevented, undefined, JSON.stringify(options))
    assert.equal(player.control().props.value, 'ja')
  }
  assert.equal(player.key({ path: ['button', '[role=toolbar]'] }).prevented, true)
  player.checkTracks('')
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

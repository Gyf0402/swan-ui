import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES } from '../src/site/i18n.ts'
import { UI } from '../src/site/ui.ts'

// Exercise the header's actual toggle without loading its navigation, WebGL or session.
async function fixture(initial) {
  let theme = initial
  const turns = [], warmed = []
  const source = readFileSync(new URL('../src/site/header.tsx', import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, 'header.tsx', {
    jsx: { runtime: 'classic', pragma: 'element' },
  })
  const scope = {
    UI, GlassButtonGroupItem: 'button', HugeiconsIcon: 'icon', Sun01Icon: 'sun', MoonStarIcon: 'moon',
    cn: (...values) => values.filter(Boolean).join(' '),
    element: (type, props, ...children) => ({ type, ...props, children }),
    useTheme: () => [theme],
    warmTheme: () => warmed.push(theme),
    turnTheme(next, control) { turns.push({ next, control }); theme = next },
  }
  const toggle = runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nThemeToggle', scope)
  return { render: props => toggle(props), turns, warmed }
}

test('页头主题按钮以稳定的五语深色名称报告当前按下状态', async () => {
  for (const locale of LOCALES) {
    for (const compact of [false, true]) {
      for (const theme of ['light', 'dark']) {
        const control = await fixture(theme)
        const button = control.render({ locale, compact })
        assert.equal(button['aria-label'], UI[locale].theme.dark, locale)
        assert.equal(button['aria-pressed'], theme === 'dark', locale + ':' + theme)
        assert.ok(button.className.includes('w-8'))
        assert.equal(button.className.includes('max-[336px]:hidden!'), compact)
      }
    }
  }
})

test('切换后按下状态随主题更新，名称与尺寸保持稳定并保留动画入口', async () => {
  for (const locale of LOCALES) {
    const control = await fixture('light')
    const props = { locale }
    const light = control.render(props)
    light.onFocus()
    light.onPointerEnter()
    assert.equal(control.warmed.length, 2)
    const currentTarget = { id: 'theme-control' }
    light.onClick({ currentTarget })
    const dark = control.render(props)
    assert.equal(control.turns[0].next, 'dark')
    assert.equal(control.turns[0].control, currentTarget)
    assert.equal(dark['aria-pressed'], true)
    assert.equal(dark['aria-label'], light['aria-label'])
    assert.equal(dark.className, light.className)
    dark.onClick({ currentTarget })
    assert.equal(control.render(props)['aria-pressed'], false)
    assert.equal(control.turns[1].next, 'light')
  }
})

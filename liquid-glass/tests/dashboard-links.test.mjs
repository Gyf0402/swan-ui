import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dashboardPath, LOCALES } from '../src/site/i18n.ts'

test('工作台链接使用 lang 参数，保留操作锚点且不生成空锚点', () => {
  for (const locale of LOCALES) {
    const base = '/dashboard?lang=' + locale
    assert.equal(dashboardPath(locale), base)
    assert.equal(dashboardPath(locale, ''), base)
    for (const section of ['rights-privacy', 'security', 'rights', 'feedback-new=work%2F123']) {
      assert.equal(dashboardPath(locale, section), base + '#' + section)
    }
  }
})

test('AI 账号导入未登录时，登录入口使用当前语言打开工作台首页', () => {
  const studio = readFileSync(new URL('../src/site/ai-handoff/studio.tsx', import.meta.url), 'utf8')
  assert.match(studio, /href=\{dashboardPath\(locale\)\}[^>]*>\s*\{accountT\.signIn\}/)
})

test('隐私政策与版权页的操作链接分别指向对应的工作台分区', () => {
  const legal = readFileSync(new URL('../src/site/space/legal.tsx', import.meta.url), 'utf8')
  assert.match(legal, /href=\{dashboardPath\(locale,\s*['"]rights-privacy['"]\)\}[^>]*>\s*\{t\.privacyCase\}/)
  assert.match(legal, /href=\{dashboardPath\(locale,\s*['"]security['"]\)\}[^>]*>\s*\{t\.security\}/)
  assert.match(legal, /href=\{dashboardPath\(locale,\s*['"]rights['"]\)\}[^>]*>\s*\{t\.requests\}/)
})

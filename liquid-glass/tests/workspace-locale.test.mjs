import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dashboardLocaleUrl } from '../src/site/space/workspace-locale.ts'

const LOCALES = ['zh', 'en', 'ko', 'ja', 'tr']

test('无参数入口与已有 lang 入口切换五语时都写入 lang（含 zh）且不追加重复参数', () => {
  // 无参数入口 /dashboard#saved -> 切换五语
  for (const locale of LOCALES) {
    assert.equal(
      dashboardLocaleUrl('/dashboard', '', '#saved', locale),
      `/dashboard?lang=${locale}#saved`,
    )
  }

  // 已有 lang 与其他参数：en -> zh -> ja 连续切换
  const step1 = dashboardLocaleUrl('/dashboard', '?lang=en&board=demo', '#works', 'zh')
  assert.equal(step1, '/dashboard?lang=zh&board=demo#works')

  const parsed1 = new URL(step1, 'https://swan.example')
  const step2 = dashboardLocaleUrl(parsed1.pathname, parsed1.search, parsed1.hash, 'ja')
  assert.equal(step2, '/dashboard?lang=ja&board=demo#works')

  // 重复 lang 参数被归一化为单个 lang
  const deduped = dashboardLocaleUrl('/dashboard', '?lang=en&lang=ko&board=demo', '#works', 'tr')
  assert.equal(deduped, '/dashboard?lang=tr&board=demo#works')
})

test('保留其他查询参数、锚点与编码值，且不改变 history.state / 跨标签页不循环写入存储', () => {
  const url = dashboardLocaleUrl('/dashboard', '?board=demo&tab=notes', '#feedback-new=work%2F123', 'ko')
  assert.equal(url, '/dashboard?board=demo&tab=notes&lang=ko#feedback-new=work%2F123')

  const workspaceSource = readFileSync(new URL('../src/site/space/workspace.tsx', import.meta.url), 'utf8')
  assert.match(workspaceSource, /history\.replaceState\(history\.state,\s*'',\s*nextUrl\)/)
  // storage 事件仅调用 applyLocale（不调用 switchLocale 写回 localStorage）
  assert.match(workspaceSource, /function syncLocale\(event:StorageEvent\)\{[^}]*applyLocale\(next\)[^}]*\}/)
  assert.doesNotMatch(workspaceSource, /function syncLocale\(event:StorageEvent\)\{[^}]*switchLocale[^}]*\}/)
})

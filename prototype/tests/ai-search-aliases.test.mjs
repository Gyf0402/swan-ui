import test from 'node:test'
import assert from 'node:assert/strict'
import { createAICatalog } from '../src/ai-catalog.mjs'

function builtInCatalog(hiddenIds = new Set()) {
  let rev = 1
  return {
    catalog: createAICatalog({
      library: { index: () => '[]', get: () => null },
      motion: { index: () => '[]', get: () => null, html: () => null },
      publication: {
        revision: () => rev,
        visible: id => !hiddenIds.has(id),
        hidden: () => [...hiddenIds],
        published: () => [],
        find: () => null,
      },
    }),
    hide(id) {
      hiddenIds.add(id)
      rev++
    },
  }
}

const idsOf = res => res.items.map(item => item.id)

test('内置 glass 与 community 组件支持 btn、按鈕、denglu 及五语代表词检索', () => {
  const { catalog } = builtInCatalog()

  // 问题中给出的三个核心词
  assert.ok(idsOf(catalog.search({ q: 'btn', source: 'glass', limit: 20 })).includes('button'))
  assert.ok(idsOf(catalog.search({ q: '按鈕', source: 'glass', limit: 20 })).includes('button'))
  assert.ok(idsOf(catalog.search({ q: 'denglu', source: 'community', limit: 20 })).includes('sample-glass-sign-in'))

  // 五语代表词（中/英/日/韩/土 + 拼音）
  const samples = [
    ['按钮', 'glass', 'button'],
    ['button', 'glass', 'button'],
    ['ボタン', 'glass', 'button'],
    ['버튼', 'glass', 'button'],
    ['düğme', 'glass', 'button'],
    ['登录', 'community', 'sample-glass-sign-in'],
    ['login', 'community', 'sample-glass-sign-in'],
    ['ログイン', 'community', 'sample-glass-sign-in'],
    ['로그인', 'community', 'sample-glass-sign-in'],
    ['giriş', 'community', 'sample-glass-sign-in'],
    ['弹窗', 'glass', 'dialog'],
    ['モーダル', 'glass', 'dialog'],
    ['모달', 'glass', 'dialog'],
    ['滑块', 'glass', 'slider'],
    ['スライダー', 'glass', 'slider'],
    ['슬라이더', 'glass', 'slider'],
    ['定价', 'community', 'sample-tier-pricing'],
    ['料金', 'community', 'sample-tier-pricing'],
    ['요금제', 'community', 'sample-tier-pricing'],
  ]

  for (const [q, source, expectedId] of samples) {
    const res = catalog.search({ q, source, limit: 30 })
    assert.ok(
      idsOf(res).includes(expectedId),
      `查询 q="${q}" (source=${source}) 应命中 ${expectedId}，实际为 [${idsOf(res).join(', ')}]`,
    )
  }
})

test('内置组件的导出名、原始描述和签名均可检索，并服从来源与发布状态筛选', () => {
  const { catalog, hide } = builtInCatalog()
  const queries = ['glassactionbutton', '异步操作', 'async', 'btn async', 'melts in for good']
  const matches = (q, source) => idsOf(catalog.search({ q, source })).includes('action-button')

  for (const q of queries) {
    assert.ok(matches(q, 'glass'), `应命中 action-button：${q}`)
    assert.equal(matches(q, 'community'), false)
  }
  hide('action-button')
  for (const q of queries) assert.equal(matches(q, 'glass'), false)
})

test('短词有明确词边界，不因无关描述子串产生大量误命中', () => {
  const { catalog } = builtInCatalog()

  const btnRes = catalog.search({ q: 'btn', source: 'glass', limit: 50 })
  assert.ok(idsOf(btnRes).includes('button'))
  assert.ok(btnRes.total <= 8, `短词 btn 命中数应受控，实际 total=${btnRes.total}`)

  const aiRes = catalog.search({ q: 'ai', source: 'glass', limit: 50 })
  assert.equal(aiRes.total, 0, '短词 ai 不应因英文描述中的子串（如 container/main）产生误命中')

  const tabRes = catalog.search({ q: 'tab', source: 'glass', limit: 50 })
  assert.ok(idsOf(tabRes).includes('tabs'))
  assert.ok(tabRes.total <= 5, `短词 tab 不应误命中大量无关组件，实际 total=${tabRes.total}`)
})

test('隐藏组件不可被别名检索召回，同时保留来源筛选、分页稳定性、无重复项与空查询行为', () => {
  const { catalog, hide } = builtInCatalog()

  // 隐藏前可命中
  assert.ok(idsOf(catalog.search({ q: 'btn', source: 'glass', limit: 20 })).includes('button'))
  assert.ok(idsOf(catalog.search({ q: 'denglu', source: 'community', limit: 20 })).includes('sample-glass-sign-in'))

  // 隐藏后立即从别名搜索中消失
  hide('button')
  hide('sample-glass-sign-in')
  assert.equal(idsOf(catalog.search({ q: 'btn', source: 'glass', limit: 20 })).includes('button'), false)
  assert.equal(idsOf(catalog.search({ q: '按鈕', source: 'glass', limit: 20 })).includes('button'), false)
  assert.equal(idsOf(catalog.search({ q: 'denglu', source: 'community', limit: 20 })).includes('sample-glass-sign-in'), false)

  // 分页稳定性与无重复项
  const full = catalog.search({ q: '', source: 'glass', limit: 50, offset: 0 })
  const page1 = catalog.search({ q: '', source: 'glass', limit: 5, offset: 0 })
  const page2 = catalog.search({ q: '', source: 'glass', limit: 5, offset: 5 })
  assert.equal(page1.total, full.total)
  assert.equal(page2.total, full.total)
  assert.deepEqual([...idsOf(page1), ...idsOf(page2)], idsOf(full).slice(0, 10))
  assert.equal(new Set(idsOf(full)).size, full.items.length)
})

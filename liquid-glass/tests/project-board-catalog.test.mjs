import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginCatalogLoad,
  canLoadMoreCatalog,
  failCatalogLoad,
  finishCatalogLoad,
  initialCatalogState,
} from '../src/site/space/project-board-catalog-state.ts'

const makeItems = (prefix, count, start = 0) =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${start + i}` }))

test('新查询首屏失败时隔离旧结果，仅允许从 offset=0 重试且隐藏加载更多', () => {
  const initialFilters = { q: '', kind: '', source: '' }
  let state = initialCatalogState()
  state = beginCatalogLoad(state, true, initialFilters)
  state = finishCatalogLoad(state, {
    items: makeItems('all', 24),
    total: 39,
    offset: 0,
    limit: 24,
    hasMore: true,
    kinds: ['component', 'site'],
    sources: ['glass', 'community'],
  }, true, initialFilters)
  assert.equal(state.page?.items.length, 24)
  assert.equal(state.nextOffset, 24)
  assert.equal(canLoadMoreCatalog(state), true)

  // 输入无命中词 NonExistingItem，首屏请求失败（503）
  const nextFilters = { q: 'NonExistingItem', kind: '', source: '' }
  state = beginCatalogLoad(state, true, nextFilters)
  assert.equal(state.page, null)
  assert.equal(state.nextOffset, 0)
  assert.equal(canLoadMoreCatalog(state), false)

  state = failCatalogLoad(state, '服务暂时不可用', 0, true, nextFilters)
  assert.equal(state.page, null)
  assert.equal(state.retryOffset, 0)
  assert.equal(state.retryReplace, true)
  assert.equal(canLoadMoreCatalog(state), false)
  // 筛选项元数据保留，不闪烁
  assert.deepEqual(state.kinds, ['component', 'site'])
  assert.deepEqual(state.sources, ['glass', 'community'])

  // 从 offset=0 重试成功，返回 0 项，绝不残留旧查询的 24 张卡
  state = beginCatalogLoad(state, state.retryReplace, state.filters)
  state = finishCatalogLoad(state, {
    items: [],
    total: 0,
    offset: 0,
    limit: 24,
    hasMore: false,
  }, true, nextFilters)
  assert.equal(state.page?.total, 0)
  assert.equal(state.page?.items.length, 0)
  assert.equal(canLoadMoreCatalog(state), false)
})

test('同一条件加载下一页失败时保留已加载项，从失败 offset 重试且不重不漏', () => {
  const filters = { q: '', kind: '', source: '' }
  let state = initialCatalogState()
  state = beginCatalogLoad(state, true, filters)
  state = finishCatalogLoad(state, {
    items: makeItems('row', 24, 0),
    total: 39,
    offset: 0,
    limit: 24,
    hasMore: true,
  }, true, filters)

  // 加载第 2 页失败
  state = beginCatalogLoad(state, false, filters)
  assert.equal(state.page?.items.length, 24)
  state = failCatalogLoad(state, '网络波动', 24, false, filters)
  assert.equal(state.page?.items.length, 24)
  assert.equal(state.retryOffset, 24)
  assert.equal(state.retryReplace, false)
  assert.equal(canLoadMoreCatalog(state), true)

  // 重试从 offset=24 继续加载，含重复项也能去重且补齐 39 条
  state = beginCatalogLoad(state, state.retryReplace, state.filters)
  state = finishCatalogLoad(state, {
    items: [makeItems('row', 1, 23)[0], ...makeItems('row', 15, 24)],
    total: 39,
    offset: 24,
    limit: 24,
    hasMore: false,
  }, false, filters)
  assert.equal(state.page?.total, 39)
  assert.equal(state.page?.items.length, 39)
  assert.equal(new Set(state.page?.items.map(i => i.id)).size, 39)
  assert.equal(canLoadMoreCatalog(state), false)
})

function loadPage(state, offset, ids, hasMore = true) {
  const replace = !state.page
  state = beginCatalogLoad(state, replace, state.filters)
  return finishCatalogLoad(state, {
    items: ids.map(id => ({ id })),
    total: 8,
    offset,
    limit: 3,
    hasMore,
  }, replace, state.filters)
}

test('部分重叠时按服务端返回行数翻页，失败重试沿用该偏移量', () => {
  let state = loadPage(initialCatalogState(), 0, ['a', 'b', 'c'])
  state = loadPage(state, state.nextOffset, ['c', 'd', 'd'])
  assert.deepEqual(state.page.items.map(item => item.id), ['a', 'b', 'c', 'd'])
  assert.equal(state.page.offset, 0)
  assert.equal(state.nextOffset, 6)

  state = beginCatalogLoad(state, false, state.filters)
  state = failCatalogLoad(state, '网络波动', state.nextOffset, false, state.filters)
  assert.equal(state.nextOffset, 6)
  assert.equal(state.retryOffset, 6)
  assert.equal(state.retryReplace, false)

  state = loadPage(state, state.retryOffset, ['e', 'f'], false)
  assert.deepEqual(state.page.items.map(item => item.id), ['a', 'b', 'c', 'd', 'e', 'f'])
  assert.equal(state.nextOffset, 8)
  assert.equal(state.retryOffset, null)
  assert.equal(canLoadMoreCatalog(state), false)
})

test('整页重叠时仍推进偏移量，可以继续加载后面的新资源', () => {
  let state = loadPage(initialCatalogState(), 0, ['a', 'b', 'c'])
  state = loadPage(state, state.nextOffset, ['a', 'b', 'c'])
  assert.equal(state.page.items.length, 3)
  assert.equal(state.nextOffset, 6)
  assert.equal(canLoadMoreCatalog(state), true)

  state = loadPage(state, state.nextOffset, ['d', 'e'], false)
  assert.deepEqual(state.page.items.map(item => item.id), ['a', 'b', 'c', 'd', 'e'])
  assert.equal(canLoadMoreCatalog(state), false)
})

test('空页或服务端重复返回原偏移量时停止加载更多，保留已有项', () => {
  const first = loadPage(initialCatalogState(), 0, ['a', 'b', 'c'])
  for (const state of [loadPage(first, 3, []), loadPage(first, 0, ['a', 'b', 'c'])]) {
    assert.deepEqual(state.page.items, first.page.items)
    assert.equal(state.nextOffset, 3)
    assert.equal(canLoadMoreCatalog(state), false)
  }
})

test('快速切换搜索与来源时，乱序返回的旧请求不会污染当前结果与加载按钮', () => {
  const filtersA = { q: 'glass', kind: '', source: 'glass' }
  const filtersB = { q: 'card', kind: 'component', source: 'community' }
  let state = initialCatalogState()

  state = beginCatalogLoad(state, true, filtersA)
  // 尚未返回就快速切到条件 B
  state = beginCatalogLoad(state, true, filtersB)
  // 条件 A 的晚到成功或失败响应均被丢弃
  state = finishCatalogLoad(state, {
    items: makeItems('a', 10),
    total: 10,
    offset: 0,
    limit: 24,
    hasMore: true,
  }, true, filtersA)
  assert.equal(state.page, null)
  assert.equal(state.loading, true)

  state = failCatalogLoad(state, '旧请求失败', 0, true, filtersA)
  assert.equal(state.error, '')
  assert.equal(state.loading, true)

  // 条件 B 正常返回
  state = finishCatalogLoad(state, {
    items: makeItems('b', 5),
    total: 5,
    offset: 0,
    limit: 24,
    hasMore: false,
  }, true, filtersB)
  assert.equal(state.page?.total, 5)
  assert.deepEqual(state.page?.items.map(i => i.id), ['b-0', 'b-1', 'b-2', 'b-3', 'b-4'])
  assert.equal(canLoadMoreCatalog(state), false)
})

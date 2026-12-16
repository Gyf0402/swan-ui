import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES } from '../src/site/i18n.ts'
import {
  applyRecommendationControls,
  defaultRecommendationPreferences,
} from '../src/site/collection/search-preferences.ts'
import { buildRelatedIndex } from '../../prototype/src/recommendations.mjs'

const day = 86_400_000

async function createRelatedFixture(data, initialPrefs = defaultRecommendationPreferences()) {
  const source = readFileSync(new URL('../src/site/collection/related.tsx', import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, 'related.tsx', {
    jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' },
  })
  const slots = []
  const elements = []
  let cursor = 0
  let currentData = data
  let prefs = { ...initialPrefs, dismissed: [...initialPrefs.dismissed] }

  const rec = {
    get prefs() { return prefs },
    ready: true,
    setEnabled(enabled) { prefs = { ...prefs, enabled } },
    setFocus(focus) { prefs = { ...prefs, focus } },
    dismiss(id) {
      prefs = { ...prefs, dismissed: [id, ...prefs.dismissed.filter(item => item !== id)] }
    },
    restore(id) {
      prefs = { ...prefs, dismissed: prefs.dismissed.filter(item => item !== id) }
    },
    clear() {
      prefs = { ...prefs, dismissed: [] }
    },
  }

  const context = {
    encodeURIComponent, String, Boolean, Number, Object, Array, Set, Map,
    element(type, props, ...children) {
      const el = { type, ...(props || {}), children }
      elements.push(el)
      return el
    },
    fragment: 'fragment',
    GlassButton: 'button',
    GlassButtonGroupItem: 'group-item',
    GlassTabs: 'tabs',
    Switch: 'switch',
    ResourceCard: 'resource-card',
    SaveComponent: 'save-component',
    useId: () => 'rec-panel',
    useEffect() { cursor++ },
    useRef(initial) { return slots[cursor++] ??= { current: initial } },
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
      return [slots[index], next => {
        slots[index] = typeof next === 'function' ? next(slots[index]) : next
      }]
    },
    applyRecommendationControls,
    useRecommendationPreferences: () => rec,
    useData: () => ({ data: currentData, failed: false }),
    useTheme: () => ['light'],
    usePublication: () => ({ analytics: false }),
    usePrivacy: () => ({ off: true }),
    titleFor: item => item.title,
  }

  runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, ''), context)

  return {
    rec,
    setData(next) { currentData = next },
    render(locale = 'zh') {
      cursor = 0
      elements.length = 0
      return context.Related({ id: 'origin', locale })
    },
    visibleIds: () => elements.filter(el => el.type === 'resource-card').map(el => el.item.id),
    viewTabs: () => elements.find(el => el.type === 'tabs' && el.className !== 'sw-rec-focus'),
    focusTabs: () => elements.find(el => el.type === 'tabs' && el.className === 'sw-rec-focus'),
    toggleButton: () => elements.find(el => el.className?.includes('sw-rec-toggle')),
    personalSwitch: () => elements.find(el => el.type === 'switch'),
    dislikeFor: id => {
      const card = elements.find(el => el.type === 'resource-card' && el.item.id === id)
      return card?.controls?.children?.find?.(child => child?.className?.includes('sw-rec-dislike'))
    },
    statusBox: () => elements.find(el => el.className === 'sw-rec-status'),
    emptyBox: () => elements.find(el => el.className === 'sw-rec-empty'),
  }
}

test('设置「侧重相似」后切换到「近期上架」仍保持接口时间顺序、编辑置顶与同时间并列顺序', async () => {
  const now = Date.UTC(2026, 11, 16, 12, 0, 0)
  const record = (id, title, tags, importedAt, author) => ({
    id, title, author, kind: 'component', source: '21st', category: '电商',
    snapshot: { id, title, category: 'commerce', author, tags, count: 1, image: true, importedAt },
  })

  // 用真实推荐索引构造接口响应：编辑置顶 + 较新 category + 同时间上架并列项 + 较旧 style + 非近期旧项
  const index = buildRelatedIndex([
    record('origin', 'Glass Order Overview', ['glass'], now - 30 * day, 'maker-origin'),
    record('pinned-pick', 'Pinned Storefront Suite', [], now - 6 * day, 'maker-pin'),
    record('newer-category', 'Merchant Invoice Summary', [], now - 1 * day, 'maker-new'),
    record('tie-alpha', 'Catalog Coupon Band', [], now - 3 * day, 'maker-tie-a'),
    record('tie-beta', 'Seasonal Bundle Strip', [], now - 3 * day, 'maker-tie-b'),
    record('older-style', 'Glass Loyalty Voucher', ['glass'], now - 5 * day, 'maker-style'),
    record('archive-style', 'Glass Return Ledger', ['glass'], now - 25 * day, 'maker-archive'),
  ])

  const policy = { window: 14, strict: false, version: 0 }
  const pack = ({ target, reason, fresh }) => ({ item: target.r, reason, fresh })
  const payload = {
    items: index.match('origin', { now, policy, pins: ['pinned-pick'] }).map(pack),
    recent: index.match('origin', { now, policy, pins: ['pinned-pick'], sort: 'new' }).map(pack),
    window: policy.window,
  }

  // 确认合成数据具备复现条件：近期列表中 newer-category 在 older-style 前，且命中原因分别为 category 与 style
  const recentNewer = payload.recent.find(row => row.item.id === 'newer-category')
  const recentOlder = payload.recent.find(row => row.item.id === 'older-style')
  assert.equal(recentNewer?.reason, 'category')
  assert.equal(recentNewer?.fresh, true)
  assert.equal(recentOlder?.reason, 'style')
  assert.equal(recentOlder?.fresh, true)
  const expectedRecentOrder = ['pinned-pick', 'newer-category', 'tie-alpha', 'tie-beta', 'older-style']
  assert.deepEqual(payload.recent.map(row => row.item.id), expectedRecentOrder)

  const ui = await createRelatedFixture(payload)
  ui.render('zh')

  // 打开推荐偏好，设为「侧重相似」
  ui.toggleButton().onClick()
  ui.render('zh')
  ui.focusTabs().onValueChange('style')
  ui.render('zh')

  // 在「最相关」视图下，「侧重相似」将 style 项排在 category 项之前，且编辑置顶仍在首位
  const relevantUnderStyle = ui.visibleIds()
  assert.equal(relevantUnderStyle[0], 'pinned-pick')
  assert.ok(relevantUnderStyle.indexOf('older-style') < relevantUnderStyle.indexOf('newer-category'))

  // 切换到「近期上架」：必须严格保留接口返回的置顶、时间先后与同时间并列顺序
  ui.viewTabs().onValueChange('new')
  for (const locale of LOCALES) {
    ui.render(locale)
    assert.deepEqual(ui.visibleIds(), expectedRecentOrder)
  }

  // 在「近期上架」中切换为「优先新作」或「均衡」同样保持时间与并列顺序不变
  ui.focusTabs().onValueChange('fresh')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), expectedRecentOrder)
  ui.focusTabs().onValueChange('balanced')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), expectedRecentOrder)
  ui.focusTabs().onValueChange('style')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), expectedRecentOrder)
})

test('近期上架中「不感兴趣」仅移除目标项，撤销后回到原位；切回最相关仍尊重原偏好，关闭偏好恢复默认', async () => {
  const row = (id, reason, fresh) => ({
    item: { id, title: 'Work ' + id, author: 'Author ' + id, source: '21st', path: '/components/' + id, category: '按钮', kind: 'component' },
    reason,
    fresh,
  })
  const defaultItems = [
    row('pin-top', 'pin', false),
    row('cat-high-score', 'category', true),
    row('tie-1', 'topic', true),
    row('tie-2', 'topic', true),
    row('style-older', 'style', false),
  ]
  const defaultRecent = [
    row('pin-top', 'pin', true),
    row('cat-high-score', 'category', true),
    row('tie-1', 'topic', true),
    row('tie-2', 'topic', true),
    row('style-older', 'style', true),
  ]

  const ui = await createRelatedFixture(
    { items: defaultItems, recent: defaultRecent, window: 14 },
    { version: 1, enabled: true, focus: 'style', dismissed: [] },
  )

  // 切到「近期上架」
  ui.render('zh')
  ui.viewTabs().onValueChange('new')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'cat-high-score', 'tie-1', 'tie-2', 'style-older'])

  // 隐藏中间项 tie-1：只移除对应项，其余项与并列顺序保持原样；点击撤销后精确回到原索引 2
  ui.dislikeFor('tie-1').onClick()
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'cat-high-score', 'tie-2', 'style-older'])
  const undoTie = ui.statusBox().children.find(child => child?.type === 'button')
  undoTie.onClick()
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'cat-high-score', 'tie-1', 'tie-2', 'style-older'])

  // 隐藏较新的 category 项后再撤销，同样回到 style-older 之前的原位置
  ui.dislikeFor('cat-high-score').onClick()
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'tie-1', 'tie-2', 'style-older'])
  ui.statusBox().children.find(child => child?.type === 'button').onClick()
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'cat-high-score', 'tie-1', 'tie-2', 'style-older'])

  // 切回「最相关」时，「侧重相似」偏好仍然生效（style-older 排在 topic/category 前，置顶仍在最前）
  ui.viewTabs().onValueChange('auto')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), ['pin-top', 'style-older', 'tie-1', 'tie-2', 'cat-high-score'])

  // 即使存在隐藏记录，关闭个性化偏好后「最相关」与「近期上架」都与站点默认接口结果完全一致
  ui.dislikeFor('style-older').onClick()
  ui.toggleButton().onClick()
  ui.render('zh')
  ui.personalSwitch().onChange(false)
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), defaultItems.map(item => item.item.id))
  assert.equal(ui.statusBox(), undefined)

  ui.viewTabs().onValueChange('new')
  ui.render('zh')
  assert.deepEqual(ui.visibleIds(), defaultRecent.map(item => item.item.id))
})

test('覆盖空结果与仅一项场景：单条近期推荐隐藏后可展示空状态并撤销恢复', async () => {
  const base = defaultRecommendationPreferences()
  assert.deepEqual(applyRecommendationControls([], { ...base, focus: 'style' }, 'new'), { items: [], hidden: 0 })
  assert.deepEqual(applyRecommendationControls([], { ...base, focus: 'style' }, 'auto'), { items: [], hidden: 0 })

  const single = {
    item: { id: 'only-one', title: 'Single Fresh Control', author: 'Swan', source: 'glass', path: '/components/button', category: '按钮', kind: 'component' },
    reason: 'category',
    fresh: true,
  }
  assert.deepEqual(
    applyRecommendationControls([single], { ...base, focus: 'style' }, 'new').items.map(row => row.item.id),
    ['only-one'],
  )

  // 接口完全无推荐时安全返回 null
  const emptyUi = await createRelatedFixture({ items: [], recent: [], window: 14 })
  assert.equal(emptyUi.render('zh'), null)

  // 仅一项推荐时：切换到近期上架、隐藏产生空状态、再撤销恢复原位置
  const singleUi = await createRelatedFixture(
    { items: [single], recent: [single], window: 14 },
    { version: 1, enabled: true, focus: 'style', dismissed: [] },
  )
  singleUi.render('zh')
  singleUi.viewTabs().onValueChange('new')
  singleUi.render('zh')
  assert.deepEqual(singleUi.visibleIds(), ['only-one'])

  singleUi.dislikeFor('only-one').onClick()
  singleUi.render('zh')
  assert.deepEqual(singleUi.visibleIds(), [])
  assert.ok(singleUi.emptyBox())
  assert.ok(singleUi.statusBox())

  singleUi.statusBox().children.find(child => child?.type === 'button').onClick()
  singleUi.render('zh')
  assert.deepEqual(singleUi.visibleIds(), ['only-one'])
  assert.equal(singleUi.emptyBox(), undefined)
})

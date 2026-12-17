import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resumeScroll } from '../src/site/collection/return-scroll.ts'

const view = (top, height, viewport) => ({ top, height, viewport })

test('慢回包把页底截到 2158 时只补已观察到的差值，主动移动后不抢位置', () => {
  const saved = { scrollX: 0, scrollY: 2234 }
  const clamped = 2158
  assert.equal(resumeScroll(saved, { ...view(clamped, 3058, 900), clamped }), 'later')
  assert.deepEqual(resumeScroll(saved, { ...view(clamped, 3134, 900), clamped }), { top: 2234, left: 0 })
  assert.equal(resumeScroll(saved, { ...view(2157, 3134, 900), clamped }), undefined)
  assert.equal(resumeScroll(saved, view(2158, 3134, 900)), undefined)
  assert.equal(resumeScroll(saved, { ...view(2234, 3134, 900), clamped: 2234 }), undefined)
})

test('返回列表时补上被浏览器截断的滚动位置', () => {
  // The router asked for 500 before the cards gave the list its height, the
  // browser clamped it to 0 and the reader is looking at the top of the page.
  assert.deepEqual(resumeScroll({ scrollX: 0, scrollY: 500 }, view(0, 1840, 1338)), { top: 500, left: 0 })
  assert.deepEqual(resumeScroll({ scrollX: 0, scrollY: 620 }, view(0, 1958, 1338)), { top: 620, left: 0 })
})

test('路由器已经恢复或读者已经滚动时不接管位置', () => {
  assert.equal(resumeScroll({ scrollX: 0, scrollY: 500 }, view(500, 1840, 1338)), undefined)
  assert.equal(resumeScroll({ scrollX: 0, scrollY: 500 }, view(120, 1840, 1338)), undefined)
})

test('页面还不够高时等卡片渲染，不请求会被截断的位置', () => {
  assert.equal(resumeScroll({ scrollX: 0, scrollY: 500 }, view(0, 900, 861)), 'later')
  assert.equal(resumeScroll({ scrollX: 0, scrollY: 500 }, view(0, 1360, 861)), 'later')
  // Exactly reachable is enough: 1361 - 861 = 500.
  assert.deepEqual(resumeScroll({ scrollX: 0, scrollY: 500 }, view(0, 1361, 861)), { top: 500, left: 0 })
})

test('普通进入、筛选、翻页和语言切换没有该历史条目的位置', () => {
  assert.equal(resumeScroll(undefined, view(0, 1840, 1338)), undefined)
  assert.equal(resumeScroll(null, view(0, 1840, 1338)), undefined)
  assert.equal(resumeScroll({ scrollX: 0, scrollY: 0 }, view(0, 1840, 1338)), undefined)
  assert.equal(resumeScroll({ scrollY: Number.NaN }, view(0, 1840, 1338)), undefined)
})

test('保留横向位置，缺失时归零', () => {
  assert.deepEqual(resumeScroll({ scrollX: 24, scrollY: 320 }, view(0, 1840, 1338)), { top: 320, left: 24 })
  assert.deepEqual(resumeScroll({ scrollY: 320 }, view(0, 1840, 1338)), { top: 320, left: 0 })
  assert.deepEqual(resumeScroll({ scrollX: Number.NaN, scrollY: 320 }, view(0, 1840, 1338)), { top: 320, left: 0 })
})

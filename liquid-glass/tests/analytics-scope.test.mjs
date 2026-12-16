import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAnalyticsCsv, resolveAnalyticsResult, resolveAnalyticsScope, watchAnalyticsRequest,
} from '../src/site/ops/analytics-scope.ts'

function makeDays(count, lastViews = 0, lastMobile = 0) {
  return Array.from({ length: count }, (_, idx) => {
    const day = `2026-12-${String(idx + 1).padStart(2, '0')}`
    const isLast = idx === count - 1
    return { day, views: isLast ? lastViews : 0, starts: isLast ? lastViews : 0, mobile: isLast ? lastMobile : 0 }
  })
}

const names = { '/sites': '网站案例', '/components': '组件库' }

test('选中单页切到未上榜周期时保留路径且禁止回退全站或导出，切回后自动恢复单页 CSV', () => {
  const stats7 = {
    views: 1, visits: 1, starts: 1, mobile: 0,
    series: makeDays(7, 1, 0),
    top: [{ path: '/sites', views: 1, visits: 1, starts: 1, mobile: 0, series: [0, 0, 0, 0, 0, 0, 1], daily: makeDays(7, 1, 0) }],
  }
  const stats30 = {
    views: 31, visits: 16, starts: 16, mobile: 5,
    series: makeDays(30, 31, 5),
    top: Array.from({ length: 15 }, (_, i) => ({
      path: `/p-${i + 1}`, views: 2, visits: 1, starts: 1, mobile: 0,
      series: Array(30).fill(0), daily: makeDays(30, 2, 0),
    })),
  }

  // 7 天选中 /sites：单页 1 次浏览，可导出单页 CSV
  const r7 = resolveAnalyticsScope(stats7, '/sites', '7', names)
  assert.equal(r7.missing, false)
  assert.equal(r7.canExport, true)
  assert.equal(r7.scope?.views, 1)
  assert.equal(r7.label, '网站案例')
  const csv7 = buildAnalyticsCsv(r7.scope, r7.label)
  assert.equal(csv7.filename, '天鹅UI-网站案例-2026-12-01.csv')
  assert.ok(csv7.content.startsWith('\uFEFF日期,浏览量,访问起点,宽屏端浏览量,移动端浏览量\r\n'))
  assert.ok(csv7.content.endsWith('2026-12-07,1,1,1,0'))

  // 快速切换到 30 天（尚未返回 30 天数据前仍处于 pending）：禁止导出
  const switching = resolveAnalyticsScope(stats7, '/sites', '30', names)
  assert.equal(switching.pending, true)
  assert.equal(switching.canExport, false)

  // 30 天数据返回，/sites 未上榜：保留路径与名称，scope 为 undefined，绝不回退全站 31 次，禁止导出
  const r30 = resolveAnalyticsScope(stats30, '/sites', '30', names)
  assert.equal(r30.pending, false)
  assert.equal(r30.missing, true)
  assert.equal(r30.active, '/sites')
  assert.equal(r30.label, '网站案例')
  assert.equal(r30.scope, undefined)
  assert.equal(r30.canExport, false)

  // 切回 7 天：自动恢复单页 1 次曲线与 CSV
  const back7 = resolveAnalyticsScope(stats7, '/sites', '7', names)
  assert.equal(back7.missing, false)
  assert.equal(back7.canExport, true)
  assert.equal(back7.scope?.views, 1)

  // 明确清除筛选：才回到全站 31 次并可导出全站 CSV
  const cleared = resolveAnalyticsScope(stats30, undefined, '30', names)
  assert.equal(cleared.missing, false)
  assert.equal(cleared.label, '全站')
  assert.equal(cleared.scope?.views, 31)
  assert.equal(cleared.canExport, true)
  const csvAll = buildAnalyticsCsv(cleared.scope, cleared.label)
  assert.equal(csvAll.filename, '天鹅UI-全站-2026-12-01.csv')
  assert.ok(csvAll.content.endsWith('2026-12-30,31,31,26,5'))
})

test('加载中或请求失败时禁止导出 CSV', () => {
  const stats7 = {
    views: 1, visits: 1, starts: 1, mobile: 0,
    series: makeDays(7, 1, 0),
    top: [],
  }
  assert.equal(resolveAnalyticsScope(undefined, undefined, '7', names).canExport, false)
  assert.equal(resolveAnalyticsScope(stats7, undefined, '7', names, true).canExport, false)
})

function overview(days, views) {
  return { stats: {
    series: makeDays(days, views + 100),
    top: [{ path: '/sites', daily: makeDays(days, views) }],
  } }
}

function analyticsRequests() {
  let query, result, cleanup
  return {
    start(days, refresh = 0, retry = 0) {
      cleanup?.()
      query = { days, refresh, retry }
      const response = Promise.withResolvers()
      cleanup = watchAnalyticsRequest(query, response.promise, value => { result = value })
      return response
    },
    view: active => resolveAnalyticsResult(query, result, active, names),
  }
}

test('7 → 30 → 7 等待新请求成功才可导出单页或全站，迟到的 30 天响应不能覆盖新数据', async () => {
  const { start, view } = analyticsRequests()
  const first = start('7')
  first.resolve(overview(7, 1))
  await first.promise
  assert.equal(view('/sites').canExport, true)
  const slow = start('30')
  assert.equal(view('/sites').canExport, false)
  const latest = start('7')
  assert.equal(view('/sites').pending, true)
  assert.equal(view('/sites').canExport, false)
  assert.equal(view().canExport, false)
  assert.equal(view('/components').missing, false)

  latest.resolve(overview(7, 9))
  await latest.promise
  const page = view('/sites')
  assert.equal(page.canExport, true)
  assert.ok(buildAnalyticsCsv(page.scope, page.label).content.endsWith('2026-12-07,9,9,9,0'))
  assert.equal(view().scope.series.at(-1).views, 109)
  slow.resolve(overview(30, 30))
  await slow.promise
  assert.equal(view('/sites').scope.series.at(-1).views, 9)
  assert.equal(view('/sites').canExport, true)
})

test('同周期刷新失败、重试时禁用导出，重试成功后忽略更早的失败响应', async () => {
  const { start, view } = analyticsRequests()
  const first = start('7')
  first.resolve(overview(7, 1))
  await first.promise
  const slow = start('7', 1)
  assert.equal(view().canExport, false)
  const failed = start('7', 2)
  failed.reject(new Error('连接失败'))
  await assert.rejects(failed.promise, /连接失败/)
  assert.equal(view('/sites').error, '连接失败')
  assert.equal(view('/sites').canExport, false)
  const retry = start('7', 2, 1)
  assert.equal(view('/sites').error, undefined)
  assert.equal(view('/sites').pending, true)
  assert.equal(view('/sites').canExport, false)
  retry.resolve(overview(7, 12))
  await retry.promise
  slow.reject(new Error('超时'))
  await assert.rejects(slow.promise, /超时/)
  assert.equal(view('/sites').error, undefined)
  assert.equal(view('/sites').canExport, true)
  assert.equal(view('/sites').scope.series.at(-1).views, 12)
})

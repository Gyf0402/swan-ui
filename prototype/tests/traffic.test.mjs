import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { openTraffic } from '../src/traffic.mjs'

const day = 86400000

function fixture(t, start = '2026-11-20T00:00:00+08:00') {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("ATTACH DATABASE ':memory:' AS ops")
  let now = Date.parse(start)
  const traffic = openTraffic(db, () => now)
  return {
    stats: traffic.stats,
    advance: ms => { now += ms },
    visit: (path, mobile = false, start = false) => traffic.visit({path, mobile, start}),
    stored: () => db.prepare('SELECT count(*) AS n FROM ops.pageviews').get().n,
  }
}

test('访问统计以北京时间跨日，合并多语言与两类设备，按日补零', t => {
  const {stats, advance, visit} = fixture(t, '2026-12-31T15:59:59.999Z')
  visit('/ja/components', true, true)
  advance(1)
  visit('/components')
  visit('/tr/components', true)
  visit('/en', false, true)
  advance(5 * day)
  visit('/ko/', true)
  const s = stats(7)
  assert.deepEqual(s.series[0], {day:'2026-12-31', views:1, starts:1, mobile:1})
  assert.deepEqual(s.series[1], {day:'2027-01-01', views:3, starts:1, mobile:1})
  assert.deepEqual(s.series[2], {day:'2027-01-02', views:0, starts:0, mobile:0})
  assert.deepEqual(s.series.at(-1), {day:'2027-01-06', views:1, starts:0, mobile:1})
  assert.deepEqual([s.views,s.starts,s.mobile], [5,2,3])
  assert.deepEqual(s.top.map(({path,views,starts,mobile,series})=>({path,views,starts,mobile,series})), [
    {path:'/components', views:3, starts:1, mobile:2, series:[1,2,0,0,0,0,0]},
    {path:'/', views:2, starts:1, mobile:1, series:[0,1,0,0,0,0,1]},
  ])
  assert.deepEqual(s.top[0].daily[0], {day:'2026-12-31', views:1, starts:1, mobile:1})
  assert.deepEqual(s.top[0].daily[1], {day:'2027-01-01', views:2, starts:0, mobile:1})
  assert.deepEqual(s.top[1].daily[1], {day:'2027-01-01', views:1, starts:1, mobile:0})
  assert.deepEqual(s.top[0].daily.at(-1), {day:'2027-01-06', views:0, starts:0, mobile:0})
  assert.equal(s.prior, null)
})

for (const n of [7,30]) {
  test(n + ' 天区间只对比相邻前一周期，排行榜不计入往期', t => {
    const {stats, advance, visit} = fixture(t)
    visit('/outside', true, true)
    advance(day)
    visit('/prior', true, true)
    advance((n-1)*day)
    visit('/prior')
    visit('/prior', false, true)
    advance(day)
    visit('/current', true, true)
    advance((n-1)*day)
    visit('/current')
    const s = stats(n)
    assert.deepEqual([s.views,s.starts,s.mobile], [2,1,1])
    assert.deepEqual(s.top.map(row=>row.path), ['/current'])
    assert.deepEqual([s.prior.views,s.prior.starts,s.prior.mobile], [3,2,1])
    assert.equal(s.prior.series.length, n)
    assert.deepEqual(s.prior.series[0], {day:'2026-11-21', views:1, starts:1, mobile:1})
    assert.equal(s.prior.series.at(-1).views, 2)
    assert.equal(Date.parse(s.series[0].day) - Date.parse(s.prior.series.at(-1).day), day)
    assert.equal(s.top[0].series.length, n)
    assert.deepEqual(s.top[0].series, s.series.map(p=>p.views))
    assert.deepEqual(s.top[0].daily, s.series)
    assert.equal(s.top[0].prior, null)
    assert.equal(s.prior.series.filter(p=>p.views > 0).length, 2)
  })

  test(n + ' 天的单页趋势按语言合并，前期指标只包含同一页面', t => {
    const {stats, advance, visit} = fixture(t)
    visit('/ja/sites', true, true)
    visit('/sites')
    visit('/other', true, true)
    advance((n-1)*day)
    visit('/ko/sites', false, true)
    advance(day)
    visit('/sites', true)
    advance((n-1)*day)
    visit('/en/sites', false, true)
    visit('/new', true, true)
    const s = stats(n)
    const [sites, latest] = s.top
    assert.equal(sites.path, '/sites')
    assert.equal(sites.daily.length, n)
    assert.deepEqual(sites.daily.map(p=>p.day), s.series.map(p=>p.day))
    assert.deepEqual(sites.daily.map(p=>p.views), sites.series)
    assert.equal(sites.daily[0].mobile, 1)
    assert.equal(sites.daily.at(-1).starts, 1)
    assert.deepEqual([sites.prior.views,sites.prior.starts,sites.prior.mobile], [3,2,1])
    assert.deepEqual(sites.prior.series.map(p=>p.day), s.prior.series.map(p=>p.day))
    assert.deepEqual(sites.prior.series[0], {day:'2026-11-20', views:2, starts:1, mobile:1})
    assert.deepEqual(sites.prior.series[1], {day:'2026-11-21', views:0, starts:0, mobile:0})
    assert.equal(sites.prior.series.at(-1).views,1)
    assert.equal(s.prior.views,4)
    assert.equal(latest.prior,null)
    assert.equal(latest.daily.length,n)
  })
}

test('没有往期访问时不提供比较数据，90 天查询不越过保留边界', t => {
  const {stats,advance,visit,stored} = fixture(t)
  assert.equal(stats(7).prior, null)
  assert.deepEqual(stats(7).top, [])
  visit('/old')
  advance(day)
  visit('/keep')
  advance(89*day)
  visit('/now')
  const s = stats(90)
  assert.equal(stored(), 2)
  assert.equal(s.prior, null)
  assert.equal(s.views, 2)
  assert.equal(s.series.length, 90)
  assert.equal(s.top.find(p => p.path === '/keep').series[0], 1)
  assert.ok(s.top.every(p => p.prior === null && p.daily.length === 90))
  assert.equal(stats('30').prior, null)
})

test('仅返回流量最高的 15 项，区间总计仍包含其余页面', t => {
  const {stats,visit} = fixture(t)
  for (let n = 1; n <= 17; n++) {
    for (let i = 0; i < n; i++) visit('/page-' + n, true, i === 0)
  }
  const s = stats('7')
  assert.deepEqual([s.views,s.mobile,s.starts], [153,153,17])
  assert.equal(s.top.length, 15)
  assert.deepEqual(s.top.map(p=>p.views), Array.from({length:15}, (_,i)=>17-i))
  assert.deepEqual(s.top[0], {
    path:'/page-17', views:17, starts:1, mobile:17, series:[0,0,0,0,0,0,17], prior:null,
    daily:[...s.series.slice(0,6), {...s.series.at(-1), views:17, starts:1, mobile:17}],
  })
})

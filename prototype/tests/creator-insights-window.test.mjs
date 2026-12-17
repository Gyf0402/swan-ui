import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creatorInsights } from '../src/creator-insights.mjs'

// 全站复查 #196 / Issue #254：作品汇总按北京时间自然日归档。
//
// 清理时点：creatorInsights 在每次“记录事件”和“读取汇总”时调用 cleanup(now)，
// 删除 day 早于“北京今天 − 89 天”的行。也就是说 90 天窗口的首日（今天 − 89）
// 一定保留，前一日（今天 − 90）在当天第一次记录或读取时被清掉；同一北京日内
// 只清理一次。窗口本身也从北京午夜起算，与清理边界严格对齐。
//
// 本文件只使用 mkdtemp 下的临时 SQLite，时钟通过 creatorInsights(ctx, now) 注入，
// 事件时刻显式带 +08:00，日期连续性用 UTC 午夜核对，不依赖本机日期和时区。
//
// 未测场景（属实现外或需真实环境，另行覆盖）：真实 HTTP 路由与 DNT/GPC 头、
// savedAt/remix/演示收益在窗口内的分桶、多进程并发清理、SQLite 文件损坏恢复、
// 系统时钟回拨后的 cleaned 记忆。相关既有覆盖见 studio.test.mjs 与 platform.test.mjs。

const DAY = 86_400_000
const CREATOR = 'artist'
const WORK = 'sw-' + 'a1'.repeat(10)
const REFERENCE = 'sw-' + 'c3'.repeat(10)
const OTHER = 'sw-' + 'b2'.repeat(10)
const UNKNOWN = 'sw-' + 'f0'.repeat(10)

const at = iso => Date.parse(iso)
const point = (day, views = null, copies = null) => ({ day, views, copies, saved: 0, remixes: 0, earned: null })
const dayAfter = day => Date.parse(day + 'T00:00:00Z') + DAY

function check(ok, message, status = 400) {
  if (ok) return
  const error = new Error(message)
  error.status = status
  throw error
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'swan-creator-window-'))
  let db
  t.after(async () => {
    try {
      db?.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  })
  db = new DatabaseSync(join(dir, 'accounts.db'))
  db.prepare('ATTACH DATABASE ? AS ops').run(join(dir, 'operations.db'))
  db.exec(`
    CREATE TABLE main.accounts(id TEXT PRIMARY KEY,state TEXT NOT NULL);
    CREATE TABLE ops.people(id TEXT PRIMARY KEY,disabled INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE ops.works(
      id TEXT PRIMARY KEY,owner TEXT,creator TEXT,status TEXT,version INTEGER,updated INTEGER,
      reason TEXT,summary TEXT,code TEXT,cover BLOB);
    CREATE TABLE ops.editions(
      id TEXT PRIMARY KEY,published INTEGER NOT NULL,summary TEXT NOT NULL,code TEXT NOT NULL,cover BLOB);
  `)
  for (const id of [CREATOR, 'another-artist'])
    db.prepare('INSERT INTO main.accounts VALUES(?,?)').run(id, JSON.stringify({ saved: [] }))
  const works = new Map()
  const clock = { now: 0, analytics: true }
  const ctx = {
    db, check, demo: false,
    get: (sql, ...args) => db.prepare(sql).get(...args),
    rows: (sql, ...args) => db.prepare(sql).all(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    ownerOf: id => works.get(id)?.owner,
    studio: { has: id => works.has(id), index: () => [...works.values()] },
    ops: { config: () => ({ analytics: clock.analytics }) },
  }
  const insights = creatorInsights(ctx, () => clock.now)
  function publish(record) {
    const work = {
      price: 0, origin: 'original', format: 'html', license: 'MIT', kind: 'component',
      published: at('2026-05-01T10:00:00+08:00'), credit: 'Snow', title: '合成作品',
      owner: CREATOR, ...record,
    }
    works.set(work.id, work)
    db.prepare('INSERT OR REPLACE INTO ops.editions VALUES(?,?,?,?,NULL)').run(
      work.id, work.published,
      JSON.stringify({ price: work.price, origin: work.origin, format: work.format, license: work.license }),
      '')
    return work
  }
  return {
    publish,
    at(time) { clock.now = time; return time },
    analytics(value) { clock.analytics = value },
    event(item, event, time) { clock.now = time; insights.record({ item, event }) },
    read(id, days, owner = CREATOR) { return insights(owner, id, days) },
    stored: id => db.prepare('SELECT day,views,copies FROM ops.creator_activity WHERE work=? ORDER BY day').all(id),
    seed(day, views, copies) {
      db.prepare('INSERT INTO ops.creator_activity VALUES(?,?,?,?)').run(WORK, day, views, copies)
    },
  }
}

test('北京时间 23:59:59.999 与次日 00:00 分属相邻自然日，读取不补零也不写入', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK, title: '跨日按钮' })
  const lastMs = at('2026-06-01T23:59:59.999+08:00')
  f.event(WORK, 'view', lastMs)
  f.event(WORK, 'view', lastMs + 1)
  assert.deepEqual(f.stored(WORK).map(row => [row.day, row.views, row.copies]), [
    ['2026-06-01', 1, 0], ['2026-06-02', 1, 0],
  ])

  f.at(lastMs + 1)
  const { series } = f.read(WORK, 7)
  assert.equal(series.length, 7)
  assert.deepEqual(series.at(-2), point('2026-06-01', 1, 0))
  assert.deepEqual(series.at(-1), point('2026-06-02', 1, 0))
  assert.ok(series.slice(0, -2).every(day => day.views === null && day.copies === null))

  // 回拨一毫秒，北京时间从 6 月 2 日退回 6 月 1 日，UTC 日期始终是 6 月 1 日。
  f.at(lastMs)
  const before = f.read(WORK, 7)
  assert.equal(before.series.at(-1).day, '2026-06-01')
  assert.equal(before.series.at(-1).views, 1)
  assert.ok(before.series.every(day => day.day !== '2026-06-02'))
  assert.equal(f.stored(WORK).length, 2)

  // 先复制再浏览：浏览事件自带的 copies=0 是“当日观测到的零”，不能覆盖已有复制数。
  const later = at('2026-06-03T08:00:00+08:00')
  f.event(WORK, 'copy', later)
  f.event(WORK, 'view', later + 1)
  assert.deepEqual(f.stored(WORK).map(row => [row.day, row.views, row.copies]), [
    ['2026-06-01', 1, 0], ['2026-06-02', 1, 0], ['2026-06-03', 1, 1],
  ])
  f.at(later + 1)
  assert.deepEqual(f.read(WORK, 7).series.at(-1), point('2026-06-03', 1, 1))
})

test('7/30/90 天窗口首尾对齐北京当天，长度、顺序与嵌套一致', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK })
  const now = at('2026-06-02T00:00:00.000+08:00')
  f.event(WORK, 'view', now)
  const windows = [[7, '2026-05-27'], [30, '2026-05-04'], [90, '2026-03-05']].map(([days, first]) => {
    const { series } = f.read(WORK, days)
    assert.equal(series.length, days)
    assert.equal(series[0].day, first)
    assert.equal(series.at(-1).day, '2026-06-02')
    assert.equal(new Set(series.map(day => day.day)).size, days)
    assert.deepEqual(series.map(day => day.day), series.map(day => day.day).slice().sort())
    for (let i = 1; i < series.length; i++)
      assert.equal(dayAfter(series[i - 1].day), Date.parse(series[i].day + 'T00:00:00Z'))
    return series
  })
  const [week, month, quarter] = windows
  assert.deepEqual(month.slice(-7).map(day => day.day), week.map(day => day.day))
  assert.deepEqual(quarter.slice(-30).map(day => day.day), month.map(day => day.day))
  assert.deepEqual(week.at(-1), point('2026-06-02', 1, 0))
  assert.deepEqual(quarter.at(-1), point('2026-06-02', 1, 0))
  assert.ok(week.slice(0, -1).every(day => day.views === null && day.copies === null))

  assert.equal(f.read(WORK, undefined).days, 30)
  assert.equal(f.read(WORK, undefined).series.length, 30)
  for (const invalid of [0, 1, 8, 31, 89, 91, -7])
    assert.throws(() => f.read(WORK, invalid), error => error.status === 400)
})

test('第 90 天保留、前一日的旧数据在首次记录时清理，跨年窗口保持连续', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK })
  const now = at('2027-01-01T00:00:00.000+08:00') // 正好落在北京午夜，清理阈值与窗口首日同一天
  f.seed('2026-10-04', 5, 2) // 今天 − 89 天，窗口首日
  f.seed('2026-10-03', 9, 9) // 今天 − 90 天，已过期
  f.event(WORK, 'view', now)
  assert.deepEqual(f.stored(WORK).map(row => row.day), ['2026-10-04', '2027-01-01'])

  const { series, days } = f.read(WORK, 90)
  assert.equal(days, 90)
  assert.deepEqual(series[0], point('2026-10-04', 5, 2))
  assert.ok(series.every(day => day.day !== '2026-10-03'))
  assert.deepEqual(series.at(-1), point('2027-01-01', 1, 0))
  assert.deepEqual(series.filter(day => day.views !== null).map(day => day.day), ['2026-10-04', '2027-01-01'])
  assert.ok(series.some(day => day.day === '2026-12-31'))

  // 跨入次日再次读取：清理边界随北京日期滑动，过期的首日被删除。
  f.at(now + DAY)
  const tomorrow = f.read(WORK, 90).series
  assert.equal(tomorrow[0].day, '2026-10-05')
  assert.equal(tomorrow.at(-1).day, '2027-01-02')
  assert.deepEqual(tomorrow.at(-2), point('2027-01-01', 1, 0))
  assert.deepEqual(f.stored(WORK).map(row => row.day), ['2027-01-01'])
})

test('月份边界与年份边界上的相邻事件仍分到相邻自然日', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK })
  const febEnd = at('2026-02-28T23:59:59.999+08:00') // 2026 年非闰年，次日即 3 月 1 日
  f.event(WORK, 'view', febEnd)
  f.event(WORK, 'copy', febEnd + 1)
  assert.deepEqual(f.stored(WORK).map(row => [row.day, row.views, row.copies]), [
    ['2026-02-28', 1, 0], ['2026-03-01', null, 1],
  ])
  f.at(febEnd + 1)
  const march = f.read(WORK, 7).series
  assert.equal(march[0].day, '2026-02-23')
  assert.deepEqual(march.slice(-2), [point('2026-02-28', 1, 0), point('2026-03-01', null, 1)])

  const g = await fixture(t)
  g.publish({ id: OTHER })
  const decEnd = at('2026-12-31T23:59:59.999+08:00')
  g.event(OTHER, 'view', decEnd)
  g.event(OTHER, 'view', decEnd + 1)
  assert.deepEqual(g.stored(OTHER).map(row => row.day), ['2026-12-31', '2027-01-01'])
  g.at(decEnd + 1)
  const year = g.read(OTHER, 90).series
  assert.equal(year.length, 90)
  assert.equal(year[0].day, '2026-10-04')
  assert.deepEqual(year.slice(-2), [point('2026-12-31', 1, 0), point('2027-01-01', 1, 0)])
})

test('统计只使用注入时钟，不读取当天日期', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK })
  const now = at('2026-06-02T00:00:00.000+08:00')
  const realNow = Date.now
  let calls = 0
  Date.now = () => { calls++; return realNow() }
  try {
    f.event(WORK, 'view', now)
    f.read(WORK, 90)
  } finally {
    Date.now = realNow
  }
  assert.equal(calls, 0)
})

test('缺样本、观测到的零与不可复制彼此可区分，且不计入他人作品', async t => {
  const f = await fixture(t)
  f.publish({ id: WORK })
  f.publish({ id: REFERENCE, title: '仅参考组件', license: 'reference' })
  f.publish({ id: OTHER, title: '他人作品', owner: 'another-artist' })
  const now = at('2026-06-02T09:00:00+08:00')

  f.at(now)
  const empty = f.read(WORK, 7)
  assert.equal(empty.copyAvailable, true)
  assert.ok(empty.series.every(day => day.views === null && day.copies === null))
  assert.equal(f.stored(WORK).length, 0)

  f.event(WORK, 'view', now)
  const viewed = f.read(WORK, 7)
  assert.deepEqual(viewed.series.at(-1), point('2026-06-02', 1, 0))
  assert.ok(viewed.series.slice(0, -1).every(day => day.views === null && day.copies === null))

  f.event(REFERENCE, 'view', now)
  f.event(REFERENCE, 'copy', now)
  const reference = f.read(REFERENCE, 7)
  assert.equal(reference.copyAvailable, false)
  assert.deepEqual(reference.series.at(-1), point('2026-06-02', 1, null))
  assert.deepEqual(f.stored(REFERENCE).map(row => [row.views, row.copies]), [[1, null]])

  f.event(OTHER, 'view', now)
  assert.throws(() => f.read(OTHER, 7), error => error.status === 404)
  assert.throws(() => f.read(UNKNOWN, 7), error => error.status === 404)
  assert.throws(() => f.read(WORK, 7, 'another-artist'), error => error.status === 404)
  assert.deepEqual(f.read(WORK, 7).series.at(-1), point('2026-06-02', 1, 0))

  f.analytics(false)
  f.event(WORK, 'view', now + 1)
  assert.equal(f.stored(WORK).length, 1)
  const paused = f.read(WORK, 7)
  assert.equal(paused.enabled, false)
  assert.deepEqual(paused.series.at(-1), point('2026-06-02', 1, 0))
})

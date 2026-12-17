import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createCanvas } from '@napi-rs/canvas'
import { createSwanServer } from '../server.mjs'
import { openOperations } from '../src/operations.mjs'
import { day, termsVersion } from '../src/community-store.mjs'

const item = {
  title: '棱镜面板', credit: 'Commerce Studio', description: '演示收费组件',
  code: 'export const commerce = true', category: 'cards', origin: 'original',
  format: 'code', license: 'reference', rights: true
}
const cover = () => createCanvas(160, 100).toDataURL('image/png')

async function fixture(t, demo = true, createCreator = true) {
  const root = await mkdtemp(join(tmpdir(), 'swan-commerce-'))
  const dbFile = join(root, 'swan.db')
  const opsFile = join(root, 'ops.db')
  const server = createSwanServer({
    database: dbFile, opsFile, site: join(root, 'public'), dist: join(root, 'dist'),
    libraryFile: ':memory:', motionFile: ':memory:', publicOrigin: '',
    cookieName: demo ? 'swan_demo' : 'swan_commerce_live', demo
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    if (server.listening) {
      const drained = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await drained
    }
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  function client() {
    let cookie = ''
    const call = async (path, body, status = 200, headers = {}) => {
      const method = body === undefined ? 'GET' : path.startsWith('/api/admin/') || path === '/api/desk' ? 'PATCH' : 'POST'
      const requestHeaders = { 'content-type': 'application/json', origin: base, cookie, 'x-swan-account': call.id || '', ...headers }
      if (requestHeaders['x-swan-account'] === undefined) delete requestHeaders['x-swan-account']
      const response = await fetch(base + path, {
        method, headers: requestHeaders,
        body: JSON.stringify(body)
      })
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      const result = await response.json()
      if (result.user?.id) call.id = result.user.id
      assert.ok([].concat(status).includes(response.status), method + ' ' + path + ' ' + response.status + ' ' + (result.error || ''))
      return result
    }
    call.soft = async (path, body) => {
      const method = path.startsWith('/api/admin/') || path === '/api/desk' ? 'PATCH' : 'POST'
      const response = await fetch(base + path, {
        method, headers: { 'content-type': 'application/json', origin: base, cookie, 'x-swan-account': call.id || '' },
        body: JSON.stringify(body)
      })
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      return { status: response.status, data: await response.json() }
    }
    return call
  }
  async function signup(name) {
    const actor = client()
    actor.auth = { name, password: randomUUID(), consent: termsVersion }
    await actor('/api/register', actor.auth)
    return actor
  }
  const admin = await signup('演示站长')
  const db = new DatabaseSync(dbFile)
  try { openOperations({ db, file: opsFile }).bootstrap(admin.id) } finally { db.close() }
  await admin('/api/login', admin.auth)
  const creator = createCreator ? await signup('授权创作者') : null
  async function certify() {
    await creator('/api/network', { action: 'profile', nickname: 'Commerce Studio', bio: '演示设计者', theme: 'iris' })
    await creator('/api/network', { action: 'apply', proof: 'https://example.org/commerce', note: '作品证明' })
    const [{ profile, updated }] = (await admin('/api/admin/badges')).items
    await admin('/api/admin/badges', { action: 'approve', handle: profile.handle, updated })
  }
  async function publish(product = {}) {
    const submitted = await creator('/api/studio', {
      action: 'submit', cover: cover(), work: { ...item, ...product }
    })
    await admin('/api/admin/review', { action: 'approve', ...submitted })
    return submitted.id
  }
  return { admin, creator, signup, client, certify, publish, root, dbFile, opsFile }
}

const desk = '/api/admin/business'
const market = '/api/market'

test('钱包读取校验当前工作台账号，兼容未声明账号的旧读取客户端', async t => {
  const { admin, creator } = await fixture(t)
  const old = admin.id
  const current = await creator(market)
  assert.notEqual(creator.id, old)
  const conflict = await creator(market, undefined, 409, { 'x-swan-account': old })
  assert.deepEqual(Object.keys(conflict), ['error'])
  const legacy = await creator(market, undefined, 200, { 'x-swan-account': undefined })
  assert.deepEqual(legacy.orders, current.orders)
  assert.deepEqual(legacy.spending, current.spending)
})

test('演示商业 · 优惠码、限时活动、服务端重算、并发额度与幂等预留', async t => {
  const { admin, signup } = await fixture(t)
  const a = await signup('购买者甲'), b = await signup('购买者乙'), c = await signup('购买者丙')
  await admin(desk, {
    action: 'campaign', enabled: true, kind: 'fixed', value: 500, scope: 'monthly',
    min: 1000, starts: Date.now() - 60_000, ends: Date.now() + 3_600_000, label: '首发立减'
  })
  await admin(desk, {
    action: 'couponSave', code: 'welcome10', kind: 'percent', value: 10, scope: 'all',
    min: 1000, maxUses: 1, perBuyer: 1, starts: Date.now() - 60_000, ends: Date.now() + 3_600_000,
    active: true, note: '首单礼'
  })
  const coupon = (await admin(desk)).coupons.find(row => row.code === 'WELCOME10')
  assert.ok(coupon.id)
  await admin(desk, {
    action: 'couponSave', code: 'paused5', kind: 'fixed', value: 500, scope: 'all',
    min: 0, maxUses: 5, perBuyer: 1, active: false, note: '停用回归'
  })
  const paused = (await admin(desk)).coupons.find(row => row.code === 'PAUSED5')
  assert.equal(paused.status, 'disabled')
  await a(market, { action: 'quote', sku: 'monthly', couponCode: 'paused5' }, 400)
  await a(market, { action: 'quote', sku: 'monthly', couponCode: 'missing5' }, 400)
  await admin(desk, { action: 'settings', monthly: 2900, yearly: 24900, share: 80, min: 100, max: 99900, monthlyDays: 30, yearlyDays: 365 }, 200)
  for (const bad of [
    { action: 'couponSave', code: 'x', kind: 'percent', value: 10, scope: 'all', min: 0, maxUses: 1, perBuyer: 1 },
    { action: 'couponSave', code: 'BAD100', kind: 'percent', value: 100, scope: 'all', min: 0, maxUses: 1, perBuyer: 1 },
    { action: 'couponSave', code: 'BADTIME', kind: 'fixed', value: 1, scope: 'all', min: 0, maxUses: 1, perBuyer: 1, starts: 10, ends: 5 },
    { action: 'settings', monthly: 2900.5, yearly: 24900, share: 80, min: 100, max: 99900 }
  ]) await admin(desk, bad, 400)

  await a(desk, { action: 'settings', monthly: 1, yearly: 1, share: 50, min: 1, max: 2, monthlyDays: 1, yearlyDays: 1 }, 403)
  const preview = await a(market, { action: 'quote', sku: 'monthly', couponCode: 'welcome10' })
  assert.deepEqual({
    listPrice: preview.offer.listPrice, campaignDiscount: preview.offer.campaignDiscount,
    couponDiscount: preview.offer.couponDiscount, price: preview.offer.price
  }, { listPrice: 2900, campaignDiscount: 500, couponDiscount: 240, price: 2160 })
  await a(market, { action: 'order', sku: 'monthly', expected: 2900, couponCode: 'welcome10' }, 409)
  await a(market, { action: 'order', sku: 'monthly', expected: 2160, couponCode: 'not valid!' }, 400)
  await a(market, { action: 'order', sku: 'monthly', expected: 2900, couponCode: 'missing5' }, 400)
  const first = await a(market, {
    action: 'order', sku: 'monthly', expected: 2160, couponCode: 'welcome10', price: 1, listPrice: 1
  })
  assert.equal(first.price, 2160)
  assert.equal((await a(market, {
    action: 'order', sku: 'monthly', expected: 2160, couponCode: 'welcome10'
  })).id, first.id)
  await b(market, { action: 'order', sku: 'monthly', expected: 2160, couponCode: 'welcome10' }, 409)
  await admin(desk, { action: 'couponSave', code: 'switch5', kind: 'fixed', value: 100, scope: 'all', min: 0, maxUses: 1, perBuyer: 1, active: true })
  await a(market, { action: 'reprice', id: first.id, couponCode: 'switch5', expected: 2160 }, 409)
  const reprice = await a(market, { action: 'reprice', id: first.id, couponCode: 'switch5', expected: 2300 })
  assert.notEqual(reprice.id, first.id)
  assert.equal(reprice.price, 2300)
  assert.equal(reprice.discount, 600)
  await a(market, { action: 'cancel', id: reprice.id })
  const second = await b(market, { action: 'order', sku: 'monthly', expected: 2160, couponCode: 'welcome10' })
  const [paidRaceOne, paidRaceTwo] = await Promise.all([
    b.soft(market, { action: 'pay', id: second.id, confirmDemo: true }),
    b.soft(market, { action: 'pay', id: second.id, confirmDemo: true })
  ])
  assert.deepEqual([paidRaceOne.status, paidRaceTwo.status], [200, 200])
  const paidJson = paidRaceOne.status === 200 ? paidRaceOne.data : paidRaceTwo.data
  assert.equal(paidJson.orders.find(order => order.id === second.id).state, 'paid')
  assert.equal(paidJson.orders.find(order => order.id === second.id).discount, 740)
  await a(market, { action: 'order', sku: 'monthly', expected: 2160, couponCode: 'welcome10' }, 409)
  const deskAfterPay = await admin(desk)
  assert.equal(deskAfterPay.coupons.find(row => row.id === coupon.id).used, 1)
  assert.equal(deskAfterPay.ledger.filter(row => row.orderId === second.id && row.kind === 'order-paid').length, 1)
  await admin(desk, {
    action: 'couponSave', id: coupon.id, code: 'welcome99', kind: 'percent', value: 10, scope: 'all',
    min: 1000, maxUses: 1, perBuyer: 1, starts: Date.now() - 60_000, ends: Date.now() + 3_600_000,
    active: true, note: '试图改码'
  }, 409)

  await admin(desk, {
    action: 'couponSave', code: 'race20', kind: 'fixed', value: 200, scope: 'all',
    min: 0, maxUses: 1, perBuyer: 1, active: true
  })
  const x = await signup('并发甲'), y = await signup('并发乙')
  const race = await Promise.all([
    x.soft(market, { action: 'order', sku: 'monthly', expected: 2200, couponCode: 'race20' }),
    y.soft(market, { action: 'order', sku: 'monthly', expected: 2200, couponCode: 'race20' })
  ])
  assert.deepEqual(race.map(result => result.status).sort(), [200, 409])

  await admin(desk, { action: 'couponSave', code: 'flash99', kind: 'fixed', value: 100, scope: 'all', min: 0, maxUses: 2, perBuyer: 2, active: true })
  await admin(desk, { action: 'campaign', enabled: false, kind: 'fixed', value: 0, scope: 'all', min: 0, starts: null, ends: null, label: '' })
  await admin(desk, { action: 'settings', monthly: 2900, yearly: 24900, share: 80, min: 100, max: 99900, monthlyDays: 30, yearlyDays: 365 })
  const beforeSwitch = await c(market, { action: 'order', sku: 'monthly', expected: 2800, couponCode: 'flash99' })
  await admin(desk, { action: 'campaign', enabled: true, kind: 'fixed', value: 300, scope: 'monthly', min: 0, starts: null, ends: null, label: '改价活动' })
  await c(market, { action: 'pay', id: beforeSwitch.id, confirmDemo: true }, 409)
  const refreshed = await c(market, { action: 'reprice', id: beforeSwitch.id, couponCode: 'flash99', expected: 2500 })
  assert.notEqual(refreshed.id, beforeSwitch.id)
  assert.equal(refreshed.price, 2500)
  await c(market, { action: 'cancel', id: refreshed.id })
  const publicRows = await c(market)
  assert.equal(publicRows.settings.paymentMode, 'demo')
  assert.equal(publicRows.settings.realPayments, false)
})

test('演示商业 · 会员续期预览、部分退款、分成回滚、提现幂等与异常余额', async t => {
  const { admin, creator, signup, certify, publish } = await fixture(t)
  await certify()
  const id = await publish({ price: 1990 })
  const buyer = await signup('付费体验者'), other = await signup('无关用户')
  const pay = (order, actor = buyer) => actor(market, { action: 'pay', id: order.id, confirmDemo: true })
  const decide = (type, orderId, action = 'approve', reason = '演示复核', status = 200) =>
    admin(desk, { action, type, id: orderId, reason }, status)

  const monthly = await buyer(market, { action: 'order', sku: 'monthly', expected: 2900 })
  await pay(monthly)
  const firstEnd = (await buyer(market)).memberUntil
  assert.ok(firstEnd > Date.now() + 29 * day)
  const preview = (await buyer(market, { action: 'planQuote', sku: 'yearly' })).offer
  assert.equal(preview.change, 'upgrade')
  assert.equal(preview.startAt, firstEnd)
  assert.equal(preview.endsAt - preview.startAt, 365 * day)
  await buyer(market, { action: 'order', sku: 'yearly', expected: 24900 }, 409)
  const yearly = await buyer(market, { action: 'planOrder', sku: 'yearly', expected: 24900 })
  await pay(yearly)
  const stacked = (await buyer(market)).memberUntil
  assert.equal(stacked, firstEnd + 365 * day)
  await buyer(market, { action: 'refund', id: monthly.id, note: '较早订单', amount: 2900 }, 409)
  await buyer(market, { action: 'refund', id: yearly.id, note: '取消续期' })
  assert.equal((await buyer(market)).memberUntil, firstEnd)
  await decide('refund', yearly.id)
  assert.equal((await buyer(market)).memberUntil, firstEnd)

  const rollback = await signup('退款驳回体验者')
  const planOrder = await rollback(market, { action: 'planOrder', sku: 'monthly', expected: 2900 })
  await rollback(market, { action: 'pay', id: planOrder.id, confirmDemo: true })
  const planEnd = (await rollback(market)).memberUntil
  assert.ok(planEnd > Date.now() + 29 * day)
  await rollback(market, { action: 'refund', id: planOrder.id, note: '测试冻结与恢复' })
  assert.equal((await rollback(market)).memberUntil, 0)
  await decide('refund', planOrder.id, 'deny', '资料待补')
  assert.equal((await rollback(market)).memberUntil, planEnd)

  const component = await buyer(market, { action: 'order', sku: id, expected: 1990 })
  await pay(component)
  assert.equal((await creator(market)).balance.earned, 1592)
  await other(market, { action: 'refund', id: component.id, note: '冒用' }, 404)
  for (const amount of [0, -1, 1.5, '500']) await buyer(market, { action: 'refund', id: component.id, note: '非法金额', amount }, 400)
  await buyer(market, { action: 'refund', id: component.id, note: '先退五百', amount: 500 }, 200)
  const repeatRefund = await buyer(market, { action: 'refund', id: component.id, note: '先退五百', amount: 500 })
  assert.equal(repeatRefund.orders.find(order => order.id === component.id).state, 'refunding')
  await buyer(market, { action: 'refund', id: component.id, note: '换个数', amount: 600 }, 409)
  assert.equal((await creator(market)).balance.available, 1192)
  await other(desk, { action: 'approve', type: 'refund', id: component.id, reason: '越权' }, 403)
  const refundRace = await Promise.all([
    admin.soft(desk, { action: 'approve', type: 'refund', id: component.id, reason: '并发复核' }),
    admin.soft(desk, { action: 'approve', type: 'refund', id: component.id, reason: '并发复核' })
  ])
  assert.deepEqual(refundRace.map(item => item.status).sort(), [200, 409])
  let state = await buyer(market)
  let part = state.orders.find(order => order.id === component.id)
  assert.equal(part.state, 'paid')
  assert.equal(part.refunded, 500)
  assert.equal(part.netCut, 1192)
  assert.equal(state.spending.netSpent, 4390) // monthly 29 + component 19.9 − completed refunds 25.4
  let funds = (await creator(market)).balance
  assert.equal(funds.earned, 1192)
  assert.equal(funds.available, 1192)
  assert.equal(funds.platformFee, 298)

  const payoutOne = await creator(market, { action: 'withdraw', amount: 600, requestId: 'payout-one' })
  await creator(market, { action: 'withdraw', amount: 500, requestId: 'payout-one' }, 409)
  const payoutRepeat = await creator(market, { action: 'withdraw', amount: 600, requestId: 'payout-one' })
  assert.equal(payoutOne.payouts.length, 1)
  assert.equal(payoutRepeat.payouts.length, 1)
  const firstPayout = payoutOne.payouts[0]
  const secondPayout = (await creator(market, { action: 'withdraw', amount: 100, requestId: 'payout-two' })).payouts.find(row => row.id !== firstPayout.id)
  funds = (await creator(market)).balance
  assert.deepEqual({ pending: funds.pending, available: funds.available }, { pending: 700, available: 492 })
  await decide('payout', firstPayout.id)
  await decide('payout', firstPayout.id, 'approve', '重复', 409)
  await decide('payout', secondPayout.id, 'deny', '资料不完整')
  funds = (await creator(market)).balance
  assert.deepEqual({ settled: funds.settled, pending: funds.pending, available: funds.available }, { settled: 600, pending: 0, available: 592 })

  await buyer(market, { action: 'refund', id: component.id, note: '退剩余部分', amount: 2000 }, 400)
  await buyer(market, { action: 'refund', id: component.id, note: '退剩余部分', amount: 1490 })
  const beforeFull = (await buyer(market)).orders.find(order => order.id === component.id)
  assert.equal(beforeFull.state, 'refunding')
  assert.equal(beforeFull.requested, 1490)
  await decide('refund', component.id)
  const afterFull = (await buyer(market)).orders.find(order => order.id === component.id)
  assert.equal(afterFull.state, 'refunded')
  funds = (await creator(market)).balance
  assert.equal(funds.earned, 0)
  assert.equal(funds.available, -600)
  await creator(market, { action: 'withdraw', amount: 1 }, 409)
  assert.equal((await buyer(`/api/community?item=${id}`)).code, undefined)
})

test('演示商业 · 对账总额、异常检测、重复退款与负余额告警', async t => {
  const { admin, creator, signup, certify, publish, opsFile } = await fixture(t)
  await certify()
  const id = await publish({ price: 1990 })
  const buyer = await signup('对账用户')
  const order = await buyer(market, { action: 'order', sku: id, expected: 1990 })
  await buyer(market, { action: 'pay', id: order.id, confirmDemo: true })
  const payout = (await creator(market, { action: 'withdraw', amount: 1592, requestId: 'reconcile-1' })).payouts[0]
  await admin(desk, { action: 'approve', type: 'payout', id: payout.id, reason: '对账结算' })
  await buyer(market, { action: 'refund', id: order.id, note: '全额退款' })
  await admin(desk, { action: 'approve', type: 'refund', id: order.id, reason: '对账退款' })
  let report = (await admin(desk)).reconciliation
  assert.equal(report.ok, true)
  assert.equal(report.checked, 1)
  assert.deepEqual({
    gross: report.totals.gross, refunded: report.totals.refunded, net: report.totals.net,
    earnings: report.totals.creatorEarnings, settled: report.totals.settledPayouts, debt: report.totals.creatorDebt
  }, { gross: 1990, refunded: 1990, net: 0, earnings: 0, settled: 1592, debt: 1592 })
  assert.ok(report.anomalies.some(item => item.code === 'negative_balance' && item.severity === 'warning'))

  const other = new DatabaseSync(opsFile)
  try {
    const now = Date.now()
    other.prepare(`INSERT INTO orders
      (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,state,edition)
      VALUES(?,?,?,?,'坏账订单','component',100,200,0,?,?,'paid',0)`)
      .run('bad-order', buyer.id, creator.id, 'bad-item', now, now)
    other.prepare(`INSERT INTO orders
      (id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,state,edition)
      VALUES(?,?,?,?,'冲回越界订单','component',100,80,0,?,?,'paid',0)`)
      .run('bad-refund-cut', buyer.id, creator.id, 'bad-refund-item', now, now)
    other.prepare(`INSERT INTO market_orders_extra
      (orderId,listPrice,campaignDiscount,couponDiscount,couponCode,refunded,refundCut,requested,requestedCut,reason,meta,updated)
      VALUES('bad-refund-cut',100,0,0,'',0,99,0,0,'','{}',?)`).run(now)
    other.prepare(`INSERT INTO settlements VALUES(?,?,?,?,NULL,'pending','')`)
      .run('bad-payout', creator.id, -50, now)
    other.prepare(`INSERT INTO market_ledger(eventKey,kind,actor,owner,orderId,refId,amount,cut,note,created)
      VALUES('tamper-pay','order-paid',?,'',?,?,1990,1592,'',?)`).run(buyer.id, order.id, order.id, now)
    other.prepare(`INSERT INTO market_ledger(eventKey,kind,actor,owner,orderId,refId,amount,cut,note,created)
      VALUES('tamper-refund','refund-approved',?,'',?, '',1,0,'',?)`).run(buyer.id, order.id, now)
    other.prepare(`INSERT INTO market_ledger(eventKey,kind,actor,owner,orderId,refId,amount,cut,note,created)
      VALUES('tamper-payout','payout-approved',?,'', '',?,1592,0,'',?)`).run(creator.id, payout.id, now)
  } finally { other.close() }
  report = (await admin(desk)).reconciliation
  assert.equal(report.ok, false)
  for (const code of ['order_cut', 'refund_cut_over', 'payout_amount', 'duplicate_payment', 'duplicate_refund', 'duplicate_payout']) {
    assert.ok(report.anomalies.some(item => item.code === code), code)
  }
  await admin(desk, { action: 'approve', type: 'refund', id: order.id, reason: '重复复核' }, 409)
})

test('真实服务关闭真实支付 · 后台只能保存配置且伪造开关无效', async t => {
  const { admin } = await fixture(t, false, false)
  await admin(desk, { action: 'settings', monthly: 3200, yearly: 29900, share: 85, min: 200, max: 50000, realPayments: true })
  const data = await admin(desk)
  assert.equal(data.demo, false)
  assert.equal(data.live, false)
  assert.equal(data.paymentMode, 'demo')
  assert.equal(data.settings.realPayments, false)
  assert.equal(data.settings.monthly, 3200)
  await admin(desk, { action: 'couponSave', code: 'live10', kind: 'percent', value: 10, scope: 'all', min: 0, maxUses: 5, perBuyer: 1, active: true })
  assert.ok((await admin(desk)).coupons.some(row => row.code === 'LIVE10'))
  await admin(market, { action: 'order', sku: 'monthly', expected: 3200 }, 403)
  await admin(desk, { action: 'approve', type: 'payout', id: 'fake', reason: '不允许' }, 403)
})

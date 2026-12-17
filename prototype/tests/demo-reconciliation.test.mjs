import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { day, foundation } from '../src/community-store.mjs'
import { openMarket } from '../src/demo-commerce.mjs'
import { openOperations } from '../src/operations.mjs'

// Beijing calendar boundaries for the synthetic ledger. Date.now is frozen per
// fixture so refund approvals and payouts can cross days deterministically.
const midnight = Date.parse('2026-06-02T00:00:00+08:00')
const t0 = midnight - 60_000 // 2026-06-01 23:59
const t1 = midnight + 3_600_000 // 2026-06-02 01:00
const t2 = midnight + day + 1_800_000 // 2026-06-03 00:30
const t3 = midnight + day + 3_600_000 // 2026-06-03 01:00
const t4 = midnight + 2 * day + 600_000 // 2026-06-04 00:10
const t5 = midnight + 3 * day // 2026-06-05 00:00
const t6 = midnight + 4 * day // 2026-06-06 00:00

const priceA = 1999
const priceB = 2499
const couponDiscount = 200
const COUPON = 'DEMO2026'
const priceA1 = priceA - couponDiscount
// Expected integers are written down independently, not recomputed with the
// implementation's rounding helpers, so a changed formula cannot pass silently.
const a1Cut = 1439 // floor(1799 * 80 / 100)
const a2Cut = 1599 // floor(1999 * 80 / 100)
const b1Cut = 1999 // floor(2499 * 80 / 100)
const a1Refund = 500
const a2Refund = 400
const a1RefundCut = 399 // floor(1439 * 500 / 1799)
const a2RefundCut = 319 // floor(1599 * 400 / 1999)

const people = Object.freeze({
  operator: { id: 'synthetic-matrix-operator', name: '合成运营' },
  authorA: { id: 'synthetic-matrix-author-a', name: '合成作者甲' },
  authorB: { id: 'synthetic-matrix-author-b', name: '合成作者乙' },
  buyerA: { id: 'synthetic-matrix-buyer-a', name: '合成买家甲' },
  buyerB: { id: 'synthetic-matrix-buyer-b', name: '合成买家乙' },
  buyerC: { id: 'synthetic-matrix-buyer-c', name: '合成买家丙' },
})

const works = new Map([
  ['work-a', { title: '合成组件甲', price: priceA, published: 1, owner: people.authorA.id, creator: 'designer-a' }],
  ['work-b', { title: '合成组件乙', price: priceB, published: 2, owner: people.authorB.id, creator: 'designer-b' }],
])

function expectCents(actual, expected, owner, field) {
  const delta = Number.isSafeInteger(actual) && Number.isSafeInteger(expected)
    ? actual - expected : '非整数分'
  assert.ok(actual === expected,
    `合成账目 ${owner} 字段 ${field} 差额 ${delta} 分（实际 ${actual}，预期 ${expected}）`)
}

function expectOrder(order, expected, id) {
  assert.ok(order, `合成账目 订单 ${id} 缺失`)
  for (const [field, value] of Object.entries(expected)) {
    expectCents(order[field], value, `订单 ${id}`, field)
  }
}

function expectBalance(balance, expected, owner) {
  for (const [field, value] of Object.entries(expected)) {
    expectCents(balance[field], value, `创作者 ${owner}`, field)
  }
}

function expectStatement(statement, expected, owner) {
  for (const field of ['paid', 'refunded', 'shareBeforeRefunds', 'reversed', 'fees']) {
    expectCents(statement[field], expected[field], `创作者 ${owner}`, field)
  }
  assert.equal(statement.salesCount, expected.salesCount,
    `合成账目 创作者 ${owner} 字段 salesCount 不一致`)
  assert.equal(statement.total, expected.total,
    `合成账目 创作者 ${owner} 字段 total 不一致`)
  assert.deepEqual(statement.days, expected.days,
    `合成账目 创作者 ${owner} 字段 days 不一致`)
  assert.deepEqual(statement.entries.map(entry => [
    entry.kind, entry.at, entry.amount, entry.share, entry.fee, entry.state,
  ]), expected.entries, `合成账目 创作者 ${owner} 字段 entries 不一致`)
}

function fixture(t, { demo = true } = {}) {
  let now = t0
  t.mock.method(Date, 'now', () => now)
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE sessions(account TEXT)`)
  const account = db.prepare('INSERT INTO accounts VALUES(?,?)')
  for (const actor of Object.values(people)) account.run(actor.id, actor.name)

  const ops = openOperations({ db, file: ':memory:' })
  ops.bootstrap(people.operator.id)
  db.exec('CREATE TABLE ops.works(id TEXT PRIMARY KEY,owner TEXT,creator TEXT)')
  const work = db.prepare('INSERT INTO ops.works VALUES(?,?,?)')
  for (const [id, row] of works) work.run(id, row.owner, row.creator)

  const studio = {
    detail(id) {
      const row = works.get(id)
      return row && { ...row }
    },
  }
  const ctx = foundation({ db, ops, studio, demo, check: assert.ok })
  const badge = db.prepare("INSERT INTO ops.badges VALUES(?,'approved','','','',?,NULL)")
  for (const author of [people.authorA, people.authorB]) badge.run(author.id, now)
  const market = openMarket(ctx)
  return {
    market,
    rows: ctx.rows,
    run: ctx.run,
    at: value => { now = value },
  }
}

const expectedA1 = {
  listPrice: priceA, campaignDiscount: 0, couponDiscount, discount: couponDiscount,
  price: priceA1, cut: a1Cut, refunded: a1Refund, refundCut: a1RefundCut,
  requested: 0, netPrice: priceA1 - a1Refund, netCut: a1Cut - a1RefundCut,
  platformFee: (priceA1 - a1Refund) - (a1Cut - a1RefundCut),
}
const expectedA2 = {
  listPrice: priceA, campaignDiscount: 0, couponDiscount: 0, discount: 0,
  price: priceA, cut: a2Cut, refunded: 0, refundCut: 0,
  requested: 0, netPrice: priceA, netCut: a2Cut, platformFee: priceA - a2Cut,
}
const expectedB1 = {
  listPrice: priceB, campaignDiscount: 0, couponDiscount: 0, discount: 0,
  price: priceB, cut: b1Cut, refunded: 0, refundCut: 0,
  requested: 0, netPrice: priceB, netCut: b1Cut, platformFee: priceB - b1Cut,
}

const paidA = priceA1 + priceA
const shareBeforeA = a1Cut + a2Cut
const feesA = paidA - a1Refund - (shareBeforeA - a1RefundCut)
const balanceA = {
  gross: priceA1 - a1Refund + priceA,
  listGross: priceA + priceA,
  refunded: a1Refund,
  earned: a1Cut - a1RefundCut + a2Cut,
  refundCut: a1RefundCut,
  reversed: a1RefundCut,
  sold: 2,
  settled: 2000,
  pending: 0,
  hold: 0,
  frozen: 0,
  available: a1Cut - a1RefundCut + a2Cut - 2000,
  platformFee: (priceA1 - a1Refund + priceA) - (a1Cut - a1RefundCut + a2Cut),
  withdrawable: a1Cut - a1RefundCut + a2Cut - 2000,
}
const statementA = {
  paid: paidA,
  refunded: a1Refund,
  shareBeforeRefunds: shareBeforeA,
  reversed: a1RefundCut,
  fees: feesA,
  salesCount: 2,
  total: 4,
  days: [
    { day: '2026-06-01', paid: priceA1, income: a1Cut, refund: 0, payout: 0 },
    { day: '2026-06-02', paid: priceA, income: a2Cut, refund: 0, payout: 0 },
    { day: '2026-06-03', paid: 0, income: 0, refund: a1RefundCut, payout: 0 },
    { day: '2026-06-06', paid: 0, income: 0, refund: 0, payout: 2000 },
  ],
  entries: [
    ['payout', t5, 2000, 0, 0, 'done'],
    ['refund', t2, a1Refund, a1RefundCut, a1Refund - a1RefundCut, 'refunded'],
    ['sale', t1, priceA, a2Cut, priceA - a2Cut, 'paid'],
    ['sale', t0, priceA1, a1Cut, priceA1 - a1Cut, 'paid'],
  ],
}
const balanceB = {
  gross: priceB,
  listGross: priceB,
  refunded: 0,
  earned: b1Cut,
  refundCut: 0,
  reversed: 0,
  sold: 1,
  settled: 1000,
  pending: 0,
  hold: 0,
  frozen: 0,
  available: b1Cut - 1000,
  platformFee: priceB - b1Cut,
  withdrawable: b1Cut - 1000,
}
const statementB = {
  paid: priceB,
  refunded: 0,
  shareBeforeRefunds: b1Cut,
  reversed: 0,
  fees: priceB - b1Cut,
  salesCount: 1,
  total: 2,
  days: [
    { day: '2026-06-03', paid: priceB, income: b1Cut, refund: 0, payout: 0 },
    { day: '2026-06-06', paid: 0, income: 0, refund: 0, payout: 1000 },
  ],
  entries: [
    ['payout', t5, 1000, 0, 0, 'done'],
    ['sale', t3, priceB, b1Cut, priceB - b1Cut, 'paid'],
  ],
}
const totals = {
  completed: 3,
  gross: priceA1 + priceA + priceB,
  listGross: priceA + priceA + priceB,
  discount: couponDiscount,
  refunded: a1Refund,
  net: priceA1 - a1Refund + priceA + priceB,
  creatorEarnings: a1Cut - a1RefundCut + a2Cut + b1Cut,
  platformShare: (priceA1 - a1Refund + priceA + priceB) -
    (a1Cut - a1RefundCut + a2Cut + b1Cut),
  hold: 0,
  pendingPayouts: 0,
  settledPayouts: 3000,
  creatorDebt: 0,
}

test('合成双作者账目 · 优惠、重复支付、跨日部分退款、驳回、冻结与提现逐单可解释', async t => {
  const { market, at, rows } = fixture(t)
  const desk = data => market.admin(people.operator, data)
  const view = actor => market.handle(actor)
  const orderOf = (actor, id) => view(actor).orders.find(order => order.id === id)
  const deskOrder = id => desk().orders.find(order => order.id === id)

  desk({
    action: 'couponSave', code: COUPON, kind: 'fixed', value: couponDiscount, scope: 'all',
    min: 0, maxUses: 10, perBuyer: 1, active: true, note: '合成对账优惠',
  })

  const a1 = market.handle(people.buyerA, {
    action: 'order', sku: 'work-a', expected: priceA1, couponCode: COUPON,
  })
  expectCents(a1.listPrice, priceA, `订单 ${a1.id}`, 'listPrice')
  expectCents(a1.couponDiscount, couponDiscount, `订单 ${a1.id}`, 'couponDiscount')
  expectCents(a1.price, priceA1, `订单 ${a1.id}`, 'price')
  expectCents(a1.cut, a1Cut, `订单 ${a1.id}`, 'cut')
  market.handle(people.buyerA, { action: 'pay', id: a1.id, confirmDemo: true })
  market.handle(people.buyerA, { action: 'pay', id: a1.id, confirmDemo: true })
  const paidRows = rows("SELECT amount,cut FROM ops.market_ledger WHERE kind='order-paid' AND orderId=?",
    a1.id)
  assert.equal(paidRows.length, 1, '重复支付通知不能重复记流水')
  expectCents(paidRows[0].amount, priceA1, `订单 ${a1.id} 支付流水`, 'amount')
  expectCents(paidRows[0].cut, a1Cut, `订单 ${a1.id} 支付流水`, 'cut')
  assert.equal(rows("SELECT count(*) n FROM ops.inbox WHERE owner=? AND label='你有一笔新的模拟收益'",
    people.authorA.id)[0].n, 1, '重复支付通知不能重复发收益通知')
  assert.equal(rows("SELECT count(*) n FROM ops.inbox WHERE owner=? AND label='模拟购买完成'",
    people.buyerA.id)[0].n, 1, '重复支付通知不能重复发购买通知')
  expectCents(view(people.buyerA).spending.spent, priceA1, '买家甲', 'spent')
  expectCents(view(people.authorA).balance.earned, a1Cut, '作者甲', 'earned')

  at(t1)
  market.handle(people.buyerA, { action: 'refund', id: a1.id, amount: a1Refund, note: '跨日部分退款' })
  const frozenA1 = orderOf(people.buyerA, a1.id)
  assert.equal(frozenA1.state, 'refunding')
  expectCents(frozenA1.requested, a1Refund, `订单 ${a1.id}`, 'requested')
  expectCents(frozenA1.requestedCut, a1RefundCut, `订单 ${a1.id}`, 'requestedCut')
  expectCents(frozenA1.netPrice, priceA1, `订单 ${a1.id}`, 'netPrice')
  expectCents(frozenA1.netCut, a1Cut, `订单 ${a1.id}`, 'netCut')
  expectCents(view(people.authorA).balance.hold, a1RefundCut, '作者甲', 'hold')
  expectCents(view(people.authorA).balance.frozen, a1RefundCut, '作者甲', 'frozen')
  expectCents(view(people.authorA).balance.available, a1Cut - a1RefundCut, '作者甲', 'available')
  expectCents(desk().reconciliation.totals.hold, a1RefundCut, '运营台', 'hold')
  const frozenStatement = view(people.authorA).statement
  assert.equal(frozenStatement.entries.find(entry => entry.id === a1.id)?.frozen,
    a1RefundCut, '冻结金额应显示在订单流水')
  assert.throws(
    () => market.handle(people.authorA, { action: 'withdraw', amount: 1200 }),
    /申请金额不能超过当前可结算余额/,
    '冻结金额不能用于提现',
  )

  const a2 = market.handle(people.buyerB, { action: 'order', sku: 'work-a', expected: priceA })
  market.handle(people.buyerB, { action: 'pay', id: a2.id, confirmDemo: true })
  expectCents(view(people.authorA).balance.earned, a1Cut + a2Cut, '作者甲', 'earned')
  expectCents(view(people.authorA).balance.hold, a1RefundCut, '作者甲', 'hold')
  expectCents(view(people.authorA).balance.available, a1Cut - a1RefundCut + a2Cut, '作者甲', 'available')

  at(t2)
  desk({ action: 'approve', type: 'refund', id: a1.id, reason: '合成跨日部分退款' })
  const refundedA1 = orderOf(people.buyerA, a1.id)
  assert.equal(refundedA1.state, 'paid')
  expectCents(refundedA1.refunded, a1Refund, `订单 ${a1.id}`, 'refunded')
  expectCents(refundedA1.refundCut, a1RefundCut, `订单 ${a1.id}`, 'refundCut')
  expectCents(refundedA1.requested, 0, `订单 ${a1.id}`, 'requested')
  expectCents(refundedA1.netPrice, priceA1 - a1Refund, `订单 ${a1.id}`, 'netPrice')
  expectCents(refundedA1.netCut, a1Cut - a1RefundCut, `订单 ${a1.id}`, 'netCut')
  expectCents(view(people.authorA).balance.hold, 0, '作者甲', 'hold')
  expectCents(view(people.authorA).balance.earned, a1Cut - a1RefundCut + a2Cut, '作者甲', 'earned')
  expectCents(view(people.authorA).balance.platformFee, balanceA.platformFee, '作者甲', 'platformFee')
  assert.throws(() => desk({ action: 'approve', type: 'refund', id: a1.id, reason: '重复退款复核' }),
    /申请已处理/, '重复退款审核不能再次冲回')
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='refund-approved' AND orderId=?",
    a1.id)[0].n, 1)

  at(t3)
  const b1 = market.handle(people.buyerC, { action: 'order', sku: 'work-b', expected: priceB })
  market.handle(people.buyerC, { action: 'pay', id: b1.id, confirmDemo: true })
  market.handle(people.buyerB, { action: 'refund', id: a2.id, amount: a2Refund, note: '退款驳回检查' })
  expectCents(orderOf(people.buyerB, a2.id).requestedCut, a2RefundCut,
    `订单 ${a2.id}`, 'requestedCut')
  expectCents(view(people.authorA).balance.hold, a2RefundCut, '作者甲', 'hold')
  expectCents(view(people.authorA).balance.available, a1Cut - a1RefundCut + a2Cut - a2RefundCut,
    '作者甲', 'available')
  expectCents(desk().reconciliation.totals.hold, a2RefundCut, '运营台', 'hold')

  at(t4)
  desk({ action: 'deny', type: 'refund', id: a2.id, reason: '合成资料待补' })
  const deniedA2 = orderOf(people.buyerB, a2.id)
  assert.equal(deniedA2.state, 'paid')
  assert.equal(deniedA2.refused, '合成资料待补')
  expectCents(deniedA2.requested, 0, `订单 ${a2.id}`, 'requested')
  expectCents(deniedA2.refunded, 0, `订单 ${a2.id}`, 'refunded')
  expectCents(view(people.authorA).balance.hold, 0, '作者甲', 'hold')
  expectCents(view(people.authorA).balance.available, a1Cut - a1RefundCut + a2Cut, '作者甲', 'available')
  expectCents(desk().reconciliation.totals.hold, 0, '运营台', 'hold')
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='refund-rejected' AND orderId=?",
    a2.id)[0].n, 1, '驳回应保留一条拒绝流水')
  assert.equal(rows("SELECT count(*) n FROM ops.inbox WHERE owner=? AND label='退款未通过'",
    people.buyerB.id)[0].n, 1, '驳回应通知买家一次')

  at(t5)
  const payoutAState = market.handle(people.authorA, {
    action: 'withdraw', amount: 2000, requestId: 'demo-matrix-a',
  })
  const payoutBState = market.handle(people.authorB, {
    action: 'withdraw', amount: 1000, requestId: 'demo-matrix-b',
  })
  const payoutA = payoutAState.payouts.find(row => row.state === 'pending')
  const payoutB = payoutBState.payouts.find(row => row.state === 'pending')
  assert.ok(payoutA && payoutB)
  expectCents(payoutA.amount, 2000, '作者甲结算申请', 'amount')
  expectCents(payoutB.amount, 1000, '作者乙结算申请', 'amount')
  expectCents(payoutAState.balance.pending, 2000, '作者甲', 'pending')
  expectCents(payoutAState.balance.settled, 0, '作者甲', 'settled')
  expectCents(payoutAState.balance.available, balanceA.available, '作者甲', 'available')
  expectCents(payoutBState.balance.pending, 1000, '作者乙', 'pending')
  expectCents(payoutBState.balance.settled, 0, '作者乙', 'settled')
  assert.equal(payoutAState.statement.entries.find(entry => entry.id === payoutA.id)?.state, 'pending')
  assert.deepEqual(payoutAState.statement.days.map(row => row.day),
    ['2026-06-01', '2026-06-02', '2026-06-03'])
  expectCents(desk().reconciliation.totals.pendingPayouts, 3000, '运营台', 'pendingPayouts')
  expectCents(desk().reconciliation.totals.settledPayouts, 0, '运营台', 'settledPayouts')

  at(t6)
  desk({ action: 'approve', type: 'payout', id: payoutA.id, reason: '合成结算甲' })
  desk({ action: 'approve', type: 'payout', id: payoutB.id, reason: '合成结算乙' })
  assert.throws(() => desk({ action: 'approve', type: 'payout', id: payoutA.id, reason: '重复结算' }),
    /申请已处理/, '重复结算审核不能再次付款')

  const finalA = view(people.authorA)
  const finalB = view(people.authorB)
  expectBalance(finalA.balance, balanceA, '作者甲')
  expectBalance(finalB.balance, balanceB, '作者乙')
  expectStatement(finalA.statement, statementA, '作者甲')
  expectStatement(finalB.statement, statementB, '作者乙')
  expectOrder(deskOrder(a1.id), expectedA1, a1.id)
  expectOrder(deskOrder(a2.id), expectedA2, a2.id)
  expectOrder(deskOrder(b1.id), expectedB1, b1.id)
  expectOrder(orderOf(people.buyerA, a1.id), expectedA1, a1.id)
  expectOrder(orderOf(people.buyerB, a2.id), expectedA2, a2.id)
  expectOrder(orderOf(people.buyerC, b1.id), expectedB1, b1.id)

  const buyerA = view(people.buyerA).spending
  const buyerB = view(people.buyerB).spending
  const buyerC = view(people.buyerC).spending
  expectCents(buyerA.spent, priceA1, '买家甲', 'spent')
  expectCents(buyerA.refunded, a1Refund, '买家甲', 'refunded')
  expectCents(buyerA.discount, couponDiscount, '买家甲', 'discount')
  expectCents(buyerA.netSpent, priceA1 - a1Refund, '买家甲', 'netSpent')
  expectCents(buyerB.spent, priceA, '买家乙', 'spent')
  expectCents(buyerB.pendingRefund, 0, '买家乙', 'pendingRefund')
  expectCents(buyerC.spent, priceB, '买家丙', 'spent')
  assert.equal(orderOf(people.buyerA, a1.id).couponCode, COUPON)
  assert.equal(rows('SELECT state FROM ops.market_redemptions WHERE orderId=?', a1.id)[0]?.state,
    'used', '优惠码应在支付后核销')

  const report = desk().reconciliation
  assert.equal(report.ok, true)
  assert.equal(report.checked, 3)
  assert.deepEqual(report.anomalies, [])
  for (const [field, value] of Object.entries(totals)) {
    expectCents(report.totals[field], value, '运营台合计', field)
  }
  assert.deepEqual(desk().summary, {
    sales: 3, gross: totals.net, earnings: totals.creatorEarnings, platform: totals.platformShare,
  })
  assert.deepEqual(desk().payouts.map(row => [row.seller, row.amount, row.state]).sort((a, b) =>
    a[0].localeCompare(b[0])), [
    [people.authorA.id, 2000, 'done'],
    [people.authorB.id, 1000, 'done'],
  ])
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='order-paid' AND orderId=?",
    a1.id)[0].n, 1)
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='refund-approved' AND orderId=?",
    a2.id)[0].n, 0)
  assert.doesNotMatch(JSON.stringify(finalA.statement), /合成买家甲|跨日部分退款|退款驳回检查/)
})

test('合成错账会在对账中定位订单，并给出最小单位差额', t => {
  const { market, run } = fixture(t)
  const order = market.handle(people.buyerA, { action: 'order', sku: 'work-a', expected: priceA })
  market.handle(people.buyerA, { action: 'pay', id: order.id, confirmDemo: true })
  run('UPDATE ops.orders SET cut=price+1 WHERE id=?', order.id)
  const desk = market.admin(people.operator)
  assert.ok(desk.reconciliation.anomalies.some(row =>
    row.code === 'order_cut' && row.orderId === order.id), '对账应定位被篡改的订单')
  const actual = desk.orders.find(row => row.id === order.id)
  assert.throws(
    () => expectOrder(actual, expectedA2, order.id),
    new RegExp(`订单 ${order.id} 字段 cut 差额 401 分`),
  )
})

test('演示关闭时下单、支付、退款、提现和审核入口拒绝收付，运营台只返回空账目', t => {
  const { market, rows } = fixture(t, { demo: false })
  assert.throws(
    () => market.handle(people.buyerA, { action: 'order', sku: 'work-a', expected: priceA }),
    /此站未开通支付/,
  )
  assert.throws(
    () => market.handle(people.buyerA, { action: 'pay', id: 'missing', confirmDemo: true }),
    /此站未开通支付/,
  )
  assert.throws(
    () => market.handle(people.buyerA, { action: 'refund', id: 'missing', note: '演示关闭' }),
    /此站未开通支付/,
  )
  assert.throws(
    () => market.handle(people.authorA, { action: 'withdraw', amount: 100 }),
    /此站未开通支付/,
  )
  assert.throws(
    () => market.admin(people.operator, { action: 'approve', type: 'payout', id: 'missing', reason: '演示关闭' }),
    /此站未开通支付/,
  )
  const desk = market.admin(people.operator)
  assert.equal(desk.demo, false)
  assert.equal(desk.live, false)
  assert.equal(desk.paymentMode, 'demo')
  assert.equal(desk.settings.realPayments, false)
  assert.equal(desk.reconciliation.checked, 0)
  assert.deepEqual(desk.orders, [])
  assert.deepEqual(desk.payouts, [])
  assert.deepEqual(desk.ledger, [])
  assert.equal(rows('SELECT count(*) n FROM ops.orders')[0].n, 0)
  assert.equal(rows('SELECT count(*) n FROM ops.settlements')[0].n, 0)
  assert.equal(rows('SELECT count(*) n FROM ops.market_ledger')[0].n, 0)
})

test('账目不一致时，诊断文本带合成订单和最小单位差额', () => {
  assert.throws(
    () => expectCents(1041, 1040, '合成订单甲-A1', 'netCut'),
    /合成账目 合成订单甲-A1 字段 netCut 差额 1 分/,
  )
})

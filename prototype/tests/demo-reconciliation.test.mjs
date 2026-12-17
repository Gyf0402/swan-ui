import test from 'node:test'
import assert from 'node:assert/strict'
import { Socket } from 'node:net'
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
const priceB = 2496
const couponDiscount = 200
const COUPON = 'DEMO2026'
const priceA1 = priceA - couponDiscount
// Expected integers are written down independently, not recomputed with the
// implementation's rounding helpers, so a changed formula cannot pass silently.
const a1Cut = 1439 // floor(1799 * 80 / 100)
const a2Cut = 1599 // floor(1999 * 80 / 100)
const b1Cut = 1996 // floor(2496 * 80 / 100) = floor(1996.8), rounding would give 1997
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
  assert.ok(Number.isSafeInteger(actual) && actual === expected,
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

// This fixture has at most one event of each kind per order or payout.
// Match by reference first so a misplaced entry identifies both owners.
function expectEvent(ledger, kind, { orderId = '', refId = '', actor, owner, amount, cut = 0, at }) {
  const label = `${orderId ? '订单 ' + orderId : '结算 ' + refId} ${kind}`
  const matches = ledger.filter(row => row.kind === kind && row.orderId === orderId && row.refId === refId)
  assert.equal(matches.length, 1, `合成账目 ${label} 应恰有一笔流水`)
  const [row] = matches
  assert.equal(row.owner, owner.id, `合成账目 ${label} 归属 ${row.owner}，预期 ${owner.id}`)
  assert.equal(row.actor, actor.id, `合成账目 ${label} 操作人不一致`)
  assert.equal(row.created, at, `合成账目 ${label} 入账时间不一致`)
  expectCents(row.amount, amount, label, 'amount')
  expectCents(row.cut, cut, label, 'cut')
  return row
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
  assert.equal(statement.entries.length, expected.entries.length, `合成账目 创作者 ${owner} 明细笔数不一致`)
  expected.entries.forEach(([id, kind, at, amount, share, fee, state], i) => {
    const entry = statement.entries[i]
    const label = `创作者 ${owner} ${kind} ${id}`
    assert.equal(entry.id, id, `合成账目 ${label} 明细编号不一致`)
    assert.deepEqual([entry.kind, entry.at, entry.state], [kind, at, state], `合成账目 ${label} 明细不一致`)
    expectCents(entry.amount, amount, label, 'amount')
    expectCents(entry.share, share, label, 'share')
    expectCents(entry.fee, fee, label, 'fee')
    expectCents(entry.frozen, 0, label, 'frozen')
  })
}

function fixture(t, { demo = true } = {}) {
  const rejectNetwork = () => assert.fail('合成账目不允许对外调用')
  const request = t.mock.method(globalThis, 'fetch', rejectNetwork)
  const connect = t.mock.method(Socket.prototype, 'connect', rejectNetwork)
  t.after(() => {
    assert.equal(request.mock.callCount(), 0, '合成账目不应发起 fetch 请求')
    assert.equal(connect.mock.callCount(), 0, '合成账目不应发起网络连接')
  })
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
  requested: 0, requestedCut: 0, netPrice: priceA1 - a1Refund, netCut: a1Cut - a1RefundCut,
  platformFee: (priceA1 - a1Refund) - (a1Cut - a1RefundCut),
}
const expectedA2 = {
  listPrice: priceA, campaignDiscount: 0, couponDiscount: 0, discount: 0,
  price: priceA, cut: a2Cut, refunded: 0, refundCut: 0,
  requested: 0, requestedCut: 0, netPrice: priceA, netCut: a2Cut, platformFee: priceA - a2Cut,
}
const expectedB1 = {
  listPrice: priceB, campaignDiscount: 0, couponDiscount: 0, discount: 0,
  price: priceB, cut: b1Cut, refunded: 0, refundCut: 0,
  requested: 0, requestedCut: 0, netPrice: priceB, netCut: b1Cut, platformFee: priceB - b1Cut,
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
const statementA = (a1, a2, refund, payout) => ({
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
    [payout.id, 'payout', t5, 2000, 0, 0, 'done'],
    [`refund:${a1.id}:${refund.id}`, 'refund', t2, a1Refund, a1RefundCut, a1Refund - a1RefundCut, 'refunded'],
    [a2.id, 'sale', t1, priceA, a2Cut, priceA - a2Cut, 'paid'],
    [a1.id, 'sale', t0, priceA1, a1Cut, priceA1 - a1Cut, 'paid'],
  ],
})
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
const statementB = (b1, payout) => ({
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
    [payout.id, 'payout', t5, 1000, 0, 0, 'done'],
    [b1.id, 'sale', t3, priceB, b1Cut, priceB - b1Cut, 'paid'],
  ],
})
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
  expectCents(view(people.authorA).balance.withdrawable, a1Cut - a1RefundCut, '作者甲', 'withdrawable')
  expectCents(view(people.buyerA).spending.pendingRefund, a1Refund, '买家甲', 'pendingRefund')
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
  expectCents(view(people.buyerA).spending.pendingRefund, 0, '买家甲', 'pendingRefund')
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
  expectCents(view(people.buyerB).spending.pendingRefund, a2Refund, '买家乙', 'pendingRefund')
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
  expectCents(payoutBState.balance.available, balanceB.available, '作者乙', 'available')
  assert.equal(payoutBState.statement.entries.find(entry => entry.id === payoutB.id)?.state, 'pending')
  assert.deepEqual(payoutBState.statement.days.map(row => row.day), ['2026-06-03'])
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
  const finalDesk = desk()
  const { ledger } = finalDesk
  expectBalance(finalA.balance, balanceA, '作者甲')
  expectBalance(finalB.balance, balanceB, '作者乙')
  assert.deepEqual(finalA.sales.map(row => row.id), [a2.id, a1.id])
  assert.deepEqual(finalB.sales.map(row => row.id), [b1.id])
  for (const [id, sku, buyer, owner, account, expected, paid] of [
    [a1.id, 'work-a', people.buyerA, people.authorA, finalA, expectedA1, t0],
    [a2.id, 'work-a', people.buyerB, people.authorA, finalA, expectedA2, t1],
    [b1.id, 'work-b', people.buyerC, people.authorB, finalB, expectedB1, t3],
  ]) {
    const adminOrder = finalDesk.orders.find(row => row.id === id)
    const sale = account.sales.find(row => row.id === id)
    for (const order of [adminOrder, orderOf(buyer, id), sale]) {
      expectOrder(order, expected, id)
      assert.deepEqual([order.sku, order.paid, order.state], [sku, paid, 'paid'], `订单 ${id} 商品或支付状态不一致`)
    }
    assert.deepEqual([adminOrder.buyer, adminOrder.seller], [buyer.id, owner.id], `订单 ${id} 买卖双方不一致`)
    for (const kind of ['order-create', 'order-paid']) {
      expectEvent(ledger, kind, {
        orderId: id, actor: buyer, owner, amount: expected.price, cut: expected.cut, at: paid,
      })
    }
  }

  const refundA1 = { orderId: a1.id, owner: people.authorA, amount: a1Refund, cut: a1RefundCut }
  expectEvent(ledger, 'refund-request', { ...refundA1, actor: people.buyerA, at: t1 })
  const approved = expectEvent(ledger, 'refund-approved', { ...refundA1, actor: people.operator, at: t2 })
  expectEvent(ledger, 'refund-request', {
    orderId: a2.id, actor: people.buyerB, owner: people.authorA, amount: a2Refund, cut: a2RefundCut, at: t3,
  })
  expectEvent(ledger, 'refund-rejected', {
    orderId: a2.id, actor: people.operator, owner: people.authorA, amount: 0, cut: 0, at: t4,
  })
  for (const [refId, owner, amount] of [[payoutA.id, people.authorA, 2000], [payoutB.id, people.authorB, 1000]]) {
    expectEvent(ledger, 'payout-request', { refId, actor: owner, owner, amount, at: t5 })
    expectEvent(ledger, 'payout-approved', { refId, actor: people.operator, owner, amount, at: t6 })
  }
  expectStatement(finalA.statement, statementA(a1, a2, approved, payoutA), '作者甲')
  expectStatement(finalB.statement, statementB(b1, payoutB), '作者乙')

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

  const report = finalDesk.reconciliation
  assert.equal(report.ok, true)
  assert.equal(report.checked, 3)
  assert.deepEqual(report.anomalies, [])
  for (const [field, value] of Object.entries(totals)) {
    expectCents(report.totals[field], value, '运营台合计', field)
  }
  assert.deepEqual(finalDesk.summary, {
    sales: 3, gross: totals.net, earnings: totals.creatorEarnings, platform: totals.platformShare,
  })
  const payouts = finalDesk.payouts.map(row => [row.seller, row.id, row.amount, row.state, row.sent, row.decided])
  assert.deepEqual(payouts.sort((a, b) => a[0].localeCompare(b[0])), [
    [people.authorA.id, payoutA.id, 2000, 'done', t5, t6],
    [people.authorB.id, payoutB.id, 1000, 'done', t5, t6],
  ])
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='order-paid' AND orderId=?",
    a1.id)[0].n, 1)
  assert.equal(rows("SELECT count(*) n FROM ops.market_ledger WHERE kind='refund-approved' AND orderId=?",
    a2.id)[0].n, 0)
  assert.doesNotMatch(JSON.stringify(finalA.statement), /合成买家甲|跨日部分退款|退款驳回检查/)
})

test('支付流水金额未变、作者错记时，逐笔核对能指出合成订单和归属', t => {
  const { market, run } = fixture(t)
  const { id } = market.handle(people.buyerC, { action: 'order', sku: 'work-b', expected: priceB })
  market.handle(people.buyerC, { action: 'pay', id, confirmDemo: true })
  const payment = { orderId: id, actor: people.buyerC, owner: people.authorB, amount: priceB, cut: b1Cut, at: t0 }
  const before = market.admin(people.operator)
  const original = expectEvent(before.ledger, 'order-paid', payment)
  run("UPDATE ops.market_ledger SET owner=? WHERE kind='order-paid' AND orderId=?", people.authorA.id, id)
  const after = market.admin(people.operator)
  assert.deepEqual(after.reconciliation.totals, before.reconciliation.totals)
  const changed = after.ledger.find(row => row.id === original.id)
  assert.ok(changed, `订单 ${id} 的支付流水缺失`)
  assert.deepEqual([changed.amount, changed.cut], [priceB, b1Cut])
  // The test checks the event owner independently of the desk's anomaly codes.
  assert.throws(
    () => expectEvent(after.ledger, 'order-paid', payment),
    new RegExp(`订单 ${id} order-paid 归属 ${people.authorA.id}，预期 ${people.authorB.id}`),
  )
})

test('同一作者两笔分成差额互相抵消时，逐笔核对仍能指出各自的正负差额', t => {
  const { market, run } = fixture(t)
  const [first, second] = [people.buyerA, people.buyerB].map(buyer => {
    const { id } = market.handle(buyer, { action: 'order', sku: 'work-a', expected: priceA })
    market.handle(buyer, { action: 'pay', id, confirmDemo: true })
    return id
  })
  const before = market.admin(people.operator)
  run('UPDATE ops.orders SET cut=cut+1 WHERE id=?', first)
  run('UPDATE ops.orders SET cut=cut-1 WHERE id=?', second)
  const after = market.admin(people.operator)
  assert.deepEqual(after.reconciliation.totals, before.reconciliation.totals)
  expectCents(market.handle(people.authorA).balance.earned, 2 * a2Cut, '作者甲', 'earned')
  for (const [id, delta] of [[first, 1], [second, -1]]) {
    const order = after.orders.find(row => row.id === id)
    assert.throws(() => expectOrder(order, expectedA2, id), new RegExp(`订单 ${id} 字段 cut 差额 ${delta} 分`))
  }
})

test('运营台定位合成错账，逐笔核对给出最小单位差额', t => {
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
  assert.throws(
    () => market.admin(people.operator, { action: 'approve', type: 'refund', id: 'missing', reason: '演示关闭' }),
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

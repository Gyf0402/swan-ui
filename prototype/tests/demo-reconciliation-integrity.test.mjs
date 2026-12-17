import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { foundation } from '../src/community-store.mjs'
import { openMarket } from '../src/demo-commerce.mjs'
import { openOperations } from '../src/operations.mjs'

const now = Date.parse('2026-06-02T10:00:00+08:00')
const operator = { id: 'synthetic-operator', name: '合成运营' }
const sellerA = { id: 'synthetic-seller-a', name: '合成作者甲' }
const sellerB = { id: 'synthetic-seller-b', name: '合成作者乙' }
const buyerA = { id: 'synthetic-buyer-a', name: '合成买家甲' }
const buyerB = { id: 'synthetic-buyer-b', name: '合成买家乙' }

function fixture(t) {
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', () => assert.fail('演示对账不应发起外部请求'))
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT); CREATE TABLE sessions(account TEXT)')
  for (const actor of [operator, sellerA, sellerB, buyerA, buyerB]) {
    db.prepare('INSERT INTO accounts VALUES(?,?)').run(actor.id, actor.name)
  }
  const ops = openOperations({ db, file: ':memory:' })
  ops.bootstrap(operator.id)
  db.exec('CREATE TABLE ops.works(id TEXT PRIMARY KEY,owner TEXT,creator TEXT)')
  const studio = { detail: () => ({ title: '合成组件', price: 1999, published: 1 }) }
  const ctx = foundation({ db, ops, studio, demo: true, check: assert.ok })
  const { run, get } = ctx
  for (const [sku, seller] of [['work-a', sellerA], ['work-b', sellerB]]) {
    run('INSERT INTO ops.works VALUES(?,?,?)', sku, seller.id, sku)
    run("INSERT INTO ops.badges VALUES(?,'approved','','','',?,NULL)", seller.id, now)
  }
  const market = openMarket(ctx)
  const desk = data => market.admin(operator, data)
  function purchase(buyer = buyerA, sku = 'work-a') {
    const expected = sku === 'monthly' ? 2900 : 1999
    const { id } = market.handle(buyer, { action: 'order', sku, expected })
    market.handle(buyer, { action: 'pay', id, confirmDemo: true })
    return id
  }
  function receipt(key, orderId, cut = 1599) {
    run(`INSERT INTO ops.market_ledger(eventKey,kind,actor,owner,orderId,amount,cut,note,created)
      VALUES(?,'order-paid',?,?,?,1999,?,'合成备注',?)`, key, buyerA.id, sellerA.id, orderId, cut, now)
  }
  return { market, desk, run, get, purchase, receipt, closed: () => openMarket({ ...ctx, demo: false }) }
}

function expectIssues(report, expected) {
  const actual = report.anomalies.map(row => [row.orderId, row.code])
  assert.deepEqual(actual.sort(), expected.sort())
  assert.equal(report.ok, expected.length === 0)
  for (const issue of report.anomalies) {
    assert.equal(issue.severity, 'error')
    assert.deepEqual(Object.keys(issue).sort(), ['code', 'detail', 'orderId', 'severity'])
    assert.match(issue.detail, /支付流水/)
    assert.doesNotMatch(issue.detail, /synthetic-|合成|1999|1599/)
  }
}

test('同额支付错记买家或作者时，运营台逐单告警，重复查看不改账', t => {
  const { market, desk, purchase, run, get } = fixture(t)
  const first = purchase()
  const second = purchase(buyerB, 'work-b')
  const before = desk().reconciliation
  expectIssues(before, [])
  run("UPDATE ops.market_ledger SET actor=? WHERE orderId=? AND kind='order-paid'", buyerB.id, first)
  run("UPDATE ops.market_ledger SET owner=? WHERE orderId=? AND kind='order-paid'", sellerA.id, second)
  const changes = () => get('SELECT total_changes() n').n
  const writes = changes()
  const result = desk().reconciliation
  assert.equal(result.checked, 2)
  assert.deepEqual(result.totals, before.totals)
  expectIssues(result, [[first, 'payment_actor'], [second, 'payment_owner']])
  assert.deepEqual(desk().reconciliation, result)
  assert.equal(changes(), writes)
  assert.throws(() => market.admin(buyerA), /没有运营权限/)
  assert.equal(market.handle(buyerA).reconciliation, undefined)
})

test('同一作者的分成差额互抵、支付流水金额互抵时仍分别报告两张订单', t => {
  const { desk, purchase, run } = fixture(t)
  const first = purchase()
  const second = purchase(buyerB)
  const before = desk().reconciliation
  for (const [id, delta] of [[first, 1], [second, -1]]) {
    run('UPDATE ops.orders SET cut=cut+? WHERE id=?', delta, id)
  }
  const cuts = desk().reconciliation
  assert.deepEqual(cuts.totals, before.totals)
  expectIssues(cuts, [[first, 'payment_cut'], [second, 'payment_cut']])
  for (const [id, delta] of [[first, 1], [second, -1]]) {
    run('UPDATE ops.orders SET cut=cut-? WHERE id=?', delta, id)
    run("UPDATE ops.market_ledger SET amount=amount+? WHERE orderId=? AND kind='order-paid'", delta, id)
  }
  const amounts = desk().reconciliation
  assert.deepEqual(amounts.totals, before.totals)
  expectIssues(amounts, [[first, 'payment_amount'], [second, 'payment_amount']])
})

test('重复支付中的异常凭证、无对应订单及缺少订单编号的流水不被列表截断', t => {
  const { desk, purchase, receipt, run } = fixture(t)
  const id = purchase()
  receipt('duplicate', id)
  expectIssues(desk().reconciliation, [[id, 'duplicate_payment']])
  receipt('wrong-cut', id, 1598)
  receipt('orphan', 'missing-order')
  receipt('no-order', '')
  for (let i = 0; i < 121; i++) {
    run("INSERT INTO ops.market_ledger(eventKey,kind,created) VALUES(?,'settings-updated',?)", 'filler-' + i, now)
  }
  const result = desk()
  assert.equal(result.ledger.some(row => row.kind === 'order-paid'), false)
  assert.equal(result.reconciliation.checked, 1)
  expectIssues(result.reconciliation, [
    [id, 'duplicate_payment'], [id, 'payment_cut'],
    ['missing-order', 'orphan_payment'], ['', 'orphan_payment'],
  ])
})

test('未支付或已取消订单出现支付流水时告警，关闭演示仍不返回账目', t => {
  const { market, desk, receipt, closed } = fixture(t)
  const { id } = market.handle(buyerA, { action: 'order', sku: 'work-a', expected: 1999 })
  receipt('not-paid', id)
  expectIssues(desk().reconciliation, [[id, 'payment_state']])
  market.handle(buyerA, { action: 'cancel', id })
  expectIssues(desk().reconciliation, [[id, 'payment_state']])
  const hidden = closed().admin(operator)
  assert.equal(hidden.demo, false)
  assert.equal(hidden.live, false)
  assert.deepEqual(hidden.orders, [])
  assert.deepEqual(hidden.ledger, [])
  assert.equal(hidden.reconciliation.checked, 0)
  expectIssues(hidden.reconciliation, [])
})

test('退款各阶段以原实付和原分成为准，会员与无支付流水的历史单不误报', t => {
  const { market, desk, purchase, run } = fixture(t)
  run(`INSERT INTO ops.orders(id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,state,edition)
    VALUES('legacy',?,?,'old','历史组件','component',100,80,0,?,?,'paid',1)`, buyerB.id, sellerB.id, now, now)
  purchase(buyerB, 'monthly')
  const id = purchase()
  market.handle(buyerA, { action: 'pay', id, confirmDemo: true })
  assert.equal(desk().reconciliation.checked, 3)
  expectIssues(desk().reconciliation, [])
  for (const amount of [500, 1499]) {
    market.handle(buyerA, { action: 'refund', id, amount, note: '合成退款' })
    expectIssues(desk().reconciliation, [])
    desk({ action: 'approve', type: 'refund', id, reason: '合成审批' })
    expectIssues(desk().reconciliation, [])
  }
  assert.equal(desk().orders.find(row => row.id === id).state, 'refunded')
  run("UPDATE ops.market_ledger SET amount=0,cut=0 WHERE orderId=? AND kind='order-paid'", id)
  expectIssues(desk().reconciliation, [[id, 'payment_amount'], [id, 'payment_cut']])
})

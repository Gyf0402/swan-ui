import test from 'node:test'
import assert from 'node:assert/strict'
import { pilotMode, reconcilePilot, replayPilot } from '../src/entitlement-pilot.mjs'
import { accessSamples, auditSteps, mockEvents } from '../../tools/pilot/entitlements/samples.mjs'
import { checkSample, pilotReport } from '../../tools/pilot/entitlements/report.mjs'

const run = steps => replayPilot(mockEvents(steps))
const [open, pay, refund, approve, reserve, settle, rest, finish, plan, join] = auditSteps
const paid = [open, pay]
const { order, sku, buyer } = open
const snapshot = ({ orders, ledger, rows, balance }) => ({ orders, ledger, rows, balance })

test('试点只接受合成事件，真实收费、提现和外部请求均关闭', t => {
  const request = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected external request'))
  assert.deepEqual(pilotMode, {
    namespace: 'demo61', adapter: 'mock', realPayments: false, withdrawals: false, externalRequests: false
  })
  assert.ok(Object.isFrozen(pilotMode))
  const [event] = mockEvents([open])
  for (const change of [
    { namespace: 'production' }, { adapter: 'external' }, { realPayments: true }, { kind: 'withdraw' },
    { buyer: 'alice' }, { buyer: 'demo61:unknown' }, { order: 'formal-1' }, { id: 'unscoped' },
    { sku: 'demo61:unknown' }, { edition: 0 }, { edition: 2 }, { cut: 1 }
  ]) assert.throws(() => replayPilot([{ ...event, ...change }]), /demo61/)
  assert.throws(() => replayPilot(run(paid).orders), /invalid mock event/)
  assert.equal(pilotReport().rules, 'pending-maintainer-review')
  assert.equal(request.mock.callCount(), 0)
})

test('每个前缀的乱序、重复投递与重放均一致，换事件 ID 也不会重复发放或入账', () => {
  const events = mockEvents(auditSteps)
  for (let end = 1; end <= events.length; end++) {
    const batch = events.slice(0, end)
    const repeated = [...batch.toReversed(), ...batch]
    const expected = replayPilot(batch)
    const actual = replayPilot(repeated)
    assert.deepEqual(snapshot(actual), snapshot(expected))
    assert.deepEqual(actual.read(buyer, sku, 1, 'detail'), expected.read(buyer, sku, 1, 'detail'))
  }
  const retry = auditSteps.filter(step => step.order)
  assert.deepEqual(snapshot(run([...auditSteps, ...retry])), snapshot(run(auditSteps)))
  const again = run([plan, join, plan, join])
  assert.equal(again.orders.length, 1)
  assert.equal(again.orders[0].end, 30)
  assert.equal(again.ledger.length, 1)
})

test('重放遇到序号缺口、同号不同内容、跨订单复用退款或结算编号时整批拒绝', () => {
  const [a, b] = mockEvents(paid)
  assert.throws(() => replayPilot([b]), /sequence gap/)
  assert.throws(() => replayPilot([a, { ...b, id: a.id }]), /event id conflict/)
  assert.throws(() => replayPilot([a, b, { ...b, amount: 1 }]), /sequence conflict/)
  for (const step of [pay, refund, reserve, settle]) {
    const changed = step === pay ? { ...step, amount: 100 } : { ...step, order: plan.order }
    assert.throws(() => run([...auditSteps, changed]), /operation conflict/)
  }
  assert.throws(() => run([...paid, approve]), /missing refund/)
  assert.throws(() => run([...paid, settle]), /missing settlement/)
  assert.throws(() => run([...paid, refund, approve, { ...approve, kind: 'deny' }]), /missing refund/)
})

test('取消是终态，报价、版本、上架状态改变或已拥有该版本时不能付款', () => {
  const cancel = { kind: 'cancel', order }
  const cancelled = run([open, cancel, cancel])
  assert.equal(cancelled.orders[0].state, 'cancelled')
  assert.deepEqual(cancelled.ledger, [])
  assert.throws(() => run([open, cancel, pay]), /invalid payment/)
  assert.throws(() => run([...paid, cancel]), /cannot cancel/)
  for (const kind of ['delist', 'hide']) {
    assert.throws(() => run([{ kind, sku }, open]), /unavailable offer/)
    assert.throws(() => run([open, { kind, sku }, pay]), /unavailable offer/)
  }
  assert.throws(() => run([open, { kind: 'upgrade', sku, edition: 2 }, pay]), /unavailable offer/)
  assert.throws(() => run([...paid, { ...open, order: 'demo61:again' }]), /edition already owned/)
  const another = { ...open, order: 'demo61:again' }
  assert.throws(() => run([open, another, pay, { ...pay, order: another.order }]), /edition already owned/)
  for (const amount of [-1, 0, 1.5, '1990', 1991, 99901]) {
    assert.throws(() => run([open, { ...pay, amount }]), /invalid/)
    assert.throws(() => run([...paid, { ...refund, amount }]), /invalid/)
  }
})

test('逐单核对实付、累计冲回、冻结、待结算、已结算、平台留存与作者余额', () => {
  const report = pilotReport()
  assert.equal(report.uniqueEvents, 21)
  assert.equal(report.replayDeliveries, 42)
  assert.equal(report.postings, 15)
  assert.equal(report.creatorBalanceFen, 586)
  assert.deepEqual(report.orders.map(row => [
    row.state, row.gross, row.cut, row.refunded, row.reversed, row.net, row.fee,
    row.share, row.hold, row.pending, row.settled, row.balance
  ]), [
    ['refunded', 1990, 1592, 1990, 1592, 0, 0, 0, 0, 0, 600, -600],
    ['paid', 2900, 0, 0, 0, 2900, 2900, 0, 0, 0, 0, 0],
    ['refunding', 2333, 1866, 501, 400, 1832, 366, 1466, 80, 200, 0, 1186],
    ['cancelled', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  ])
  const audit = run(auditSteps)
  audit.ledger.push(audit.ledger[0])
  assert.throws(() => reconcilePilot(audit), /duplicate/)
  audit.ledger.pop()
  // Preserve the grand total but shift a fen to a different order.
  const payments = audit.ledger.filter(l => l.delta.gross)
  payments[0].delta.gross--
  payments[1].delta.gross++
  assert.throws(() => reconcilePilot(audit), /unbalanced demo61:first/)
})

test('分次退款以累计金额向下取整，末笔冲回全部余数，拒绝超额退款', () => {
  const steps = [...paid]
  for (const [i, amount] of [1, 1, 498].entries()) {
    const ref = 'demo61:small-' + i
    steps.push({ ...refund, ref, amount }, { ...approve, ref })
  }
  assert.deepEqual(run(steps).rows, run([...paid, refund, approve]).rows)
  assert.throws(() => run([...steps, { ...rest, amount: 1491 }]), /invalid refund/)
  const closed = run([...steps, rest, finish])
  assert.equal(closed.balance, 0)
  assert.equal(closed.rows[0].reversed, 1592)
  assert.equal(closed.orders[0].state, 'refunded')
})

test('退款冻结阻断超额结算，撤销预留释放余额，结算后退款产生的欠额抵减其他订单', () => {
  const full = { ...refund, amount: pay.amount }
  assert.throws(() => run([...paid, full, reserve]), /insufficient balance/)
  assert.throws(() => run([...paid, reserve, full, settle]), /insufficient balance/)
  const release = { ...settle, kind: 'release' }
  const deny = { ...approve, kind: 'deny' }
  assert.equal(run([...paid, reserve, full, release, deny]).balance, 1592)
  assert.throws(() => run([...paid, reserve, release, settle]), /missing settlement/)
  const debt = [...paid, reserve, settle, full, approve]
  assert.equal(run(debt).balance, -600)
  const next = 'demo61:repurchase'
  const repaid = [...debt, { ...open, order: next }, { ...pay, order: next }]
  assert.equal(run(repaid).balance, 992)
  const second = { ...reserve, order: next, ref: 'demo61:batch-2', amount: 993 }
  assert.throws(() => run([...repaid, second]), /insufficient balance/)
  assert.equal(run([...repaid, { ...second, amount: 992 }]).balance, 0)
})

test('续期按固定天数顺延，不能提前退款较早区间，退掉后续区间不会延长前段', () => {
  const renewal = 'demo61:renewal'
  const stacked = [plan, join, { ...plan, order: renewal }, { ...join, order: renewal }]
  assert.deepEqual(run(stacked).orders.map(o => [o.start, o.end]), [[0, 30], [30, 60]])
  const day30 = { kind: 'advance', day: 30 }
  assert.equal(run([...stacked, day30]).read(buyer, sku, 1, 'detail').unlocked, true)
  const request = { ...refund, order: renewal, amount: 2900 }
  assert.throws(() => run([...stacked, { ...request, order: plan.order }]), /latest plan first/)
  const closed = run([...stacked, request, { ...approve, order: renewal }, day30])
  assert.equal(closed.read(buyer, sku, 1, 'detail').unlocked, false)
  assert.equal(closed.rows[1].net, 0)
  assert.equal(closed.balance, 0)
})

test('同一批样本逐项检查详情、预览、下载、二创与 AI，锁定详情只含公开标识', () => {
  assert.equal(accessSamples.length, 36)
  for (const sample of accessSamples) checkSample(sample)
  const sandbox = run([open])
  sandbox.orders[0].state = 'paid'
  assert.deepEqual(sandbox.read(buyer, sku, 1, 'detail'), { status: 200, sku, edition: 1, unlocked: false })
  assert.deepEqual(sandbox.read(buyer, sku, 1, 'download'), { status: 404 })
  assert.deepEqual(sandbox.read(buyer, sku, 1, 'unknown'), { status: 404 })
  assert.deepEqual(sandbox.read(buyer, sku, '1', 'detail'), { status: 404 })
})

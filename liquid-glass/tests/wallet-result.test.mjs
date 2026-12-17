import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmPayment, receiptFor } from '../src/site/space/wallet-result.ts'

const settings = { paymentMode: 'demo', realPayments: false }
const order = { kind: 'component', id: 'chosen', sku: 'dial', title: 'Dial', price: 3501, state: 'paid', paid: 100 }
const wallet = (...orders) => ({ settings, orders })

test('收据只取本次实际支付的订单，不能借用钱包中另一笔已支付记录', () => {
  const other = { ...order, id: 'other' }
  assert.deepEqual(receiptFor(order, wallet(other, order)), { order, access: 'unlocked' })
  for (const state of ['pending', 'cancelled', 'refunding', 'refunded', undefined]) {
    assert.equal(receiptFor(order, wallet(other, { ...order, state })), undefined)
  }
  for (const patch of [{ id: '' }, { sku: 'other' }, { kind: 'plan' }, { price: 3900 }, { title: null }]) {
    assert.equal(receiptFor(order, wallet({ ...order, ...patch })), undefined)
  }
  for (const response of [null, {}, wallet(), wallet(other), wallet(order, order), { ...wallet(order), orders: {} },
    { ...wallet(order), settings: { paymentMode: 'demo', realPayments: true } }]) {
    assert.equal(receiptFor(order, response), undefined)
  }
  for (const price of [-1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = { ...order, price }
    assert.equal(receiptFor(invalid, wallet(invalid)), undefined)
  }
})

test('会员按回包中的实际时段显示，新购、将来续期和无法确认的权益分别处理', () => {
  const plan = { ...order, kind: 'plan', sku: 'monthly', startsAt: 100, endsAt: 200 }
  const membership = { active: true, currentUntil: 200, latestEnd: 200 }
  const status = (row, extra = {}) => receiptFor(plan, { ...wallet(row), membership: { ...membership, ...extra } })?.access
  assert.equal(status(plan), 'active')
  assert.equal(status({ ...plan, startsAt: 150 }), 'scheduled')
  assert.equal(status(plan, { active: false }), 'check')
  assert.equal(status(plan, { currentUntil: 150 }), 'check')
  assert.equal(status({ ...plan, endsAt: 0 }), 'check')
})

test('只请求一次，核对结果后清除倒计时，失败不自动重试', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const unexpected = () => assert.fail('unexpected timeout')
  const ok = await confirmPayment(order, new AbortController(), async () => { calls++; return wallet(order) }, unexpected)
  assert.equal(ok.access, 'unlocked')
  assert.equal(calls, 1)
  const send = async () => { calls++; throw Error('expired') }
  await assert.rejects(confirmPayment(order, new AbortController(), send, unexpected), /expired/)
  t.mock.timers.tick(20_000)
  assert.equal(calls, 2)
})

test('超时、切号或组件卸载后，即使请求忽略取消并迟到，也没有收据', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const timeout of [true, false]) {
    const job = new AbortController()
    const response = Promise.withResolvers()
    let warnings = 0, calls = 0
    const send = () => { calls++; return response.promise }
    const pending = confirmPayment(order, job, send, () => { warnings++ })
    t.mock.timers.tick(14_999)
    assert.equal(warnings, 0)
    if (!timeout) job.abort()
    t.mock.timers.tick(1)
    assert.ok(job.signal.aborted)
    assert.equal(warnings, timeout ? 1 : 0)
    response.resolve(wallet(order))
    assert.equal(await pending, undefined)
    assert.equal(await confirmPayment(order, job, send, () => { warnings++ }), undefined)
    assert.equal(calls, 1)
  }
})

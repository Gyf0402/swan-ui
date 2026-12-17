import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canShine, canSubmit, confirmPayment, createPaymentSession, receiptFor, watchPaymentFocus } from '../src/site/space/wallet-result.ts'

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
  assert.equal(status(plan, { active: 'false' }), 'check')
  assert.equal(status(plan, { latestEnd: '200' }), 'check')
  assert.equal(status(plan, { currentUntil: '200' }), 'check')
  assert.equal(status(plan, { currentUntil: 150 }), 'check')
  assert.equal(status({ ...plan, endsAt: 0 }), 'check')
})

test('钱包更新后拒绝支付弹窗中的旧订单，刚创建的订单无需等待钱包再次刷新', () => {
  const pending = { ...order, state: 'pending' }
  assert.equal(canSubmit(pending), true)
  assert.equal(canSubmit(pending, [pending, { ...order, id: 'other' }]), true)
  assert.equal(canSubmit(pending, [{ ...order, id: 'other' }]), true)
  for (const patch of [{ state: 'paid' }, { state: 'cancelled' }, { state: 'refunded' },
    { price: 3500 }, { sku: 'other' }, { kind: 'plan' }]) {
    assert.equal(canSubmit(pending, [{ ...pending, ...patch }]), false)
  }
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
    // The dialog must be usable again even if the transport never settles.
    assert.equal(await pending, undefined)
    response.resolve(wallet(order))
    assert.equal(await confirmPayment(order, job, send, () => { warnings++ }), undefined)
    assert.equal(calls, 1)
  }
})

test('同一笔订单只发一次支付，旧待付行不能再次提交，收据重新挂载不重播', async () => {
  const session = createPaymentSession()
  const pending = { ...order, state: 'pending', paid: undefined }
  let calls = 0
  const response = Promise.withResolvers()
  const submit = () => session.pay(pending, new AbortController(), () => {
    calls++
    return response.promise
  }, () => assert.fail('unexpected timeout'))
  const first = submit()
  assert.equal(session.orderFor(pending), pending)
  assert.equal(await submit(), undefined)
  response.resolve(wallet(order))
  const receipt = await first
  assert.equal(receipt.takeShine(checkoutPage()), true)
  assert.equal(receipt.takeShine(checkoutPage()), false)
  assert.equal(session.orderFor({ ...pending }), order)
  assert.equal(await submit(), undefined)
  assert.equal(calls, 1)
  // Newer server state wins, including a refund after the verified payment.
  const refunded = { ...order, state: 'refunded' }
  assert.equal(session.orderFor(refunded), refunded)
  const another = { ...pending, id: 'other' }
  assert.equal(session.orderFor(another), another)
  assert.equal(createPaymentSession().orderFor(pending), pending)
})

test('关闭后不等迟到响应，旧操作不会解锁组件或覆盖下次支付', async () => {
  const session = createPaymentSession()
  const pending = { ...order, state: 'pending' }
  const job = new AbortController()
  const late = Promise.withResolvers()
  const unexpected = () => assert.fail('unexpected timeout')
  const first = session.pay(pending, job, () => late.promise, unexpected)
  job.abort()
  assert.equal(await first, undefined)
  assert.equal(session.orderFor(pending), pending)
  const next = { ...order, id: 'second' }
  const receipt = await session.pay(next, new AbortController(), async () => wallet(next), unexpected)
  late.resolve(wallet(order))
  await late.promise
  assert.equal(session.orderFor(pending), pending)
  assert.equal(receipt.order, next)
})

function checkoutPage() {
  const page = new EventTarget()
  const view = new EventTarget()
  Object.assign(view, {
    navigator: { hardwareConcurrency: 8, deviceMemory: 8 },
    matchMedia: query => ({ matches: query === '(prefers-reduced-motion: no-preference)' }),
  })
  Object.assign(page, {
    defaultView: view,
    hidden: false,
    hasFocus: () => true,
    documentElement: { hasAttribute: () => false },
    startViewTransition: () => assert.fail('payment must not start a page transition'),
    querySelector: () => null,
  })
  return page
}

function statement(rows, spent, refunded = 0, memberUntil = 0) {
  return { ...wallet(...rows), spending: { spent, refunded, netSpent: spent - refunded },
    memberUntil, membership: { active: memberUntil > 0, currentUntil: memberUntil, latestEnd: memberUntil } }
}

test('迟到的待付快照不能拆开订单、总额和权益，也不能覆盖退款后的账单', async () => {
  const session = createPaymentSession()
  const pending = { ...order, state: 'pending', paid: undefined }
  const stale = statement([pending], 0)
  const paid = statement([order], order.price, 0, 1000)
  const refunded = statement([{ ...order, state: 'refunded' }], order.price, order.price)
  assert.equal(session.marketFor(stale), stale)
  await session.pay(pending, new AbortController(), async () => paid, () => assert.fail('timeout'))
  session.observe(stale)
  assert.deepEqual(session.marketFor(stale), paid)
  assert.deepEqual(session.marketFor(statement([], 0)), paid)
  assert.equal(session.marketFor(undefined), undefined)
  const review = statement([{ ...order, state: 'refunding' }], order.price, 0, 1000)
  session.observe(review)
  assert.equal(session.marketFor(paid), paid) // A refund can also be declined.
  const partial = statement([{ ...order, refunded: 505 }], order.price, 505, 800)
  session.observe(partial)
  assert.deepEqual(session.marketFor(paid), partial)
  assert.equal(session.marketFor(refunded), refunded)
  session.observe(refunded)
  session.observe(stale)
  assert.deepEqual(session.marketFor(stale), refunded)
  assert.deepEqual(session.marketFor(partial), refunded)
  assert.equal(createPaymentSession().marketFor(stale), stale)
})

test('续费后旧回包仅含第一笔，仍保留第二笔及整个账期，销售和可用余额取自本次查询', async () => {
  const session = createPaymentSession()
  const first = { ...order, kind: 'plan', sku: 'monthly', startsAt: 100, endsAt: 200 }
  const next = { ...first, id: 'renewal', startsAt: 200, endsAt: 300 }
  const before = statement([first], first.price, 0, 200)
  const after = statement([next, first], first.price + next.price, 0, 300)
  const pay = (row, response) => session.pay(row, new AbortController(), async () => response, () => assert.fail('timeout'))
  await pay(first, before)
  await pay(next, after)
  session.observe(before)
  const fresh = { balance: { available: 730 }, sales: [{ title: 'New' }] }
  assert.deepEqual(session.marketFor({ ...before, ...fresh }), { ...after, ...fresh })
  const full = statement(Array.from({ length: 200 }, (_, i) => ({ ...order, id: String(i) })), 210 * order.price)
  session.observe(full)
  assert.equal(session.marketFor(full), full)
  assert.deepEqual(session.marketFor(before), full)
})

test('只含目标订单的收据不会替代完整的工作台账单', async () => {
  const session = createPaymentSession()
  const complete = { ...statement([order], order.price), balance: { available: 42 } }
  await session.pay(order, new AbortController(), async () => wallet(order), () => assert.fail('timeout'))
  assert.equal(session.marketFor(complete), complete)
})

test('失焦、隐藏和离开页面都使付款等待失效，事件重复到达也只提示一次', async () => {
  for (const reason of ['blur', 'pagehide', 'visibilitychange', 'already-hidden']) {
    const page = checkoutPage()
    page.hidden = reason === 'already-hidden'
    const job = new AbortController()
    const session = createPaymentSession()
    const late = Promise.withResolvers()
    let calls = 0, warnings = 0
    const unwatch = watchPaymentFocus(page, job, () => warnings++)
    const pending = session.pay(order, job, () => { calls++; return late.promise }, () => assert.fail('timeout'))
    if (reason === 'visibilitychange') {
      page.hidden = true
      page.dispatchEvent(new Event(reason))
    } else if (reason !== 'already-hidden') {
      page.defaultView.dispatchEvent(new Event(reason))
    }
    assert.equal(job.signal.aborted, true)
    page.defaultView.dispatchEvent(new Event('blur'))
    assert.equal(warnings, 1)
    assert.equal(calls, reason === 'already-hidden' ? 0 : 1)
    assert.equal(await pending, undefined)
    unwatch()
    late.resolve(wallet(order))
  }
  const page = checkoutPage()
  const job = new AbortController()
  const unwatch = watchPaymentFocus(page, job, () => assert.fail('stale listener'))
  unwatch()
  page.defaultView.dispatchEvent(new Event('blur'))
  assert.equal(job.signal.aborted, false)
})

test('弱设备、减少动态、转场蓄势或转场中直接展示收据，跳过的动效不补播', async () => {
  assert.equal(canShine(checkoutPage()), true)
  for (const change of [
    page => { page.hidden = true },
    page => { page.hasFocus = () => false },
    page => { page.defaultView.matchMedia = () => ({ matches: false }) },
    page => { delete page.startViewTransition },
    page => { page.activeViewTransition = {} },
    page => { page.documentElement.hasAttribute = key => key === 'data-sweep' },
    page => { page.querySelector = selector => selector.includes('[data-sweep-band]') ? {} : null },
    page => { page.querySelector = selector => selector.includes('[data-glass-gather]') ? {} : null },
    page => { page.defaultView.navigator.hardwareConcurrency = 2 },
    page => { page.defaultView.navigator.deviceMemory = 2 },
    page => { page.defaultView.navigator.connection = { saveData: true } },
  ]) {
    const page = checkoutPage()
    change(page)
    assert.equal(canShine(page), false)
  }
  const session = createPaymentSession()
  const receipt = await session.pay(order, new AbortController(), async () => wallet(order), () => assert.fail('timeout'))
  const page = checkoutPage()
  page.hidden = true
  assert.equal(receipt.takeShine(page), false)
  page.hidden = false
  assert.equal(receipt.takeShine(page), false)
})

test('动效环境检查抛错仍有静态收据，不重复展示也不重发支付', async () => {
  const session = createPaymentSession()
  const page = checkoutPage()
  page.defaultView.matchMedia = () => { throw Error('unavailable') }
  const receipt = await session.pay(order, new AbortController(), async () => wallet(order), () => assert.fail('timeout'))
  assert.equal(receipt.takeShine(page), false)
  assert.equal(receipt.takeShine(checkoutPage()), false)
  assert.equal(receipt.order, order)
  const unexpected = () => assert.fail('duplicate request')
  assert.equal(await session.pay(order, new AbortController(), unexpected, unexpected), undefined)
})

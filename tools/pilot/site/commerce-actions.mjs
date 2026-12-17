// Disposable --check-site only. The author is newly certified by socialActions.
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { isDeepStrictEqual as same } from 'node:util'
import { baseSettings } from '../../../prototype/src/demo-commerce.mjs'

const market = '/api/market', business = '/api/admin/business'
const byId = (rows, id) => rows.find(row => row.id === id)
const demo = page => page?.demo === true && page.live === false && page.paymentMode === 'demo' &&
  page.settings?.paymentMode === 'demo' && page.settings.realPayments === false

export async function commerceActions({ author, other, owner, guest, check, register }) {
  check(!guest.id && (await guest('/api/policy')).demo === true, 'COMMERCE_POLICY')
  const before = await owner(business)
  check(demo(before), 'COMMERCE_DEMO')
  const { settings } = before
  // The fixture starts at the defaults. Never normalize a custom plan or campaign on write.
  check(same(settings, { ...baseSettings, paymentMode: 'demo', realPayments: false }), 'COMMERCE_DEFAULTS')
  const participants = [owner.id, author.id, other.id]
  check(participants.every(Boolean) && new Set(participants).size === 3, 'COMMERCE_ACTORS')
  const seller = await author(market)
  check(same(seller.settings, settings) && seller.certified === true && seller.sales.length === 0 &&
    seller.payouts.length === 0 && seller.balance.available === 0, 'COMMERCE_SELLER')
  const { profile, badge } = await author('/api/network')
  check(/^[a-f0-9]{20}$/.test(profile?.handle) && badge?.status === 'approved' &&
    Number.isSafeInteger(badge.updated), 'COMMERCE_BADGE')
  const buyer = await register('联调买方')
  check(buyer.id && !participants.includes(buyer.id), 'COMMERCE_BUYER')
  const wallet = await buyer(market)
  check(same(wallet.settings, settings) && wallet.memberUntil === 0 && wallet.orders.length === 0 &&
    wallet.balance.available === 0 && wallet.payouts.length === 0, 'COMMERCE_WALLET')

  const existing = new Set([...before.orders, ...before.payouts, ...before.coupons].map(row => row.id))
  function fresh(id) {
    check(typeof id === 'string' && /^[a-f0-9]{20}$/.test(id) && !existing.has(id), 'COMMERCE_NEW_ID')
    existing.add(id)
  }
  async function admin(data) {
    const page = await owner(business, data)
    check(demo(page) && same(page.settings, settings), 'COMMERCE_SETTINGS')
    return page
  }
  const { monthly, yearly, share, min, max, campaign } = settings
  await admin({ action: 'settings', monthly, yearly, share, min, max })
  await admin({ action: 'campaign', ...campaign })

  // Verify the new order against the independent staff view before using its ID.
  async function order(data, sku, sellerId = '') {
    const row = await buyer(market, data)
    fresh(row.id)
    const pending = byId((await admin()).orders, row.id)
    check(row.demo === true && row.price === data.expected && row.sku === sku &&
      pending?.state === 'pending' && pending.buyer === buyer.id && pending.seller === sellerId &&
      pending.sku === sku && pending.price === row.price, 'COMMERCE_ORDER')
    return row
  }
  async function pay({ id }) {
    const payment = { action: 'pay', id, confirmDemo: true }
    await buyer(market, { ...payment, confirmDemo: false }, 400)
    const paid = await buyer(market, payment)
    check(byId(paid.orders, id)?.state === 'paid', 'COMMERCE_PAID')
    return paid
  }
  async function refund({ id, price }, sellerId = '') {
    const requested = await buyer(market, { action: 'refund', id, note: '演示结束' })
    const pending = byId((await admin()).orders, id)
    check(byId(requested.orders, id)?.state === 'refunding' && pending?.state === 'refunding' &&
      pending.buyer === buyer.id && pending.seller === sellerId && pending.requested === price, 'COMMERCE_REFUND')
    const done = await admin({ action: 'approve', type: 'refund', id, reason: '退回演示订单' })
    const returned = byId(done.orders, id)
    check(returned?.state === 'refunded' && returned.refunded === price &&
      returned.netPrice === 0, 'COMMERCE_REFUNDED')
  }

  const code = 'SITE' + randomBytes(8).toString('hex').toUpperCase()
  check(!before.coupons.some(row => row.code === code), 'COMMERCE_COUPON_CODE')
  const issued = await admin({ action: 'couponSave', code, kind: 'fixed', value: 50,
    scope: 'monthly', maxUses: 1, perBuyer: 1, active: true })
  const coupon = issued.coupons.find(row => row.code === code)
  fresh(coupon?.id)
  try {
    check(coupon.active && coupon.remaining === 1, 'COMMERCE_COUPON')
    const sku = 'monthly'
    const { offer } = await buyer(market, { action: 'quote', sku })
    check(offer?.price === monthly && offer.couponDiscount === 0, 'COMMERCE_QUOTE')
    const first = await order({ action: 'order', sku, expected: offer.price }, sku)
    await author(market, { action: 'cancel', id: first.id }, 404)
    const { offer: plan } = await buyer(market, { action: 'planQuote', sku, couponCode: code })
    check(plan?.change === 'new' && plan.price === monthly - 50 && plan.couponId === coupon.id, 'COMMERCE_PLAN')
    const discounted = { couponCode: code, expected: plan.price }
    const next = await order({ action: 'reprice', id: first.id, ...discounted }, sku)
    const cancelled = await buyer(market, { action: 'cancel', id: next.id })
    check([first, next].every(row => byId(cancelled.orders, row.id)?.state === 'cancelled'), 'COMMERCE_CANCEL')
    const renewed = await order({ action: 'planOrder', sku, ...discounted }, sku)
    check((await pay(renewed)).membership.active === true, 'COMMERCE_MEMBER')
    await refund(renewed)
    check((await buyer(market)).memberUntil === 0, 'COMMERCE_PLAN_RESTORED')
  } finally {
    const disabled = await admin({ action: 'couponToggle', id: coupon.id, active: false })
    check(byId(disabled.coupons, coupon.id)?.active === false, 'COMMERCE_DISABLED')
  }

  const require = createRequire(new URL('../../../prototype/package.json', import.meta.url))
  const cover = require('@napi-rs/canvas').createCanvas(160, 100).toDataURL('image/png')
  const work = { title: '联调演示卡片', credit: '联调新作者', description: '仅供临时演练',
    category: 'cards', kind: 'component', origin: 'original', format: 'code', price: 1990,
    code: 'export const fixture = true', license: 'reference', rights: true }
  const studio = '/api/studio'
  const { id: sku, version } = await author(studio, { action: 'submit', work, cover })
  check(/^sw-[a-f0-9]{20}$/.test(sku) && version === 1, 'COMMERCE_WORK')
  await owner('/api/admin/review', { action: 'approve', id: sku, version })
  try {
    const path = '/api/community?item=' + sku
    check(!Object.hasOwn(await buyer(path), 'code'), 'COMMERCE_LOCKED')
    const sale = await order({ action: 'order', sku, expected: work.price }, sku, author.id)
    await pay(sale)
    check((await buyer(path)).code === work.code && !Object.hasOwn(await guest(path), 'code'), 'COMMERCE_ACCESS')
    const earnings = await author(market)
    const amount = Math.floor(work.price * share / 100)
    check(earnings.sales.length === 1 && earnings.sales[0].id === sale.id && sale.cut === amount &&
      earnings.balance.available === amount && earnings.payouts.length === 0, 'COMMERCE_EARNED')
    const request = { action: 'withdraw', amount, requestId: 'site-' + sale.id }
    const pending = await author(market, request)
    check(pending.payouts.length === 1 && pending.balance.available === 0, 'COMMERCE_WITHDRAW')
    const { id } = pending.payouts[0]
    fresh(id)
    const repeated = await author(market, request)
    const payout = byId((await admin()).payouts, id)
    check(same(repeated.payouts, pending.payouts) && payout?.state === 'pending' &&
      payout.seller === author.id && payout.amount === amount, 'COMMERCE_PAYOUT')
    const rejected = await admin({ action: 'deny', type: 'payout', id, reason: '仅演示，不结算' })
    check(byId(rejected.payouts, id)?.state === 'rejected' &&
      (await author(market)).balance.available === amount, 'COMMERCE_DENY')
    await refund(sale, author.id)
    check(!Object.hasOwn(await buyer(path), 'code') && same((await author(market)).balance, seller.balance) &&
      (await buyer(market)).spending.netSpent === 0, 'COMMERCE_REVERSED')
  } finally {
    const hidden = await author(studio, { action: 'unpublish', id: sku, version: version + 1 })
    await author(studio, { action: 'delete', id: sku, version: hidden.version })
  }
  const after = await admin()
  check(['orders', 'payouts', 'coupons'].every(key =>
    before[key].every(row => same(row, byId(after[key], row.id)))), 'COMMERCE_EXISTING')
  await owner('/api/admin/badges', { action: 'revoke', handle: profile.handle,
    updated: badge.updated, reason: '联调演示结束' })
  check((await author(market)).certified === false, 'COMMERCE_REVOKED')
}

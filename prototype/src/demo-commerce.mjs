import { key, day } from './community-store.mjs'

// All money is stored in integer fen. This module deliberately has no payment
// provider integration: every checkout, refund and payout is a local demo
// ledger operation in the disposable walkthrough database.
export const baseSettings = Object.freeze({
  monthly: 2900,
  yearly: 24900,
  share: 80,
  min: 100,
  max: 99900,
  plans: {
    monthly: { days: 30, enabled: true, title: 'Swan Pro · 30 天' },
    yearly: { days: 365, enabled: true, title: 'Swan Pro · 365 天' }
  },
  campaign: {
    enabled: false,
    kind: 'percent',
    value: 0,
    scope: 'all',
    min: 0,
    starts: null,
    ends: null,
    label: ''
  }
})

const live = "state IN ('paid','refunding')"
const planSkus = ['monthly', 'yearly']
const scopes = ['all', 'plan', 'component', 'monthly', 'yearly']
const units = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const nullableTime = value => value === null || value === undefined || (Number.isSafeInteger(value) && value >= 0)
const optionalText = value => value === undefined || value === null || (typeof value === 'string' && value.length <= 320)
const codeShape = /^[A-Z0-9][A-Z0-9_-]{2,23}$/
const tokenShape = /^[A-Za-z0-9_-]{8,80}$/

function normalizeCode(value, required, check) {
  if (value === undefined || value === null || value === '') {
    if (!required) return ''
    check(false, '请输入优惠码。', 400)
  }
  check(typeof value === 'string', '请核对优惠码格式。', 400)
  const code = value.trim().toUpperCase()
  check(codeShape.test(code), '优惠码需为 3–24 位大写字母、数字、短横线或下划线。', 400)
  return code
}

function scopeMatches(scope, kind, sku) {
  if (scope === 'all') return true
  if (scope === 'plan') return kind === 'plan'
  if (scope === 'component') return kind === 'component'
  return kind === 'plan' && sku === scope
}

function timeState(starts, ends, now) {
  return (starts == null || starts <= now) && (ends == null || ends >= now)
}

function discountValue(kind, value, subtotal) {
  if (subtotal <= 1 || !Number.isSafeInteger(subtotal)) return 0
  const raw = kind === 'percent' ? Math.floor(subtotal * value / 100) : value
  return Math.max(0, Math.min(raw, subtotal - 1))
}

function parseMeta(value) {
  try {
    const parsed = JSON.parse(value || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function mergeSettings(raw = {}) {
  const plans = raw.plans && typeof raw.plans === 'object' ? raw.plans : {}
  const campaign = raw.campaign && typeof raw.campaign === 'object' ? raw.campaign : {}
  return {
    monthly: raw.monthly ?? baseSettings.monthly,
    yearly: raw.yearly ?? baseSettings.yearly,
    share: raw.share ?? baseSettings.share,
    min: raw.min ?? baseSettings.min,
    max: raw.max ?? baseSettings.max,
    plans: {
      monthly: { ...baseSettings.plans.monthly, ...(plans.monthly || {}) },
      yearly: { ...baseSettings.plans.yearly, ...(plans.yearly || {}) }
    },
    campaign: {
      ...baseSettings.campaign,
      ...campaign,
      starts: campaign.starts ?? null,
      ends: campaign.ends ?? null
    }
  }
}

function intervalMerge(intervals) {
  const sorted = intervals
    .filter(item => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const merged = []
  for (const item of sorted) {
    const last = merged.at(-1)
    if (!last || item.start > last.end) merged.push({ start: item.start, end: item.end })
    else last.end = Math.max(last.end, item.end)
  }
  return merged
}

export function openMarket(ctx) {
  const { demo, check, run, rows, get, tx, config, put, role, certified, ownerOf, studio, active, text, audit, notify, change } = ctx

  ctx.db.exec(`
    CREATE TABLE IF NOT EXISTS ops.market_orders_extra (
      orderId TEXT PRIMARY KEY,
      listPrice INTEGER NOT NULL,
      campaignDiscount INTEGER NOT NULL DEFAULT 0,
      couponDiscount INTEGER NOT NULL DEFAULT 0,
      couponCode TEXT NOT NULL DEFAULT '',
      refunded INTEGER NOT NULL DEFAULT 0,
      refundCut INTEGER NOT NULL DEFAULT 0,
      requested INTEGER NOT NULL DEFAULT 0,
      requestedCut INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      meta TEXT NOT NULL DEFAULT '{}',
      updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.market_coupons (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK(kind IN ('percent','fixed')),
      value INTEGER NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('all','plan','component','monthly','yearly')),
      min INTEGER NOT NULL,
      maxUses INTEGER NOT NULL,
      perBuyer INTEGER NOT NULL,
      starts INTEGER,
      ends INTEGER,
      active INTEGER NOT NULL,
      note TEXT NOT NULL,
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ops.market_redemptions (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL,
      orderId TEXT NOT NULL UNIQUE,
      buyer TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('reserved','used','released')),
      discount INTEGER NOT NULL,
      usedAt INTEGER,
      created INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.market_redemption_code ON market_redemptions(code,state);
    CREATE INDEX IF NOT EXISTS ops.market_redemption_buyer ON market_redemptions(code,buyer,state);
    CREATE TABLE IF NOT EXISTS ops.market_ledger (
      id INTEGER PRIMARY KEY,
      eventKey TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '',
      owner TEXT NOT NULL DEFAULT '',
      orderId TEXT NOT NULL DEFAULT '',
      refId TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL DEFAULT 0,
      cut INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ops.market_ledger_order ON market_ledger(orderId,created);
    CREATE TABLE IF NOT EXISTS ops.market_idempotency (
      scope TEXT NOT NULL,
      owner TEXT NOT NULL,
      token TEXT NOT NULL,
      result TEXT NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY(scope,owner,token)
    ) STRICT;
  `)

  const configured = () => mergeSettings(config('market', baseSettings))
  const publicSettings = () => {
    const cfg = configured()
    return { ...cfg, paymentMode: 'demo', realPayments: false }
  }
  const available = () => check(demo, '此站未开通支付，仅独立演示站可体验。', 403)

  function ledger(kind, eventKey, { actor = '', owner = '', orderId = '', refId = '', amount = 0, cut = 0, note = '', now = Date.now() } = {}) {
    run(`INSERT OR IGNORE INTO ops.market_ledger
      (eventKey,kind,actor,owner,orderId,refId,amount,cut,note,created)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, eventKey, kind, actor, owner, orderId, refId, amount, cut, note.slice(0, 320), now)
  }

  function expire(now) {
    const stale = rows("SELECT id FROM ops.orders WHERE state='pending' AND created<=?", now - 15 * 60000)
    for (const row of stale) {
      run("UPDATE ops.orders SET state='cancelled' WHERE id=? AND state='pending'", row.id)
      run("UPDATE ops.market_redemptions SET state='released' WHERE orderId=? AND state='reserved'", row.id)
      ledger('order-expired', `order-expired:${row.id}`, { orderId: row.id, now })
    }
  }

  function extraOf(order) {
    const stored = get('SELECT * FROM ops.market_orders_extra WHERE orderId=?', order.id)
    if (stored) return { ...stored, meta: parseMeta(stored.meta), stored: true }
    const fullRefund = order.state === 'refunded'
    const refunding = order.state === 'refunding'
    return {
      orderId: order.id,
      listPrice: order.price,
      campaignDiscount: 0,
      couponDiscount: 0,
      couponCode: '',
      refunded: fullRefund ? order.price : 0,
      refundCut: fullRefund ? order.cut : 0,
      requested: refunding ? order.price : 0,
      requestedCut: refunding ? order.cut : 0,
      reason: order.refused || '',
      meta: {},
      updated: order.paid || order.created,
      stored: false
    }
  }

  function ensureExtra(order, now) {
    const current = extraOf(order)
    if (current.stored) return current
    run(`INSERT OR IGNORE INTO ops.market_orders_extra
      (orderId,listPrice,campaignDiscount,couponDiscount,couponCode,refunded,refundCut,requested,requestedCut,reason,meta,updated)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      order.id, current.listPrice, 0, 0, '', current.refunded, current.refundCut, current.requested,
      current.requestedCut, current.reason, '{}', now || current.updated || Date.now())
    return { ...current, stored: true }
  }

  function enrichOrder(order) {
    const ex = extraOf(order)
    const requested = order.state === 'refunding' ? ex.requested : 0
    const requestedCut = order.state === 'refunding' ? ex.requestedCut : 0
    const netPrice = Math.max(0, order.price - ex.refunded)
    const netCut = Math.max(0, order.cut - ex.refundCut)
    const meta = ex.meta || {}
    return {
      ...order,
      listPrice: ex.listPrice,
      campaignDiscount: ex.campaignDiscount,
      couponDiscount: ex.couponDiscount,
      discount: ex.campaignDiscount + ex.couponDiscount,
      couponCode: ex.couponCode,
      refunded: ex.refunded,
      refundCut: ex.refundCut,
      requested,
      requestedCut,
      netPrice,
      netCut,
      platformFee: netPrice - netCut,
      startsAt: Number.isSafeInteger(meta.startAt) ? meta.startAt : (order.paid || order.created),
      endsAt: Number.isSafeInteger(meta.endsAt) ? meta.endsAt : (order.ends || 0),
      currentUntil: Number.isSafeInteger(meta.currentUntil) ? meta.currentUntil : 0,
      change: typeof meta.change === 'string' ? meta.change : '',
      grant: meta.grant === true
    }
  }

  function planIntervals(id, now) {
    const list = rows(`SELECT o.*,e.meta FROM ops.orders o
      LEFT JOIN ops.market_orders_extra e ON e.orderId=o.id
      WHERE o.buyer=? AND o.kind='plan' AND o.paid IS NOT NULL AND o.state='paid'
      ORDER BY o.paid,o.id`, id)
    const intervals = []
    for (const order of list) {
      const meta = parseMeta(order.meta)
      const start = meta.grant === true && Number.isSafeInteger(meta.startAt)
        ? meta.startAt
        : (Number.isSafeInteger(order.paid) ? order.paid : order.created)
      const end = Number.isSafeInteger(order.ends) ? order.ends : 0
      if (end > start) intervals.push({ start, end, sku: order.sku, orderId: order.id, grant: meta.grant === true })
    }
    const merged = intervalMerge(intervals)
    const activeRow = [...intervals].filter(item => item.start <= now && item.end > now).sort((a, b) => b.end - a.end)[0]
    const activeMerged = merged.find(item => item.start <= now && item.end > now)
    const future = intervals.filter(item => item.start > now).sort((a, b) => a.start - b.start)
    return {
      active: Boolean(activeRow),
      currentEnd: activeMerged?.end || activeRow?.end || 0,
      currentPlan: activeRow?.sku || '',
      futureStart: future[0]?.start || 0,
      latestEnd: intervals.reduce((max, item) => Math.max(max, item.end), 0),
      intervals: merged
    }
  }

  const memberUntil = id => demo && id ? planIntervals(id, Date.now()).currentEnd : 0
  const purchased = (id, work) => id && !!get(`SELECT 1 FROM ops.orders WHERE buyer=? AND sku=? AND kind='component' AND ${live}`, id, work)
  const entitlement = id => planIntervals(id, Date.now())
  const entitled = (actor, work) => !!(demo && actor && active(actor.id) &&
    (ownerOf(work.id) === actor.id || purchased(actor.id, work.id) ||
      (work.included && planIntervals(actor.id, Date.now()).active)))

  function publicWork(actor, work) {
    if (!work.price) return work
    const { code, ...body } = work
    const unlocked = entitled(actor, work)
    return { ...body, unlocked, ...(unlocked && { code }) }
  }

  function setPrice(actor, source, work, submit) {
    if (source?.price === undefined || source.price === 0) return
    available()
    const cfg = configured()
    check(certified(actor.id), '请先获得设计师认证。', 403)
    check(units(source.price, cfg.min, cfg.max), '请检查定价范围。')
    check(work.kind === 'component' && work.origin === 'original' && work.format === 'code', '付费作品仅支持原创组件的封面与源码模式。')
    if (submit) check(!work.source, '请勿在付费组件中添加外部下载链接。')
    Object.assign(work, { price: source.price, included: source.included === true, ai: false, license: 'reference' })
  }

  function sale(owner, work) {
    if (!work.price) return
    available()
    check(certified(owner) && units(work.price, configured().min, configured().max), '作者认证或可选定价已变更，请退回修改。', 409)
  }

  function balance(owner) {
    const orders = rows(`SELECT o.*,e.refunded,e.refundCut,e.requestedCut
      FROM ops.orders o LEFT JOIN ops.market_orders_extra e ON e.orderId=o.id
      WHERE o.seller=? AND o.${live}`, owner)
    let earned = 0, gross = 0, refunded = 0, refundCut = 0, hold = 0, sold = 0, listGross = 0
    for (const order of orders) {
      const ex = extraOf(order)
      const net = order.price - ex.refunded
      earned += order.cut - ex.refundCut
      gross += net
      listGross += ex.listPrice
      refunded += ex.refunded
      refundCut += ex.refundCut
      if (net > 0) sold++
      if (order.state === 'refunding') hold += ex.requestedCut
    }
    const settled = get("SELECT COALESCE(sum(amount),0) value FROM ops.settlements WHERE seller=? AND state='done'", owner).value
    const pending = get("SELECT COALESCE(sum(amount),0) value FROM ops.settlements WHERE seller=? AND state='pending'", owner).value
    const available = earned - settled - pending - hold
    return {
      gross, listGross, refunded, earned, refundCut, reversed: refundCut, sold,
      settled, pending, hold, frozen: hold, available,
      platformFee: gross - earned, withdrawable: Math.max(0, available)
    }
  }

  function spending(id) {
    const list = rows('SELECT * FROM ops.orders WHERE buyer=? AND paid IS NOT NULL', id)
    let spent = 0, refunded = 0, pendingRefund = 0, discount = 0
    for (const order of list) {
      const ex = extraOf(order)
      spent += order.price
      refunded += ex.refunded
      discount += ex.campaignDiscount + ex.couponDiscount
      if (order.state === 'refunding') pendingRefund += ex.requested
    }
    return { spent, refunded, pendingRefund, netSpent: spent - refunded, discount }
  }

  function history(id) {
    return rows(`SELECT id,sku,title,kind,price,cut,created,paid,ends,returned,state,refused,note
      FROM ops.orders WHERE buyer=? ORDER BY created DESC,id DESC LIMIT 200`, id).map(enrichOrder)
  }

  function salesFor(id) {
    return rows(`SELECT id,sku,title,kind,price,cut,created,paid,state,note
      FROM ops.orders WHERE seller=? AND paid IS NOT NULL ORDER BY paid DESC,id DESC LIMIT 150`, id).map(enrichOrder)
  }

  function payoutsFor(id) {
    return rows('SELECT id,amount,sent,decided,state,note FROM ops.settlements WHERE seller=? ORDER BY sent DESC,id DESC', id)
  }

  function statementFor(owner, payouts) {
    // Balance excludes fully refunded sales, and salesFor is a limited history.
    // Use all completed orders, including old ones without market_orders_extra.
    const orders = rows(`SELECT o.id,o.title,o.price,o.cut,o.paid,o.returned,o.state,
        e.refunded,e.refundCut,e.requestedCut
      FROM ops.orders o LEFT JOIN ops.market_orders_extra e ON e.orderId=o.id
      WHERE o.seller=? AND o.state IN ('paid','refunding','refunded')`, owner)
    const approvals = Map.groupBy(rows(`SELECT l.id,l.orderId,l.amount,l.cut,l.created
      FROM ops.orders o JOIN ops.market_ledger l ON l.orderId=o.id
      WHERE o.seller=? AND l.kind='refund-approved' ORDER BY l.created,l.id`, owner), row => row.orderId)
    const now = Date.now(), offset = 8 * 3600000
    const start = Math.floor((now + offset) / day) * day - offset - 89 * day
    const daily = new Map()
    function record(at, field, value, price = 0) {
      if (!at || at < start || at > now) return
      const date = new Date(at + offset).toISOString().slice(0, 10)
      if (!daily.has(date)) daily.set(date, { day: date, paid: 0, income: 0, refund: 0, payout: 0 })
      const point = daily.get(date)
      point.paid += price
      point[field] += value
    }

    const entries = []
    let paid = 0, refunded = 0, shareBeforeRefunds = 0, reversed = 0
    for (const order of orders) {
      const { id, title, price, cut, state } = order
      paid += price
      shareBeforeRefunds += cut
      const frozen = state === 'refunding' ? (order.requestedCut ?? cut) : 0
      entries.push({ id, kind: 'sale', title, amount: price, fee: price - cut, share: cut,
        at: order.paid || 0, state, note: '', frozen })
      record(order.paid, 'income', cut, price)

      let remaining = state === 'refunded' ? price : (order.refunded ?? 0)
      let remainingCut = state === 'refunded' ? cut : (order.refundCut ?? 0)
      refunded += remaining
      reversed += remainingCut
      if (!remaining) continue

      // Use approval events for timing but never exceed the order's actual refund.
      // Buyer notes and the staff's refund decision are private to the buyer.
      function addRefund(token, amount, share, at) {
        entries.push({ id: `refund:${id}:${token}`, kind: 'refund', title, amount, fee: amount - share,
          share, at, state: 'refunded', note: '', frozen: 0 })
        record(at, 'refund', share)
      }
      let returned = order.returned || 0
      for (const event of approvals.get(id) ?? []) {
        if (!units(event.amount, 1, remaining) || !units(event.cut, 0, Math.min(remainingCut, event.amount)) ||
          remainingCut - event.cut > remaining - event.amount) continue
        addRefund(event.id, event.amount, event.cut, event.created)
        remaining -= event.amount
        remainingCut -= event.cut
        if (event.created === returned) returned = 0
      }
      // Earlier partial refunds may have no timestamp. Never put them on the sale day.
      if (remaining) addRefund('legacy', remaining, remainingCut, returned)
    }
    for (const { id, amount, sent, decided, state, note } of payouts) {
      entries.push({ id, kind: 'payout', title: '', amount, fee: 0, share: 0, at: sent, state, note, frozen: 0 })
      if (state === 'done') record(decided, 'payout', amount)
    }
    entries.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
    const days = [...daily.values()].sort((a, b) => a.day.localeCompare(b.day))
    const fees = paid - refunded - (shareBeforeRefunds - reversed)
    return { paid, refunded, shareBeforeRefunds, reversed, fees, salesCount: orders.length,
      days, entries: entries.slice(0, 200), total: entries.length }
  }

  function planView(id) {
    const now = Date.now()
    const state = planIntervals(id, now)
    const latest = rows(`SELECT sku FROM ops.orders WHERE buyer=? AND kind='plan' AND paid IS NOT NULL AND state='paid'
      ORDER BY ends DESC,paid DESC LIMIT 1`, id)[0]
    return {
      active: state.active,
      currentUntil: state.currentEnd,
      currentPlan: state.currentPlan || latest?.sku || '',
      futureStart: state.futureStart,
      latestEnd: state.latestEnd,
      intervals: state.intervals
    }
  }

  function account(id) {
    available()
    const payouts = payoutsFor(id)
    return {
      settings: publicSettings(),
      memberUntil: memberUntil(id),
      membership: planView(id),
      certified: certified(id),
      orders: history(id),
      sales: salesFor(id),
      spending: spending(id),
      balance: balance(id),
      payouts,
      statement: statementFor(id, payouts)
    }
  }

  function couponByCode(code) {
    return code ? get('SELECT * FROM ops.market_coupons WHERE code=?', code) : null
  }

  function couponCounts(code, id = '') {
    const usage = get(`SELECT
      COALESCE(SUM(CASE WHEN state='used' THEN 1 ELSE 0 END),0) used,
      COALESCE(SUM(CASE WHEN state='reserved' THEN 1 ELSE 0 END),0) reserved,
      COALESCE(SUM(CASE WHEN buyer=? AND state IN ('reserved','used') THEN 1 ELSE 0 END),0) byBuyer
      FROM ops.market_redemptions WHERE code=?`, id || '', code)
    return { used: Number(usage.used) || 0, reserved: Number(usage.reserved) || 0, byBuyer: Number(usage.byBuyer) || 0 }
  }

  function couponUsage(code, id, now, { checkQuota = true } = {}) {
    const coupon = couponByCode(code)
    check(coupon, '优惠码不存在或已失效。')
    const usage = couponCounts(code, id)
    check(coupon.active === 1, '优惠码不可用。')
    check(timeState(coupon.starts, coupon.ends, now), '优惠码不在有效期内。')
    if (checkQuota) {
      if (coupon.maxUses > 0) check(usage.used + usage.reserved < coupon.maxUses, '优惠码已被领完。', 409)
      check(usage.byBuyer < coupon.perBuyer, '此账号已使用过该优惠码。', 409)
    }
    return { coupon, ...usage }
  }

  function pricing(base, kind, sku, couponInput, id, now, checkQuota) {
    const cfg = configured()
    let campaignDiscount = 0
    const campaign = cfg.campaign
    if (campaign.enabled && scopeMatches(campaign.scope, kind, sku) && timeState(campaign.starts, campaign.ends, now) &&
      base >= campaign.min && base > 1 && campaign.value > 0) {
      campaignDiscount = discountValue(campaign.kind, campaign.value, base)
    }
    const afterCampaign = base - campaignDiscount
    const code = normalizeCode(couponInput, false, check)
    let couponDiscount = 0, couponId = ''
    if (code) {
      const { coupon } = couponUsage(code, id, now, { checkQuota })
      check(scopeMatches(coupon.scope, kind, sku), '优惠码不适用于此订单。')
      check(afterCampaign >= coupon.min, `未达到优惠码最低消费 ${(coupon.min / 100).toFixed(2)} 元。`)
      couponDiscount = discountValue(coupon.kind, coupon.value, afterCampaign)
      check(couponDiscount > 0, '优惠码不适用于此订单。')
      couponId = coupon.id
    }
    return {
      price: base - campaignDiscount - couponDiscount,
      listPrice: base,
      campaignDiscount,
      couponDiscount,
      discount: campaignDiscount + couponDiscount,
      couponCode: code,
      couponId
    }
  }

  function planOffer(id, sku, couponInput, now, { allowActive = false, checkQuota = true } = {}) {
    check(planSkus.includes(sku), '请选择有效的会员方案。', 400)
    const cfg = configured()
    const plan = cfg.plans[sku]
    check(plan?.enabled !== false, '该会员方案暂未开放。', 409)
    check(units(plan.days, 1, 3660), '会员方案配置无效。', 409)
    const view = planView(id)
    if (!allowActive) check(!view.active, '此账号的会员还在有效期内。', 409)
    const priced = pricing(cfg[sku], 'plan', sku, couponInput, id, now, checkQuota)
    const startAt = Math.max(now, view.latestEnd)
    const endsAt = startAt + plan.days * day
    const change = !view.active ? 'new' : view.currentPlan === sku ? 'renewal'
      : view.currentPlan === 'monthly' && sku === 'yearly' ? 'upgrade'
        : view.currentPlan === 'yearly' && sku === 'monthly' ? 'downgrade' : 'renewal'
    return {
      ...priced,
      sku,
      kind: 'plan',
      seller: '',
      title: text(plan.title || baseSettings.plans[sku].title, 80, true),
      cut: 0,
      duration: plan.days,
      edition: 0,
      startAt,
      startsAt: startAt,
      endsAt,
      currentUntil: view.currentUntil,
      currentPlan: view.currentPlan,
      futureStart: view.futureStart,
      latestEnd: view.latestEnd,
      change
    }
  }

  function quote(id, sku, couponInput, now = Date.now(), options = {}) {
    const { allowActive = false, checkQuota = true } = options
    if (planSkus.includes(sku)) {
      const offer = planOffer(id, sku, couponInput, now, { allowActive, checkQuota })
      return allowActive ? offer : { ...offer, startAt: now, startsAt: now, endsAt: now + offer.duration * day }
    }
    const cfg = configured()
    const work = typeof sku === 'string' && studio.detail(sku)
    check(work?.price, '该作品暂不可购买。', 404)
    const seller = ownerOf(sku)
    check(seller !== id && !purchased(id, sku), '你已经可以使用这个作品。', 409)
    sale(seller, work)
    const priced = pricing(work.price, 'component', sku, couponInput, id, now, checkQuota)
    return {
      ...priced,
      sku,
      title: work.title,
      kind: 'component',
      seller,
      cut: Math.floor(priced.price * cfg.share / 100),
      duration: 0,
      edition: work.published
    }
  }

  function orderBrief(order, ex, offer = null) {
    const meta = ex.meta || {}
    return {
      id: order.id,
      sku: order.sku,
      title: order.title,
      kind: order.kind,
      price: offer?.price ?? order.price,
      listPrice: offer?.listPrice ?? ex.listPrice,
      campaignDiscount: offer?.campaignDiscount ?? ex.campaignDiscount,
      couponDiscount: offer?.couponDiscount ?? ex.couponDiscount,
      discount: offer?.discount ?? ex.campaignDiscount + ex.couponDiscount,
      couponCode: offer?.couponCode ?? ex.couponCode,
      cut: offer?.cut ?? order.cut,
      duration: offer?.duration ?? order.duration,
      startsAt: offer?.startAt || meta.startAt || order.paid || order.created,
      endsAt: offer?.endsAt || meta.endsAt || order.ends || 0,
      currentUntil: offer?.currentUntil || meta.currentUntil || 0,
      change: offer?.change || meta.change || '',
      demo: true
    }
  }

  function cancelPending(order, now, reason = '') {
    run("UPDATE ops.orders SET state='cancelled',note=CASE WHEN ?<>'' THEN ? ELSE note END WHERE id=? AND state='pending'",
      reason, reason, order.id)
    run("UPDATE ops.market_redemptions SET state='released' WHERE orderId=? AND state='reserved'", order.id)
    ledger('order-cancel', `order-cancel:${order.id}`, { owner: order.buyer, orderId: order.id, note: reason, now })
  }

  function createOrder(actor, data, grant, now) {
    const id = actor.id
    const sku = data.sku
    const couponInput = data.couponCode ?? data.coupon ?? ''
    const offer = quote(id, sku, couponInput, now, { allowActive: grant, checkQuota: false })
    check(data.expected === offer.price, '价格已经变化，请重新核对。', 409)
    if (data.expected !== undefined && typeof data.expected !== 'number') check(false, '请核对订单金额。')
    const prior = get("SELECT * FROM ops.orders WHERE buyer=? AND sku=? AND state='pending'", id, sku)
    if (prior) {
      const ex = extraOf(prior)
      const same = prior.edition === offer.edition && prior.price === offer.price && prior.cut === offer.cut &&
        ex.couponCode === offer.couponCode && ex.listPrice === offer.listPrice &&
        ex.campaignDiscount === offer.campaignDiscount && ex.couponDiscount === offer.couponDiscount &&
        (ex.meta.grant === true) === grant
      if (same) return orderBrief(prior, ex, offer)
      cancelPending(prior, now, '重新议价')
    }
    if (offer.couponCode) couponUsage(offer.couponCode, id, now, { checkQuota: true })
    const order = key()
    run(`INSERT INTO ops.orders(id,buyer,seller,sku,title,kind,price,cut,duration,created,ends,state,edition)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?)`,
      order, id, offer.seller, sku, offer.title, offer.kind, offer.price, offer.cut, offer.duration, now,
      grant ? offer.endsAt : null, offer.edition)
    const meta = grant ? { grant: true, startAt: offer.startAt, endsAt: offer.endsAt, currentUntil: offer.currentUntil, change: offer.change } : {}
    run(`INSERT INTO ops.market_orders_extra
      (orderId,listPrice,campaignDiscount,couponDiscount,couponCode,refunded,refundCut,requested,requestedCut,reason,meta,updated)
      VALUES(?,?,?,?,?,0,0,0,0,'',?,?)`,
      order, offer.listPrice, offer.campaignDiscount, offer.couponDiscount, offer.couponCode, JSON.stringify(meta), now)
    if (offer.couponCode) {
      run(`INSERT INTO ops.market_redemptions(code,orderId,buyer,state,discount,created)
        VALUES(?,?,?,'reserved',?,?)`, offer.couponCode, order, id, offer.couponDiscount, now)
    }
    ledger('order-create', `order-create:${order}`, { actor: id, owner: offer.seller, orderId: order, amount: offer.price, cut: offer.cut, note: offer.couponCode, now })
    const row = get('SELECT * FROM ops.orders WHERE id=?', order)
    return orderBrief(row, extraOf(row), offer)
  }

  function validateOfferAgainstOrder(order, ex, offer) {
    check(offer.price === order.price && offer.cut === order.cut && offer.seller === order.seller &&
      offer.edition === order.edition && offer.listPrice === ex.listPrice &&
      offer.campaignDiscount === ex.campaignDiscount && offer.couponDiscount === ex.couponDiscount &&
      offer.couponCode === ex.couponCode, '商品、活动或优惠码已变化，请重新下单。', 409)
  }

  function fulfillOrder(actor, order, ex, now) {
    const meta = ex.meta || {}
    const grant = order.kind === 'plan' && meta.grant === true
    const offer = quote(actor.id, order.sku, ex.couponCode || '', now, {
      allowActive: grant,
      checkQuota: false
    })
    validateOfferAgainstOrder(order, ex, offer)
    if (ex.couponCode) {
      const used = run("UPDATE ops.market_redemptions SET state='used',usedAt=? WHERE orderId=? AND state='reserved'", now, order.id)
      check(used.changes === 1, '优惠码预留已失效，请重新下单。', 409)
    }
    let ends = null
    if (order.kind === 'plan') {
      if (grant) {
        const state = planIntervals(actor.id, now)
        const startAt = Math.max(now, state.latestEnd)
        ends = startAt + order.duration * day
        run('UPDATE ops.market_orders_extra SET meta=?,updated=? WHERE orderId=?',
          JSON.stringify({ ...meta, grant: true, startAt, endsAt: ends }), now, order.id)
      } else ends = now + order.duration * day
    }
    run('UPDATE ops.orders SET state=\'paid\',paid=?,ends=? WHERE id=?', now, ends, order.id)
    ledger('order-paid', `pay:${order.id}`, {
      actor: actor.id, owner: order.seller, orderId: order.id, amount: order.price, cut: order.cut,
      note: ex.couponCode, now
    })
    if (order.kind === 'plan') {
      const others = rows("SELECT * FROM ops.orders WHERE buyer=? AND kind='plan' AND state='pending' AND id<>?", actor.id, order.id)
      for (const other of others) cancelPending(other, now, '会员订单已完成')
    }
    notify(actor.id, 'order', '模拟购买完成', order.title, order.seller ? '/community?item=' + order.sku : '#wallet')
    if (order.seller) notify(order.seller, 'order', '你有一笔新的模拟收益', order.title, '#income')
  }

  function requestRefund(actor, data, order, ex, now) {
    if (order.state === 'refunding') {
      const sameAmount = data.amount === undefined || data.amount === ex.requested
      const note = text(data.note, 320, true)
      check(sameAmount && ex.reason === note, '退款申请正在处理。', 409)
      return true
    }
    check(order.state === 'paid' && !order.refused, '此订单暂不能申请退款。', 409)
    const note = text(data.note, 320, true)
    const remaining = order.price - ex.refunded
    const amount = data.amount === undefined || data.amount === null ? remaining : data.amount
    check(units(amount, 1, remaining), '退款金额不能超过可退金额。', 400)
    const remainingCut = order.cut - ex.refundCut
    let requestedCut
    if (amount === remaining) requestedCut = remainingCut
    else {
      const cumulative = Math.floor(order.cut * (ex.refunded + amount) / order.price)
      requestedCut = Math.max(0, Math.min(remainingCut, cumulative - ex.refundCut))
    }
    if (order.kind === 'plan') {
      const later = get(`SELECT 1 FROM ops.orders WHERE buyer=? AND kind='plan' AND paid IS NOT NULL AND ${live}
        AND ends>? AND id<>? LIMIT 1`, actor.id, order.ends, order.id)
      check(!later, '请先处理后续续期订单，再退款较早的会员订单。', 409)
    }
    ensureExtra(order, now)
    run("UPDATE ops.orders SET state='refunding',note=?,refused='' WHERE id=?", note, order.id)
    run('UPDATE ops.market_orders_extra SET requested=?,requestedCut=?,reason=?,updated=? WHERE orderId=?',
      amount, requestedCut, note, now, order.id)
    ledger('refund-request', `refund-request:${order.id}:${key()}`, {
      actor: actor.id, owner: order.seller, orderId: order.id, amount, cut: requestedCut, note, now
    })
    notify(actor.id, 'order', amount === remaining ? '退款申请已提交' : '部分退款申请已提交', order.title, '#wallet')
    return false
  }

  function settleRefund(actor, data, row, now) {
    const ex = extraOf(row)
    ensureExtra(row, now)
    const requested = ex.requested
    const requestedCut = ex.requestedCut
    const remaining = row.price - ex.refunded
    check(units(requested, 1, remaining) && units(requestedCut, 0, row.cut - ex.refundCut), '退款账目不一致，请先对账。', 409)
    const approve = data.action === 'approve'
    const reason = text(data.reason, 320, !approve)
    if (approve) {
      const refunded = ex.refunded + requested
      const refundCut = ex.refundCut + requestedCut
      const full = refunded === row.price
      run('UPDATE ops.orders SET state=?,returned=?,refused=\'\' WHERE id=?', full ? 'refunded' : 'paid', full ? now : null, row.id)
      run(`UPDATE ops.market_orders_extra SET refunded=?,refundCut=?,requested=0,requestedCut=0,reason='',updated=?
        WHERE orderId=?`, refunded, refundCut, now, row.id)
      ledger('refund-approved', `refund-approved:${row.id}:${key()}`, {
        actor: actor.id, owner: row.seller, orderId: row.id, amount: requested, cut: requestedCut, note: reason, now
      })
      notify(row.buyer, 'order', full ? '模拟退款完成' : '模拟部分退款完成', reason || row.title, '#wallet')
      if (row.seller && requestedCut > 0) notify(row.seller, 'order', '模拟收益已冲回', row.title, '#income')
    } else {
      run("UPDATE ops.orders SET state='paid',refused=? WHERE id=?", reason, row.id)
      run('UPDATE ops.market_orders_extra SET requested=0,requestedCut=0,reason=?,updated=? WHERE orderId=?', reason, now, row.id)
      ledger('refund-rejected', `refund-rejected:${row.id}:${key()}`, {
        actor: actor.id, owner: row.seller, orderId: row.id, note: reason, now
      })
      notify(row.buyer, 'order', '退款未通过', reason || row.title, '#wallet')
    }
  }

  function settlePayout(actor, data, row, now) {
    const approve = data.action === 'approve'
    const reason = text(data.reason, 320, !approve)
    if (approve) check(active(row.seller) && certified(row.seller) && balance(row.seller).available >= 0, '认证或收益有变，请先退回申请。', 409)
    run('UPDATE ops.settlements SET state=?,decided=?,note=? WHERE id=?', approve ? 'done' : 'rejected', now, reason, row.id)
    ledger(`payout-${approve ? 'approved' : 'rejected'}`, `payout-${approve ? 'approved' : 'rejected'}:${row.id}`, {
      actor: actor.id, owner: row.seller, refId: row.id, amount: row.amount, note: reason, now
    })
    notify(row.seller, 'order', approve ? '模拟收益结算完成' : '结算申请未通过', reason, '#income')
  }

  function requestPayout(actor, data, now) {
    const token = data.requestId === undefined || data.requestId === null || data.requestId === ''
      ? '' : String(data.requestId)
    if (token) {
      check(tokenShape.test(token), '请核对请求标识。', 400)
      const prior = get("SELECT result FROM ops.market_idempotency WHERE scope='withdraw' AND owner=? AND token=?", actor.id, token)
      if (prior) {
        const original = get('SELECT amount FROM ops.settlements WHERE id=? AND seller=?', prior.result, actor.id)
        check(original && original.amount === data.amount, '同一请求标识不能用于不同的结算金额。', 409)
        return account(actor.id)
      }
    }
    const info = balance(actor.id)
    check(certified(actor.id), '请先获得设计师认证。', 409)
    check(units(data.amount, 1, Math.max(0, info.available)), '申请金额不能超过当前可结算余额。', 409)
    const min = configured().min || 1
    check(data.amount >= Math.min(min, info.available), '申请金额低于最低结算额。', 409)
    const settlement = key()
    run("INSERT INTO ops.settlements VALUES(?,?,?,?,NULL,'pending',?)", settlement, actor.id, data.amount, now, text(data.note, 160))
    if (token) run("INSERT INTO ops.market_idempotency VALUES('withdraw',?,?,?,?)", actor.id, token, settlement, now)
    ledger('payout-request', `payout-request:${settlement}`, {
      actor: actor.id, owner: actor.id, refId: settlement, amount: data.amount, now
    })
    notify(actor.id, 'order', '模拟结算申请已提交', '等待站长复核。', '#income')
    return account(actor.id)
  }

  function handle(actor, data) {
    available()
    const id = actor.id
    return tx(() => {
      const now = Date.now()
      expire(now)
      if (!data) return account(id)
      return (() => {
        const { action } = data
        if (action === 'quote' || action === 'planQuote') {
          const offer = quote(id, data.sku, data.couponCode ?? data.coupon ?? '', now, {
            allowActive: action === 'planQuote',
            checkQuota: true
          })
          return { offer, settings: publicSettings(), membership: planView(id) }
        }
        if (action === 'order' || action === 'planOrder') return createOrder(actor, data, action === 'planOrder', now)
        if (action === 'withdraw') return requestPayout(actor, data, now)
        const order = typeof data.id === 'string' && get('SELECT * FROM ops.orders WHERE id=? AND buyer=?', data.id, id)
        check(order, '未找到订单。', 404)
        const ex = extraOf(order)
        if (action === 'reprice') {
          check(order.state === 'pending', '只有待支付订单可以改用优惠码。', 409)
          const code = normalizeCode(data.couponCode ?? data.coupon ?? '', false, check)
          const grant = order.kind === 'plan' && ex.meta.grant === true
          const offer = quote(id, order.sku, code, now, { allowActive: grant, checkQuota: false })
          const same = offer.price === order.price && offer.cut === order.cut && offer.seller === order.seller &&
            offer.edition === order.edition && offer.listPrice === ex.listPrice &&
            offer.campaignDiscount === ex.campaignDiscount && offer.couponDiscount === ex.couponDiscount &&
            offer.couponCode === ex.couponCode && offer.duration === order.duration && offer.title === order.title
          if (same) return orderBrief(order, ex, offer)
          check(data.expected === offer.price, '优惠已变化，请重新核对。', 409)
          cancelPending(order, now, code === ex.couponCode ? '更新优惠报价' : '更换优惠码')
          const next = createOrder(actor, {
            ...data, action: grant ? 'planOrder' : 'order', sku: order.sku, couponCode: code,
            expected: offer.price
          }, grant, now)
          return { ...next, title: offer.title, kind: offer.kind, startsAt: offer.startAt || next.startsAt,
            endsAt: offer.endsAt || next.endsAt, change: offer.change || '' }
        }
        if (action === 'cancel') {
          if (order.state === 'cancelled') return account(id)
          check(order.state === 'pending', '订单状态已变化。', 409)
          cancelPending(order, now, '用户取消')
        } else if (action === 'pay') {
          check(data.confirmDemo === true, '请确认使用模拟支付。', 400)
          if (order.state === 'paid') return account(id)
          check(order.state === 'pending', '该订单不可支付，请重新下单。', 409)
          fulfillOrder(actor, order, ensureExtra(order, now), now)
        } else if (action === 'refund') {
          if (requestRefund(actor, data, order, ex, now)) return account(id)
        } else check(false, '未知模拟订单操作。', 400)
        return account(id)
      })()
    })
  }

  function couponView(row, now = Date.now()) {
    const usage = couponCounts(row.code)
    const status = !row.active ? 'disabled' : row.starts != null && row.starts > now ? 'upcoming'
      : row.ends != null && row.ends < now ? 'expired'
        : row.maxUses > 0 && usage.used + usage.reserved >= row.maxUses ? 'used' : 'active'
    return {
      ...row,
      active: row.active === 1,
      used: usage.used,
      reserved: usage.reserved,
      remaining: row.maxUses === 0 ? null : Math.max(0, row.maxUses - usage.used - usage.reserved),
      status
    }
  }

  function couponsNow() {
    return rows('SELECT * FROM ops.market_coupons ORDER BY active DESC,updated DESC').map(row => couponView(row))
  }

  function checkPayments(add) {
    // Older orders may have no payment event. Compare existing receipts with
    // the original sale, never with the net amounts after a refund.
    // MAX keeps a mismatched duplicate visible without repeating each alert.
    const issues = rows(`SELECT p.orderId, count(*) AS n,
        max(o.id IS NULL) AS orphan,
        max(o.state NOT IN ('paid','refunding','refunded')) AS wrongState,
        max(p.actor <> o.buyer) AS wrongActor, max(p.owner <> o.seller) AS wrongOwner,
        max(p.amount <> o.price) AS wrongAmount, max(p.cut <> o.cut) AS wrongCut
      FROM ops.market_ledger p LEFT JOIN ops.orders o ON p.orderId<>'' AND o.id=p.orderId
      WHERE p.kind=? GROUP BY p.orderId
      HAVING n>1 OR orphan OR wrongState OR wrongActor OR wrongOwner OR wrongAmount OR wrongCut
      ORDER BY p.orderId`, 'order-paid')
    for (const item of issues) {
      const { orderId } = item
      if (orderId && item.n > 1) add('error', 'duplicate_payment', '检测到重复支付流水。', orderId)
      if (item.orphan) {
        add('error', 'orphan_payment', '支付流水缺少订单编号或找不到对应订单。', orderId)
        continue
      }
      if (item.wrongState) add('error', 'payment_state', '支付流水对应的订单尚未支付或已取消。', orderId)
      if (item.wrongActor) add('error', 'payment_actor', '支付流水的付款人与订单买家不一致。', orderId)
      if (item.wrongOwner) add('error', 'payment_owner', '支付流水的收益归属与订单卖家不一致。', orderId)
      if (item.wrongAmount) add('error', 'payment_amount', '支付流水金额与原订单实付金额不一致。', orderId)
      if (item.wrongCut) add('error', 'payment_cut', '支付流水的作者分成与原订单分成不一致。', orderId)
    }
  }

  function reconcile(demoMode = demo, now = Date.now()) {
    if (!demoMode) {
      return {
        ok: true, checked: 0, anomalies: [], generated: now,
        totals: { completed:0, gross:0, listGross:0, discount:0, refunded:0, net:0, creatorEarnings:0, platformShare:0,
          hold:0, pendingPayouts:0, settledPayouts:0, creatorDebt:0 }
      }
    }
    const orders = rows('SELECT * FROM ops.orders ORDER BY created,id').map(enrichOrder)
    const anomalies = []
    const add = (severity, code, detail, orderId = '') => anomalies.push({ severity, code, detail, orderId })
    const totals = {
      completed: 0, gross: 0, listGross: 0, discount: 0, refunded: 0, net: 0,
      creatorEarnings: 0, platformShare: 0, hold: 0, pendingPayouts: 0, settledPayouts: 0, creatorDebt: 0
    }
    for (const order of orders) {
      if (!Number.isSafeInteger(order.price) || order.price < 0) add('error', 'order_price', '订单金额不是有效的非负整数分。', order.id)
      if (!Number.isSafeInteger(order.cut) || order.cut < 0 || order.cut > order.price) add('error', 'order_cut', '作者分成超出订单实付金额。', order.id)
      if (!Number.isSafeInteger(order.refunded) || order.refunded < 0 || order.refunded > order.price) add('error', 'refund_over', '累计退款超过订单实付金额。', order.id)
      if (!Number.isSafeInteger(order.refundCut) || order.refundCut < 0 || order.refundCut > order.cut) add('error', 'refund_cut_over', '累计冲回分成超过原订单分成。', order.id)
      if (!Number.isSafeInteger(order.listPrice) || order.listPrice < 0 || order.listPrice - order.discount !== order.price ||
        order.campaignDiscount < 0 || order.couponDiscount < 0 || order.discount < 0) {
        add('error', 'price_breakdown', '原价、优惠和实付金额不一致。', order.id)
      }
      if (['paid', 'refunding', 'refunded'].includes(order.state) && !order.paid) add('error', 'paid_missing', '已完成订单缺少支付时间。', order.id)
      if (order.state === 'refunded' && order.refunded !== order.price) add('error', 'refund_state', '已退款订单的累计退款金额不等于实付金额。', order.id)
      if (order.state === 'refunding' && (!Number.isSafeInteger(order.requested) || order.requested <= 0 ||
        order.requested > order.price - order.refunded || !Number.isSafeInteger(order.requestedCut) ||
        order.requestedCut < 0 || order.requestedCut > order.cut - order.refundCut)) {
        add('error', 'refund_request', '待处理退款的金额或冲回分成越界。', order.id)
      }
      if (['paid', 'refunding', 'refunded'].includes(order.state)) {
        totals.completed++
        totals.gross += order.price
        totals.listGross += order.listPrice
        totals.discount += order.discount
        totals.refunded += order.refunded
        totals.net += order.netPrice
        totals.creatorEarnings += order.netCut
        totals.platformShare += order.platformFee
        if (order.state === 'refunding') totals.hold += order.requestedCut
      }
    }
    const settlements = rows('SELECT * FROM ops.settlements ORDER BY sent,id')
    for (const item of settlements) {
      if (!Number.isSafeInteger(item.amount) || item.amount <= 0) add('error', 'payout_amount', '结算单金额必须为正整数分。', item.id)
      if (item.state === 'done') totals.settledPayouts += item.amount
      if (item.state === 'pending') totals.pendingPayouts += item.amount
      if (!['pending', 'done', 'rejected'].includes(item.state)) add('error', 'payout_state', '结算单状态无效。', item.id)
    }
    const sellers = rows(`SELECT DISTINCT seller owner FROM ops.orders WHERE seller<>''
      UNION SELECT DISTINCT seller FROM ops.settlements`).map(row => row.owner)
    for (const seller of sellers) {
      const info = balance(seller)
      if (info.available < 0) add('warning', 'negative_balance', `创作者余额为 ${(info.available / 100).toFixed(2)} 元，将抵扣后续收益。`)
      totals.creatorDebt += Math.min(0, info.available)
    }
    checkPayments(add)
    const refundEvents = rows("SELECT orderId,sum(amount) amount,count(*) n FROM ops.market_ledger WHERE kind='refund-approved' AND orderId<>'' GROUP BY orderId")
    for (const item of refundEvents) {
      const order = orders.find(row => row.id === item.orderId)
      if ((order && item.amount > order.price) || !order) add('error', 'duplicate_refund', '检测到无对应订单或超过订单实付金额的退款流水。', item.orderId)
    }
    const payoutEvents = rows("SELECT refId,count(*) n FROM ops.market_ledger WHERE kind='payout-approved' AND refId<>'' GROUP BY refId HAVING n>1")
    for (const item of payoutEvents) add('error', 'duplicate_payout', '检测到重复的结算通过流水。', item.refId)
    totals.creatorDebt = Math.abs(totals.creatorDebt)
    return { ok: !anomalies.some(item => item.severity === 'error'), checked: orders.length, anomalies, generated: now, totals }
  }

  function configure(actor, data, now) {
    const current = configured()
    if (data.action === 'settings') {
      const { monthly, yearly, share, min, max } = data
      check(units(monthly, 100, 999900) && units(yearly, 100, 9999900) && units(share, 0, 100) &&
        units(min, 1, 999900) && units(max, min, 9999900), '请核对金额和分成比例。')
      const plans = { ...current.plans }
      for (const sku of planSkus) {
        const days = data[sku + 'Days'] ?? plans[sku].days
        const enabled = data[sku + 'Enabled'] ?? plans[sku].enabled
        const title = data[sku + 'Title'] ?? plans[sku].title
        check(units(days, 1, 3660) && typeof enabled === 'boolean' && typeof title === 'string' && title.trim() && title.length <= 80,
          '请核对会员周期与名称。')
        plans[sku] = { days, enabled, title: title.trim() }
      }
      put('market', {
        monthly, yearly, share, min, max, plans,
        campaign: current.campaign,
        paymentMode: 'demo', realPayments: false
      })
      change()
      audit(actor, '修改定价', '模拟交易', '创作者分成 ' + share + '%')
      ledger('settings-updated', `settings-updated:${key()}`, { actor: actor.id, note: `月会员 ${monthly} 分 · 年会员 ${yearly} 分 · 分成 ${share}%`, now })
      return
    }
    if (data.action === 'campaign') {
      const kind = data.kind === 'fixed' ? 'fixed' : data.kind === 'percent' ? 'percent' : ''
      const enabled = data.enabled === true || data.enabled === 1
      const value = data.value
      check(kind && units(value, enabled ? 1 : 0, kind === 'percent' ? 99 : 9999900), '请核对活动折扣。')
      check(scopes.includes(data.scope), '请选择活动适用范围。')
      check(units(data.min ?? 0, 0, 9999900), '请核对活动门槛。')
      const starts = data.starts === undefined || data.starts === '' ? null : data.starts
      const ends = data.ends === undefined || data.ends === '' ? null : data.ends
      check(nullableTime(starts) && nullableTime(ends) && (starts == null || ends == null || ends > starts), '请核对活动时间。')
      const campaign = {
        enabled, kind, value, scope: data.scope, min: data.min ?? 0, starts, ends,
        label: text(data.label, 64)
      }
      put('market', { ...current, campaign, paymentMode: 'demo', realPayments: false })
      change()
      audit(actor, '修改限时活动', '模拟交易', campaign.enabled ? `${campaign.kind} ${campaign.value}` : '关闭活动')
      ledger('campaign-updated', `campaign-updated:${key()}`, { actor: actor.id, note: campaign.enabled ? `${campaign.label || campaign.scope} · ${campaign.kind} ${campaign.value}` : '关闭演示活动', now })
      return
    }
    if (data.action === 'couponSave') {
      const code = normalizeCode(data.code, true, check)
      const kind = data.kind === 'fixed' ? 'fixed' : data.kind === 'percent' ? 'percent' : ''
      const value = data.value
      check(kind && units(value, 1, kind === 'percent' ? 99 : 9999900), '请核对优惠码面值。')
      check(scopes.includes(data.scope), '请选择优惠码适用范围。')
      const min = data.min ?? 0
      const maxUses = data.maxUses ?? 100
      const perBuyer = data.perBuyer ?? 1
      check(units(min, 0, 9999900) && units(maxUses, 0, 1000000) && units(perBuyer, 1, 100), '请核对优惠码使用限制。')
      const starts = data.starts === undefined || data.starts === '' ? null : data.starts
      const ends = data.ends === undefined || data.ends === '' ? null : data.ends
      check(nullableTime(starts) && nullableTime(ends) && (starts == null || ends == null || ends > starts), '请核对优惠码时间。')
      const existing = typeof data.id === 'string' && data.id ? get('SELECT * FROM ops.market_coupons WHERE id=?', data.id) : null
      if (data.id) check(existing, '未找到优惠码。', 404)
      const conflict = get('SELECT id FROM ops.market_coupons WHERE code=? AND id<>?', code, existing?.id || '')
      check(!conflict, '优惠码已存在。', 409)
      if (existing && code !== existing.code) {
        const redeemed = get('SELECT 1 used FROM ops.market_redemptions WHERE code=? LIMIT 1', existing.code) ||
          get('SELECT 1 used FROM ops.market_orders_extra WHERE couponCode=? LIMIT 1', existing.code)
        check(!redeemed, '已有预留或核销记录的优惠码不能改码，请停用后新建。', 409)
      }
      const id = existing?.id || key()
      const active = data.active === undefined ? (existing?.active ?? 1) : data.active === true || data.active === 1 ? 1 : 0
      const note = text(data.note, 120)
      if (existing) {
        run(`UPDATE ops.market_coupons SET code=?,kind=?,value=?,scope=?,min=?,maxUses=?,perBuyer=?,starts=?,ends=?,
          active=?,note=?,updated=? WHERE id=?`,
          code, kind, value, data.scope, min, maxUses, perBuyer, starts, ends, active, note, now, id)
      } else {
        run(`INSERT INTO ops.market_coupons
          (id,code,kind,value,scope,min,maxUses,perBuyer,starts,ends,active,note,created,updated)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          id, code, kind, value, data.scope, min, maxUses, perBuyer, starts, ends, active, note, now, now)
      }
      audit(actor, existing ? '修改演示优惠码' : '新建演示优惠码', code, `${kind} ${value} · ${data.scope}`)
      ledger('coupon-saved', `coupon-saved:${id}:${key()}`, { actor: actor.id, refId: id, note: `${code} · ${kind} ${value} · ${data.scope}`, now })
      return { id }
    }
    if (data.action === 'couponToggle') {
      const row = typeof data.id === 'string' && get('SELECT * FROM ops.market_coupons WHERE id=?', data.id)
      check(row, '未找到优惠码。', 404)
      const active = data.active === undefined ? (row.active ? 0 : 1) : data.active === true || data.active === 1 ? 1 : 0
      run('UPDATE ops.market_coupons SET active=?,updated=? WHERE id=?', active, now, row.id)
      audit(actor, active ? '启用演示优惠码' : '停用演示优惠码', row.code)
      ledger('coupon-toggled', `coupon-toggled:${row.id}:${key()}`, { actor: actor.id, refId: row.id, note: `${row.code} · ${active ? '启用' : '停用'}`, now })
      return
    }
    check(false, '未知商业配置操作。', 400)
  }

  function admin(actor, data) {
    // Platform already maps finance reads/writes to granular permissions.
    // Keep a staff baseline here without duplicating the old owner-only check.
    role(actor, false)
    check(optionalText(data?.reason) && optionalText(data?.note), '请核对备注长度。')
    return tx(() => {
      const now = Date.now()
      expire(now)
      if (data) {
        if (['settings', 'campaign', 'couponSave', 'couponToggle'].includes(data.action)) configure(actor, data, now)
        else {
          available()
          const approve = data.action === 'approve'
          check((approve || data.action === 'deny') && typeof data.id === 'string', '请选择处理结果。')
          text(data.reason, 320, !approve)
          if (data.type === 'refund') {
            const row = get("SELECT * FROM ops.orders WHERE id=? AND state='refunding'", data.id)
            check(row, '申请已处理。', 409)
            settleRefund(actor, data, row, now)
          } else {
            check(data.type === 'payout', '未知申请。', 400)
            const row = get("SELECT * FROM ops.settlements WHERE id=? AND state='pending'", data.id)
            check(row, '申请已处理。', 409)
            settlePayout(actor, data, row, now)
          }
          audit(actor, (approve ? '同意' : '拒绝') + (data.type === 'refund' ? '模拟退款' : '模拟结算'), data.id, text(data.reason, 320))
        }
      }
      const orders = demo ? rows('SELECT * FROM ops.orders ORDER BY (state=\'refunding\') DESC,created DESC,id DESC LIMIT 200').map(enrichOrder) : []
      const payouts = demo ? rows(`SELECT s.id,s.seller,s.amount,s.state,s.sent,s.decided,s.note,p.nickname creator
        FROM ops.settlements s LEFT JOIN ops.profiles p ON s.seller=p.owner
        ORDER BY (s.state='pending') DESC,s.sent DESC,s.id DESC LIMIT 150`) : []
      const reconciliation = reconcile(demo, now)
      const summary = demo ? {
        sales: reconciliation.totals.completed, gross: reconciliation.totals.net,
        earnings: reconciliation.totals.creatorEarnings, platform: reconciliation.totals.platformShare
      } : { sales: 0, gross: 0, earnings: 0, platform: 0 }
      return {
        demo, live: false, paymentMode: 'demo', settings: publicSettings(),
        orders, payouts, coupons: couponsNow(), summary, reconciliation,
        ledger: demo ? rows(`SELECT id,kind,actor,owner,orderId,refId,amount,cut,note,created
          FROM ops.market_ledger ORDER BY id DESC LIMIT 120`) : []
      }
    })
  }

  return { publicWork, setPrice, sale, account, admin, handle, settings: publicSettings, memberUntil, balance }
}

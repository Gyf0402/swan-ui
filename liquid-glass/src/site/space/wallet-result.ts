import type { Market } from './wallet'

type Order = Market['orders'][number]
type Purchase = Pick<Order, 'id' | 'sku' | 'kind' | 'price'>
export type Receipt = { order: Order; access: 'unlocked' | 'active' | 'scheduled' | 'check' }
export type ConfirmedPayment = Receipt & { takeShine: (page: Document) => boolean }

function samePurchase(order: Order, purchase: Purchase) {
  return order.sku === purchase.sku && order.kind === purchase.kind && order.price === purchase.price
}

// A new order may not be in the last wallet read yet. If it is, another tab
// could have paid, cancelled or repriced it while the dialog remained open.
export function canSubmit(purchase: Purchase, orders?: readonly Order[]) {
  return !!purchase.id && !orders?.some(row =>
    row.id === purchase.id && (row.state !== 'pending' || !samePurchase(row, purchase)))
}

type Billing = Pick<Market, 'orders' | 'spending' | 'memberUntil' | 'membership'>

// A verified receipt alone is not a complete account response. Only carry the
// billing fields together, never overwrite sales, balances or settings on GET.
function billing(data: Market): Billing | undefined {
  const { orders, spending, memberUntil, membership } = data
  if (!spending || !membership || !Array.isArray(orders) ||
      ![spending.spent, spending.refunded, spending.netSpent, memberUntil].every(Number.isSafeInteger) ||
      spending.spent - spending.refunded !== spending.netSpent) return
  return { orders, spending, memberUntil, membership }
}

// One checkout owner per account and page. A late wallet read can still contain
// the pending row after pay has returned the verified order.
export function createPaymentSession() {
  const confirmed = new Map<string, Order>()
  const pending = new Set<string>()
  let snapshot: Billing | undefined
  // The API counts gross payments and refunds across the entire account.
  // Net spending and expiry can go down. History only holds the latest 200.
  const stale = (data: Market, last: Billing) => {
    if (data.spending?.spent < last.spending.spent ||
        data.spending?.refunded < last.spending.refunded) return true
    const visible = new Map(data.orders.map(row => [row.id, row.state]))
    return last.orders.some(row => confirmed.has(row.id) &&
      (visible.get(row.id) === 'pending' || (!visible.has(row.id) && data.orders.length < 200)))
  }
  return {
    marketFor(data?: Market) {
      return data && snapshot && stale(data, snapshot) ? { ...data, ...snapshot } : data
    },
    observe(data?: Market) {
      if (snapshot && data && !stale(data, snapshot)) snapshot = billing(data) ?? snapshot
    },
    orderFor(row: Order) {
      return row.state === 'pending' ? confirmed.get(row.id) ?? row : row
    },
    async pay(
      purchase: Purchase, job: AbortController, send: () => Promise<Market>, onTimeout: () => void,
    ): Promise<ConfirmedPayment | undefined> {
      const { id } = purchase
      if (!id || job.signal.aborted || pending.has(id) || confirmed.has(id)) return
      pending.add(id)
      try {
        const result = await confirmPayment(purchase, job, send, onTimeout)
        if (!result || job.signal.aborted) return
        const { market, ...receipt } = result
        confirmed.set(id, receipt.order)
        snapshot = billing(market) ?? snapshot
        // The first presentation consumes this even when motion is unavailable.
        let first = true
        return {
          ...receipt,
          takeShine(page) {
            if (!first) return false
            first = false
            try { return canShine(page) } catch { return false }
          },
        }
      } finally {
        pending.delete(id)
      }
    },
  }
}

// A background tab can change accounts before the account refresh finishes.
// Stop waiting locally without claiming the server cancelled the payment.
export function watchPaymentFocus(page: Document, job: AbortController, onLeave: () => void) {
  const view = page.defaultView
  const leave = () => {
    if (job.signal.aborted) return
    job.abort()
    onLeave()
  }
  const visibility = () => { if (page.hidden) leave() }
  view?.addEventListener('blur', leave)
  view?.addEventListener('pagehide', leave)
  page.addEventListener('visibilitychange', visibility)
  if (page.hidden || !page.hasFocus()) leave()
  return () => {
    view?.removeEventListener('blur', leave)
    view?.removeEventListener('pagehide', leave)
    page.removeEventListener('visibilitychange', visibility)
  }
}

export function canShine(page: Document) {
  const view = page.defaultView
  if (!view || page.hidden || !page.hasFocus() || page.activeViewTransition ||
      typeof page.startViewTransition !== 'function' || page.documentElement.hasAttribute('data-sweep') ||
      page.querySelector('[data-sweep-band], [data-glass-gather]')) return false
  const device = view.navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  if (device.hardwareConcurrency <= 2 || (device.deviceMemory ?? Infinity) <= 2 || device.connection?.saveData) return false
  return view.matchMedia?.('(prefers-reduced-motion: no-preference)').matches === true
}

// The response is the whole wallet. Another paid order, even for this SKU, proves nothing.
export function receiptFor(purchase: Purchase, market: Market): Receipt | undefined {
  if (!purchase.id || market?.settings?.paymentMode !== 'demo' || market.settings.realPayments !== false ||
      !Array.isArray(market.orders)) return
  const found = market.orders.filter(row => row?.id === purchase.id)
  const order = found[0]
  if (found.length !== 1 || order.state !== 'paid' || !samePurchase(order, purchase) ||
      !Number.isSafeInteger(order.price) || order.price < 0 ||
      typeof order.title !== 'string' || !order.title.trim()) return

  if (order.kind === 'component') return { order, access: 'unlocked' }
  if (order.kind !== 'plan') return
  // Renewals and plan changes can start after the currently active pass.
  const { startsAt = 0, endsAt = 0, paid = 0 } = order
  const membership = market.membership
  if ([paid, startsAt, endsAt, membership?.latestEnd].every(Number.isSafeInteger) && paid > 0 && startsAt >= paid &&
      endsAt > startsAt && endsAt <= 8.64e15 && membership.latestEnd >= endsAt) {
    if (startsAt > paid) return { order, access: 'scheduled' }
    if (membership.active === true && Number.isSafeInteger(membership.currentUntil) &&
        membership.currentUntil >= endsAt) return { order, access: 'active' }
  }
  return { order, access: 'check' }
}

// A timeout says nothing about whether the server committed. Stop waiting and
// let the user check their orders. Never send another payment in the background.
export async function confirmPayment(
  purchase: Purchase, job: AbortController, send: () => Promise<Market>, onTimeout: () => void,
) {
  const { signal } = job
  if (signal.aborted) return
  const timer = setTimeout(() => {
    job.abort()
    onTimeout()
  }, 15_000)
  // Release the checkout even if a transport ignores abort and never settles.
  let stop!: () => void
  const stopped = new Promise<undefined>(resolve => {
    stop = () => {
      clearTimeout(timer)
      resolve(undefined)
    }
  })
  signal.addEventListener('abort', stop, { once: true })
  try {
    const response = await Promise.race([send(), stopped])
    if (response && !signal.aborted) {
      const receipt = receiptFor(purchase, response)
      if (receipt) return { ...receipt, market: response }
    }
  } finally {
    signal.removeEventListener('abort', stop)
    clearTimeout(timer)
  }
}

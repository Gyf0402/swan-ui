import type { Market } from './wallet'

type Order = Market['orders'][number]
type Purchase = Pick<Order, 'id' | 'sku' | 'kind' | 'price'>
export type Receipt = { order: Order; access: 'unlocked' | 'active' | 'scheduled' | 'check' }

// The response is the whole wallet. Another paid order, even for this SKU, proves nothing.
export function receiptFor(purchase: Purchase, market: Market): Receipt | undefined {
  if (!purchase.id || market?.settings?.paymentMode !== 'demo' || market.settings.realPayments !== false ||
      !Array.isArray(market.orders)) return
  const found = market.orders.filter(row => row?.id === purchase.id)
  const order = found[0]
  if (found.length !== 1 || order.state !== 'paid' || order.sku !== purchase.sku || order.kind !== purchase.kind ||
      !Number.isSafeInteger(order.price) || order.price < 0 || order.price !== purchase.price ||
      typeof order.title !== 'string' || !order.title.trim()) return

  if (order.kind === 'component') return { order, access: 'unlocked' }
  if (order.kind !== 'plan') return
  // Renewals and plan changes can start after the currently active pass.
  const { startsAt = 0, endsAt = 0, paid = 0 } = order
  const membership = market.membership
  if ([paid, startsAt, endsAt].every(Number.isSafeInteger) && paid > 0 && startsAt >= paid &&
      endsAt > startsAt && endsAt <= 8.64e15 && membership?.latestEnd >= endsAt) {
    if (startsAt > paid) return { order, access: 'scheduled' }
    if (membership.active && membership.currentUntil >= endsAt) return { order, access: 'active' }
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
  const clear = () => clearTimeout(timer)
  signal.addEventListener('abort', clear, { once: true })
  try {
    const response = await send()
    if (!signal.aborted) return receiptFor(purchase, response)
  } finally {
    signal.removeEventListener('abort', clear)
    clear()
  }
}

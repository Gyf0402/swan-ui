// #61 review only. Nothing in the server imports this model. The mock adapter
// accepts a closed set of synthetic products and actors, with no storage or I/O.
export const pilotMode = Object.freeze({
  namespace: 'demo61', adapter: 'mock', realPayments: false, withdrawals: false, externalRequests: false
})

const creator = 'demo61:creator'
const buyers = ['demo61:alice', 'demo61:bob']
const catalog = new Map([
  ['demo61:panel', [
    { price: 1990, included: true, license: 'reference' },
    { price: 2333, included: true, license: 'reference' }
  ]],
  ['demo61:solo', [{ price: 2003, included: false, license: 'reference' }]],
  ['demo61:monthly', [{ price: 2900, days: 30 }]],
  ['demo61:open', [{ price: 0, license: 'MIT', ai: true }]],
  ['demo61:manual', [{ price: 0, license: 'MIT', ai: false }]]
])

const fields = new Map([
  ['open', ['order', 'buyer', 'sku', 'edition']], ['pay', ['order', 'amount']], ['cancel', ['order']],
  ['refund', ['order', 'ref', 'amount']], ['approve', ['order', 'ref']], ['deny', ['order', 'ref']],
  ['reserve', ['order', 'ref', 'amount']], ['settle', ['order', 'ref']], ['release', ['order', 'ref']],
  ['upgrade', ['sku', 'edition']], ['delist', ['sku']], ['hide', ['sku']], ['restore', ['sku']],
  ['suspend', ['buyer']], ['advance', ['day']]
])

function requirePilot(ok, reason) {
  if (!ok) throw Error('demo61: ' + reason)
}

// seq is assigned by the simulator before delivery. A missing predecessor
// invalidates the whole batch. No partial projection escapes a failed replay.
function ordered(events) {
  const ids = new Map(), sequence = new Map()
  for (const event of events) {
    const { namespace, adapter, id, seq, kind } = event
    const keys = fields.get(kind)
    requirePilot(namespace === pilotMode.namespace && adapter === pilotMode.adapter &&
      keys && Object.keys(event).length === keys.length + 5 &&
      ['namespace', 'adapter', 'id', 'seq', 'kind', ...keys].every(k => Object.hasOwn(event, k)), 'invalid mock event')
    for (const key of ['id', ...keys]) {
      const value = event[key]
      if (['amount', 'edition', 'day'].includes(key)) {
        requirePilot(Number.isSafeInteger(value) && value > 0 && value <= 99900, 'invalid ' + key)
      } else {
        requirePilot(typeof value === 'string' && /^demo61:[a-z0-9-]{1,40}$/.test(value), 'invalid ' + key)
      }
    }
    requirePilot(Number.isSafeInteger(seq) && seq > 0, 'invalid sequence')
    const body = JSON.stringify([kind, ...keys.map(k => event[k])])
    requirePilot(!ids.has(id) || ids.get(id) === seq, 'event id conflict')
    requirePilot(!sequence.has(seq) || sequence.get(seq).body === body, 'sequence conflict')
    sequence.set(seq, { event, body })
    ids.set(id, seq)
  }
  const entries = [...sequence.values()].sort((a, b) => a.event.seq - b.event.seq)
  requirePilot(entries.every(({ event }, i) => event.seq === i + 1), 'sequence gap')
  return entries
}

const reversed = (order, amount) => Math.floor(order.cut * amount / order.price)
const earned = order => order.cut - reversed(order, order.refunded)
const available = order => earned(order) - (order.refund?.hold || 0) - (order.reserve?.amount || 0) - order.settled
const live = order => order.state === 'paid' || order.state === 'refunding'

// Independent ledger projection. Holds and reservations are balance movements,
// never additional sales. A post-settlement reversal can create genuine debt.
export function reconcilePilot({ orders, ledger }) {
  const rows = new Map(orders.map(({ id }) => [id, {
    order: id, gross: 0, cut: 0, refunded: 0, reversed: 0, hold: 0, pending: 0, settled: 0
  }]))
  requirePilot(rows.size === orders.length, 'duplicate order')
  const keys = new Set()
  for (const { key, order, delta } of ledger) {
    const row = rows.get(order)
    requirePilot(row && !keys.has(key), 'duplicate or unassigned posting')
    keys.add(key)
    for (const [field, amount] of Object.entries(delta)) {
      requirePilot(Object.hasOwn(row, field) && field !== 'order' && Number.isSafeInteger(amount), 'invalid posting')
      row[field] += amount
    }
  }
  return orders.map(order => {
    const row = rows.get(order.id)
    const paid = live(order) || order.state === 'refunded'
    const net = row.gross - row.refunded
    const share = row.cut - row.reversed
    const balance = share - row.hold - row.pending - row.settled
    requirePilot(row.gross === (paid ? order.price : 0) && row.cut === (paid ? order.cut : 0) &&
      row.refunded === order.refunded && row.reversed === reversed(order, order.refunded) &&
      row.hold === (order.refund?.hold || 0) && row.pending === (order.reserve?.amount || 0) &&
      row.settled === order.settled && balance === (paid ? available(order) : 0), 'unbalanced ' + order.id)
    return { ...row, net, share, fee: net - share, balance }
  })
}

export function replayPilot(events) {
  const listings = new Map([...catalog.keys()].map(sku => [sku, { edition: 1, listed: true, hidden: false }]))
  const orders = new Map(), suspended = new Set(), operations = new Map(), ledger = []
  let day = 0
  const all = () => [...orders.values()]
  const plans = buyer => all().filter(o => o.buyer === buyer && o.days && live(o))
  const saleable = order => {
    const item = listings.get(order.sku)
    requirePilot(item?.listed && !item.hidden && item.edition === order.edition &&
      buyers.includes(order.buyer) && !suspended.has(order.buyer), 'unavailable offer')
    if (!order.days) requirePilot(!all().some(o => live(o) && o.buyer === order.buyer &&
      o.sku === order.sku && o.edition === order.edition), 'edition already owned')
  }
  for (const { event, body } of ordered(events)) {
    const { kind, order: id, buyer, sku, edition, ref, amount } = event
    const item = listings.get(sku)
    if (kind === 'advance') {
      requirePilot(event.day > day, 'time reversal')
      day = event.day
      continue
    }
    if (kind === 'suspend') {
      requirePilot(buyers.includes(buyer), 'unknown buyer')
      suspended.add(buyer)
      continue
    }
    if (!id) {
      requirePilot(item && !catalog.get(sku)[0].days, 'unknown component')
      if (kind === 'upgrade') {
        requirePilot(item.listed && !item.hidden && edition === item.edition + 1 &&
          catalog.get(sku)[edition - 1], 'unknown upgrade')
        item.edition = edition
      }
      if (kind === 'delist') item.listed = false
      if (kind === 'hide' || kind === 'restore') item.hidden = kind === 'hide'
      continue
    }

    // An operation can be redelivered with a new envelope. Bind each refund
    // and settlement reference to one order and one immutable decision.
    const key = kind + '/' + (ref || id)
    if (operations.has(key)) {
      requirePilot(operations.get(key) === body, 'operation conflict')
      continue
    }
    operations.set(key, body)
    const post = delta => ledger.push({ key, order: id, delta })
    if (kind === 'open') {
      const offer = catalog.get(sku)?.[edition - 1]
      requirePilot(offer?.price, 'unknown offer')
      const seller = offer.days ? null : creator
      const cut = seller ? Math.floor(offer.price * 80 / 100) : 0
      const order = { id, sku, buyer, seller, edition, ...offer, cut, state: 'pending', refunded: 0, settled: 0 }
      saleable(order)
      orders.set(id, order)
      continue
    }
    const order = orders.get(id)
    requirePilot(order, 'missing order')
    if (kind === 'cancel') {
      requirePilot(order.state === 'pending', 'cannot cancel')
      order.state = 'cancelled'
    } else if (kind === 'pay') {
      requirePilot(order.state === 'pending' && amount === order.price, 'invalid payment')
      saleable(order)
      if (order.days) {
        const prior = plans(order.buyer)
        requirePilot(!prior.some(o => o.refund), 'membership under review')
        order.start = Math.max(day, ...prior.map(o => o.end))
        order.end = order.start + order.days
      }
      order.state = 'paid'
      post({ gross: amount, cut: order.cut })
    } else if (kind === 'refund') {
      requirePilot(order.state === 'paid' && amount <= order.price - order.refunded, 'invalid refund')
      if (order.days) requirePilot(!plans(order.buyer).some(o => o.end > order.end), 'refund latest plan first')
      const hold = reversed(order, order.refunded + amount) - reversed(order, order.refunded)
      order.refund = { ref, amount, hold }
      order.state = 'refunding'
      post({ hold })
    } else if (kind === 'approve' || kind === 'deny') {
      requirePilot(order.refund?.ref === ref, 'missing refund request')
      const { hold, amount: requested } = order.refund
      if (kind === 'approve') order.refunded += requested
      order.state = order.refunded === order.price ? 'refunded' : 'paid'
      delete order.refund
      post({ hold: -hold, ...(kind === 'approve' && { refunded: requested, reversed: hold }) })
    } else if (kind === 'reserve') {
      requirePilot(order.seller && live(order) && !order.reserve && available(order) >= amount &&
        sellerBalance() >= amount, 'insufficient balance')
      order.reserve = { ref, amount }
      post({ pending: amount })
    } else {
      requirePilot(order.reserve?.ref === ref, 'missing settlement request')
      const reserved = order.reserve.amount
      if (kind === 'settle') {
        requirePilot(available(order) >= 0 && sellerBalance() >= 0, 'insufficient balance')
        order.settled += reserved
      }
      delete order.reserve
      post({ pending: -reserved, ...(kind === 'settle' && { settled: reserved }) })
    }
  }
  function sellerBalance() {
    return all().filter(o => o.seller === creator && (live(o) || o.state === 'refunded'))
      .reduce((sum, o) => sum + available(o), 0)
  }

  // Expose only copies for the audit. Reading a purchase never accepts caller-
  // supplied code, a grant, an order state or a replacement catalogue.
  const audit = { orders: structuredClone(all()), ledger }
  const rows = reconcilePilot(audit)
  requirePilot(rows.reduce((sum, row) => sum + row.balance, 0) === sellerBalance(), 'seller balance mismatch')
  return { mode: pilotMode, day, ...audit, rows, balance: sellerBalance(), read }

  function read(actor, sku, edition, channel) {
    const missing = { status: 404 }
    const item = listings.get(sku)
    if (!item || item.hidden || !Number.isInteger(edition) || edition < 1 || edition > item.edition) return missing
    const work = catalog.get(sku)[edition - 1]
    if (work.days) return missing
    const listed = item.listed && edition === item.edition
    const active = buyers.includes(actor) && !suspended.has(actor)
    const bought = active && all().some(o => o.sku === sku && o.edition === edition && o.buyer === actor && live(o))
    const member = active && listed && work.included &&
      plans(actor).some(o => o.state === 'paid' && o.start <= day && day < o.end)
    if (!listed && !bought && actor !== creator) return missing
    const unlocked = !work.price || actor === creator || bought || member
    if (!unlocked) return channel === 'detail' ? { status: 200, sku, edition, unlocked: false } : missing
    const code = 'export const fixture = "' + sku + '@' + edition + '"'
    const open = listed && !work.price && work.license === 'MIT'
    if (channel === 'detail') return { status: 200, sku, edition, unlocked: true, code }
    if (channel === 'preview') return { status: 200, script: code }
    if (channel === 'download') return { status: 200, file: { content: code } }
    if (channel === 'remix' && open && (active || actor === creator)) {
      return { status: 200, credit: creator, license: work.license, originalEdition: edition, code }
    }
    if (channel === 'ai' && open && work.ai) return { status: 200, files: [code] }
    return missing
  }
}

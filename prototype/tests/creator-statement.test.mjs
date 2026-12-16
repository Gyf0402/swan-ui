import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { day, foundation } from '../src/community-store.mjs'
import { openMarket } from '../src/demo-commerce.mjs'
import { openOperations } from '../src/operations.mjs'

const midnight = Date.parse('2026-06-02T00:00:00+08:00')
const creator = { id: 'artist', name: '创作者' }
const buyer = { id: 'private-buyer', name: '购买者' }
const operator = { id: 'operator', name: '运营' }

function fixture(t) {
  let now = midnight - 60_000
  t.mock.method(Date, 'now', () => now)
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT); CREATE TABLE sessions(account TEXT)')
  for (const actor of [creator, buyer, operator]) db.prepare('INSERT INTO accounts VALUES(?,?)').run(actor.id, actor.name)
  const ops = openOperations({ db, file: ':memory:' })
  ops.bootstrap(operator.id)
  db.exec(`CREATE TABLE ops.works(id TEXT PRIMARY KEY,owner TEXT,creator TEXT);
    INSERT INTO ops.works VALUES('switch','artist','designer')`)
  const studio = { detail: () => ({ title: '开关', price: 1990, published: 1 }) }
  const ctx = foundation({ db, ops, studio, demo: true, check: assert.ok })
  ctx.run("INSERT INTO ops.badges VALUES('artist','approved','','','',?,NULL)", now)
  const market = openMarket(ctx)
  const account = () => market.handle(creator)
  function purchase() {
    const { id } = market.handle(buyer, { action: 'order', sku: 'switch', expected: 1990 })
    market.handle(buyer, { action: 'pay', id, confirmDemo: true })
    return id
  }
  const refund = (id, amount) => market.handle(buyer, { action: 'refund', id, amount, note: '买家私人备注' })
  const decide = (type, id, action = 'approve', reason = '买家审核信息') => market.admin(operator, { action, type, id, reason })
  function sale(id, paid, state = 'paid', returned = null, seller = creator.id) {
    ctx.run(`INSERT INTO ops.orders(id,buyer,seller,sku,title,kind,price,cut,duration,created,paid,returned,state,edition)
      VALUES(?,?,?,?, '历史作品','component',100,80,0,?,?,?,?,1)`,
      id, buyer.id, seller, id, (paid || now) - 1, paid, returned, state)
  }
  return { account, purchase, refund, decide, sale, market, run: ctx.run, at: time => { now = time } }
}

test('创作者账单按批准时间拆分多次退款，保留全额退款销售与原始分成', t => {
  const { account, purchase, refund, decide, market, at } = fixture(t)
  const id = purchase()
  refund(id, 501)
  const frozen = account()
  assert.equal(frozen.statement.reversed, 0)
  assert.equal(frozen.statement.total, 1)
  assert.deepEqual(frozen.statement.entries[0], {
    id, kind: 'sale', title: '开关', amount: 1990, fee: 398, share: 1592,
    at: midnight - 60_000, state: 'refunding', note: '', frozen: 400
  })
  assert.equal(frozen.balance.available, 1192)
  at(midnight)
  decide('refund', id)
  refund(id, 499)
  at(midnight + day)
  decide('refund', id)
  const { balance, statement } = account()
  assert.equal(statement.refunded, 1000)
  assert.equal(statement.reversed, 800)
  assert.equal(statement.fees, 198)
  assert.equal(statement.paid - statement.refunded - statement.fees, balance.earned)
  assert.equal(statement.shareBeforeRefunds - statement.reversed, balance.earned)
  assert.deepEqual(statement.entries.slice(0, 2).map(e => [e.kind, e.at, e.amount, e.share, e.fee]), [
    ['refund', midnight + day, 499, 400, 99], ['refund', midnight, 501, 400, 101]
  ])
  refund(id, 990)
  at(midnight + day + 1)
  decide('refund', id)
  const full = account()
  assert.equal(full.balance.earned, 0)
  assert.equal(full.balance.reversed, 0)
  const { days, entries, ...totals } = full.statement
  assert.deepEqual(totals, {
    paid: 1990, refunded: 1990, shareBeforeRefunds: 1592, reversed: 1592, fees: 0, salesCount: 1, total: 4
  })
  assert.equal(new Set(entries.map(e => e.id)).size, 4)
  assert.deepEqual(days, [
    { day: '2026-06-01', paid: 1990, income: 1592, refund: 0, payout: 0 },
    { day: '2026-06-02', paid: 0, income: 0, refund: 400, payout: 0 },
    { day: '2026-06-03', paid: 0, income: 0, refund: 1192, payout: 0 }
  ])
  assert.doesNotMatch(JSON.stringify(full.statement), /private-buyer|买家/)
  assert.equal(market.handle(buyer).statement.total, 0)
})

test('提现列表按申请时间排序，趋势只在完成当天计入已结算金额', t => {
  const { account, purchase, refund, decide, market, at } = fixture(t)
  const id = purchase()
  const withdraw = amount => market.handle(creator, { action: 'withdraw', amount, note: '我的备注' }).payouts[0].id
  at(midnight)
  const done = withdraw(600)
  at(midnight + 1)
  const rejected = withdraw(100)
  at(midnight + 2)
  const pending = withdraw(200)
  decide('payout', rejected, 'deny', '资料待补全')
  at(midnight + day)
  decide('payout', done, 'approve', '已通过')
  const { statement, balance } = account()
  assert.equal(balance.available, 792)
  assert.deepEqual(statement.entries.slice(0, 3).map(e => [e.id, e.kind, e.state, e.amount, e.at, e.note]), [
    [pending, 'payout', 'pending', 200, midnight + 2, '我的备注'],
    [rejected, 'payout', 'rejected', 100, midnight + 1, '资料待补全'],
    [done, 'payout', 'done', 600, midnight, '已通过']
  ])
  assert.deepEqual(statement.days, [
    { day: '2026-06-01', paid: 1990, income: 1592, refund: 0, payout: 0 },
    { day: '2026-06-03', paid: 0, income: 0, refund: 0, payout: 600 }
  ])
  refund(id, 1990)
  decide('refund', id)
  const afterRefund = account()
  assert.equal(afterRefund.balance.available, -800)
  assert.equal(afterRefund.balance.withdrawable, 0)
  assert.equal(afterRefund.statement.days.at(-1).payout, 600)
})

test('历史退款按订单核对，缺少批准时间的差额不计入日期趋势', t => {
  const { account, sale, run, at } = fixture(t)
  at(midnight + day)
  sale('legacy', midnight - 1, 'refunded', midnight)
  sale('partial', midnight - 2)
  run(`INSERT INTO ops.market_orders_extra(orderId,listPrice,refunded,refundCut,reason,meta,updated)
    VALUES('partial',100,50,40,'','{}',?)`, midnight + 10)
  run(`INSERT INTO ops.market_ledger(eventKey,kind,orderId,amount,cut,created)
    VALUES('first','refund-approved','partial',30,24,?),('bad','refund-approved','partial',90,72,?)`,
    midnight + 1, midnight + 2)
  const { statement, balance } = account()
  assert.deepEqual(statement.entries.filter(e => e.kind === 'refund').map(e => [e.at, e.amount, e.share]), [
    [midnight + 1, 30, 24], [midnight, 100, 80], [0, 20, 16]
  ])
  assert.equal(statement.refunded, 150)
  assert.equal(statement.reversed, 120)
  assert.equal(statement.days.at(-1).refund, 104)
  assert.equal(statement.fees, balance.platformFee)
  assert.equal(statement.shareBeforeRefunds - statement.reversed, balance.earned)
})

test('明细上限不截断总数和累计金额，按北京自然日保留最近 90 天', t => {
  const { account, sale, at } = fixture(t)
  at(midnight + 10_000)
  const start = midnight - 89 * day
  sale('old', start - 1)
  sale('first', start)
  for (let i = 0; i < 202; i++) sale('sale-' + i, midnight + i)
  sale('other', midnight, 'paid', null, 'another-artist')
  sale('cancelled', null, 'cancelled')
  sale('unpaid', null, 'pending')
  const { statement, sales } = account()
  assert.equal(sales.length, 150)
  assert.equal(statement.salesCount, 204)
  assert.equal(statement.total, 204)
  assert.equal(statement.paid, 20400)
  assert.equal(statement.shareBeforeRefunds, 16320)
  assert.equal(statement.entries.length, 200)
  assert.equal(statement.entries[0].id, 'sale-201')
  assert.equal(statement.entries.at(-1).id, 'sale-2')
  assert.deepEqual(statement.days, [
    { day: '2026-03-05', paid: 100, income: 80, refund: 0, payout: 0 },
    { day: '2026-06-02', paid: 20200, income: 16160, refund: 0, payout: 0 }
  ])
})

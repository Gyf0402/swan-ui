// All identifiers and prices below belong to the disposable #61 catalogue.
export function mockEvents(steps) {
  return steps.map((step, i) => ({
    namespace: 'demo61', adapter: 'mock', id: 'demo61:e-' + (i + 1), seq: i + 1, ...step
  }))
}

const alice = 'demo61:alice', bob = 'demo61:bob', panel = 'demo61:panel'
const open = { kind: 'open', order: 'demo61:first', buyer: alice, sku: panel, edition: 1 }
const pay = { kind: 'pay', order: open.order, amount: 1990 }
const paid = [open, pay]
const cancelled = [open, { kind: 'cancel', order: open.order }]
const membership = [
  { kind: 'open', order: 'demo61:plan', buyer: alice, sku: 'demo61:monthly', edition: 1 },
  { kind: 'pay', order: 'demo61:plan', amount: 2900 }
]
const pause = { kind: 'refund', order: 'demo61:plan', ref: 'demo61:pause', amount: 2900 }
const refund = { kind: 'refund', order: open.order, ref: 'demo61:part', amount: 500 }
const partial = [...paid, refund, { kind: 'approve', order: open.order, ref: refund.ref }]
const settled = [
  ...partial,
  { kind: 'reserve', order: open.order, ref: 'demo61:batch', amount: 600 },
  { kind: 'settle', order: open.order, ref: 'demo61:batch' }
]
const refunded = [
  ...settled,
  { kind: 'refund', order: open.order, ref: 'demo61:rest', amount: 1490 },
  { kind: 'approve', order: open.order, ref: 'demo61:rest' }
]
const upgrade = { kind: 'upgrade', sku: panel, edition: 2 }
const second = [
  { kind: 'open', order: 'demo61:second', buyer: alice, sku: panel, edition: 2 },
  { kind: 'pay', order: 'demo61:second', amount: 2333 }
]
const delist = { kind: 'delist', sku: panel }
const hide = { kind: 'hide', sku: panel }
const restore = { kind: 'restore', sku: panel }

// Reuse the same event prefixes in the access matrix and the financial audit.
export const auditSteps = [
  ...refunded,
  ...membership,
  pause, { kind: 'deny', order: pause.order, ref: pause.ref },
  upgrade, ...second,
  { kind: 'refund', order: 'demo61:second', ref: 'demo61:odd', amount: 501 },
  { kind: 'approve', order: 'demo61:second', ref: 'demo61:odd' },
  { kind: 'reserve', order: 'demo61:second', ref: 'demo61:reserve', amount: 200 },
  { kind: 'refund', order: 'demo61:second', ref: 'demo61:hold', amount: 100 },
  { ...open, order: 'demo61:cancelled', buyer: bob, edition: 2 },
  { kind: 'cancel', order: 'demo61:cancelled' }
]

// Expected result for detail, preview, download, remix and AI respectively.
// "summary" contains only public identifiers, "missing" is the full 404 envelope.
const locked = ['summary', 'missing', 'missing', 'missing', 'missing']
const entitled = ['source', 'source', 'source', 'missing', 'missing']
const blocked = ['missing', 'missing', 'missing', 'missing', 'missing']
const shared = ['source', 'source', 'source', 'source', 'source']
const manual = ['source', 'source', 'source', 'source', 'missing']
const guest = ['source', 'source', 'source', 'missing', 'source']

function sample(name, steps, expected, actor = alice, sku = panel, edition = 1) {
  return { name, actor, sku, edition, expected, events: mockEvents(steps) }
}

export const accessSamples = [
  sample('访客', [], locked, null),
  sample('作者', [], entitled, 'demo61:creator'),
  sample('无订单的运营人员', paid, locked, 'demo61:ops'),
  sample('其他买家', paid, locked, bob),
  sample('待付款', [open], locked),
  sample('已取消', cancelled, locked),
  sample('已购买', paid, entitled),
  sample('账号停用', [...paid, { kind: 'suspend', buyer: alice }], locked),
  sample('组件申请退款', [...paid, refund], entitled),
  sample('部分退款', partial, entitled),
  sample('结算后全退', refunded, locked),
  sample('会员有效', membership, entitled),
  sample('会员不含该组件', membership, locked, alice, 'demo61:solo'),
  sample('会员到期当天', [...membership, { kind: 'advance', day: 30 }], locked),
  sample('会员申请退款', [...membership, pause], locked),
  sample('会员退款驳回', [...membership, pause, { kind: 'deny', order: pause.order, ref: pause.ref }], entitled),
  sample('会员退款通过', [...membership, pause, { kind: 'approve', order: pause.order, ref: pause.ref }], locked),
  sample('会员暂停仍有单购', [...paid, ...membership, pause], entitled),
  sample('单购全退仍有会员', [...refunded, ...membership], entitled),
  sample('尚未发布的新版', paid, blocked, alice, panel, 2),
  sample('升级后取已购旧版', [...paid, upgrade], entitled),
  sample('升级后取未购新版', [...paid, upgrade], locked, alice, panel, 2),
  sample('新版单独购买', [...paid, upgrade, ...second], entitled, alice, panel, 2),
  sample('会员可用当前新版', [...membership, upgrade], entitled, alice, panel, 2),
  sample('会员不可取旧版', [...membership, upgrade], blocked),
  sample('作者停售后已购', [...paid, delist], entitled),
  sample('作者停售后会员', [...membership, delist], blocked),
  sample('版权隐藏后已购', [...paid, hide], blocked),
  sample('版权隐藏后作者', [hide], blocked, 'demo61:creator'),
  sample('恢复后已购', [...paid, hide, restore], entitled),
  sample('恢复不撤销作者停售', [delist, hide, restore], blocked),
  sample('免费且允许 AI', [], shared, alice, 'demo61:open'),
  sample('免费未授权 AI', [], manual, alice, 'demo61:manual'),
  sample('访客未登录二创', [], guest, null, 'demo61:open'),
  sample('免费作品版权隐藏', [{ ...hide, sku: 'demo61:open' }], blocked, alice, 'demo61:open'),
  sample('未知版本', paid, blocked, alice, panel, 99)
]

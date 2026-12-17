import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'

const file = new URL('../src/site/ops/invitations.tsx', import.meta.url)
const source = readFileSync(file, 'utf8')
const css = readFileSync(new URL('../src/site/ops/invitations.css', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'invitations.tsx', {
  jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' },
})

const now = 1_700_000_000_000
const batch = (id, more = {}) => ({ id, created:now - 1000, expires:now + 60_000, capacity:5, used:1, revoked:null, ...more })
const base = (entries = [batch('usable-a'), batch('usable-b')], more = {}) => ({
  now, enabled:true, seats:9, entries, ...more,
})
const strip = code => code.replace(/^import .*$/gm, '').replace(/^export /gm, '')

// Render Manager itself (a top-level declaration in the transformed module), with a
// tiny hook runtime so clicks, pending requests and focus calls can be observed.
async function fixture() {
  const slots = [], effectSlots = [], elements = [], effects = []
  const requests = [], focus = [], mounted = []
  let cursor = 0, effectCursor = 0
  const context = {
    element(type, props, ...children) { const el = { type, ...props, children }; elements.push(el); return el },
    fragment:'fragment',
    GlassButton:'button', GlassButtonGroup:'group', GlassButtonGroupItem:'item', GlassButtonGroupSeparator:'sep',
    SwanSelect:'select', Icon:'icon', Dialog:'dialog',
    request(url, body, account) {
      const pending = Promise.withResolvers()
      requests.push({ url, body, account, ...pending })
      return pending.promise
    },
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initial
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next }]
    },
    useRef(initial) {
      const index = cursor++
      return slots[index] ??= { current:initial }
    },
    useEffect(fn, deps) { effects.push({ index:effectCursor++, fn, deps }) },
  }
  runInNewContext(strip(code), context)
  assert.equal(typeof context.Manager, 'function')

  function fakeNode(el) {
    return {
      querySelector(selector) {
        return { focus() { focus.push({ batch:el['data-batch'], selector }) } }
      },
    }
  }
  function commit() {
    for (const old of mounted) old.ref(null)
    mounted.length = 0
    for (const el of elements) {
      if (typeof el.ref !== 'function') continue
      const node = fakeNode(el)
      el.ref(node)
      mounted.push({ ref:el.ref, node })
    }
  }
  function runEffects() {
    for (const effect of effects) {
      const previous = effectSlots[effect.index]
      if (previous && effect.deps?.every((value, index) => Object.is(value, previous.deps[index]))) continue
      previous?.cleanup?.()
      effectSlots[effect.index] = { deps:effect.deps, cleanup:effect.fn() }
    }
  }
  function render() {
    cursor = effectCursor = 0
    elements.length = 0
    effects.length = 0
    const tree = context.Manager({ account:'owner', close() {} })
    commit()
    runEffects()
    return tree
  }
  async function settle(value) {
    if (value instanceof Error) requests.at(-1).reject(value)
    else requests.at(-1).resolve(value)
    await new Promise(resolve => setImmediate(resolve))
    return render()
  }
  const items = () => elements.filter(el => el.type === 'item')
  return {
    context, requests, focus, render, settle,
    trigger: id => elements.find(el => el['data-iv-revoke'] === id),
    triggers: () => elements.filter(el => el['data-iv-revoke'] !== undefined),
    group: () => elements.find(el => el.type === 'group' && String(el.className).includes('iv-confirm')),
    item: label => items().find(el => el.children.join('') === label),
    all: type => elements.filter(el => el.type === type),
  }
}

async function opened() {
  const app = await fixture()
  app.render()
  assert.equal(app.requests.length, 1)
  await app.settle(base())
  return app
}

function escapeRow(app, id) {
  const row = app.all('div').find(el => el['data-batch'] === id)
  let prevented = false, stopped = false
  row.onKeyDown({
    key:'Escape',
    preventDefault() { prevented = true },
    stopPropagation() { stopped = true },
  })
  assert.ok(prevented && stopped, 'Esc 应留在当前行，避免关闭管理弹窗')
  app.render()
}

test('撤回只提交一次，请求期间按 Esc 保留确认组，成功后移除该行入口', async () => {
  const app = await opened()
  assert.equal(app.requests.length, 1)
  assert.deepEqual(app.triggers().map(el => el['data-iv-revoke']), ['usable-a', 'usable-b'])

  app.trigger('usable-a').onClick()
  app.render()
  assert.equal(app.requests.length, 1)
  assert.equal(app.trigger('usable-a'), undefined)
  assert.equal(app.group().disabled, false)
  assert.equal(app.group()['aria-label'], '撤回邀请')
  assert.deepEqual(app.focus.at(-1), { batch:'usable-a', selector:'.iv-confirm button' })

  app.item('取消').onClick()
  app.render()
  assert.equal(app.requests.length, 1)
  assert.equal(app.group(), undefined)
  assert.deepEqual(app.focus.at(-1), { batch:'usable-a', selector:'[data-iv-revoke]' })

  // Two presses in one tick must still be one request for the open batch.
  app.trigger('usable-a').onClick()
  app.render()
  app.item('确认撤回').onClick()
  app.item('确认撤回').onClick()
  assert.equal(app.requests.length, 2)
  assert.equal(app.requests[1].body.action, 'revoke')
  assert.equal(app.requests[1].body.id, 'usable-a')
  assert.equal(app.requests[1].account, 'owner')
  assert.equal(app.requests.filter(row => row.body?.action === 'revoke').length, 1)

  app.render()
  assert.equal(app.group().disabled, true)
  assert.ok(app.triggers().every(el => el.disabled === true))
  const focusCount = app.focus.length
  escapeRow(app, 'usable-a')
  assert.equal(app.group()?.disabled, true)
  assert.equal(app.trigger('usable-a'), undefined)
  assert.equal(app.focus.length, focusCount)

  await app.settle(base([batch('usable-a', { revoked:now }), batch('usable-b')]))
  assert.equal(app.group(), undefined)
  assert.equal(app.trigger('usable-a'), undefined)
  assert.equal(app.trigger('usable-b').disabled, false)
  assert.equal(app.focus.length, focusCount)
  assert.equal(app.requests.filter(row => row.body?.action === 'revoke').length, 1)
})

test('确认后立即按 Esc 不收起确认组，撤回失败后可按 Esc 取消并回焦', async () => {
  const app = await opened()
  app.trigger('usable-b').onClick()
  app.render()
  app.item('确认撤回').onClick()
  // The request has started but React has not yet rendered the disabled toolbar.
  escapeRow(app, 'usable-b')
  assert.equal(app.group()?.disabled, true)
  assert.equal(app.trigger('usable-b'), undefined)
  assert.deepEqual(app.focus.at(-1), { batch:'usable-b', selector:'.iv-confirm button' })

  await app.settle(new Error('撤回失败'))
  assert.equal(app.all('p').find(el => el.role === 'alert')?.children[0], '撤回失败')
  assert.equal(app.group()?.disabled, false)
  assert.equal(app.trigger('usable-b'), undefined)
  escapeRow(app, 'usable-b')
  assert.equal(app.group(), undefined)
  assert.equal(app.trigger('usable-b').disabled, false)
  assert.deepEqual(app.focus.at(-1), { batch:'usable-b', selector:'[data-iv-revoke]' })
  assert.equal(app.requests.filter(row => row.body?.action === 'revoke').length, 1)
})

test('快速切换批次仍只有一个确认组，焦点跟随新批次，取消后回到该行按钮', async () => {
  const app = await opened()
  app.trigger('usable-a').onClick()
  app.render()
  app.trigger('usable-b').onClick()
  app.render()
  assert.equal(app.requests.length, 1)
  assert.equal(app.all('group').filter(el => String(el.className).includes('iv-confirm')).length, 1)
  assert.equal(app.trigger('usable-b'), undefined)
  assert.deepEqual(app.focus.at(-1), { batch:'usable-b', selector:'.iv-confirm button' })

  // Escape on the open row collapses it without a request and restores focus.
  app.render()
  escapeRow(app, 'usable-b')
  assert.equal(app.group(), undefined)
  assert.equal(app.requests.length, 1)
  assert.deepEqual(app.focus.at(-1), { batch:'usable-b', selector:'[data-iv-revoke]' })

  app.trigger('usable-a').onClick()
  app.render()
  app.item('取消').onClick()
  app.render()
  assert.equal(app.trigger('usable-a').disabled, false)
})

test('只有可使用批次有入口：已满、已过期、已撤回不出现，展示新码时保持禁用', async () => {
  const app = await fixture()
  app.render()
  await app.settle(base([
    batch('usable-a'),
    batch('full-b', { used:5 }),
    batch('expired-c', { expires:now }),
    batch('revoked-d', { revoked:now - 1 }),
  ]))
  assert.deepEqual(app.triggers().map(el => el['data-iv-revoke']), ['usable-a'])
  assert.equal(app.all('group').length, 0)

  const issued = await fixture()
  issued.render()
  await issued.settle(base([batch('usable-a')], { issued:{ id:'usable-a', code:'SWAN-CODE' } }))
  assert.equal(issued.trigger('usable-a').disabled, true)
  assert.equal(issued.group(), undefined)
  issued.trigger('usable-a').onClick()
  issued.render()
  assert.equal(issued.group(), undefined)
})

test('操作格固定高度、窄屏不挤压，撤回入口与刷新同为小型玻璃按钮', () => {
  assert.match(css, /\.iv-line\{[^}]*84px[^}]*\}/)
  assert.match(css, /\.iv-line>div\.iv-actions\{[^}]*display:flex[^}]*min-height:66px[^}]*padding:0 8px 0 0[^}]*\}/)
  assert.doesNotMatch(css, /\.iv-line>div:last-child[^{]*\{[^}]*padding-right:6px/)
  assert.match(css, /@media\(max-width:540px\)\{[\s\S]*\.iv-line \.iv-confirm button\{[^}]*font-size:12px[^}]*\}/)
  assert.match(source, /<GlassButton size="sm" className="iv-trigger iv-revoke"/)
  assert.match(source, /<GlassButtonGroup className="iv-confirm ops-toolbar" size="sm" tempo="quick" orientation="vertical"/)
  assert.doesNotMatch(source, /className="iv-trigger"[^>]*onClick=\{\(\)=>ask\(row\.id\)\}/)
  assert.match(css, /\.iv-list \.ops-toolbar button:last-child\{color:var\(--kind-removed\)\}/)
})

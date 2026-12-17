import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPageCopy } from '../src/site/copy-page.ts'

const markdown = () => Promise.resolve('# Button')
const denied = async () => { throw new Error('Denied') }

test('a failed write clears the previous checkmark and stays visible past its timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const states = []
  const page = createPageCopy(status => states.push(status))
  const blocked = { writeText: denied }
  await page.copy(markdown(), blocked)
  assert.equal(states.at(-1), 'copyFailed')
  await page.copy(markdown(), { writeText: async () => {} })
  assert.equal(states.at(-1), 'copied')
  const next = page.copy(markdown(), blocked)
  assert.equal(states.at(-1), null)
  await next
  t.mock.timers.tick(2000)
  assert.equal(states.at(-1), 'copyFailed')
  await page.copy(markdown(), undefined)
  assert.equal(states.at(-1), 'copyFailed')
})

test('a fresh success gets its full timeout, and disposal cancels it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const states = []
  const page = createPageCopy(status => states.push(status))
  const clipboard = { writeText: async () => {} }
  await page.copy(markdown(), clipboard)
  t.mock.timers.tick(1000)
  await page.copy(markdown(), clipboard)
  t.mock.timers.tick(1000)
  assert.equal(states.at(-1), 'copied')
  t.mock.timers.tick(400)
  assert.equal(states.at(-1), null)
  await page.copy(markdown(), clipboard)
  page.dispose()
  t.mock.timers.tick(2000)
  assert.equal(states.at(-1), 'copied')
})

test('an older completion cannot overwrite the latest failure or start a late fallback', async () => {
  const states = []
  const page = createPageCopy(status => states.push(status))
  const pending = Promise.withResolvers()
  let writes = 0
  const started = Promise.withResolvers()
  const old = page.copy(markdown(), {
    writeText() {
      started.resolve()
      return pending.promise
    },
  })
  await started.promise
  await page.copy(markdown(), { writeText: denied })
  pending.resolve()
  await old
  assert.equal(states.at(-1), 'copyFailed')
  const late = Promise.withResolvers()
  const copy = page.copy(late.promise, { writeText: async () => { writes++ } })
  page.dispose()
  late.resolve('# Previous page')
  await copy
  assert.equal(writes, 0)
})

test('code blocks write plain text immediately and ignore stale success, failure and an unmounted result', async () => {
  const states = []
  const copier = createPageCopy(value => states.push(value))
  const calls = []
  const pending = Promise.withResolvers()
  const delayed = copier.copy('pnpm add example', {
    writeText(value) { calls.push(value); return pending.promise },
  })
  assert.deepEqual(calls, ['pnpm add example'])
  await copier.copy('npm i example', { writeText: denied })
  assert.equal(states.at(-1), 'copyFailed')
  pending.resolve()
  await delayed
  assert.equal(states.at(-1), 'copyFailed')
  const slow = Promise.withResolvers()
  const stale = copier.copy('old', { writeText: () => slow.promise })
  await copier.copy('new', { writeText: async () => {} })
  slow.reject(new Error('denied'))
  await stale
  assert.equal(states.at(-1), 'copied')
  const last = copier.copy('other', { writeText: async () => {} })
  copier.dispose()
  await last
  assert.equal(states.at(-1), null)
})

test('a pending Markdown blob is handed off synchronously, with a plain-text fallback', async t => {
  const original = globalThis.ClipboardItem
  globalThis.ClipboardItem = class {
    constructor(data) { this.text = data['text/plain'] }
  }
  t.after(() => {
    if (original) globalThis.ClipboardItem = original
    else delete globalThis.ClipboardItem
  })
  const states = []
  const page = createPageCopy(status => states.push(status))
  t.after(page.dispose)
  let blob
  const plain = []
  const clipboard = { write: async ([item]) => { blob = item.text; await blob }, writeText: async s => plain.push(s) }
  const pending = Promise.withResolvers()
  const copy = page.copy(pending.promise, clipboard)
  assert.ok(blob instanceof Promise)
  pending.resolve('# Button')
  await copy
  assert.equal(await (await blob).text(), '# Button')
  assert.equal(states.at(-1), 'copied')
  assert.deepEqual(plain, [])
  await page.copy(markdown(), { ...clipboard, write: denied })
  assert.deepEqual(plain, ['# Button'])
  assert.equal(states.at(-1), 'copied')
  const attempts = []
  await page.copy(markdown(), {
    write() { attempts.push('write'); return denied() },
    writeText() { attempts.push('writeText'); return denied() },
  })
  assert.deepEqual(attempts, ['write', 'writeText'])
  assert.equal(states.at(-1), 'copyFailed')
  await page.copy(Promise.reject(new Error('404')), clipboard)
  assert.equal(states.at(-1), 'markdownFailed')
  assert.deepEqual(plain, ['# Button'])
})


test('failed Markdown never reaches writeText, even without ClipboardItem support', async () => {
  const states = []
  let writes = 0
  const page = createPageCopy(status => states.push(status))
  await page.copy(Promise.reject(new Error('offline')), { writeText: async () => { writes++ } })
  assert.equal(states.at(-1), 'markdownFailed')
  assert.equal(writes, 0)
})

test('setup copy keeps only the last action and expires both outcomes after 1700 ms', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const states = []
  const setup = createPageCopy(status => states.push(status), 1700)
  const first = Promise.withResolvers()
  const old = setup.copy('command', { writeText: () => first.promise })
  await setup.copy('configuration', { writeText: async () => {} })
  t.mock.timers.tick(900)
  first.reject(new Error('late denial'))
  await old
  assert.deepEqual(states, [null, null, 'copied'])
  t.mock.timers.tick(799)
  assert.equal(states.at(-1), 'copied')
  t.mock.timers.tick(1)
  assert.equal(states.at(-1), null)

  await setup.copy('configuration', { writeText: denied })
  t.mock.timers.tick(1699)
  assert.equal(states.at(-1), 'copyFailed')
  t.mock.timers.tick(1)
  assert.equal(states.at(-1), null)

  const pending = Promise.withResolvers()
  const previous = setup.copy('first client', { writeText: () => pending.promise })
  setup.dispose()
  const count = states.length
  pending.resolve()
  await previous
  t.mock.timers.tick(2000)
  assert.equal(states.length, count)
})

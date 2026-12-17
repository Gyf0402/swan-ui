import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playbackQueue, cardDemo } from '../src/site/collection/preview-playback.ts'

test('a swipe or a short hover never runs a demo', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const q = playbackQueue()
  const release = () => assert.fail('a pending demo was never mounted')
  q.request(() => assert.fail('short visit must only show the poster'), release)
  t.mock.timers.tick(319)
  q.leave(release)
  t.mock.timers.tick(500)
})

test('only one card plays, and an old unmount cannot cancel a newer request', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const q = playbackQueue()
  const log = []
  const a = () => log.push('-a')
  const b = () => log.push('-b')
  q.request(() => log.push('+a'), a)
  t.mock.timers.tick(320)
  q.request(() => log.push('superseded'), () => {})
  t.mock.timers.tick(100)
  q.request(() => log.push('+b'), b)
  t.mock.timers.tick(319)
  assert.deepEqual(log, ['+a'])
  t.mock.timers.tick(1)
  q.leave(a)
  q.leave(b)
  q.leave(b)
  assert.deepEqual(log, ['+a', '-a', '+b', '-b'])
})

test('a leaving card releases a running demo without clearing another card’s timer', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const q = playbackQueue()
  const log = []
  const a = () => log.push('-a')
  q.request(() => log.push('+a'), a)
  t.mock.timers.tick(320)
  q.request(() => log.push('+b'), () => log.push('-b'))
  q.leave(a)
  t.mock.timers.tick(320)
  assert.deepEqual(log, ['+a', '-a', '+b'])
})

test('playback requires an explicitly reviewed built-in example', () => {
  assert.equal(cardDemo('switch'), true)
  assert.equal(cardDemo('glass-slide-to-confirm-mirror'), true)
  for (const name of ['', 'constructor', 'new-glass-demo', 'switch?demo=other', '21st-example']) {
    assert.equal(cardDemo(name), false)
  }
})

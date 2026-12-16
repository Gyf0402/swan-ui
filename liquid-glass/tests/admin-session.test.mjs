import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminSessionGuard } from '../src/site/ops/api.ts'

test('已登录状态下短暂断网不会卸载工作台，网络恢复后同步最新会话', async () => {
  const staff = { id: 'u1', name: '运营', role: 'owner' }
  const updated = { id: 'u1', name: '运营', role: 'owner', permissions: ['dashboard.read'] }
  let step = 0
  let current = undefined
  let fatal = false
  const guard = createAdminSessionGuard(
    async () => {
      step += 1
      if (step === 1) return { user: staff }
      if (step === 2) throw new Error('network down')
      return { user: updated }
    },
    user => { current = user },
    failed => { fatal = failed },
  )

  await guard.check()
  assert.deepEqual(current, staff)
  assert.equal(fatal, false)

  await guard.check()
  assert.deepEqual(current, staff)
  assert.equal(fatal, false)

  await guard.check()
  assert.deepEqual(current, updated)
  assert.equal(fatal, false)
})

test('会话确实失效时及时退出，登录前慢请求不会覆盖新会话，首次失败仍报错', async () => {
  let resolveSlow
  let current = undefined
  let fatal = false
  let mode = 'slow'
  const guard = createAdminSessionGuard(
    () => {
      if (mode === 'slow') return new Promise(resolve => { resolveSlow = resolve })
      if (mode === 'expired') return Promise.resolve({ user: null })
      return Promise.reject(new Error('offline'))
    },
    user => { current = user },
    failed => { fatal = failed },
  )

  const slow = guard.check()
  const admin = { id: 'u2', name: '站长', role: 'owner' }
  guard.set(admin)
  resolveSlow({ user: null })
  await slow
  assert.deepEqual(current, admin)
  assert.equal(fatal, false)

  mode = 'expired'
  await guard.check()
  assert.equal(current, null)
  assert.equal(fatal, false)

  let initialFatal = false
  const cold = createAdminSessionGuard(
    () => Promise.reject(new Error('offline')),
    () => {},
    failed => { initialFatal = failed },
  )
  await cold.check()
  assert.equal(initialFatal, true)
})

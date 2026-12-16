import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRoutes, routes } from './routes.mjs'

test('清单与路由、方法、权限及动作分发一致', () => {
  const result = checkRoutes()
  assert.equal(result.api, 79)
  assert.equal(result.other, 3)
})

test('漏路径、错误方法、越权描述及漏动作会导致校验失败', () => {
  function changed(path, patch) {
    return routes.map(row => row.path === path ? { ...row, ...patch } : row)
  }
  assert.throws(() => checkRoutes(routes.filter(row => row.path !== '/api/sites/:id/concept')), /路径清单/)
  assert.throws(() => checkRoutes(changed('/api/roadmap', { methods: ['GET', 'HEAD'] })), /方法/)
  assert.throws(() => checkRoutes(changed('/api/admin/users', { auth: 'owner' })), /后台权限/)
  assert.throws(() => checkRoutes(changed('/api/desk', { actions: ['save'] })), /action/)
})

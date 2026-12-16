import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyAccess } from '../../tools/pilot/access/run.mjs'
import { createAccessReader } from '../src/access-pilot.mjs'

test('权限与发布回归按 #53 校验方法和动作，两个独立库的 HTTP 行为和通知、审核记录一致', async () => {
  const result = await verifyAccess({ port: Number(process.env.SWAN_ACCESS_TEST_PORT ?? 0) })
  assert.deepEqual(result.batches, ['identity', 'account', 'community', 'operations'])
  assert.equal(result.differences, 0)
  assert.ok(result.reads['/api/me'] > 0)
  assert.ok(result.reads['/api/creator'] > 0)
})

test('候选入口保留旧账号的资源名映射，互动、社区聚合和所有写入口仍由原服务处理', () => {
  const reader = createAccessReader({
    db: { prepare: () => null },
    platform: { roles: { effective: id => ({
      id, name: '旧版编辑', base: 'editor', roles: ['editor'], permissions: ['audit.read'], staff: true,
    }) } },
    library: {
      names(ids) {
        assert.deepEqual(ids, ['external', 'hidden'])
        return { external: '老收藏' }
      },
      visible: id => id !== 'hidden',
    },
    check: assert.ok,
  })
  const params = new URLSearchParams()
  for (const path of ['/api/state', '/api/desk', '/api/studio', '/api/admin/roles', '/api/admin/review']) {
    assert.equal(reader.accepts(path, params), false)
  }
  for (const id of ['community', 'work:sw-00000000000000000000', '', 'bad-handle']) {
    assert.equal(reader.accepts('/api/creator', new URLSearchParams({ id })), false)
  }
  const state = { saved: ['external', 'hidden'], recent: ['hidden'] }
  const viewer = { id: 'legacy', state: JSON.stringify({ ...state, _desk: { folders: ['private'] } }) }
  const me = reader.read('/api/me', params, viewer)
  assert.equal(me.user.role, 'editor')
  assert.deepEqual(me.state, state)
  assert.deepEqual(me.names, { external: '老收藏' })
  assert.deepEqual(me.unavailable, ['hidden'])
})

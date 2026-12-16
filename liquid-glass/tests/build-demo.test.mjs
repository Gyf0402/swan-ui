import test from 'node:test'
import assert from 'node:assert/strict'
import { DEMO_ORIGIN, buildDemoEnv } from '../scripts/build-demo.mjs'

test('buildDemoEnv 仅在子进程环境设置 4196 演示来源，不污染父进程环境变量', () => {
  const parent = { PATH: '/usr/bin', SWAN_PUBLIC_ORIGIN: 'https://swan.example.com' }
  const child = buildDemoEnv(parent)

  assert.equal(DEMO_ORIGIN, 'http://127.0.0.1:4196')
  assert.equal(child.SWAN_PUBLIC_ORIGIN, 'http://127.0.0.1:4196')
  assert.equal(child.PATH, '/usr/bin')
  assert.equal(parent.SWAN_PUBLIC_ORIGIN, 'https://swan.example.com')

  const cleanParent = {}
  const child2 = buildDemoEnv(cleanParent)
  assert.equal(child2.SWAN_PUBLIC_ORIGIN, 'http://127.0.0.1:4196')
  assert.equal('SWAN_PUBLIC_ORIGIN' in cleanParent, false)
})

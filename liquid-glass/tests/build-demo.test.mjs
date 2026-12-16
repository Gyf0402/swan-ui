import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { DEMO_ORIGIN, buildDemoEnv, runDemoBuild } from '../scripts/build-demo.mjs'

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

for (const [scenario, verify, expected] of [
  ['成功', { status: 0 }, 0],
  ['失败', { status: 7 }, 7],
  ['被信号中断', { status: null, signal: 'SIGTERM' }, 1],
]) {
  test(`静态校验${scenario}时演示构建返回 ${expected}`, () => {
    const cwd = resolve('demo-fixture')
    const calls = []
    const status = runDemoBuild(cwd, {}, (command, args, options) => {
      assert.equal(command, process.execPath)
      assert.equal(options.cwd, cwd)
      assert.equal(options.env.SWAN_PUBLIC_ORIGIN, DEMO_ORIGIN)
      calls.push(args)
      return calls.length === 1 ? { status: 0 } : verify
    })
    assert.deepEqual(calls, [
      [resolve(cwd, 'node_modules/vite/bin/vite.js'), 'build'],
      [resolve(cwd, 'scripts/verify-static-build.mjs')],
    ])
    assert.equal(status, expected)
  })
}

test('演示环境下中英文首页的规范链接和分享链接均指向 4196', () => {
  execFileSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict'
    import { alternateLinks, shareMeta } from './src/site/i18n.ts'
    for (const [locale, url] of [['zh', 'http://127.0.0.1:4196/'], ['en', 'http://127.0.0.1:4196/en']]) {
      assert.equal(alternateLinks('/', locale).find(link => link.rel === 'canonical').href, url)
      assert.equal(shareMeta('/', locale).find(meta => meta.property === 'og:url').content, url)
    }
  `], { cwd: new URL('../', import.meta.url), env: buildDemoEnv() })
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { devReady } from './dev-ready.mjs'

test('本地开发只检查监听状态与源文件，未构建时也能通过，入口变动可恢复', async t => {
  const root = await mkdtemp(join(tmpdir(), 'swan-vite-ready-'))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  const src = join(root, 'src')
  const routes = join(src, 'routes')
  const local = join(routes, '{-$locale}')
  await mkdir(local, { recursive: true })
  const vite = { httpServer: { listening: true } }
  assert.equal(await devReady(vite, root), false)
  const entries = [join(src, 'router.tsx'), ...['__root', 'dashboard', 'admin'].map(name => join(routes, name + '.tsx')),
    ...['index', 'components.index', 'community'].map(name => join(local, name + '.tsx'))]
  for (const file of entries) await writeFile(file, 'export {}')
  assert.equal(await devReady(undefined, root), false)
  assert.equal(await devReady({ httpServer: null }, root), false)
  assert.equal(await devReady(vite, root), true)
  for (const file of entries) {
    await writeFile(file, '')
    assert.equal(await devReady(vite, root), false)
    await writeFile(file, 'export {}')
  }
  assert.equal(await devReady(vite, root), true)
  vite.httpServer.listening = false
  assert.equal(await devReady(vite, root), false)
})

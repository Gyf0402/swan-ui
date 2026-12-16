import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import {
  createLibrary,
  loadLibrary,
  MAX_LIBRARY_IMPORT_BYTES,
} from '../../liquid-glass/src/site/ai-handoff/local-library.ts'

const require = createRequire(import.meta.url)
const vscodeLibrary = require('../../integrations/swan-ai-vscode/lib/library.cjs')
const { activateWith } = require('../../integrations/swan-ai-vscode/extension.js')
const { createMockVscode } = require('../../integrations/swan-ai-vscode/tests/mock-vscode.cjs')

function memoryStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: k => { map.delete(k) },
    clear: () => { map.clear() },
  }
}

function buildNearLimitItems(noteCharsPerItem, count = 200) {
  const baseChunk = '天鹅设计备注✨'.repeat(Math.ceil(noteCharsPerItem / 7)).slice(0, noteCharsPerItem)
  return Array.from({ length: count }, (_, idx) => ({
    id: `item-${String(idx).padStart(3, '0')}`,
    title: `组件示例 ${idx}`,
    source: 'glass',
    note: baseChunk,
    addedAt: '2026-12-16T00:00:00.000Z',
  }))
}

test('临近 2 MiB（含中文与多字节字符）的个人库在网页与 VS Code 之间双向往返无损且重启可读', () => {
  // 构造 200 条记录，使缩进 JSON > 2 MiB 而紧凑 JSON <= 2 MiB
  const items = buildNearLimitItems(3445, 200)
  const canonical = {
    schema: 'swan-ai-library:1',
    items,
    settings: { target: 'codex', packageManager: 'pnpm' },
  }
  const prettyBytes = Buffer.byteLength(JSON.stringify(canonical, null, 2) + '\n', 'utf8')
  const compactText = JSON.stringify(canonical) + '\n'
  const compactBytes = Buffer.byteLength(compactText, 'utf8')
  assert.ok(prettyBytes > MAX_LIBRARY_IMPORT_BYTES, `pretty(${prettyBytes}) 应超出 2 MiB`)
  assert.ok(compactBytes <= MAX_LIBRARY_IMPORT_BYTES, `compact(${compactBytes}) 应在 2 MiB 内`)

  // 路径 A：VS Code 导入 -> VS Code 导出 -> 网页导入 -> 网页重载 -> 网页导出 -> VS Code 导入
  const vsImported = vscodeLibrary.parseLibraryBackup(compactText)
  const vsExported = vscodeLibrary.exportLibrary(vsImported)
  assert.ok(Buffer.byteLength(vsExported, 'utf8') <= MAX_LIBRARY_IMPORT_BYTES)
  assert.ok(vsExported.endsWith('\n'))

  const webStorage = memoryStorage()
  const webStore = createLibrary(webStorage)
  webStore.importJSON(vsExported, 'replace')

  // 模拟重启/重载读取
  const webReloaded = loadLibrary(webStorage)
  assert.equal(webReloaded.items.length, 200)
  assert.equal(webReloaded.items[0].id, 'item-000')
  assert.equal(webReloaded.items[199].id, 'item-199')
  assert.equal(webReloaded.items[0].note, items[0].note)
  assert.deepEqual(webReloaded.settings, canonical.settings)

  const webExported = createLibrary(webStorage).exportJSON()
  assert.ok(Buffer.byteLength(webExported, 'utf8') <= MAX_LIBRARY_IMPORT_BYTES)
  assert.ok(webExported.endsWith('\n'))

  const vsReimported = vscodeLibrary.parseLibraryBackup(webExported)
  assert.equal(vsReimported.items.length, 200)
  assert.equal(vsReimported.items[0].note, items[0].note)
  assert.equal(vsReimported.items[199].id, 'item-199')
})

test('空设置的 2 MiB 网页备份经 VS Code 命令导入和导出后仍可完整恢复', async () => {
  const canonical = {
    schema: 'swan-ai-library:1',
    items: Array.from({ length: 200 }, (_, i) => ({
      id: `i${100 + i}`,
      title: 'X',
      source: 'glass',
      pinned: false,
      addedAt: '2026-12-16T00:00:00.000Z',
      note: '中'.repeat(3400) + 'a'.repeat(i < 97 ? 181 : 180),
    })),
    settings: {},
  }
  const web = createLibrary(memoryStorage())
  web.importJSON(JSON.stringify(canonical))
  const input = Buffer.from(web.exportJSON())
  assert.equal(input.byteLength, MAX_LIBRARY_IMPORT_BYTES)

  const openUris = resolve('web-library.json')
  const saveUri = resolve('vscode-library.json')
  const mock = createMockVscode({ openUris, saveUri })
  mock.state.savedFiles.set(openUris, input)
  activateWith(mock.vscode, { subscriptions: [], globalState: mock.globalState })
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.importLibrary'), true)
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.exportLibrary'), true)
  const output = mock.state.savedFiles.get(saveUri)
  assert.equal(output.byteLength, MAX_LIBRARY_IMPORT_BYTES)
  assert.ok(output.toString('utf8').endsWith('\n'))

  const restored = memoryStorage()
  createLibrary(restored).importJSON(output.toString('utf8'))
  assert.deepEqual(loadLibrary(restored), canonical)
})

test('恰好等于 2 MiB（含末尾换行）允许往返，超出 2 MiB 在写入前报错且不覆盖已有数据', () => {
  const items = buildNearLimitItems(3430, 200)
  const seed = vscodeLibrary.parseLibraryBackup(JSON.stringify({
    schema: 'swan-ai-library:1',
    items,
    settings: { target: 'claude', packageManager: 'npm' },
  }))
  const canonical = vscodeLibrary.toCanonicalLibrary(seed)
  const baseBytes = Buffer.byteLength(JSON.stringify(canonical) + '\n', 'utf8')
  const pad = MAX_LIBRARY_IMPORT_BYTES - baseBytes
  assert.ok(pad > 0 && pad < 120000)

  // 用 ASCII 字符精确补齐到恰好 2,097,152 字节（含末尾换行）
  let remaining = pad
  for (let i = 0; i < canonical.items.length && remaining > 0; i++) {
    const room = 4000 - canonical.items[i].note.length
    const take = Math.min(room, remaining)
    canonical.items[i].note += 'a'.repeat(take)
    remaining -= take
  }
  assert.equal(remaining, 0)
  const exactText = JSON.stringify(canonical) + '\n'
  assert.equal(Buffer.byteLength(exactText, 'utf8'), MAX_LIBRARY_IMPORT_BYTES)

  // 恰好 2 MiB：VS Code 与网页均可导入导出
  const vsExact = vscodeLibrary.parseLibraryBackup(exactText)
  const vsExactOut = vscodeLibrary.exportLibrary(vsExact, { fallbackTarget: 'codex' })
  assert.equal(Buffer.byteLength(vsExactOut, 'utf8'), MAX_LIBRARY_IMPORT_BYTES)

  const webStorage = memoryStorage()
  const webStore = createLibrary(webStorage)
  webStore.importJSON(vsExactOut, 'replace')
  assert.equal(webStore.state().items.length, 200)
  assert.equal(Buffer.byteLength(webStore.exportJSON(), 'utf8'), MAX_LIBRARY_IMPORT_BYTES)

  // 再多 1 字节 -> 超过 2 MiB，两端在写入/覆盖前拒绝且保留原有可恢复数据
  canonical.items[canonical.items.length - 1].note += 'z'
  const overText = JSON.stringify(canonical) + '\n'
  assert.equal(Buffer.byteLength(overText, 'utf8'), MAX_LIBRARY_IMPORT_BYTES + 1)

  assert.throws(() => vscodeLibrary.parseLibraryBackup(overText), /2 MB|too-large/i)
  assert.throws(() => webStore.importJSON(overText, 'replace'), /size limit|limit/i)

  // 输入不含换行时刚好能读取，导出所需的换行仍计入上限，不能为此丢弃已保存的目标。
  const noNewline = overText.slice(0, -1)
  const overCandidate = vscodeLibrary.parseLibraryBackup(noNewline)
  assert.throws(() => vscodeLibrary.exportLibrary(overCandidate, { fallbackTarget: 'codex' }), { code: 'too-large' })
  assert.throws(() => vscodeLibrary.replaceLibrary(overCandidate), { code: 'too-large' })
  assert.throws(() => webStore.importJSON(noNewline), { code: 'limit' })

  // 确认原有网页数据未被破坏
  const intact = loadLibrary(webStorage)
  assert.equal(intact.items.length, 200)
  assert.equal(intact.settings.target, 'claude')
})

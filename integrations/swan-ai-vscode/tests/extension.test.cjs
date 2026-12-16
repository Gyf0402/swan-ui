'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { activateWith } = require('../extension.js')
const { LIBRARY_KEY, MAX_IMPORT_BYTES } = require('../lib/constants.cjs')
const { addItem, emptyLibrary, parseLibraryBackup, updateItem } = require('../lib/library.cjs')
const { createMockVscode } = require('./mock-vscode.cjs')
const { startApiFixture } = require('./fixture-server.cjs')

function boot(mock) {
  const context = {
    subscriptions: [],
    globalState: mock.globalState,
  }
  const activated = activateWith(mock.vscode, context)
  return { activated, context }
}

function findQuickPick(items, predicate) {
  return items.find(predicate)
}

test('activation registers all commands and performs no API request', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({ configuration: { apiUrl: fixture.url } })
  const { activated, context } = boot(mock)
  assert.equal(mock.state.commands.size, 8)
  assert.deepEqual(Object.keys(activated.handlers).sort(), [
    'swanUi.clearLibrary',
    'swanUi.copyPrompt',
    'swanUi.doctor',
    'swanUi.exportLibrary',
    'swanUi.importLibrary',
    'swanUi.insertGuide',
    'swanUi.openLibrary',
    'swanUi.search',
  ])
  assert.equal(context.subscriptions.length, 8)
  assert.equal(fixture.state.requests.length, 0)
  assert.equal(mock.state.documents.length, 0)
  assert.equal(mock.state.external.length, 0)
})

test('doctor reports unconfigured API honestly and supports all five locales', async () => {
  for (const [locale, marker] of [
    ['zh', '未连接'], ['en', 'Not connected'], ['ja', '未接続'], ['ko', '연결되지 않음'], ['tr', 'Bağlı değil'],
  ]) {
    const mock = createMockVscode({ configuration: { apiUrl: '', locale } })
    boot(mock)
    const result = await mock.vscode.commands.executeCommand('swanUi.doctor')
    assert.equal(result.configured, false)
    assert.equal(result.reachable, false)
    assert.match(mock.state.notifications.at(-1).message, new RegExp(marker))
    assert.match(mock.state.notifications.at(-1).message, /0/)
    assert.equal(mock.state.notifications.at(-1).type, 'warning')
  }
})

test('doctor checks a reachable loopback API and reports failures without fake connection', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({ configuration: { apiUrl: fixture.url } })
  boot(mock)
  const ok = await mock.vscode.commands.executeCommand('swanUi.doctor')
  assert.deepEqual({ configured: ok.configured, reachable: ok.reachable, total: ok.total }, { configured: true, reachable: true, total: 8 })
  assert.match(mock.state.notifications.at(-1).message, /API 可访问/)
  const request = fixture.state.requests.at(-1)
  assert.equal(request.method, 'GET')
  assert.equal(request.url, '/api/ai/overview')

  fixture.setMode('error')
  const fail = await mock.vscode.commands.executeCommand('swanUi.doctor')
  assert.equal(fail.reachable, false)
  assert.equal(mock.state.notifications.at(-1).type, 'error')
  assert.match(mock.state.notifications.at(-1).message, /API 不可用/)
  assert.match(mock.state.notifications.at(-1).message, /HTTP 403/)
  assert.doesNotMatch(mock.state.notifications.at(-1).message, /API 可访问/)

  fixture.setMode('ok')
  const before = fixture.state.requests.length
  const invalid = createMockVscode({ configuration: { apiUrl: 'http://swan.example.com' } })
  boot(invalid)
  const bad = await invalid.vscode.commands.executeCommand('swanUi.doctor')
  assert.equal(bad.reachable, false)
  assert.match(invalid.state.notifications.at(-1).message, /API 地址无效/)
  assert.equal(fixture.state.requests.length, before)
})

test('search flow copies tailored prompt and strips loopback links for cloud tools', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en', defaultTarget: 'codex' },
    inputs: ['glass button'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'copy'),
      items => findQuickPick(items, entry => entry.target === 'lovable'),
    ],
  })
  boot(mock)
  const result = await mock.vscode.commands.executeCommand('swanUi.search')
  assert.equal(result, true)
  assert.equal(mock.state.clipboard.length, 1)
  const prompt = mock.state.clipboard[0]
  assert.match(prompt, /Glass Button/)
  assert.match(prompt, /Lovable/)
  assert.match(prompt, /Bilal Abdullah Gürşen/)
  assert.match(prompt, /Liquid Glass UI/)
  assert.match(prompt, /MIT/)
  assert.doesNotMatch(prompt, /http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])/)
  assert.match(mock.state.notifications.at(-1).message, /Copied Lovable instructions/)
  const itemRequest = fixture.state.requests.find(request => request.url.startsWith('/api/ai/item'))
  assert.match(itemRequest.url, /limit=1/)
})

test('clipboard failure opens a copyable untitled guide without touching an existing document', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'zh' },
    clipboardError: true,
    inputs: ['glass'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'copy'),
      items => items[0],
    ],
  })
  boot(mock)
  const result = await mock.vscode.commands.executeCommand('swanUi.search')
  assert.equal(result, false)
  assert.equal(mock.state.documents.length, 1)
  assert.equal(mock.state.documents[0].languageId, 'markdown')
  assert.match(mock.state.documents[0].content, /Glass Button/)
  assert.match(mock.state.documents[0].content, /Liquid Glass UI/)
  assert.equal(mock.state.notifications.at(-1).type, 'warning')
  assert.match(mock.state.notifications.at(-1).message, /无法访问剪贴板/)
})

test('insert guide opens a new untitled markdown document with a fixed safe scaffold', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en' },
    inputs: ['glass'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'react'),
    ],
  })
  boot(mock)
  const result = await mock.vscode.commands.executeCommand('swanUi.search')
  assert.equal(result, true)
  assert.equal(mock.state.documents.length, 1)
  const guide = mock.state.documents[0].content
  assert.equal(mock.state.shownDocuments[0].languageId, 'markdown')
  assert.match(guide, /export function SwanSlot/)
  assert.match(guide, /Integration scaffold only/)
  assert.match(guide, /```tsx/)
  assert.match(guide, /Bilal Abdullah Gürşen/)
  assert.doesNotMatch(guide, /export function GlassButton/)
  assert.equal(mock.state.external.length, 0)
})

test('open source fetches only selected catalogue file, shows progress and preserves trust warning', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en' },
    inputs: ['glass'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'source'),
      items => items[0],
    ],
  })
  boot(mock)
  const result = await mock.vscode.commands.executeCommand('swanUi.search')
  assert.equal(result, true)
  assert.equal(mock.state.documents.length, 1)
  assert.equal(mock.state.documents[0].languageId, 'typescriptreact')
  assert.equal(mock.state.documents[0].content, 'export function GlassButton() { return null }')
  assert.match(mock.state.progress.title, /Loading source text/)
  assert.match(mock.state.notifications.at(-1).message, /UNTRUSTED|trust|permissions/i)
  const fileRequest = fixture.state.requests.find(request => request.url.includes('file='))
  assert.ok(fileRequest)
  const query = new URL(fileRequest.url, fixture.url).searchParams
  assert.equal(query.get('file'), 'registry/button.tsx')
  assert.equal(fixture.state.requests.every(request => request.method === 'GET'), true)
})

test('add to local library and offline copy prompt work without further API requests', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en' },
    inputs: ['glass'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'add'),
    ],
  })
  boot(mock)
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.search'), true)
  const stored = mock.globalState.get(LIBRARY_KEY)
  assert.equal(stored.items.length, 1)
  assert.equal(stored.items[0].id, 'sw-button')
  assert.equal(stored.items[0].author, 'Bilal Abdullah Gürşen')
  assert.equal('content' in stored.items[0], false)
  const before = fixture.state.requests.length
  mock.setConfiguration({ apiUrl: '' })
  mock.state.quickPicks.push(
    items => items[0],
    items => findQuickPick(items, entry => entry.target === 'codex'),
  )
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.copyPrompt'), true)
  assert.equal(fixture.state.requests.length, before)
  assert.match(mock.state.clipboard.at(-1), /Glass Button/)
  assert.match(mock.state.clipboard.at(-1), /Liquid Glass UI/)
})

test('offline library supports palette insert guide and batch prompt copy', async () => {
  let library = emptyLibrary()
  library = addItem(library, { id: 'first', title: 'First Glass', source: 'glass', author: 'A', license: 'MIT' }).library
  library = addItem(library, { id: 'second', title: 'Second Motion', source: 'community', author: 'B', license: 'Apache-2.0' }).library
  const insert = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    quickPicks: [
      items => items.find(entry => entry.label.includes('Second Motion')),
      items => findQuickPick(items, entry => entry.kind === 'html'),
    ],
  })
  boot(insert)
  assert.equal(await insert.vscode.commands.executeCommand('swanUi.insertGuide'), true)
  assert.equal(insert.state.documents.length, 1)
  assert.match(insert.state.documents[0].content, /<!doctype html>/i)
  assert.match(insert.state.documents[0].content, /HTML integration scaffold/)
  assert.match(insert.state.documents[0].content, /Second Motion/)

  const batch = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    quickPicks: [
      items => findQuickPick(items, entry => entry.action === 'batch'),
      items => items,
      items => findQuickPick(items, entry => entry.target === 'claude'),
    ],
  })
  boot(batch)
  await batch.vscode.commands.executeCommand('swanUi.openLibrary')
  assert.equal(batch.state.clipboard.length, 1)
  assert.match(batch.state.clipboard[0], /AI batch integration brief/)
  assert.ok(batch.state.clipboard[0].indexOf('First Glass') < batch.state.clipboard[0].indexOf('Second Motion'))
  assert.match(batch.state.clipboard[0], /MIT/)
  assert.match(batch.state.clipboard[0], /Apache-2\.0/)
  assert.match(batch.state.notifications.find(entry => /selected items/.test(entry.message)).message, /Claude Code/)
})

test('preview opens safe URLs externally and reports failure instead of pretending', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en' },
    inputs: ['glass'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'preview'),
    ],
  })
  boot(mock)
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.search'), true)
  assert.equal(mock.state.external.length, 1)
  assert.match(mock.state.external[0], /^http:\/\/127\.0\.0\.1:\d+\/components\/button$/)
  assert.match(mock.state.notifications.at(-1).message, /Opened the preview/)

  const failing = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'en' },
    inputs: ['glass'],
    openExternalResult: false,
    quickPicks: [
      items => findQuickPick(items, entry => entry.item?.id === 'sw-button'),
      items => findQuickPick(items, entry => entry.action === 'preview'),
    ],
  })
  boot(failing)
  assert.equal(await failing.vscode.commands.executeCommand('swanUi.search'), false)
  assert.match(failing.state.notifications.at(-1).message, /does not expose a safe preview URL/)
})

test('imported canonical relative previews stay on the configured origin', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const relative = addItem(emptyLibrary(), {
    id: 'relative-preview',
    title: 'Relative preview',
    source: 'showcase',
    path: '/components/button?item=relative-preview&ignored=1',
  }).library
  const allowed = createMockVscode({
    globals: { [LIBRARY_KEY]: relative },
    configuration: { apiUrl: fixture.url, locale: 'en' },
    quickPicks: [
      items => findQuickPick(items, entry => entry.action === 'details'),
      items => items[0],
      items => findQuickPick(items, entry => entry.action === 'preview'),
    ],
  })
  boot(allowed)
  await allowed.vscode.commands.executeCommand('swanUi.openLibrary')
  assert.equal(allowed.state.external.length, 1)
  assert.equal(allowed.state.external[0], fixture.url + '/components/button?item=relative-preview')

  const hostile = addItem(emptyLibrary(), {
    id: 'hostile-preview',
    title: 'Hostile preview',
    source: 'showcase',
    path: '/\\evil.example/escape',
  }).library
  const blocked = createMockVscode({
    globals: { [LIBRARY_KEY]: hostile },
    configuration: { apiUrl: fixture.url, locale: 'en' },
    quickPicks: [
      items => findQuickPick(items, entry => entry.action === 'details'),
      items => items[0],
      items => findQuickPick(items, entry => entry.action === 'preview'),
    ],
  })
  boot(blocked)
  await blocked.vscode.commands.executeCommand('swanUi.openLibrary')
  assert.equal(blocked.state.external.length, 0)
  assert.match(blocked.state.notifications.at(-1).message, /does not expose a safe preview URL/)
})

test('search errors and input validation surface localized states without QuickPick', async t => {
  const fixture = await startApiFixture()
  t.after(() => fixture.close())
  const mock = createMockVscode({
    configuration: { apiUrl: fixture.url, locale: 'zh' },
    inputs: ['button'],
  })
  boot(mock)
  fixture.setMode('error')
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.search'), false)
  assert.equal(mock.state.quickPickCalls.length, 0)
  assert.equal(mock.state.notifications.at(-1).type, 'error')
  assert.match(mock.state.notifications.at(-1).message, /搜索失败/)
  assert.match(mock.state.notifications.at(-1).message, /HTTP 403/)

  fixture.setMode('ok')
  let checked = false
  const validation = createMockVscode({
    configuration: { apiUrl: fixture.url },
    inputs: [options => {
      checked = true
      assert.ok(options.validateInput('x'.repeat(161)))
      assert.equal(options.validateInput('glass'), null)
      return undefined
    }],
  })
  boot(validation)
  assert.equal(await validation.vscode.commands.executeCommand('swanUi.search'), false)
  assert.equal(checked, true)
  assert.equal(validation.state.quickPickCalls.length, 0)

  const noApi = createMockVscode({ configuration: { apiUrl: '' } })
  boot(noApi)
  assert.equal(await noApi.vscode.commands.executeCommand('swanUi.search'), false)
  assert.match(noApi.state.notifications.at(-1).message, /尚未配置 Swan UI API/)
  assert.equal(noApi.state.inputCalls.length, 0)
})

test('library menu edits notes/tags, reorders and removes with explicit confirmation', async () => {
  let library = emptyLibrary('2026-12-15T00:00:00.000Z')
  library = addItem(library, { id: 'first', title: 'First', source: 'glass', author: 'A', license: 'MIT' }).library
  library = addItem(library, { id: 'second', title: 'Second', source: 'community', author: 'B', license: 'MIT' }).library
  const mock = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    inputs: ['My private note', 'one, two'],
    quickPicks: [
      items => findQuickPick(items, entry => entry.action === 'details'),
      items => items[0],
      items => findQuickPick(items, entry => entry.action === 'note'),
      items => findQuickPick(items, entry => entry.action === 'details'),
      items => items[0],
      items => findQuickPick(items, entry => entry.action === 'move'),
      items => findQuickPick(items, entry => entry.move === 'down'),
      items => findQuickPick(items, entry => entry.action === 'details'),
      items => items[0],
      items => findQuickPick(items, entry => entry.action === 'remove'),
    ],
    onMessage(record) {
      if (record.modal) return record.buttons[0]
      return undefined
    },
  })
  boot(mock)
  await mock.vscode.commands.executeCommand('swanUi.openLibrary')
  const afterNote = mock.state.notifications.find(entry => /Saved notes and tags/.test(entry.message))
  assert.ok(afterNote)
  const afterMove = mock.state.notifications.find(entry => /Updated the item order/.test(entry.message))
  assert.ok(afterMove)
  const afterRemove = mock.state.notifications.find(entry => /Removed “Second”/.test(entry.message))
  assert.ok(afterRemove)
  const stored = mock.globalState.get(LIBRARY_KEY)
  assert.deepEqual(stored.items.map(item => item.id), ['first'])
  assert.equal(stored.items[0].note, 'My private note')
  assert.deepEqual(stored.items[0].tags, ['one', 'two'])
})

test('export and import validate local JSON backups with merge or replace confirmation', async () => {
  let library = emptyLibrary()
  library = addItem(library, { id: 'first', title: 'First', source: 'glass', license: 'MIT' }).library
  library = updateItem(library, 'first', { note: 'Local note', tags: ['local'] })
  const exportPath = path.join('D:\\', 'tmp', 'swan-library.json')
  const exporter = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    saveUri: exportPath,
  })
  boot(exporter)
  assert.equal(await exporter.vscode.commands.executeCommand('swanUi.exportLibrary'), true)
  const exportedBytes = exporter.state.savedFiles.get(path.resolve(exportPath))
  assert.ok(exportedBytes)
  const exported = JSON.parse(exportedBytes.toString('utf8'))
  assert.equal(exported.schema, 'swan-ai-library:1')
  assert.equal(exported.version, undefined)
  assert.deepEqual(exported.settings, { target: 'codex' })
  assert.equal('project' in exported.items[0], false)
  assert.equal('preview' in exported.items[0], false)
  assert.equal(exported.items[0].note, 'Local note')
  assert.equal(exported.items[0].license, 'MIT')
  assert.match(exporter.state.notifications.at(-1).message, /Exported the personal AI library/)

  const backup = {
    schema: exported.schema,
    settings: {
      ...exported.settings,
      packageManager: 'pnpm',
      stack: ['react', 'typescript'],
      styleTokens: { '--accent': '#285efa', radius: '24px' },
    },
    items: [
      { ...exported.items[0], title: 'Incoming duplicate', note: 'Incoming note' },
      { ...exported.items[0], id: 'second', title: 'Second' },
    ],
  }
  const importPath = path.join('D:\\', 'tmp', 'import.json')
  const importer = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    openUris: importPath,
    onMessage(record) {
      if (record.modal) return record.buttons.find(button => /Merge/.test(button))
      return undefined
    },
  })
  importer.state.savedFiles.set(path.resolve(importPath), Buffer.from(JSON.stringify(backup)))
  boot(importer)
  assert.equal(await importer.vscode.commands.executeCommand('swanUi.importLibrary'), true)
  const merged = importer.globalState.get(LIBRARY_KEY)
  assert.deepEqual(merged.items.map(item => item.id), ['first', 'second'])
  assert.equal(merged.items[0].note, 'Local note')
  assert.equal(merged.settings.target, 'codex')
  assert.equal(merged.settings.packageManager, 'pnpm')
  assert.match(importer.state.notifications.at(-1).message, /Imported the library/)

  const badPath = path.join('D:\\', 'tmp', 'bad.json')
  const invalidImporter = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    openUris: badPath,
  })
  invalidImporter.state.savedFiles.set(path.resolve(badPath), Buffer.from('{"schema":"wrong"}'))
  boot(invalidImporter)
  assert.equal(await invalidImporter.vscode.commands.executeCommand('swanUi.importLibrary'), false)
  assert.match(invalidImporter.state.notifications.at(-1).message, /not a valid Swan UI AI library backup/)
  assert.deepEqual(invalidImporter.globalState.get(LIBRARY_KEY).items.map(item => item.id), ['first'])
})

test('merging two valid backups over 2 MiB preserves the stored library', async () => {
  const backup = start => Buffer.from(JSON.stringify({
    schema: 'swan-ai-library:1',
    items: Array.from({ length: 100 }, (_, i) => ({
      id: `i${start + i}`,
      title: 'X',
      source: 'glass',
      pinned: false,
      addedAt: '2026-12-16T00:00:00.000Z',
      note: '中'.repeat(3600),
    })),
    settings: {},
  }) + '\n')
  const first = backup(100)
  const second = backup(200)
  assert.ok(first.byteLength < MAX_IMPORT_BYTES && second.byteLength < MAX_IMPORT_BYTES)
  const existing = parseLibraryBackup(first.toString('utf8'))
  const openUris = path.resolve('incoming.json')
  const mock = createMockVscode({
    globals: { [LIBRARY_KEY]: existing },
    configuration: { locale: 'en' },
    openUris,
    onMessage(record) {
      if (record.modal) return record.buttons.find(button => /Merge/.test(button))
    },
  })
  mock.state.savedFiles.set(openUris, second)
  boot(mock)
  assert.equal(await mock.vscode.commands.executeCommand('swanUi.importLibrary'), false)
  assert.equal(mock.state.notifications.at(-1).type, 'error')
  assert.match(mock.state.notifications.at(-1).message, /resulting library exceeds 2 MiB.*unchanged/)
  assert.deepEqual(mock.globalState.get(LIBRARY_KEY), existing)
})

test('clear library requires explicit modal confirmation and cancel preserves data', async () => {
  const library = addItem(emptyLibrary(), { id: 'first', title: 'First', source: 'glass' }).library
  const cancel = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
  })
  boot(cancel)
  assert.equal(await cancel.vscode.commands.executeCommand('swanUi.clearLibrary'), false)
  assert.equal(cancel.globalState.get(LIBRARY_KEY).items.length, 1)
  const confirm = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    configuration: { apiUrl: '', locale: 'en' },
    onMessage(record) { return record.modal ? record.buttons[0] : undefined },
  })
  boot(confirm)
  assert.equal(await confirm.vscode.commands.executeCommand('swanUi.clearLibrary'), true)
  assert.equal(confirm.globalState.get(LIBRARY_KEY).items.length, 0)
  assert.match(confirm.state.notifications.at(-1).message, /cleared/)
})

test('corrupt or unwritable local library reports error and is never silently overwritten', async () => {
  const corrupt = createMockVscode({
    globals: { [LIBRARY_KEY]: { schema: 'broken' } },
    configuration: { apiUrl: '', locale: 'en' },
  })
  boot(corrupt)
  assert.equal(await corrupt.vscode.commands.executeCommand('swanUi.exportLibrary'), false)
  assert.match(corrupt.state.notifications.at(-1).message, /could not be read or saved/)
  assert.deepEqual(corrupt.globalState.get(LIBRARY_KEY), { schema: 'broken' })

  const library = addItem(emptyLibrary(), { id: 'first', title: 'First', source: 'glass' }).library
  const unwritable = createMockVscode({
    globals: { [LIBRARY_KEY]: library },
    globalUpdateError: true,
    configuration: { apiUrl: '', locale: 'en' },
    onMessage(record) { return record.modal ? record.buttons[0] : undefined },
  })
  boot(unwritable)
  assert.equal(await unwritable.vscode.commands.executeCommand('swanUi.clearLibrary'), false)
  assert.match(unwritable.state.notifications.at(-1).message, /could not be read or saved/)
  assert.equal(unwritable.globalState.get(LIBRARY_KEY).items.length, 1)
})

'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  LIBRARY_SCHEMA,
  LIBRARY_VERSION,
  LIBRARY_KEY,
  CANONICAL_LIBRARY_SCHEMA,
  MAX_IMPORT_BYTES,
  MAX_LIBRARY_ITEMS,
} = require('../lib/constants.cjs')
const {
  LibraryError,
  addItem,
  clearItems,
  emptyLibrary,
  exportLibrary,
  mergeLibraries,
  moveItem,
  normalizeLibrary,
  normalizeCanonicalObject,
  parseLibraryBackup,
  parseCanonicalLibrary,
  readStoredLibrary,
  removeItem,
  replaceLibrary,
  toCanonicalLibrary,
  updateItem,
  writeStoredLibrary,
} = require('../lib/library.cjs')

const asset = {
  id: '21st-demo',
  title: 'Demo Component',
  source: '21st',
  description: 'A demo.',
  author: 'Demo Author',
  license: 'MIT',
  originalAuthor: 'Original Author',
  changes: 'Refined easing.',
  url: 'https://example.invalid/source?token=secret#frag',
  preview: 'http://127.0.0.1:4186/components/21st?item=21st-demo',
  files: ['demo.tsx', 'demo.css'],
  entryFile: 'demo.tsx',
  dependencies: { react: '^19', motion: '^12' },
  content: 'this source must never enter the personal library',
}

test('add, duplicate refresh, update notes/tags, reorder, remove and clear', () => {
  const start = emptyLibrary('2026-12-15T00:00:00.000Z')
  assert.equal(start.schema, LIBRARY_SCHEMA)
  assert.equal(start.version, LIBRARY_VERSION)
  assert.deepEqual(start.items, [])
  const first = addItem(start, asset, { now: '2026-12-15T00:01:00.000Z' })
  assert.equal(first.added, true)
  assert.equal(first.library.items.length, 1)
  assert.equal('content' in first.library.items[0], false)
  assert.doesNotMatch(exportLibrary(first.library), /this source must never enter/)
  assert.doesNotMatch(JSON.stringify(first.library), /token=secret|#frag/)
  const noted = updateItem(first.library, asset.id, {
    note: 'Use with Codex\nKeep MIT attribution.',
    tags: ['glass', '#motion', 'Glass'],
  })
  assert.deepEqual(noted.items[0].tags, ['glass', 'motion'])
  const duplicate = addItem(noted, { ...asset, title: 'Updated title' })
  assert.equal(duplicate.added, false)
  assert.equal(duplicate.library.items[0].title, 'Updated title')
  assert.equal(duplicate.library.items[0].note, noted.items[0].note)
  assert.deepEqual(duplicate.library.items[0].tags, ['glass', 'motion'])
  const second = addItem(duplicate.library, { ...asset, id: '21st-second', title: 'Second' })
  const moved = moveItem(second.library, '21st-second', 0)
  assert.deepEqual(moved.items.map(item => item.id), ['21st-second', '21st-demo'])
  const clamped = moveItem(moved, '21st-second', 999)
  assert.deepEqual(clamped.items.map(item => item.id), ['21st-demo', '21st-second'])
  const removed = removeItem(clamped, '21st-second')
  assert.deepEqual(removed.items.map(item => item.id), ['21st-demo'])
  assert.throws(() => removeItem(removed, 'missing'), error => error instanceof LibraryError)
  assert.deepEqual(clearItems().items, [])
})

test('export and strict import round-trip without dropping attribution or notes', () => {
  let library = emptyLibrary()
  library = addItem(library, asset).library
  library = updateItem(library, asset.id, { note: 'Private note', tags: ['one', 'two'] })
  const text = exportLibrary(library, {
    settings: { target: 'claude', packageManager: 'pnpm', stack: ['react', 'vite'] },
  })
  const canonical = JSON.parse(text)
  assert.equal(canonical.schema, CANONICAL_LIBRARY_SCHEMA)
  assert.deepEqual(Object.keys(canonical), ['schema', 'items', 'settings'])
  assert.equal(canonical.version, undefined)
  assert.equal(canonical.settings.target, 'claude')
  const imported = parseLibraryBackup(text)
  assert.equal(imported.items.length, 1)
  assert.equal(imported.items[0].author, 'Demo Author')
  assert.equal(imported.items[0].originalAuthor, 'Original Author')
  assert.equal(imported.items[0].note, 'Private note')
  assert.deepEqual(imported.items[0].tags, ['one', 'two'])
  assert.equal(imported.items[0].url, 'https://example.invalid/source')
  assert.equal(imported.settings.packageManager, 'pnpm')
  assert.equal(imported.items[0].preview, asset.preview)
})

test('backup parsing rejects oversize, malformed and unsupported data', () => {
  assert.throws(() => parseLibraryBackup('x'.repeat(2 * 1024 * 1024 + 1)), error => error.code === 'too-large')
  assert.throws(() => parseLibraryBackup('{nope'), error => error.code === 'invalid-json')
  assert.throws(() => parseLibraryBackup(JSON.stringify({ schema: 'other', version: 1, items: [] })), error => error.code === 'unsupported-backup')
  assert.throws(() => parseLibraryBackup(JSON.stringify({ schema: LIBRARY_SCHEMA, version: 2, items: [] })), error => error.code === 'unsupported-backup')
  assert.throws(() => parseLibraryBackup(JSON.stringify({ schema: LIBRARY_SCHEMA, version: 1, items: 'bad' })), error => error.code === 'invalid-items')
})

test('strict item validation blocks bad ids, duplicate ids, bad URLs and field overflow', () => {
  const base = { schema: LIBRARY_SCHEMA, version: LIBRARY_VERSION }
  const validSource = { source: 'community' }
  const invalidCases = [
    [{ id: '../escape' }],
    [{ id: 'ok', title: 'One' }, { id: 'ok', title: 'Two' }],
    [{ id: 'ok', title: 'One', url: 'javascript:alert(1)' }],
    [{ id: 'ok', title: 'One', ...validSource, note: 'x'.repeat(4001) }],
    [{ id: 'ok', title: 'One', tags: Array.from({ length: 21 }, (_, i) => 't' + i) }],
    [{ id: 'ok', title: 'One', ...validSource, tags: ['x'.repeat(41)] }],
    [{ id: 'ok', title: 'One', ...validSource, files: Array.from({ length: 257 }, (_, i) => i + '.ts') }],
    [{ id: 'ok', title: 'One', source: 'community', nested: { content: 'hidden' }, content: 'raw source' }],
  ]
  // The final case is valid metadata and must have unknown content fields removed.
  for (let index = 0; index < invalidCases.length - 1; index += 1) {
    assert.throws(
      () => normalizeLibrary({ ...base, items: invalidCases[index] }, { strict: true }),
      error => error instanceof LibraryError,
      'case ' + index,
    )
  }
  const clean = normalizeLibrary({ ...base, items: invalidCases.at(-1) }, { strict: true })
  assert.equal(JSON.stringify(clean).includes('raw source'), false)
  assert.equal(JSON.stringify(clean).includes('hidden'), false)
})

test('JSON prototype keys and unknown fields are ignored', () => {
  const input = JSON.parse('{"schema":"' + LIBRARY_SCHEMA + '","version":1,"__proto__":{"polluted":true},"items":[{"id":"safe","title":"Safe","source":"glass","__proto__":{"x":1},"content":"secret"}]}')
  const parsed = normalizeLibrary(input, { strict: true })
  assert.equal(parsed.items.length, 1)
  assert.equal({}.polluted, undefined)
  assert.equal('content' in parsed.items[0], false)
  assert.equal(parsed.items[0].source, 'glass')
})

test('merge keeps existing notes for duplicates and append order for new items', () => {
  let current = emptyLibrary()
  current = addItem(current, asset).library
  current = updateItem(current, asset.id, { note: 'Existing private note', tags: ['old'] })
  let incoming = emptyLibrary()
  incoming = addItem(incoming, { ...asset, note: 'Incoming note', tags: ['new'] }).library
  incoming = addItem(incoming, { ...asset, id: '21st-new', title: 'New' }).library
  const merged = mergeLibraries(current, incoming)
  assert.deepEqual(merged.items.map(item => item.id), ['21st-demo', '21st-new'])
  assert.equal(merged.items[0].note, 'Existing private note')
  assert.deepEqual(merged.items[0].tags, ['old'])
  assert.equal(replaceLibrary(incoming).items.length, 2)
})

test('library is capped at 200 items including merge', () => {
  const items = Array.from({ length: MAX_LIBRARY_ITEMS }, (_, index) => ({
    id: 'item-' + index,
    title: 'Item ' + index,
    source: 'community',
  }))
  const full = { schema: LIBRARY_SCHEMA, version: LIBRARY_VERSION, items }
  assert.throws(
    () => addItem(full, { ...asset, id: 'one-more' }),
    error => error instanceof LibraryError && error.code === 'too-many-items',
  )
  const extra = { schema: LIBRARY_SCHEMA, version: LIBRARY_VERSION, items: [{ id: 'extra', title: 'Extra', source: 'community' }] }
  assert.throws(() => mergeLibraries(full, extra), error => error.code === 'too-many-items')
})

test('merge and storage use the final canonical bytes, including normalized fields', async () => {
  const raw = JSON.stringify({
    schema: CANONICAL_LIBRARY_SCHEMA,
    settings: {},
    items: Array.from({ length: 200 }, (_, i) => ({
      id: `i${100 + i}`,
      title: 'X',
      source: 'glass',
      addedAt: '2026-12-16T00:00:00.000Z',
      note: '中'.repeat(3461),
    })),
  })
  // Adding the default pinned flag during normalization pushes this backup over the limit.
  assert.ok(Buffer.byteLength(raw) < MAX_IMPORT_BYTES)
  const candidate = parseLibraryBackup(raw)
  assert.ok(Buffer.byteLength(JSON.stringify(toCanonicalLibrary(candidate)) + '\n') > MAX_IMPORT_BYTES)
  const first = { ...candidate, items: candidate.items.slice(0, 100) }
  const second = { ...candidate, items: candidate.items.slice(100) }
  assert.throws(() => replaceLibrary(candidate), { code: 'too-large' })
  assert.throws(() => mergeLibraries(first, second), { code: 'too-large' })
  assert.equal(mergeLibraries(first, first).items.length, 100)

  let writes = 0
  const storage = { async update() { writes++ } }
  await assert.rejects(writeStoredLibrary(storage, candidate), { code: 'too-large' })
  assert.equal(writes, 0)
})

test('stored globalState adapter recovers corrupt data without overwriting it', async () => {
  const map = new Map()
  const storage = {
    async get(key) { return map.get(key) },
    async update(key, value) { map.set(key, value) },
  }
  const missing = await readStoredLibrary(storage)
  assert.equal(missing.corrupt, false)
  assert.equal(missing.library.items.length, 0)
  map.set(LIBRARY_KEY, { schema: 'bad' })
  const corrupt = await readStoredLibrary(storage)
  assert.equal(corrupt.corrupt, true)
  assert.equal(corrupt.library.items.length, 0)
  assert.deepEqual(map.get(LIBRARY_KEY), { schema: 'bad' })
  const written = await writeStoredLibrary(storage, { schema: LIBRARY_SCHEMA, version: 1, items: [] })
  assert.equal(written.schema, LIBRARY_SCHEMA)
  assert.equal(map.get(LIBRARY_KEY).schema, LIBRARY_SCHEMA)
  const brokenStorage = {
    async get() { throw new Error('no state') },
    async update() { throw new Error('no state') },
  }
  assert.equal((await readStoredLibrary(brokenStorage)).storageError, true)
  await assert.rejects(
    writeStoredLibrary(brokenStorage, emptyLibrary()),
    error => error instanceof LibraryError && error.code === 'storage-failed',
  )
})

test('browser canonical library imports losslessly and re-exports in strict browser shape', () => {
  const browserLibrary = {
    schema: CANONICAL_LIBRARY_SCHEMA,
    items: [
      {
        id: 'site-tide',
        title: '潮汐里 · 海岛旅行',
        source: 'showcase',
        pinned: true,
        addedAt: '2026-12-15T04:00:00+08:00',
        author: '天鹅 UI',
        originalAuthor: 'Bimanual Studio',
        license: 'MIT',
        changes: '改为本地版本',
        project: 'Tide Studio',
        url: 'https://example.com/project?utm_source=x#preview',
        preview: 'https://example.com/sites?project=site-tide#top',
        registryPath: '/components/site-tide/index.tsx',
        dependencies: {
          react: '^19.0.0',
          nested: { optional: true, versions: [19, 'latest'] },
        },
        path: '/sites?project=site-tide',
        description: '独立设计的旅行网站案例\n保留真实交互。',
        files: ['index.html', 'src/app.tsx'],
        file: 'src/app.tsx',
        sourceAvailable: false,
        entryFile: 'src/app.tsx',
        exportName: 'TideApp',
        note: '优先参考\n保留原始署名。',
        tags: ['原创', '网站案例', '玻璃'],
        target: 'codex',
      },
      {
        id: '21st-local',
        title: '本地组件',
        source: '21st',
        addedAt: '2026-12-15T03:59:00.000Z',
        path: 'http://127.0.0.1:4186/components/21st?item=21st-local',
        dependencies: ['react', 'motion'],
      },
    ],
    settings: {
      target: 'claude',
      packageManager: 'pnpm',
      stack: ['React 19', 'TypeScript', 'Vite'],
      styleTokens: { '--swan-accent': '#285efa', '--swan-radius': '24px', scale: 1.5 },
    },
  }
  const imported = parseLibraryBackup(JSON.stringify(browserLibrary))
  assert.equal(imported.schema, LIBRARY_SCHEMA)
  assert.equal(imported.items.length, 2)
  assert.equal(imported.items[0].source, 'showcase')
  assert.equal(imported.items[0].pinned, true)
  assert.equal(imported.items[0].target, 'codex')
  assert.equal(imported.items[0].registryPath, '/components/site-tide/index.tsx')
  assert.equal(imported.items[0].url, 'https://example.com/project')
  assert.equal(imported.items[0].project, 'Tide Studio')
  assert.equal(imported.items[0].preview, 'https://example.com/sites?project=site-tide')
  assert.equal(imported.items[0].path, '/sites?project=site-tide')
  assert.equal(imported.items[0].file, 'src/app.tsx')
  assert.equal(imported.items[0].sourceAvailable, false)
  assert.equal(imported.items[0].entryFile, 'src/app.tsx')
  assert.equal(imported.items[0].exportName, 'TideApp')
  assert.equal(imported.items[0].dependencies.nested.versions[0], 19)
  assert.equal(imported.items[1].preview, 'http://127.0.0.1:4186/components/21st?item=21st-local')
  assert.deepEqual(imported.settings.styleTokens, browserLibrary.settings.styleTokens)

  const canonical = toCanonicalLibrary(imported)
  assert.equal(canonical.schema, CANONICAL_LIBRARY_SCHEMA)
  assert.deepEqual(Object.keys(canonical).sort(), ['items', 'schema', 'settings'])
  assert.deepEqual(Object.keys(canonical.items[0]).sort(), [
    'addedAt', 'author', 'changes', 'dependencies', 'description', 'entryFile',
    'exportName', 'file', 'files', 'id', 'license', 'note', 'originalAuthor',
    'path', 'pinned', 'preview', 'project', 'registryPath', 'source',
    'sourceAvailable', 'tags', 'target', 'title', 'url',
  ])
  assert.deepEqual(canonical.items[1].dependencies, ['react', 'motion'])
  assert.equal(canonical.items[1].pinned, false)
  assert.equal(canonical.items[0].url, 'https://example.com/project')
  assert.equal(canonical.items[0].project, 'Tide Studio')
  assert.equal(canonical.items[0].sourceAvailable, false)
  assert.equal(canonical.items[0].addedAt, '2026-12-14T20:00:00.000Z')
  assert.deepEqual(canonical.settings, browserLibrary.settings)
  assert.deepEqual(parseCanonicalLibrary(JSON.stringify(canonical)).items.map(item => item.id), [
    'site-tide', '21st-local',
  ])
})

test('legacy extension backups remain importable and native export is canonical', () => {
  const legacy = {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: '2026-12-15T00:00:00.000Z',
    items: [{
      id: 'legacy-one',
      title: 'Legacy item',
      source: 'glass',
      author: 'Bilal Abdullah Gürşen',
      project: 'Liquid Glass UI',
      preview: 'http://127.0.0.1:4186/components?item=legacy-one',
      content: 'must not survive',
    }],
  }
  const imported = parseLibraryBackup(JSON.stringify(legacy))
  assert.equal(imported.items.length, 1)
  assert.equal(imported.items[0].project, 'Liquid Glass UI')
  assert.equal(imported.items[0].preview, 'http://127.0.0.1:4186/components?item=legacy-one')
  assert.equal(JSON.stringify(imported).includes('must not survive'), false)
  const canonical = JSON.parse(exportLibrary(imported, { settings: { target: 'codex' } }))
  assert.equal(canonical.schema, CANONICAL_LIBRARY_SCHEMA)
  assert.equal(canonical.items[0].path, 'http://127.0.0.1:4186/components?item=legacy-one')
  assert.equal(canonical.items[0].project, 'Liquid Glass UI')
  assert.equal(canonical.items[0].preview, 'http://127.0.0.1:4186/components?item=legacy-one')
})

test('canonical import rejects unknown fields, unsafe keys and malformed metadata', () => {
  const good = {
    schema: CANONICAL_LIBRARY_SCHEMA,
    items: [{
      id: 'safe',
      title: 'Safe',
      source: 'community',
      addedAt: '2026-12-15T00:00:00.000Z',
    }],
    settings: {},
  }
  const cases = [
    { ...good, extra: true },
    { schema: good.schema, items: good.items },
    { ...good, settings: { target: 'unknown' } },
    { ...good, settings: { stack: 'react' } },
    { ...good, settings: { styleTokens: { accent: 'red; color: blue' } } },
    { ...good, items: [{ ...good.items[0], extra: true }] },
    { ...good, items: [{ ...good.items[0], source: 'not-a-source' }] },
    { ...good, items: [{ ...good.items[0], url: 'http://example.com/a' }] },
    { ...good, items: [{ ...good.items[0], files: ['src/a.tsx'], entryFile: 'src/b.tsx' }] },
    { ...good, items: [{ ...good.items[0], files: ['../a.tsx'] }] },
    { ...good, items: [{ ...good.items[0], registryPath: '/a?b=1' }] },
    { ...good, items: [{ ...good.items[0], preview: 'http://example.com/a' }] },
    { ...good, items: [{ ...good.items[0], file: '../a.tsx' }] },
    { ...good, items: [{ ...good.items[0], sourceAvailable: 'false' }] },
    { ...good, items: [{ ...good.items[0], exportName: 'bad-name' }] },
    { ...good, items: [{ ...good.items[0], target: 'unknown' }] },
    { schema: good.schema, items: good.items, settings: {}, version: 1 },
  ]
  for (const input of cases) {
    assert.throws(
      () => normalizeCanonicalObject(JSON.parse(JSON.stringify(input), (key, value) => value)),
      error => error instanceof LibraryError,
      JSON.stringify(input).slice(0, 100),
    )
  }
  const protoInput = JSON.parse(
    '{"schema":"' + CANONICAL_LIBRARY_SCHEMA + '","settings":{},"items":[{"id":"safe","title":"Safe","source":"community","addedAt":"2026-12-15T00:00:00.000Z","__proto__":{"polluted":true}}]}',
  )
  assert.throws(() => normalizeCanonicalObject(protoInput), error => error instanceof LibraryError)
  const dependencyProto = JSON.parse(
    '{"schema":"' + CANONICAL_LIBRARY_SCHEMA + '","settings":{},"items":[{"id":"safe","title":"Safe","source":"community","addedAt":"2026-12-15T00:00:00.000Z","dependencies":{"__proto__":"bad"}}]}',
  )
  assert.throws(() => normalizeCanonicalObject(dependencyProto), error => error instanceof LibraryError)
  assert.equal({}.polluted, undefined)
  const unknownSource = normalizeCanonicalObject({
    ...good,
    items: [{ ...good.items[0], source: 'unknown' }],
  })
  assert.equal(unknownSource.items[0].source, 'unknown')
})

test('canonical limits match browser import while native state keeps a safe internal bounded shape', () => {
  const base = { schema: CANONICAL_LIBRARY_SCHEMA, settings: {} }
  const item = {
    id: 'ok',
    title: 'One',
    source: 'community',
    addedAt: '2026-12-15T00:00:00.000Z',
  }
  assert.throws(
    () => normalizeCanonicalObject({ ...base, items: [{ ...item, note: 'x'.repeat(4001) }] }),
    error => error.code === 'invalid-field',
  )
  assert.throws(
    () => normalizeCanonicalObject({ ...base, items: [{ ...item, tags: ['x'.repeat(41)] }] }),
    error => error.code === 'invalid-field',
  )
  assert.throws(
    () => normalizeCanonicalObject({ ...base, items: [{ ...item, files: Array.from({ length: 257 }, (_, i) => i + '.ts') }] }),
    error => error.code === 'invalid-files',
  )
  assert.throws(
    () => normalizeCanonicalObject({ ...base, items: [{ ...item, dependencies: { deeply: { a: { b: { c: { d: 1 } } } } } }] }),
    error => error instanceof LibraryError,
  )
})

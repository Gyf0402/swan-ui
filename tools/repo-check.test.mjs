import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkRepository, parseIndex } from './repo-check.mjs'

const entry = (path, mode = '100644', stage = '0') => ({ path, mode, stage })

function check(files) {
  return checkRepository(Object.keys(files).map(path => entry(path)), new Set(), entries =>
    entries.map(({ path }) => ({ path, data: Buffer.from(files[path]) })))
}

test('rejects restricted paths and index modes before opening any blobs', () => {
  const restricted = [
    'prototype/.data/users.json', 'nested/.tmp-debug/app.txt', 'backups/copy.json', 'uploads/pic.png',
    'deploy/.env', '.env.production', 'secrets/token.txt', '.ssh/id_rsa', 'config/credentials.json',
    'deploy/runtime.config.json', 'config/ops.yaml', 'private.key', 'state.db-wal', 'database.sqlite3',
    'cache/data.sql', '.npmrc', '.gitmodules', 'forced.txt', 'line\nbreak.txt',
    '.github/workflows/secrets.yaml', 'deploy/site-production.yml',
  ].map(path => entry(path))
  restricted.push(entry('private-link', '120000'), entry('private-module', '160000'), entry('private-conflict', '100644', '2'))
  const accepted = [entry('deploy/.env.example'), entry('scripts/task.mjs', '100755'),
    entry('.github/workflows/swan-production.yml')]
  const errors = checkRepository([...restricted, ...accepted], new Set(['forced.txt']), entries => {
    assert.deepEqual(entries, accepted)
    return []
  })
  assert.equal(errors.length, restricted.length)
  for (const [i, error] of errors.entries()) {
    assert.ok(error.startsWith('Index entry ' + (i + 1) + ' '))
    assert.ok(!error.includes(restricted[i].path))
  }
})

test('SQL outside the approved backend paths is refused before any content read', () => {
  const files = {
    'docs/backend/sql-review.md': 'Use synthetic examples for SQL review.',
    'apps/api/migrations/000001_create_samples.sql': '-- +goose Up\nSELECT 1;\n-- +goose Down\nSELECT 2;',
    'apps/api/internal/samples/queries/list_samples.sql': '-- name: ListSamples :many\r\nSELECT 1;',
    'apps/api/migrations/invalid.SQL': '',
    'apps/api/internal/samples/queries/nested/private-marker.sQl': 'private-body',
    'private-marker.sql.gz': Buffer.from([0, 255]),
    'private-marker.psql': '',
    'private-marker.pgsql.bak': '',
    'backend/apps/api/internal/samples/list.sql': '',
    'backend/apps/api/migrations/000001_create_samples.SQL': '',
  }
  const errors = checkRepository(Object.keys(files).map(path => entry(path)), new Set(), entries => {
    assert.deepEqual(entries, [entry('docs/backend/sql-review.md')])
    return entries.map(({ path }) => ({ path, data: Buffer.from(files[path]) }))
  })
  assert.equal(errors.length, Object.keys(files).length - 1)
  for (const error of errors) assert.match(error, /SQL files are prohibited outside the approved backend paths/)
  assert.match(errors[0], /^Index entry 2 /)
  assert.doesNotMatch(errors.join('\n'), /apps|samples|private-marker|private-body|SELECT/i)
})

test('reads only full object IDs from complete UTF-8 Git index records', () => {
  const path = 'backend/README.md'
  for (const oid of ['a'.repeat(40), 'b'.repeat(64)]) {
    const record = '100755 ' + oid + ' 0\t' + path + '\0'
    assert.deepEqual(parseIndex(Buffer.from(record)), [{ ...entry(path, '100755'), oid }])
    for (const invalid of [
      record.slice(0, -1), record.replace(oid, '--bad'), record.replace(oid, 'ab'),
      record.replace(' 0\t', ' 4\t'), record + '\0', Buffer.of(0xff, 0),
    ]) assert.throws(() => parseIndex(Buffer.from(invalid)), /Git index/)
  }
})

test('backend SQL exceptions retain Git mode, path and ignored-file checks', () => {
  const path = 'backend/apps/api/migrations/000001_create_samples.sql'
  const entries = [
    entry(path, '120000'), entry(path, '160000'), entry(path, '100644', '2'),
    entry(path.replace('api/', 'api/../api/')), entry(path),
  ]
  const errors = checkRepository(entries, new Set([path]), allowed => {
    assert.deepEqual(allowed, [])
    return []
  })
  assert.equal(errors.length, entries.length)
  assert.match(errors.at(-1), /ignored/)
  assert.doesNotMatch(errors.join('\n'), /backend\/apps|samples/)
})

test('backend handbook links and personal paths use redacted index positions', () => {
  const errors = check({
    'README.md': '[backend](backend/README.md)',
    'backend/README.md': '[broken](private-marker.md)',
    'backend/apps/api/opaque_marker.go': ['C:', 'Users', 'private-marker', 'file'].join('\\'),
  })
  assert.equal(errors.length, 2)
  assert.match(errors[0], /^Index entry 2 - relative Markdown/)
  assert.match(errors[1], /^Index entry 3 - replace personal path/)
  assert.doesNotMatch(errors.join('\n'), /private.marker|opaque_marker|backend\//)
})

test('database files, exports and backups stay blocked with secondary extensions', () => {
  const entries = ['db', 'db-wal', 'db.gz', 'sqlite3', 'sqlite-shm', 'dump', 'DUMP.zst', 'bak', 'backup', 'snapshot.xz']
    .map(suffix => entry('private-marker.' + suffix))
  const errors = checkRepository(entries, new Set(['private-marker.db', 'private-marker.bak']), allowed => {
    assert.deepEqual(allowed, [])
    return []
  })
  assert.equal(errors.length, entries.length)
  for (const error of errors) assert.match(error, /remove databases, dumps and backups/)
  assert.doesNotMatch(errors.join('\n'), /private-marker/)
})

test('rejects non-portable paths without echoing them on either Windows or Linux', () => {
  const paths = [
    '/private-marker/file', 'C:/private-marker/file', 'private-marker\\file.sql', 'private-marker/../file',
    'private-marker/./file', 'private-marker//file', 'private-marker./file', 'private-marker /file',
    'private-marker.sql.', 'private-marker.sql ', 'private-marker.sql:stream', 'private-marker\nfile',
    'private-marker\u202efile', 'private-marker\u2028file',
  ]
  const errors = checkRepository(paths.map(path => entry(path)), new Set(), allowed => {
    assert.deepEqual(allowed, [])
    return []
  })
  assert.equal(errors.length, paths.length)
  for (const error of errors) assert.match(error, /use a portable repository-relative path/)
  assert.doesNotMatch(errors.join('\n'), /private-marker/)
})

test('accepts staged files, directories, images, escaped URLs and non-local links', () => {
  assert.deepEqual(check({
    'README.md': [
      '[guide](docs/使用%20说明.md?x=1#section "title") [docs](docs/) [root](./)',
      '[other](<docs/使用 说明.md> \'title\') ![image](assets/image(1).png)',
      '[escaped](assets/image\\(1\\).png) [section](#license) [code](https://example.invalid/path)',
      '[mail](mailto:test@example.invalid) [site](/help) [cdn](//cdn.invalid/image.png)',
      '\x60[example](missing)\x60 <!-- [ignored](missing) -->',
      '\x60\x60\x60md', '[ignored](missing)', '\x60\x60\x60',
      '~~~', '[ignored](missing)', '~~~',
    ].join('\n'),
    'docs/使用 说明.md': '[back](../README.md)',
    'assets/image(1).png': Buffer.from([0, 255]),
    'components/thing/README.md': '[top](../../)',
    'content/source.md': '[thing](../components/thing/)',
  }), [])
})

test('reports missing, mis-cased, escaping and malformed links without leaking targets', () => {
  const errors = check({
    'README.md': '[ok](CONTRIBUTING.md)\n[case](contributing.md)',
    'CONTRIBUTING.md': '[bad](../README.md)',
    'docs/usage.md': '![image](missing.png?private-marker=1)',
    'components/thing/README.md': '[bad](bad%zz)',
    'content/source.md': '[bad](bad%20path)',
    'deploy/example.md': '[outside handbook](missing)',
  })
  assert.equal(errors.length, 5)
  assert.match(errors[0], /README\.md.*:2/)
  assert.match(errors[3], /encoding/)
  assert.doesNotMatch(errors.join('\n'), /private-marker|missing\.png|bad%/)
})

test('checks bilingual navigation and single-image picture sources relative to their handbook', () => {
  assert.deepEqual(check({
    'README.md': '<a href="README.en.md#start">English</a>',
    'README.en.md': [
      '<a href="README.md">中文</a> <A HREF = \'./CONTRIBUTING.en.md?lang=en#start\'>Contribute</A>',
      '<picture>',
      '  <source media="(width > 640px)"',
      '          srcset="./assets/%E5%A4%A9%E9%B9%85%20dark.svg?v=1#logo 2x" />',
      '  <source srcset="assets/light.svg 600w">',
      '  <img alt="preview > image" data-src="placeholder" SRC=assets/light.svg>',
      '</picture>',
      '<a href=docs/><img src="assets/天鹅 dark.svg" /></a>',
    ].join('\r\n'),
    'CONTRIBUTING.en.md': '<a title="href=ignore" href="docs/design.en.md">Design</a>',
    'docs/design.en.md': '<img src="../assets/light.svg"> [Home](../README.en.md)',
    'docs/local-only.md': 'No translation required.',
    'assets/天鹅 dark.svg': '',
    'assets/light.svg': '',
  }), [])
})

test('reports the location of missing HTML attributes and English Markdown links without exposing URLs', () => {
  const errors = check({
    'README.md': '<a href="README.en.md">English</a><img src="absent.svg?private-marker=1">',
    'README.en.md': '<picture>\r\n  <source\r\n    srcset="absent%20dark.svg#fragment" />\r\n</picture>',
    'CONTRIBUTING.en.md': '<a data-href="README.md" href=\'readme.md\'>Home</a>',
    'docs/design.en.md': '<img src="../bad%zz">',
    'docs/content.en.md': '[link](../absent.md)',
  })
  assert.equal(errors.length, 5)
  assert.match(errors[0], /"README\.md":1 .*HTML src /)
  assert.match(errors[1], /"README\.en\.md":3 .*HTML srcset /)
  assert.match(errors[2], /"CONTRIBUTING\.en\.md":1 .*HTML href /)
  assert.match(errors[3], /"docs\/design\.en\.md":1 .*encoding/)
  assert.match(errors[4], /"docs\/content\.en\.md":1 .*Markdown/)
  assert.doesNotMatch(errors.join('\n'), /absent|bad%|private-marker/)
  for (const name of ['README.en.md', 'CONTRIBUTING.en.md']) {
    assert.equal(check({ [name]: '[broken](missing.md)' }).length, 1)
  }
})

test('skips external URLs, multiple source candidates, code and HTML comments', () => {
  assert.deepEqual(check({
    'README.en.md': [
      '<a href="#start">Start</a> <a href="?lang=en">English</a> <a href="/help">Help</a>',
      '<a href="https://example.invalid/%zz"><img src="//cdn.invalid/asset"></a>',
      '<source srcset="https://example.invalid/hero.svg"> <img src="data:image/png;base64,AAAA">',
      '<source srcset="one.svg 1x, two.svg 2x">',
      '<img alt="ignore src=absent.png" data-src="absent.svg">',
      '<!-- <a href="missing">', '<img src="missing"> -->',
      '\x60<img src="missing">\x60 <code><a href="missing"></a></code>',
      '<pre>', '<source srcset="missing">', '</pre>',
      '\x60\x60\x60html', '<img src="missing">', '\x60\x60\x60',
      '~~~html', '<a href="missing">', '~~~',
    ].join('\n'),
  }), [])
})

test('personal paths report only file and line, while portable code is accepted', () => {
  for (const path of [
    ['C:', 'Users', 'private-marker', 'file'].join('\\'),
    ['D:', 'private-marker', '桌面', 'project'].join('/'),
    ['', 'home', 'private-marker', 'file'].join('/'),
    ['', 'Users', 'private-marker', 'file'].join('/'),
  ]) {
    const errors = check({ 'src/index.ts': 'first\nconst local = "' + path + '"' })
    assert.equal(errors.length, 1)
    assert.match(errors[0], /index\.ts.*:2/)
    assert.doesNotMatch(errors[0], /private-marker/)
  }
  assert.deepEqual(check({ 'src/index.ts': 'const url = "https://example.invalid/users/name/details"' }), [])
})

test('rejects oversized blobs without loading their body', () => {
  const errors = checkRepository([entry('large.png')], new Set(), entries => entries)
  assert.match(errors[0], /10 MiB/)
})

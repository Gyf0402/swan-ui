import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkRepository } from './repo-check.mjs'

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
  restricted.push(entry('link', '120000'), entry('module', '160000'), entry('conflict', '100644', '2'))
  const accepted = [entry('deploy/.env.example'), entry('scripts/task.mjs', '100755'),
    entry('.github/workflows/swan-production.yml')]
  const errors = checkRepository([...restricted, ...accepted], new Set(['forced.txt']), entries => {
    assert.deepEqual(entries, accepted)
    return []
  })
  assert.equal(errors.length, restricted.length)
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

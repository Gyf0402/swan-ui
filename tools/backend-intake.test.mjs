import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkRepository } from './repo-check.mjs'

const migration = 'backend/apps/api/migrations/000001_create_items.sql'
const query = 'backend/apps/api/internal/item_store/queries/list_items.sql'
const up = '-- +goose Up\nCREATE TABLE items (id integer);'
const down = '-- +goose Down\nDROP TABLE items;'
const goose = up + '\n' + down
const sqlc = '-- name: ListItems :many\nSELECT id FROM items LIMIT $1;'
const readme = 'backend/README.md'
const source = 'backend/apps/api/internal/items/opaque_marker.go'

// Only synthetic index entries and in-memory blobs. No database, Git writes
// or files from a checkout are required.
function check(...files) {
  const blobs = new Map(files)
  const entries = files.map(([path]) => ({ path, mode: '100644', stage: '0' }))
  return checkRepository(entries, new Set(), allowed => allowed.map(({ path }) => {
    const body = blobs.get(path)
    assert.notEqual(body, undefined, 'rejected path must not reach the blob reader')
    return { path, data: Buffer.from(body) }
  }))
}

function reject(path, body, reason = /Index entry 1/) {
  const errors = check([path, body])
  assert.equal(errors.length, 1)
  assert.match(errors[0], reason)
  assert.doesNotMatch(errors[0], /backend\/|opaque.marker|synthetic-value|ListItems|SELECT/)
}

test('accepts backend source and named, parameterized statements in one index', () => {
  assert.deepEqual(check(
    [readme, '[English](README.en.md)'], ['backend/README.en.md', '[中文](README.md)'],
    ['backend/apps/api/go.mod', 'module example.test/api'], ['backend/apps/api/go.sum', ''],
    [source, 'package items'], ['backend/apps/api/cmd/example-api/main.go', 'package main'],
    ['backend/services/compiler/compiler.test.mjs', 'export {}'],
    ['backend/tools/fixture/run.mjs', 'export {}'], ['backend/tools/check.mjs', 'export {}'],
    ['backend/tools/contracts.test.mjs', 'export {}'],
    [migration, goose.replaceAll('\n', '\r\n')],
    [query, [
      sqlc, '-- name: GetItem :one\nSELECT id FROM items WHERE id = $1;',
      '-- name: AddItem :exec\nINSERT INTO items (id, title) VALUES ($1, $2);',
      '-- name: EditItem :execrows\nUPDATE items SET title = $2 WHERE id = $1;',
      '-- name: RemoveItem :execrows\nDELETE FROM items WHERE id = $1;',
    ].join('\r\n')],
    [query.replace('item_store', 'other'), sqlc],
  ), [])
})

test('rejects private, runtime, backup, dependency and build paths before reading', () => {
  for (const path of [
    'backend', 'Backend/README.md', 'backend/.env.example', 'backend/.git/config',
    'backend/apps/api/config/production.yml', 'backend/apps/api/internal/config/production.go',
    'backend/apps/api/config.local', 'backend/apps/api/swan-api', 'backend/apps/api/id_rsa.go',
    'backend/apps/api/vendor/lib.go', 'backend/apps/api/data/items.go', 'backend/apps/api/private/test.go',
    'backend/apps/api/uploads/x.go', 'backend/apps/api/backup/x.go', 'backend/apps/api/bin/run.go',
    'backend/apps/api/.data/items', 'backend/apps/api/.tmp/README.md', 'backend/apps/api/credentials.go',
    'backend/apps/api/../README.md', 'backend/apps/api/aux.go', 'backend/services/compiler/dist/main.mjs',
    'backend/services/compiler/node_modules/main.mjs', 'backend/tools/fixture/.npmrc',
    'backend/tools/fixture/db.sqlite3-wal', 'backend/tools/fixture/rows.jsonl', 'backend/tools/fixture/dump.mjs',
    'backend/tools/fixture/settings.json', 'backend/tools/other.mjs', 'backend/production.json',
    'backend/secret.key', 'backend/data.csv', 'backend/archive.tar.gz', 'backend/records.bak',
  ]) reject(path)
})

test('accepts only locked, private compiler and fixture manifests', () => {
  const path = 'backend/services/compiler/package.json'
  const manifest = { private: true, type: 'module', dependencies: { tool: '1.0.0' } }
  const lock = 'backend/tools/fixture/package-lock.json'
  const row = { resolved: 'https://registry.npmjs.org/tool/-/tool-1.0.0.tgz', integrity: 'sha512-YWJj' }
  const json = patch => JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/tool': { ...row, ...patch } } })
  assert.deepEqual(check([path, JSON.stringify(manifest)], [lock, json()]), [])
  for (const patch of [
    { private: false }, { scripts: { postinstall: 'reject' } }, { dependencies: { tool: 'latest' } },
  ]) reject(path, JSON.stringify({ ...manifest, ...patch }))
  reject(path, '{')
  reject(lock, '{}')
  reject(lock, json({ resolved: 'file:relative' }))
  reject(lock, json({ integrity: '' }))
  reject('backend/tools/package.json')
})

test('only canonical, positive six-digit migrations and module-local query paths pass', () => {
  for (const path of [
    'backend/notes.sql', 'backend/dump.psql', 'backend/apps/api/migrations/000001_create_items.SQL',
    'backend/apps/api/migrations/000000_init.sql', 'backend/apps/api/migrations/1_init.sql',
    'backend/apps/api/migrations/1000000_init.sql', 'backend/apps/api/migrations/000012_Add.sql',
    'backend/apps/api/migrations/000012_add__items.sql', 'backend/apps/api/migrations/000012_add_.sql',
    'backend/apps/api/internal/Items/queries/list.sql', 'backend/apps/api/internal/items/queries/List.sql',
    'backend/apps/api/internal/items/sub/queries/list.sql', 'backend/apps/api/internal/items/list.sql',
    'backend/apps/api/internal/items/queries/one-two.sql', query + '.txt', query + '.gz', query + '.mjs',
  ]) reject(path)
  assert.match(check([migration, goose], [migration.replace('create', 'add')])[0], /repeated migration number/)
  const later = migration.replace('000001', '000003')
  assert.match(check([later, goose], [migration])[0], /out-of-order/)
  assert.deepEqual(check([migration, goose], [later, goose]), [])
  assert.match(check([query, sqlc], [query, sqlc])[0], /duplicate backend path/)
})

test('Goose Up and Down are standalone, ordered and restricted to complete schema changes', () => {
  for (const body of [
    '', up, down, down + '\n' + up, up + '\n' + goose, goose + '\n' + down,
    'SELECT 1;\n' + goose, goose.replace('Up', 'Up trailing'), up + ' ' + down,
    '-- +goose Up\n/* SELECT 1; */\n' + down, up + '\n-- +goose Down\n-- comment;',
    up + '\n-- +goose Down\n;', goose.slice(0, -1), up + '\n/*\n' + down + '\n*/',
    up + '\nSELECT $$\n' + down + '\n$$;', up + '\n-- +goose Down\nnot sql;', goose + '\n/* open',
    up + '\n-- +goose StatementBegin\n' + down, up + '\n-- +goose StatementEnd\n' + down,
    goose + '\n-- +goose NO TRANSACTION', goose + '\n-- name: Bad :exec\nDROP TABLE other;',
  ]) reject(migration, body)
  for (const sql of [
    'SELECT 1;', 'INSERT INTO items VALUES (1);', 'DELETE FROM items;', 'UPDATE items SET id = 1;',
    'CREATE TABLE copied AS SELECT * FROM items;', 'CREATE TABLE copied AS TABLE items;',
    'COPY items TO STDOUT;', 'TRUNCATE items;',
    'CREATE ROLE guest;', 'DO $$ BEGIN END; $$;', 'CALL load_rows();',
  ]) reject(migration, up + '\n' + sql + '\n' + down)
  const schema = [
    '/* /* nested */ */', up, "ALTER TABLE items ADD COLUMN title text DEFAULT 'a;''b';",
    '-- +goose StatementBegin', 'CREATE FUNCTION check_items() RETURNS trigger LANGUAGE plpgsql AS $$',
    "BEGIN IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW; END;", '$$;',
    '-- +goose StatementEnd', 'CREATE TRIGGER guard BEFORE UPDATE OR DELETE ON items EXECUTE FUNCTION check_items();',
    'CREATE VIEW public_items AS SELECT id FROM items;', 'REVOKE ALL ON items FROM PUBLIC;', down,
  ]
  assert.deepEqual(check([migration, schema.join('\n')]), [])
  for (const body of [
    'INSERT /* sample */ INTO items VALUES (1);', 'UPDATE items SET id = 1;',
    'DELETE FROM items;', "EXECUTE 'sample';", 'COPY items TO STDOUT;',
  ]) reject(migration, schema.join('\n').replace('RETURN NEW;', body))
  reject(migration, up + "\nCREATE FUNCTION load() RETURNS void LANGUAGE sql AS 'DELETE FROM items;';\n" + down)
})

test('sqlc names are unique per module and each query needs real positional parameters', () => {
  for (const body of [
    'SELECT $1;', '-- name: GetItem :one\n', '-- name: GetItem :one\n/* SELECT $1; */',
    sqlc.replace('ListItems', 'listItems'), sqlc.replace('ListItems', 'List_Items'),
    sqlc.replace(':many', ':batchone'), sqlc.replace(':many', ':execresult'),
    sqlc.replace(' :many', ''), sqlc.slice(0, -1), sqlc + '\nSELECT 2;', sqlc + '\n' + sqlc,
    sqlc + ' -- name: Bad :many', sqlc.replace('$1', '1'), sqlc.replace('$1', '$2'),
    sqlc.replace('$1', '$0'), sqlc.replace('$1', '$1 + $3'), sqlc.replace('$1', 'label$1'),
    sqlc.replace('$1', '1 /* $1 */'), sqlc.replace('$1', '1 -- $1\n'),
    sqlc.replace('$1', "'$1'"), sqlc.replace('$1', '"$1"'), sqlc.replace('$1', '$tag$$1$tag$'),
    '-- name: Load :exec\nINSERT INTO items VALUES ($1), (2);',
    '-- name: Load :exec\nINSERT INTO items VALUES ($1, 2);',
    "-- name: Load :exec\nINSERT INTO items VALUES ($1, 'synthetic-value');",
    '-- name: Drop :exec\nDROP TABLE $1;', '-- name: Copy :exec\nSELECT $1 INTO other;',
  ]) reject(query, body)
  assert.match(check([query, sqlc], [query.replace('list_items', 'other'), sqlc])[0], /duplicate sqlc query/)
})

test('renamed exports and hidden credentials yield only a safe diagnostic', () => {
  for (const body of [
    '-- PostgreSQL database dump\n', '-- Dumped by pg_dump\n', '-- MySQL dump\n',
    'COPY items (id) FROM stdin;\n1\n\\.\n', 'copy items\n to stdout;\n',
    'PGDMP', 'SQLite format 3', "COPY items TO 'example';", "INSERT INTO items VALUES ('sample');",
  ]) {
    reject(source, body, /data export/)
    reject(migration, body + goose, /data export/)
  }
  const value = 'synthetic-value-never-print'
  for (const text of [
    ['password', value].join('='), ['PGPASSWORD', value].join('='), ['DATABASE_URL', value].join('='),
    ['EXAMPLE_CLIENT_SECRET', value].join('='), ['EXAMPLE_API_TOKEN', value].join('='),
    JSON.stringify({ token: value }), ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'ghp_' + 'a'.repeat(36), 'postgres://' + 'user:' + value + '@localhost/example',
    'Authorization: ' + 'Bearer ' + value, 'postgresql://db.example.invalid/sample',
    'postgres://localhost.example.invalid/sample',
  ]) reject(source, text, /credential/)
  assert.deepEqual(check([readme, 'postgresql://127.0.0.1:5432/sample']), [])
})

test('the backend limit is 1 MiB of UTF-8 text, including checked-in scripts and docs', () => {
  reject(readme, 'a\0b', /binary/)
  reject(source, Buffer.of(1, 2, 3), /binary/)
  reject(source, Buffer.of(0xff), /binary/)
  reject(source, 'version https://git-lfs.github.com/spec/v1\n', /binary/)
  assert.deepEqual(check([source, 'a'.repeat(1024 * 1024)]), [])
  reject(source, 'a'.repeat(1024 * 1024 + 1), /1 MiB/)
  const errors = checkRepository([{ path: source, mode: '100644', stage: '0' }], new Set(), entries => entries)
  assert.deepEqual(errors, ['Index entry 1 - backend file exceeds 1 MiB'])
})

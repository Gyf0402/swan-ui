import assert from 'node:assert/strict'
import { quote } from './inventory.mjs'
import { isolated } from './inventory.mjs'
import { capture } from './source.mjs'
import { importBatch, migrate, readBatch, sealBatch } from './migrate.mjs'
import { withPostgres } from './postgres.mjs'

const RESOURCE = 'sw-11111111111111111111'
const TIME = '1700000000123'

function cloneTables(tables) {
  return tables.map(table => ({
    ...table,
    rows: table.rows.map(row => row.map(value => Buffer.isBuffer(value) ? Buffer.from(value) : value)),
  }))
}

function tableOf(tables, schema, name) {
  const table = tables.find(item => item.schema === schema && item.name === name)
  assert.ok(table, 'missing synthetic table ' + schema + '.' + name)
  return table
}

function columnOf(table, name) {
  const index = table.columns.findIndex(column => column.name === name)
  assert.ok(index >= 0, 'missing synthetic column ' + name)
  return index
}

function rowOf(tables, schema, name, keys) {
  const table = tableOf(tables, schema, name)
  const row = table.rows.find(candidate => keys.every(([field, value]) =>
    candidate[columnOf(table, field)] === value))
  assert.ok(row, 'missing synthetic row ' + name + ' ' + keys.map(([field, value]) => field + '=' + value).join(','))
  return row
}

function addRow(tables, schema, name, values) {
  const table = tableOf(tables, schema, name)
  table.rows.push(table.columns.map(column => values[column.name] ?? null))
}

function removeRow(tables, schema, name, keys) {
  const table = tableOf(tables, schema, name)
  const row = rowOf(tables, schema, name, keys)
  table.rows.splice(table.rows.indexOf(row), 1)
}

function setFields(tables, schema, name, keys, fields) {
  const table = tableOf(tables, schema, name)
  const row = rowOf(tables, schema, name, keys)
  for (const [field, value] of Object.entries(fields)) row[columnOf(table, field)] = value
}

function validTables(batch) {
  const tables = cloneTables(batch.tables)
  const owner = rowOf(tables, 'ops', 'project_boards', [['id', 'Board']])[
    columnOf(tableOf(tables, 'ops', 'project_boards'), 'owner')]
  setFields(tables, 'ops', 'project_boards', [['id', 'Board']], { cover_ref: RESOURCE })
  setFields(tables, 'ops', 'project_boards', [['id', 'board']], { owner: 'staff', cover_ref: RESOURCE })
  addRow(tables, 'ops', 'project_boards', {
    id: 'plain', owner, title: 'plain', description: '', visibility: 'private', share_token: null,
    theme: 'blue', cover_ref: '', revision: '1', created: TIME, updated: TIME,
  })
  addRow(tables, 'ops', 'project_board_sections', {
    id: 'section-b', board: 'board', title: 'title', note: '', position: '2', created: TIME, updated: TIME,
  })
  addRow(tables, 'ops', 'project_board_items', {
    board: 'board', item: RESOURCE, section_id: 'section-b', note: '', position: '1', added: TIME, updated: TIME,
  })
  addRow(tables, 'ops', 'project_board_items', {
    board: 'plain', item: RESOURCE, section_id: '', note: '', position: '1', added: TIME, updated: TIME,
  })
  return tables
}

async function assertEmpty(db, batch) {
  const tables = batch.tables.map(table => 'SELECT 1 FROM ' + quote(table.schema) + '.' + quote(table.name))
  assert.equal((await db.query(tables.join(' UNION ALL '))).rowCount, 0, 'failed import left rows')
  assert.equal((await db.query('SELECT 1 FROM public.import_batch')).rowCount, 0, 'failed import left a batch marker')
}

async function checkBoards(db, source) {
  const sourceBatch = readBatch(source)
  const valid = sealBatch(validTables(sourceBatch))
  const invalid = new Map([
    ['section-cross-board', tables => setFields(tables, 'ops', 'project_board_items',
      [['board', 'Board'], ['item', RESOURCE]], { section_id: 'section-b' })],
    ['cover-cross-board', tables => {
      removeRow(tables, 'ops', 'project_board_items', [['board', 'Board'], ['item', RESOURCE]])
      setFields(tables, 'ops', 'project_boards', [['id', 'Board']], { cover_ref: RESOURCE })
    }],
    ['section-case', tables => setFields(tables, 'ops', 'project_board_items',
      [['board', 'Board'], ['item', RESOURCE]], { section_id: 'SECTION' })],
    ['cover-case', tables => setFields(tables, 'ops', 'project_boards',
      [['id', 'Board']], { cover_ref: RESOURCE.toUpperCase() })],
    ['orphan', tables => {
      setFields(tables, 'ops', 'project_board_items', [['board', 'Board'], ['item', RESOURCE]], {
        section_id: 'missing-section',
      })
      setFields(tables, 'ops', 'project_boards', [['id', 'Board']], { cover_ref: 'missing-item' })
    }],
  ])

  for (const [name, mutate] of invalid) {
    const tables = cloneTables(valid.tables)
    mutate(tables)
    const candidate = sealBatch(tables)
    await assert.rejects(importBatch(db, candidate), /orphaned records/, name + ' should fail ownership checks')
    await assertEmpty(db, candidate)
  }

  const first = await importBatch(db, valid)
  assert.equal(first.applied, true)
  const repeat = await importBatch(db, valid)
  assert.equal(repeat.applied, false)
  assert.deepEqual(repeat.verification, first.verification)

  const boards = new Map((await db.query('SELECT id,owner,cover_ref FROM ops.project_boards')).rows
    .map(row => [row.id, row]))
  assert.deepEqual([...boards.keys()].sort(), ['Board', 'board', 'plain'])
  assert.equal(boards.get('Board').cover_ref, RESOURCE)
  assert.equal(boards.get('board').owner, 'staff')
  assert.equal(boards.get('board').cover_ref, RESOURCE)
  assert.equal(boards.get('plain').cover_ref, '')
  assert.equal(boards.get('Board').cover_ref, boards.get('board').cover_ref)

  const sections = new Map((await db.query('SELECT id,board,title,position FROM ops.project_board_sections')).rows
    .map(row => [row.id, row]))
  assert.deepEqual([...sections.keys()].sort(), ['section', 'section-b'])
  assert.equal(sections.get('section').board, 'Board')
  assert.equal(sections.get('section-b').board, 'board')
  assert.equal(sections.get('section').title, sections.get('section-b').title)
  assert.equal(sections.get('section').position, '1')
  assert.equal(sections.get('section-b').position, '2')

  const items = new Map((await db.query(
    'SELECT board,item,section_id,position FROM ops.project_board_items')).rows
    .map(row => [row.board + '/' + row.item, row]))
  assert.deepEqual([...items.keys()].sort(), ['Board/' + RESOURCE, 'board/' + RESOURCE, 'plain/' + RESOURCE])
  assert.equal(items.get('Board/' + RESOURCE).section_id, 'section')
  assert.equal(items.get('board/' + RESOURCE).section_id, 'section-b')
  assert.equal(items.get('plain/' + RESOURCE).section_id, '')
  assert.equal(items.get('Board/' + RESOURCE).position, '1')
  assert.equal(items.get('board/' + RESOURCE).position, '1')
  assert.equal(items.get('plain/' + RESOURCE).position, '1')

  const reread = readBatch(source)
  assert.equal(reread.digest, sourceBatch.digest, 'source digest changed')
  return {
    ok: true,
    variants: [...invalid.keys()],
    boards: boards.size,
    sections: sections.size,
    items: items.size,
    applied: first.applied,
    idempotent: repeat.applied === false,
    sourceDigest: sourceBatch.digest,
  }
}

let stage = 'capture'
const reportError = console.error
console.error = () => {}
try {
  const result = await isolated(async root => {
    stage = 'capture'
    const source = await capture(root)
    stage = 'migrate'
    return withPostgres(root, async db => {
      await migrate(db, source.inventory)
      stage = 'boards'
      return checkBoards(db, source)
    })
  })
  console.log(JSON.stringify(result))
} catch {
  reportError(JSON.stringify({ stage }))
  process.exitCode = 1
} finally {
  console.error = reportError
}

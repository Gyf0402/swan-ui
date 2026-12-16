import assert from 'node:assert/strict'
import { importBatch, migrate } from './migrate.mjs'

async function expectViolation(db, code, sql) {
  await db.query('SAVEPOINT negative')
  await assert.rejects(db.query(sql), { code })
  await db.query('ROLLBACK TO SAVEPOINT negative')
  await db.query('RELEASE SAVEPOINT negative')
}

// Pre-cutover probes run in a transaction that never becomes a business write.
async function businessChecks(db, id) {
  await db.query('BEGIN')
  try {
    const visible = async () => (await db.query(
      'SELECT e.summary->>\'title\' AS title, e.code, e.cover, e.published, w.cover AS draft_cover, w.code AS draft ' +
      'FROM ops.works w JOIN main.accounts a ON a.id=w.owner JOIN ops.editions e ON e.id=w.id ' +
      'LEFT JOIN ops.people p ON p.id=w.owner LEFT JOIN ops.hidden h ON h.id=w.id ' +
      'WHERE h.id IS NULL AND coalesce(p.disabled,0)=0'
    )).rows
    const live = await visible()
    assert.equal(live.length, 1)
    assert.equal(live[0].title, '已公开')
    assert.equal(live[0].code, '<p>public</p>')
    assert.equal(live[0].draft, '<p>draft</p>')
    assert.equal(live[0].draft_cover, null)
    assert.equal(live[0].cover.subarray(8, 12).toString(), 'WEBP')
    assert.equal(live[0].published, '1700000000123')
    assert.equal((await db.query('SELECT n FROM ops.engagement')).rows[0].n, '9007199254740993')
    assert.equal((await db.query('SELECT id FROM ops.project_boards WHERE share_token IS NULL')).rowCount, 2)
    assert.equal((await db.query("SELECT id FROM ops.project_boards WHERE id='Board'")).rowCount, 1)
    assert.equal((await db.query("SELECT id FROM main.accounts WHERE login='pilot56'")).rows[0].id, id)
    assert.equal((await db.query("SELECT id FROM main.accounts WHERE login='PILOT56'")).rowCount, 0)

    await expectViolation(db, '23505', "UPDATE main.accounts SET login='pilot56' WHERE id='staff'")
    await expectViolation(db, '23505', "UPDATE ops.people SET role='owner' WHERE id='staff'")
    await expectViolation(db, '23514', "UPDATE ops.people SET disabled=2 WHERE id='staff'")
    await expectViolation(db, '23502', "UPDATE main.accounts SET name=NULL WHERE id='staff'")
    await expectViolation(db, '22P02', "UPDATE main.accounts SET state='malformed' WHERE id='staff'")
    await expectViolation(db, '23503', "INSERT INTO main.sessions VALUES ('bad',4102444800000,'missing')")
    const duplicate = "INSERT INTO ops.reports SELECT 'new',work,reporter,reason,note,sent,closed,edition FROM ops.reports"
    await expectViolation(db, '23505', duplicate)
    await db.query('UPDATE ops.reports SET closed=1700000000125')
    assert.equal((await db.query(duplicate)).rowCount, 1)

    await db.query("INSERT INTO main.sessions VALUES ('test',4102444800000,$1)", [id])
    await db.query('SAVEPOINT before_disable')
    const disable = async () => {
      await db.query('UPDATE ops.people SET disabled=1 WHERE id=$1', [id])
      assert.equal((await db.query('DELETE FROM main.sessions WHERE account=$1', [id])).rowCount, 1)
    }
    await disable()
    assert.equal((await visible()).length, 0)
    await db.query('ROLLBACK TO SAVEPOINT before_disable')
    assert.equal((await visible()).length, 1)
    await disable()
    const audit = await db.query("INSERT INTO ops.audit (\"actorId\",actor,action,target,detail,time) VALUES ('chief','Chief','disabled',$1,'',1700000000125) RETURNING id", [id])
    assert.equal(audit.rows[0].id, '41')
    await db.query('UPDATE ops.settings SET revision=revision+1 WHERE id=1')
    assert.equal((await db.query('SELECT 1 FROM main.sessions')).rowCount, 0)
    assert.equal((await visible()).length, 0)

    await db.query("INSERT INTO main.sessions VALUES ('staff-test',4102444800000,'staff')")
    await db.query("DELETE FROM main.accounts WHERE id='staff'")
    assert.equal((await db.query('SELECT 1 FROM main.sessions')).rowCount, 0)
    await db.query('DELETE FROM ops.editions')
    await db.query('DELETE FROM ops.works WHERE owner=$1', [id])
    for (const name of ['studio_history', 'studio_art', 'creator_activity']) {
      assert.equal((await db.query('SELECT 1 FROM ops.' + name)).rowCount, 0, name + ' trigger')
    }
  } finally {
    await db.query('ROLLBACK')
  }
}

export async function rehearse(db, source, batch) {
  const postgres = (await db.query('SHOW server_version')).rows[0].server_version
  await assert.rejects(migrate(db, [...source.inventory, { name: 'unexpected' }]), /SQLite schema drift/)
  assert.equal(await migrate(db, source.inventory), true)
  assert.equal(await migrate(db, source.inventory), false)
  const tables = await db.query("SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('main','ops')")
  assert.deepEqual(tables.rows.map(t => t.schemaname + '.' + t.tablename).sort(),
    batch.tables.map(t => t.schema + '.' + t.name).sort())
  const triggers = await db.query("SELECT trigger_name FROM information_schema.triggers WHERE trigger_schema IN ('main','ops')")
  assert.deepEqual(triggers.rows.map(t => t.trigger_name).sort(), batch.tables.flatMap(t => t.triggers.map(g => g.name)).sort())
  const named = batch.tables.flatMap(t => t.indexes.filter(i => i.sql).map(i => i.name)).sort()
  const actual = await db.query("SELECT indexname FROM pg_indexes WHERE schemaname IN ('main','ops')")
  assert.deepEqual(actual.rows.map(row => row.indexname).filter(name => named.includes(name)).sort(), named)

  await assert.rejects(importBatch(db, batch, true), /orphaned records/)
  const check = batch.tables.map(t => 'SELECT 1 FROM ' + t.schema + '.' + t.name)
  check.push('SELECT 1 FROM public.import_batch')
  assert.equal((await db.query(check.join(' UNION ALL '))).rowCount, 0)

  const first = await importBatch(db, batch)
  assert.equal(first.applied, true)
  await businessChecks(db, source.user.id)
  const repeat = await importBatch(db, batch)
  assert.equal(repeat.applied, false)
  assert.deepEqual(repeat.verification, first.verification)
  await assert.rejects(importBatch(db, { ...batch, digest: 'different' }), /Different batch/)
  return { postgres, migration: 1, indexes: named.length, rollback: true, idempotent: true, verification: repeat.verification }
}

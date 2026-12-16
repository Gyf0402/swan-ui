import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { loadBackupKey } from '../../../prototype/src/backup-signing.mjs'
import { termsVersion } from '../../../prototype/src/community-store.mjs'
import { pairedBackup } from '../../../prototype/src/paired-backup.mjs'
import { files, readInventory, serve } from './inventory.mjs'
import { fixture } from './fixture.mjs'

async function request(origin, path, { cookie, body, status = 200 } = {}) {
  const res = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
  const data = await res.json()
  assert.equal(res.status, status, path + ' response ' + res.status)
  return { ...data, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}

export async function capture(root) {
  const source = join(root, 'source')
  const snapshot = join(root, 'snapshot')
  const staged = join(root, 'staged')
  const body = { name: 'Pilot56', password: randomUUID(), consent: termsVersion }
  const login = { name: 'ＰＩＬＯＴ56', password: body.password }
  const { user, cookie } = await serve(source, async origin => {
    const result = await request(origin, 'register', { body })
    await request(origin, 'register', { body: { ...body, name: login.name }, status: 409 })
    return result
  })
  assert(cookie)
  const accounts = join(source, files.main)
  const ops = join(source, files.ops)
  const db = new DatabaseSync(accounts)
  try {
    db.prepare('ATTACH DATABASE ? AS ops').run(ops)
    db.function('maker', () => user.id)
    db.function('webp', () => Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'))
    db.exec(fixture)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 1)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM ops.member_recovery').get().n, 1)
    assert.equal(db.prepare('SELECT revoked FROM ops.invitation_batches').get().revoked, null)
  } finally {
    db.close()
  }

  // Both the HTTP listener and the last fixture writer have now closed.
  const key = loadBackupKey({ env: { SWAN_BACKUP_HMAC_KEY: randomBytes(32).toString('hex') } })
  const pair = (...args) => pairedBackup(args, { key, strict: true })
  const { batch } = pair('backup', accounts, ops, snapshot)
  const verified = pair('verify', snapshot)
  assert.equal(verified.batch, batch)
  assert.equal(verified.verification.authentic, true)
  const restore = dir => {
    assert.equal(pair('restore', snapshot, dir).batch, batch)
    for (const schema of ['main', 'ops']) {
      const copy = new DatabaseSync(join(dir, files[schema]), { readOnly: true })
      try {
        if (schema === 'main') assert(!copy.prepare('SELECT 1 FROM sessions').get())
        else {
          assert(!copy.prepare('SELECT 1 FROM member_recovery').get())
          assert(copy.prepare('SELECT revoked FROM invitation_batches').get().revoked > 0)
        }
      } finally {
        copy.close()
      }
    }
  }
  restore(staged)
  const inventory = readInventory(source)
  return { user, cookie, login, staged, inventory, restore }
}

export async function relogin(dir, { cookie, login, user }) {
  await serve(dir, async origin => {
    assert.equal((await request(origin, 'me', { cookie })).user, null)
    const fresh = await request(origin, 'login', { body: login })
    assert(fresh.cookie && fresh.cookie !== cookie)
    const me = await request(origin, 'me', { cookie: fresh.cookie })
    assert.equal(me.user.id, user.id)
    assert.equal(me.user.name, 'Pilot56')
    assert.equal(me.state.preferences.compact, true)
  })
}

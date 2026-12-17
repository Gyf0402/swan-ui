import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Client } from 'pg'
import { host, port } from './inventory.mjs'
import { linkPostgresLibraries } from '../../../backend/tools/fixture/postgres-files.mjs'

// Use only the bundled binaries. Never resolve initdb or pg_ctl through PATH.
export async function withPostgres(root, run) {
  const platform = process.platform === 'win32' ? 'windows' : process.platform
  const { initdb, pg_ctl } = await import('@embedded-postgres/' + platform + '-' + process.arch)
  const data = join(root, 'pgdata')
  const options = { cwd: root, env: { ...process.env }, windowsHide: true, stdio: 'pipe', encoding: 'utf8', timeout: 45_000 }
  linkPostgresLibraries(initdb, root, options.env)
  const password = randomBytes(32).toString('hex')
  const user = 'pilot_' + randomBytes(8).toString('hex')
  const passwordFile = join(root, 'init-password')
  const args = ['-D', data, '--no-locale', '--encoding=UTF8', '--auth=scram-sha-256', '-U', user, '--pwfile', passwordFile]
  // Windows initdb embeds an ANSI path into a UTF-8 COPY statement.
  if (platform === 'windows' && /[^\x00-\x7f]/.test(initdb)) {
    assert(!/[^\x00-\x7f]/.test(root), 'Use an ASCII-only TEMP directory on Windows')
    const share = join(root, 'share')
    cpSync(join(dirname(initdb), '..', 'share'), share, { recursive: true })
    args.push('-L', share)
  }
  writeFileSync(passwordFile, password + '\n', { flag: 'wx', mode: 0o600 })
  try {
    execFileSync(initdb, args, options)
  } finally {
    unlinkSync(passwordFile)
  }
  // The Windows server inherits pg_ctl's file handles. A pipe here would block until shutdown.
  const ctl = (...cmd) => execFileSync(pg_ctl, ['-D', data, '-w', '-t', '30', ...cmd], { ...options, stdio: 'ignore' })
  const log = join(root, 'pg.log')
  function stop() {
    if (existsSync(join(data, 'postmaster.pid'))) ctl('stop', '-m', 'fast')
  }
  const interrupt = () => process.exit(130)
  process.once('exit', stop)
  process.once('SIGINT', interrupt)
  process.once('SIGTERM', interrupt)
  try {
    try {
      ctl('start', '-l', log, '-o', '-h ' + host + ' -p ' + port + ' -c unix_socket_directories= -c timezone=UTC')
    } catch (error) {
      console.error('Temporary PostgreSQL startup failed.')
      throw error
    }
    const db = new Client({ host, port, user, password, database: 'postgres', ssl: false, connectionTimeoutMillis: 5000 })
    await db.connect()
    try {
      const row = (await db.query("SELECT current_setting('data_directory') AS path, current_setting('server_encoding') AS encoding")).rows[0]
      assert.equal(row.path.replaceAll('\\', '/'), data.replaceAll('\\', '/'))
      assert.equal(row.encoding, 'UTF8')
      return await run(db)
    } finally {
      await db.end()
    }
  } finally {
    stop()
    process.off('exit', stop)
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', interrupt)
  }
}

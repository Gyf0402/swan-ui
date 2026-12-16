import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { copyToClipboard } from '../src/clipboard.mjs'
import { fixtureItems, startFixture } from './fixture.mjs'
import { cleanup, invoke, tempDir } from './helpers.mjs'

test('prompt CLI supports all targets and reports copied or fallback clearly', async () => {
  const home = await tempDir()
  const fixture = await startFixture()
  try {
    const copiedResult = await invoke([
      'copy', 'glass-button', '--target', 'claude', '--locale', 'en', '--api', fixture.api, '--json',
    ], {
      home,
      deps: { copyToClipboard: async text => ({ copied: true, command: ['fixture'], text }) },
    })
    assert.equal(copiedResult.exitCode, 0)
    assert.equal(copiedResult.json.copied, true)
    assert.match(copiedResult.json.prompt, /Claude Code/)
    assert.match(copiedResult.json.prompt, /Bilal Abdullah Gürşen/)
    const fallback = await invoke([
      'copy', 'glass-button', '--target', 'codex', '--locale', 'zh', '--api', fixture.api, '--json',
    ], {
      home,
      deps: { copyToClipboard: async () => ({ copied: false, reason: 'unavailable' }) },
    })
    assert.equal(fallback.exitCode, 0)
    assert.equal(fallback.json.copied, false)
    assert.equal(fallback.json.fallback, 'stdout')
    assert.match(fallback.json.prompt, /Codex/)
    assert.match(fallback.stderr, /剪贴板不可用/)
    const stdoutOnly = await invoke([
      'copy', 'glass-button', '--stdout', '--api', fixture.api,
    ], {
      home,
      deps: { copyToClipboard: async () => { throw new Error('must not call clipboard') } },
    })
    assert.equal(stdoutOnly.exitCode, 0)
    assert.match(stdoutOnly.stdout, /Liquid Glass UI/)
  } finally {
    await fixture.close()
    await cleanup(home)
  }
})

test('clipboard uses fixed executable arguments, passes text on stdin and never enables a shell', async () => {
  let captured
  const child = new EventEmitter()
  let input
  child.stdout = null
  child.stderr = { resume() {} }
  child.kill = () => {}
  child.stdin = {
    once() {},
    end(value, encoding) {
      input = { value, encoding }
      queueMicrotask(() => child.emit('close', 0))
    },
  }
  const result = await copyToClipboard('中文 "$(evil); rm -rf /`', {
    platform: 'win32',
    spawnImpl(command, args, options) {
      captured = { command, args, options }
      return child
    },
  })
  assert.equal(result.copied, true)
  assert.match(captured.command, /(?:^|[\\/])powershell\.exe$/i)
  assert.equal(captured.options.shell, false)
  assert.equal(captured.args.join(' ').includes('rm -rf'), false)
  assert.equal(captured.args.join(' ').includes('中文'), false)
  assert.equal(input.value, '中文 "$(evil); rm -rf /`')
  assert.equal(input.encoding, 'utf8')
})

test('clipboard returns a fallback signal when a launcher fails', async () => {
  const child = new EventEmitter()
  child.stderr = { resume() {} }
  child.stdin = { once() {}, end() { queueMicrotask(() => child.emit('error', Object.assign(new Error('missing'), { code: 'ENOENT' }))) } }
  const result = await copyToClipboard('hello', {
    platform: 'win32',
    spawnImpl: () => child,
  })
  assert.deepEqual(result, { copied: false, reason: 'unavailable' })
})

test('prompt human output, parser errors, help locales and config file work', async () => {
  const home = await tempDir()
  const fixture = await startFixture()
  try {
    await writeFile(join(home, 'config.json'), JSON.stringify({
      apiUrl: fixture.api, target: 'cursor', locale: 'ja',
    }))
    const result = await invoke(['prompt', 'glass-button'], { home })
    assert.equal(result.exitCode, 0)
    assert.match(result.stdout, /Cursor/)
    assert.match(result.stdout, /Liquid Glass UI · Bilal Abdullah Gürşen · MIT/)
    for (const locale of ['zh', 'en', 'ko', 'ja', 'tr']) {
      const help = await invoke(['help', '--locale', locale], { home })
      assert.equal(help.exitCode, 0)
      assert.match(help.stdout, /swan-ai <command>/)
    }
    const duplicate = await invoke(['search', 'a', '--locale', 'zh', '--lang', 'en', '--json'], { home })
    assert.equal(duplicate.exitCode, 2)
    assert.equal(duplicate.json.error.code, 'DUPLICATE_OPTION')
    const missingValue = await invoke(['apply', 'glass-button', '--to', '--write', '--json'], { home })
    assert.equal(missingValue.exitCode, 2)
    assert.equal(missingValue.json.error.code, 'MISSING_VALUE')
    const badTarget = await invoke(['prompt', 'glass-button', '--target', 'unknown', '--api', fixture.api, '--json'], { home })
    assert.equal(badTarget.exitCode, 2)
    assert.equal(badTarget.json.error.code, 'INVALID_TARGET')
    const unknown = await invoke(['frobnicate', '--json'], { home })
    assert.equal(unknown.exitCode, 2)
    assert.equal(unknown.json.error.code, 'UNKNOWN_COMMAND')
  } finally {
    await fixture.close()
    await cleanup(home)
  }
})

test('bin entrypoint runs without external network and exit code propagates', async () => {
  const home = await tempDir()
  const bin = fileURLToPath(new URL('../bin/swan-ai.mjs', import.meta.url))
  try {
    const env = { PATH: process.env.PATH, PATHEXT: process.env.PATHEXT, SystemRoot: process.env.SystemRoot, SWAN_UI_HOME: home }
    const version = spawnSync(process.execPath, [bin, '--version'], { encoding: 'utf8', env, timeout: 10000 })
    assert.equal(version.status, 0)
    assert.equal(version.stdout.trim(), '0.1.0')
    const doctor = spawnSync(process.execPath, [bin, 'doctor', '--json'], { encoding: 'utf8', env, timeout: 10000 })
    assert.equal(doctor.status, 0)
    const report = JSON.parse(doctor.stdout)
    assert.equal(report.api.configured, false)
    assert.equal(report.api.status, 'not_configured')
    const bad = spawnSync(process.execPath, [bin, 'info', 'x', '--api', 'http://example.com', '--json'], {
      encoding: 'utf8', env, timeout: 10000,
    })
    assert.equal(bad.status, 2)
    assert.equal(JSON.parse(bad.stderr).error.code, 'INVALID_API_URL')
    assert.equal(fixtureItems['glass-button'].author, 'Bilal Abdullah Gürşen')
  } finally {
    await cleanup(home)
  }
})

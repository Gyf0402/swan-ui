// The public v1 examples and Node process must remain mutually intelligible.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import examples from '../../packages/contracts/compiler/v1.examples.json' with { type: 'json' }
import { validateFrame, previewFailure } from '../../tools/pilot/worker/protocol.mjs'

function exchange(sample, edit = () => {}) {
  const input = structuredClone(sample)
  input.message.deadlineMs = Date.now() + 15_000
  edit(input.message)
  validateFrame(input)
  const child = spawnSync(process.execPath, ['main.mjs'], {
    cwd: new URL('../services/compiler/', import.meta.url),
    env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {},
    windowsHide: true, timeout: 20_000, encoding: 'utf8',
    input: JSON.stringify(input) + '\n', maxBuffer: 4 * 1024 * 1024 + 1,
  })
  assert.ok(child.status === 0 && child.stderr === '', 'compiler did not exit cleanly')
  const output = child.stdout.split('\n')
  assert.ok(output.length === 2 && output[1] === '', 'expected one complete response')
  let response
  try {
    response = validateFrame(JSON.parse(output[0]))
  } catch { assert.fail('invalid v1 response') }
  for (const key of ['kind', 'revision', 'requestId', 'version']) {
    assert.ok(response[key] === input[key], 'response did not match request')
  }
  return response
}

test('v1 studio example compiles in the independent Node service', () => {
  const { message } = exchange(examples.studio)
  assert.equal(message.status, 'ok')
  assert.ok(message.artifact.code && typeof message.artifact.styles === 'string')
})

test('studio diagnostics and time limits follow the published contract', () => {
  const bad = exchange(examples.studio, m => { m.files[0].content = 'export default () => <' })
  assert.equal(bad.message.status, 'issue')
  assert.equal(bad.message.issue.kind, 'syntax')
  assert.equal(previewFailure(bad).status, 200)
  const late = exchange(examples.studio, m => { m.deadlineMs = 1 })
  assert.equal(late.message.status, 'timeout')
  assert.equal(previewFailure(late).status, 503)
})

test('unsupported snapshots fail explicitly without dependency reads', () => {
  const snapshot = exchange(examples.snapshot)
  assert.equal(snapshot.message.status, 'unavailable')
  assert.equal(previewFailure(snapshot).frameEvent.type, 'swan:unavailable')
})

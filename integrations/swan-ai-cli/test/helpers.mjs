import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCli } from '../src/cli.mjs'

export async function tempDir(prefix = 'swan-ai-cli-') {
  return mkdtemp(join(tmpdir(), prefix))
}

export async function cleanup(dir) {
  await rm(dir, { recursive: true, force: true })
}

export async function invoke(args, {
  home, env = {}, deps = {},
} = {}) {
  let stdout = ''
  let stderr = ''
  const merged = {
    PATH: process.env.PATH,
    PATHEXT: process.env.PATHEXT,
    SystemRoot: process.env.SystemRoot,
    ...(home ? { SWAN_UI_HOME: home } : {}),
    ...env,
  }
  const result = await runCli(args, {
    io: { stdout: { write: value => { stdout += String(value) } }, stderr: { write: value => { stderr += String(value) } } },
    env: merged,
    deps,
  })
  let json
  const source = stdout.trim().startsWith('{') ? stdout : stderr.trim().startsWith('{') ? stderr : ''
  if (source) {
    try { json = JSON.parse(source) } catch {}
  }
  return { ...result, stdout, stderr, json }
}

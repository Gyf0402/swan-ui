import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

export const DEMO_ORIGIN = 'http://127.0.0.1:4196'

export function buildDemoEnv(baseEnv = process.env) {
  return {
    ...baseEnv,
    SWAN_PUBLIC_ORIGIN: DEMO_ORIGIN,
  }
}

export function runDemoBuild(
  cwd = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  baseEnv = process.env,
  runSync = spawnSync,
) {
  const env = buildDemoEnv(baseEnv)
  const viteBin = resolve(cwd, 'node_modules/vite/bin/vite.js')
  const verifyScript = resolve(cwd, 'scripts/verify-static-build.mjs')

  const build = runSync(process.execPath, [viteBin, 'build'], {
    cwd,
    env,
    stdio: 'inherit',
  })
  if (build.error) throw build.error
  if (build.status !== 0) return build.status ?? 1

  const verify = runSync(process.execPath, [verifyScript], {
    cwd,
    env,
    stdio: 'inherit',
  })
  if (verify.error) throw verify.error
  return verify.status ?? 1
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  process.exit(runDemoBuild())
}

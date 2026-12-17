import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { verifyAccess } from './run.mjs'

function compare(expected, candidate) {
  if (!Array.isArray(expected) || !Array.isArray(candidate) ||
      expected.length !== 16 || candidate.length !== expected.length) {
    throw new Error('Identity count mismatch')
  }
  for (const [index, row] of expected.entries()) {
    if (!isDeepStrictEqual(row, candidate[index])) {
      // Do not expose identity fields or raw bodies in TAP diagnostics.
      throw new Error('Identity mismatch at sample ' + (index + 1))
    }
  }
}

function exerciseGo() {
  const cwd = fileURLToPath(new URL('../../../backend/apps/api/', import.meta.url))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(path|pathext|systemroot|windir|comspec|home|userprofile|appdata|localappdata|temp|tmp|tmpdir|gopath|gomodcache|gocache)$/i.test(name)))
  const result = spawnSync('go', ['run', '-mod=readonly', './cmd/swan-identity'], {
    cwd, windowsHide:true, stdio:['ignore','pipe','pipe'], encoding:'utf8',
    env:{...env, CGO_ENABLED:'0', GOWORK:'off', GOENV:'off', GOTOOLCHAIN:'local', GOPROXY:'off'},
    timeout:90_000, maxBuffer:128*1024,
  })
  if (result.error || result.status !== 0 || result.stderr?.trim()) {
    throw new Error('Synthetic Go identity command failed. Check the local Go toolchain.')
  }
  try { return JSON.parse(result.stdout) }
  catch { throw new Error('Invalid identity report') }
}

test('16 synthetic identity reads agree across Node, the Node projection and Go', async () => {
  // Generate the Go observations first. No baseline output crosses this boundary.
  const actual = exerciseGo()
  const baseline = await verifyAccess({batch:'identity', exportCases:true})
  if (baseline.differences !== 0 || baseline.requestsPerRun !== 29 ||
      baseline.reads['/api/me'] !== 4 || baseline.reads['/api/creator'] !== 12) {
    throw new Error('Identity control group changed')
  }
  compare(baseline.cases, actual)
  const user = actual.findIndex(entry => entry.route === '/api/me' && entry.body?.user)
  const profile = actual.findIndex(entry => entry.route === '/api/creator' && entry.status === 200)
  const controls = [
    list => list.pop(),
    list => list.reverse(),
    list => { list[user].body.state.resources.reverse() },
    list => { list[user].body.user.extra = 'unexpected' },
    list => { delete list[profile].body.collections },
    list => { list[profile].body.albums = null },
    list => { list[profile].body.following = true },
    list => { list[profile].body.avatar = 'unexpected' },
    list => { list[profile].status = 404 },
  ]
  for (const mutate of controls) {
    const changed = structuredClone(actual)
    mutate(changed)
    try { compare(baseline.cases, changed) }
    catch (err) {
      if (/^Identity (count mismatch|mismatch at sample \d+)$/.test(err.message)) continue
      throw new Error('Unexpected comparison error')
    }
    throw new Error('Changed identity sample accepted')
  }
})

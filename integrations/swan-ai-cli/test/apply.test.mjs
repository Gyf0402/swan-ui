import assert from 'node:assert/strict'
import { access, mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { validateRelativePath } from '../src/apply.mjs'
import { startFixture } from './fixture.mjs'
import { cleanup, invoke, tempDir } from './helpers.mjs'

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

test('path validator rejects traversal, absolute, Windows reserved, control and git paths', () => {
  assert.equal(validateRelativePath('src/components/GlassButton.tsx'), 'src/components/GlassButton.tsx')
  assert.equal(validateRelativePath('docs/我的 组件.md'), 'docs/我的 组件.md')
  for (const bad of [
    '../x.tsx', 'a/../../x', '/etc/passwd', 'C:/Windows/x', 'C:x', 'a\\b',
    'CON', 'dir/NUL.txt', 'COM1.tsx', 'aux', 'bad:ads.tsx', 'a/b?.tsx',
    'trailing.', 'trailing ', ' leading', 'a//b', '.git/config', 'bad\u0000.tsx',
  ]) {
    assert.throws(() => validateRelativePath(bad), error => error.code === 'UNSAFE_PATH', bad)
  }
})

test('apply defaults to dry-run and writes nothing', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'nested', 'project')
    const result = await invoke(['apply', 'glass-button', '--to', target, '--api', fixture.api, '--json'], { home })
    assert.equal(result.exitCode, 0)
    assert.equal(result.json.written, false)
    assert.equal(result.json.plan.mode, 'dry-run')
    assert.ok(result.json.plan.files.some(file => file.path === 'swan-ui.attribution.json'))
    assert.ok(result.json.plan.files.some(file => file.path === 'src/glass-button.tsx' && file.action === 'create'))
    assert.equal(result.json.plan.upstream.project, 'Liquid Glass UI')
    assert.equal(await exists(target), false)
    const filePaths = fixture.hits.filter(hit => hit.path === '/api/ai/file').map(hit => hit.params.file)
    assert.deepEqual(filePaths.sort(), ['LICENSE.txt', 'docs/button.md', 'src/glass-button.tsx'])
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('apply writes exact authorized files plus attribution manifest and preserves upstream credit', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'project')
    const result = await invoke([
      'apply', 'glass-button', '--to', target, '--write', '--api', fixture.api, '--json',
    ], { home })
    assert.equal(result.exitCode, 0)
    assert.equal(result.json.written, true)
    assert.equal(result.json.plan.mode, 'write')
    const button = await readFile(join(target, 'src/glass-button.tsx'), 'utf8')
    assert.match(button, /GlassButton/)
    const manifest = JSON.parse(await readFile(join(target, 'swan-ui.attribution.json'), 'utf8'))
    assert.equal(manifest.schema, 'swan-ai-source-manifest/1')
    assert.equal(manifest.catalogue, 'Swan UI')
    assert.equal(manifest.resource.author, 'Bilal Abdullah Gürşen')
    assert.equal(manifest.resource.license, 'MIT')
    assert.equal(manifest.upstream.project, 'Liquid Glass UI')
    assert.equal(manifest.upstream.author, 'Bilal Abdullah Gürşen')
    assert.equal(manifest.upstream.license, 'MIT')
    assert.equal(manifest.upstream.url, 'https://github.com/bilalgursen/liquid-glass')
    assert.equal(manifest.files.length, 3)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('existing destination is protected unless --force is explicit and dry-run does not overwrite', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'project')
    await mkdir(join(target, 'src'), { recursive: true })
    const source = join(target, 'src/glass-button.tsx')
    await writeFile(source, 'local custom code')
    const first = await invoke(['apply', 'glass-button', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(first.exitCode, 5)
    assert.equal(first.json.error.code, 'WRITE_CONFLICT')
    assert.equal(await readFile(source, 'utf8'), 'local custom code')
    const dryForce = await invoke(['apply', 'glass-button', '--to', target, '--force', '--api', fixture.api, '--json'], { home })
    assert.equal(dryForce.exitCode, 0)
    assert.equal(dryForce.json.written, false)
    assert.ok(dryForce.json.plan.files.some(file => file.path === 'src/glass-button.tsx' && file.action === 'replace'))
    assert.equal(await readFile(source, 'utf8'), 'local custom code')
    const forced = await invoke(['apply', 'glass-button', '--to', target, '--write', '--force', '--api', fixture.api, '--json'], { home })
    assert.equal(forced.exitCode, 0)
    assert.match(await readFile(source, 'utf8'), /GlassButton/)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('community exports retain original author, changes, stripped source URL and non-upstream notice', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'project')
    const result = await invoke(['apply', 'community-remix', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(result.exitCode, 0)
    const manifest = JSON.parse(await readFile(join(target, 'swan-ui.attribution.json'), 'utf8'))
    assert.equal(manifest.resource.author, 'Mina')
    assert.equal(manifest.resource.originalAuthor, 'Original Author')
    assert.equal(manifest.resource.changes, 'Changed blur, keyboard handling and motion timing.')
    assert.equal(manifest.resource.sourceUrl, 'https://example.com/remix')
    assert.equal(manifest.resource.sourceUrl.includes('token'), false)
    assert.equal(manifest.upstream, null)
    assert.match(manifest.upstreamNotice, /Liquid Glass UI · Bilal Abdullah Gürşen · MIT/)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('missing source and unsafe paths fail before creating or escaping target files', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'project')
    const noSource = await invoke(['apply', 'no-source', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(noSource.exitCode, 3)
    assert.equal(noSource.json.error.code, 'NO_SOURCE')
    assert.equal(await exists(target), false)
    for (const [id, code] of [['evil-path', 'UNSAFE_PATH'], ['evil-absolute', 'UNSAFE_PATH'], ['evil-reserved', 'UNSAFE_PATH'], ['dup', 'UNSAFE_PATH']]) {
      const result = await invoke(['apply', id, '--to', target, '--write', '--api', fixture.api, '--json'], { home })
      assert.equal(result.exitCode, 5, id)
      assert.equal(result.json.error.code, code, id)
      assert.equal(await exists(target), false, id)
    }
    assert.equal(await exists(resolve(workspace, 'escape.txt')), false)
    assert.equal(await exists(resolve(workspace, 'project', 'escape.txt')), false)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('symlinked destination directories are rejected without writing outside', async t => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  const target = join(workspace, 'project')
  const outside = join(workspace, 'outside')
  try {
    await mkdir(target)
    await mkdir(outside)
    try {
      await symlink(outside, join(target, 'link'), 'junction')
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
        t.skip(`filesystem does not permit test symlinks: ${error.code}`)
        return
      }
      throw error
    }
    const result = await invoke(['apply', 'symlink-item', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(result.exitCode, 5)
    assert.equal(result.json.error.code, 'UNSAFE_PATH')
    assert.equal(await exists(join(outside, 'file.tsx')), false)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('oversized files and multi-file limits fail before writing', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    const target = join(workspace, 'project')
    const result = await invoke(['apply', 'large', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(result.exitCode, 4)
    assert.ok(['RESPONSE_TOO_LARGE', 'LIMIT_EXCEEDED'].includes(result.json.error.code))
    assert.equal(await exists(target), false)
    const many = await invoke(['apply', 'too-many', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(many.exitCode, 5)
    assert.equal(many.json.error.code, 'LIMIT_EXCEEDED')
    assert.equal(await exists(target), false)
    const aggregate = await invoke(['apply', 'too-large-total', '--to', target, '--write', '--api', fixture.api, '--json'], { home })
    assert.equal(aggregate.exitCode, 5)
    assert.equal(aggregate.json.error.code, 'LIMIT_EXCEEDED')
    assert.equal(await exists(target), false)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

test('offline apply fails clearly and never fetches source files', async () => {
  const home = await tempDir()
  const workspace = await tempDir('swan-ai-workspace-')
  const fixture = await startFixture()
  try {
    await invoke(['info', 'glass-button', '--api', fixture.api], { home })
    const before = fixture.hits.length
    let fetchCalls = 0
    const result = await invoke(['apply', 'glass-button', '--to', join(workspace, 'project'), '--write', '--offline', '--json'], {
      home, env: { SWAN_UI_API: fixture.api }, deps: { fetchImpl: async () => { fetchCalls++; throw new Error('no fetch') } },
    })
    assert.equal(result.exitCode, 4)
    assert.equal(result.json.error.code, 'SOURCE_OFFLINE')
    assert.equal(fetchCalls, 0)
    assert.equal(fixture.hits.length, before)
    assert.equal(await exists(join(workspace, 'project')), false)
  } finally {
    await fixture.close()
    await cleanup(home)
    await cleanup(workspace)
  }
})

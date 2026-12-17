import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertAiRecord,
  assertNoRestricted,
  assertWebBuiltin,
  assertWebImported,
  assertWebWork,
  startMatrixFixture,
  synthetic,
  workInput,
} from './ai-publication-fixture.mjs'

// Matrix rows and their owners:
//   built-ins     -> publication.visible (admin hide/restore, shared by web + AI)
//   author work   -> published edition + work.ai grant (AI only)
//   source licence-> saving a reference edition clears work.ai, the web edition remains visible
//   public origin -> webSources vs publicSources (21st / MotionSites switch)

test('受限内容检查能识别带引号的源码、嵌套字段和 MCP 文本，报错不回显内容', () => {
  const { canary, content } = synthetic.component
  const nested = { files: [{ content }] }
  const encoded = JSON.stringify(nested)
  const mcp = { result: { content: [{ type: 'text', text: encoded }] } }
  for (const value of [content, nested, encoded, mcp]) {
    for (const marker of [canary, content]) {
      assert.throws(() => assertNoRestricted(value, [marker], 'probe'), {
        code: 'ERR_ASSERTION', message: 'probe must not contain restricted content',
      })
    }
  }
  assertNoRestricted({ result: { content: [{ text: '{"items":[]}' }] } }, [canary, content], 'probe')
  assertNoRestricted(nested, [synthetic.motion.canary], 'probe')
})

test('内置组件被管理员下架后，网页与 AI 列表、详情和下载同步消失，恢复后同步返回', async t => {
  const f = await startMatrixFixture(t)
  const baseline = await f.counts()
  assert.ok(baseline.glass > 0, 'fixture must expose built-in glass components')

  const record = {
    source: 'glass', id: synthetic.builtin.id, query: synthetic.builtin.query,
    title: synthetic.builtin.title, file: synthetic.builtin.file, unique: false,
  }

  await assertWebBuiltin(f, { visible: true })
  const original = await assertAiRecord(f, { ...record, expected: true, count: baseline.glass, license: 'MIT' })

  await f.hide(synthetic.builtin.id)
  await assertWebBuiltin(f, { visible: false })
  await assertAiRecord(f, { ...record, expected: false, count: baseline.glass - 1, forbid: [original.content] })

  await f.restore(synthetic.builtin.id)
  await assertWebBuiltin(f, { visible: true })
  await assertAiRecord(f, { ...record, expected: true, count: baseline.glass, license: 'MIT' })
})

test('作者作品先公开但拒绝 AI，再授予、撤回、管理员下架与恢复时，网页与 AI 各自保持正确可见性', async t => {
  const f = await startMatrixFixture(t)
  const baseline = await f.counts()
  const spec = synthetic.work
  const canary = `<main>${spec.canary}</main>`
  const record = {
    source: 'community', query: spec.token, title: spec.title, file: spec.file,
    license: 'MIT', untrusted: true, forbid: [spec.canary],
  }

  const id = await f.publish(f.creator, workInput(spec))
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  assert.equal(await f.update(f.creator, id, workInput(spec, { ai: true })), id)
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: true, count: baseline.community + 1, content: canary })

  assert.equal(await f.update(f.creator, id, workInput(spec, { ai: false })), id)
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  await f.hide(id)
  await assertWebWork(f, id, { visible: false, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  await f.restore(id)
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  assert.equal(await f.update(f.creator, id, workInput(spec, { ai: true })), id)
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: true, count: baseline.community + 1, content: canary })
})

test('作品许可从 reference 改为 MIT 再收窄后，网页仍公开，AI 目录与下载重新拒绝', async t => {
  const f = await startMatrixFixture(t)
  const baseline = await f.counts()
  const spec = synthetic.reference
  const canary = `<main>${spec.canary}</main>`
  const record = {
    source: 'community', query: spec.token, title: spec.title, file: spec.file,
    license: 'MIT', untrusted: true, forbid: [spec.canary],
  }

  // Keep the requested grant constant. Verify the published edition after each approval.
  const reference = workInput(spec, { license: 'reference', ai: true })
  const web = { visible: true, title: spec.title, canary: spec.canary }
  const id = await f.publish(f.creator, reference)
  await assertWebWork(f, id, { ...web, license: 'reference', ai: false })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  assert.equal(await f.update(f.creator, id, workInput(spec, { license: 'MIT', ai: true })), id)
  await assertWebWork(f, id, { ...web, license: 'MIT', ai: true })
  await assertAiRecord(f, { ...record, id, expected: true, count: baseline.community + 1, content: canary })

  assert.equal(await f.update(f.creator, id, reference), id)
  await assertWebWork(f, id, { ...web, license: 'reference', ai: false })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })
})

for (const enabled of ['21st', 'motionsites']) {
  const hidden = enabled === '21st' ? 'motionsites' : '21st'
  const record = source => source === '21st' ? synthetic.component : synthetic.motion

  test(`公开部署只向 AI 开放 ${enabled}：${hidden} 网页可见但 AI 拒绝；启用来源下架时网页与 AI 同步消失`, async t => {
    const f = await startMatrixFixture(t, {
      publicOrigin: synthetic.publicOrigin,
      webSources: '21st, motionsites',
      publicSources: enabled,
      imported: true,
    })
    const baseline = await f.counts()
    assert.equal(baseline['21st'], enabled === '21st' ? 1 : 0)
    assert.equal(baseline.motionsites, enabled === 'motionsites' ? 1 : 0)
    await assertWebImported(f, '21st', { visible: true })
    await assertWebImported(f, 'motionsites', { visible: true })

    const spec = source => {
      const item = record(source)
      return {
        source, id: item.id, query: item.query, title: item.title, file: item.file,
        ...(item.content ? { content: item.content } : {}),
        ...(source === '21st' ? { license: 'MIT' } : {}),
        forbid: [item.canary, item.prompt].filter(Boolean),
      }
    }

    await assertAiRecord(f, { ...spec(enabled), expected: true, count: 1 })
    await assertAiRecord(f, { ...spec(hidden), expected: false, count: 0 })

    await f.hide(record(enabled).id)
    await assertWebImported(f, enabled, { visible: false })
    await assertWebImported(f, hidden, { visible: true })
    await assertAiRecord(f, { ...spec(enabled), expected: false, count: 0 })
    await assertAiRecord(f, { ...spec(hidden), expected: false, count: 0 })

    await f.restore(record(enabled).id)
    await assertWebImported(f, enabled, { visible: true })
    await assertWebImported(f, hidden, { visible: true })
    await assertAiRecord(f, { ...spec(enabled), expected: true, count: 1 })
    await assertAiRecord(f, { ...spec(hidden), expected: false, count: 0 })
  })
}

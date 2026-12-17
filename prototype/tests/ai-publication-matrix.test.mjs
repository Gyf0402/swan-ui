import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertAiRecord,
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
//   source licence-> work.license === 'reference' blocks AI delivery only
//   public origin -> webSources vs publicSources (21st / MotionSites switch)

test('内置组件被管理员下架后，网页与 AI 列表、详情和下载同步消失，恢复后同步返回', async t => {
  const f = await startMatrixFixture(t)
  const baseline = await f.counts()
  assert.ok(baseline.glass > 0, 'fixture must expose built-in glass components')

  const record = {
    source: 'glass', id: synthetic.builtin.id, query: synthetic.builtin.query,
    title: synthetic.builtin.title, file: synthetic.builtin.file, unique: false,
  }

  await assertWebBuiltin(f, { visible: true })
  await assertAiRecord(f, { ...record, expected: true, count: baseline.glass, license: 'MIT' })

  await f.hide(synthetic.builtin.id)
  await assertWebBuiltin(f, { visible: false })
  await assertAiRecord(f, { ...record, expected: false, count: baseline.glass - 1 })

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

test('作品源码许可为 reference 时网页仍公开，但 AI 目录和下载保持拒绝；改为 MIT 后 AI 才出现', async t => {
  const f = await startMatrixFixture(t)
  const baseline = await f.counts()
  const spec = synthetic.reference
  const canary = `<main>${spec.canary}</main>`
  const record = {
    source: 'community', query: spec.token, title: spec.title, file: spec.file,
    license: 'MIT', untrusted: true, forbid: [spec.canary],
  }

  const id = await f.publish(f.creator, workInput(spec, { license: 'reference', ai: true }))
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: false, count: baseline.community })

  assert.equal(await f.update(f.creator, id, workInput(spec, { license: 'MIT', ai: true })), id)
  await assertWebWork(f, id, { visible: true, title: spec.title, canary: spec.canary })
  await assertAiRecord(f, { ...record, id, expected: true, count: baseline.community + 1, content: canary })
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
        forbid: [item.content, item.prompt].filter(Boolean),
      }
    }

    await assertAiRecord(f, { ...spec(enabled), expected: true, count: 1 })
    await assertAiRecord(f, { ...spec(hidden), expected: false, count: 0 })

    await f.hide(record(enabled).id)
    await assertWebImported(f, enabled, { visible: false })
    await assertWebImported(f, hidden, { visible: true })
    await assertAiRecord(f, { ...spec(enabled), expected: false, count: 0 })

    await f.restore(record(enabled).id)
    await assertWebImported(f, enabled, { visible: true })
    await assertAiRecord(f, { ...spec(enabled), expected: true, count: 1 })
    await assertAiRecord(f, { ...spec(hidden), expected: false, count: 0 })
  })
}

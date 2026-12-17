// Only the disposable --check-site server enables the local mock for this run.
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual as same } from 'node:util'
import { writeProject } from '../../../liquid-glass/src/site/space/lab-project.ts'

const path = '/api/generation', studio = '/api/studio'
const workId = /^sw-[a-f0-9]{20}$/
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const detail = task => path + '?task=' + task

export async function generationActions({ author, other, owner, guest, check }) {
  const actors = [author.id, other.id, owner.id]
  check(!guest.id && actors.every(Boolean) && new Set(actors).size === 3, 'GEN_ACTORS')
  check((await guest('/api/policy')).demo === true, 'GEN_DEMO')
  await guest(path, undefined, 401)
  const { enabled, usage } = await author(path)
  check(enabled === true && usage?.used === 0 && Number.isSafeInteger(usage.quota) && usage.quota >= 3, 'GEN_MOCK')
  const { sources } = await author(path + '?sources=1&locale=zh')
  const source = sources.find(row => row.id === 'button')
  check(source?.license === 'MIT' && source.edition === 0 && !Object.hasOwn(source, 'code'), 'GEN_SOURCE')

  const mine = async () => (await author('/api/desk')).works
  const before = new Set((await mine()).map(row => row.id))
  const work = { title: '联调生成 ' + randomUUID(), format: 'code', origin: 'original', kind: 'component',
    code: 'export default function App(){return <button>Fixture</button>}' }
  let active
  async function start(request) {
    const queued = await author(path, request)
    check(uuid.test(queued.task) && queued.phase === 'queued', 'GEN_START')
    active = queued.task
    return queued.task
  }
  async function ready(request) {
    const task = await start(request)
    // The mock has a 15 s job deadline. Poll JSON without opening a stream.
    const deadline = performance.now() + 16_000
    for (let pause = 25; ; pause = Math.min(250, pause * 2)) {
      await delay(pause)
      const result = await author(detail(task))
      check(result.task === task && !Object.hasOwn(result, 'code'), 'GEN_DETAIL')
      if (result.phase === 'ready') {
        check(uuid.test(result.proof) && same(result.source, source) &&
          result.patch?.path === 'swan-suggestion.css' && result.patch.added?.includes(':focus-visible') &&
          result.deps?.includes('react'), 'GEN_REVIEW')
        return result
      }
      check(['queued', 'generating', 'compiling'].includes(result.phase) &&
        performance.now() < deadline, 'GEN_PROGRESS')
    }
  }
  function terminal(result, task, phase) {
    check(result.task === task && result.phase === phase &&
      same(Object.keys(result).sort(), ['phase', 'task', 'usage']), 'GEN_TERMINAL')
    active = undefined
  }

  try {
    const { id, version } = await author(studio, { action: 'save', work })
    check(workId.test(id) && !before.has(id) && version === 1, 'GEN_DRAFT')
    const current = studio + '?item=' + id
    const input = () => ({ action: 'start', id, version, key: randomUUID(),
      source: source.id, edition: source.edition, goal: 'focus', locale: 'zh' })
    const confirm = ({ task, proof }) => ({ action: 'confirm', task, proof })
    await other(path, input(), 404)
    const first = input()
    const cancelled = await start(first)
    terminal(await author(path, { action: 'cancel', task: cancelled }), cancelled, 'cancelled')
    const replay = await author(path, first)
    check(replay.task === cancelled && replay.phase === 'cancelled' && replay.usage?.used === 1, 'GEN_REPLAY')
    await author(path, { ...first, goal: 'controls' }, 409)

    const discarded = await ready(input())
    await guest(detail(discarded.task), undefined, 401)
    for (const reader of [other, owner]) {
      await reader(detail(discarded.task), undefined, 404)
      await reader(path, { action: 'cancel', task: discarded.task }, 404)
      await reader(path, { action: 'reject', task: discarded.task }, 404)
      await reader(path, confirm(discarded), 404)
    }
    terminal(await author(path, { action: 'reject', task: discarded.task }), discarded.task, 'rejected')
    await author(path, confirm(discarded), 409)
    const next = await ready(input())
    await author(path, { ...confirm(next), proof: discarded.proof }, 403)
    const untouched = await author(current)
    check(untouched.version === version && untouched.code === work.code, 'GEN_UNCHANGED')

    const applied = await author(path, confirm(next))
    const expected = writeProject({ entry: 'App.tsx', files: [
      { path: 'App.tsx', content: work.code }, { path: next.patch.path, content: next.patch.added },
    ] })
    check(applied.saved?.id === id && applied.saved.version === version + 1 &&
      applied.code === expected, 'GEN_CONFIRM')
    terminal(await author(detail(next.task)), next.task, 'applied')
    check(same(await author(path, confirm(next)), applied), 'GEN_RETRY')
    const draft = await author(current)
    const previous = await author(studio, { action: 'history', id, revision: version })
    check(draft.status === 'draft' && draft.version === version + 1 &&
      draft.code === expected && previous.code === work.code, 'GEN_HISTORY')
  } finally {
    try {
      if (active) await author(path, { action: 'cancel', task: active })
    } finally {
      // Recover even if the save or confirmation succeeded but its response was lost.
      for (const row of await mine()) {
        if (row.title !== work.title || before.has(row.id)) continue
        check(workId.test(row.id) && row.status === 'draft' && !row.published, 'GEN_PRIVATE')
        const removed = await author(studio, { action: 'delete', id: row.id, version: row.version })
        check(removed.ok === true, 'GEN_DELETE')
        await author(studio + '?item=' + row.id, undefined, 404)
      }
    }
  }
  const remaining = await mine()
  check(remaining.length === before.size && remaining.every(row => before.has(row.id)), 'GEN_CLEANUP')
}

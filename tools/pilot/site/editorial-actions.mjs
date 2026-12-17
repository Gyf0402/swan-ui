// Called after the fresh author's first publication and its synthetic report.
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'

const studio = '/api/studio'
const features = '/api/admin/features'
const curate = '/api/admin/curate'
const day = 86400000
const workId = /^sw-[a-f0-9]{20}$/

async function quality({ owner, other, resource, check }) {
  const path = '/api/admin/quality'
  // Scans cover the entire fixture. Never rescan a queue containing prior work.
  const before = await owner(path + '?view=summary')
  check(before.counts.rowCount === 0 && before.scan === null, 'QUALITY_EMPTY')
  await other(path, { action: 'scan' }, 403)
  const { run } = await owner(path, { action: 'scan' })
  const queue = await owner(path + '?kind=report&q=' + resource)
  const item = queue.selected
  check(run.added > 0 && run.updated === 0 && run.deactivated === 0 && queue.scan.id === run.id &&
    queue.total === 1 && /^q-[a-f0-9]{20}$/.test(item?.id) && item.kind === 'report' &&
    item.targets.length === 1 && item.targets[0].id === resource && item.active &&
    item.status === 'open' && !item.assignee && item.version === 1, 'QUALITY_TARGET')
  check(item.evidence.noReporterIdentifiers && !JSON.stringify(item).includes(other.id), 'QUALITY_PRIVATE')
  const { id } = item
  const detail = async () => (await owner(path + '?id=' + id)).selected
  let version = item.version
  async function change(action, status, data = {}) {
    const result = await owner(path, { action, id, version, ...data })
    check(result.updated === 1 && result.item.id === id && result.item.version === version + 1 &&
      result.item.status === status, 'QUALITY_CHANGE')
    version = result.item.version
  }
  const message = '联调核对公开版本'
  try {
    await change('assign', 'assigned', { assignee: owner.id })
    await owner(path, { action: 'note', id, version: item.version, message }, 409)
    await change('note', 'assigned', { message })
    await change('defer', 'deferred')
    await change('resolve', 'resolved', { resolution: '完成联调核对' })
    const result = await detail()
    check(result.assignee?.id === owner.id && result.resolvedBy === owner.id && result.noteCount === 1 &&
      result.notes.some(note => note.kind === 'note' && note.message === message), 'QUALITY_NOTES')
    await change('reopen', 'assigned')
  } finally {
    let current = await detail()
    if (current.assignee?.id === owner.id) {
      if (current.status === 'resolved') {
        await owner(path, { action: 'reopen', id, version: current.version })
        current = await detail()
      }
      const result = await owner(path, { action: 'batch', op: 'assign', assignee: null,
        items: [{ id, version: current.version }] })
      check(result.updated === 1 && result.item.id === id && result.item.status === 'open', 'QUALITY_BATCH')
    }
  }
  const final = await detail()
  check(final.status === 'open' && final.assignee === null && !final.resolvedBy &&
    final.deferredUntil === null && final.version === version + 1, 'QUALITY_RESTORED')
}

async function recommendations({ author, owner, guest, check, resource: id }, target) {
  const path = '/api/admin/recommend'
  const read = () => owner(path + '?id=' + id)
  const related = () => guest('/api/related?id=' + id)
  const pinned = state => state.items.some(row => row.id === target && row.reason === 'pin')
  const hidden = state => state.excluded.some(row => row.id === target)
  const initial = await read()
  check(initial.current.id === id && !pinned(initial) && !hidden(initial), 'RECOMMEND_TARGET')
  const { version, window, strict } = initial.settings
  const policy = { window: window ? 0 : 14, strict: !strict }
  const pin = { action: 'pin', id, target, version }
  try {
    await author(path, pin, 403)
    await owner(path, pin)
    await owner(path, pin, 409)
    const first = (await related()).items[0]
    check(first?.reason === 'pin' && first.item.id === target && pinned(await read()), 'RECOMMEND_PIN')
    await owner(path, { action: 'hide', id, target, version: version + 1 })
    const excluded = await related()
    check(hidden(await read()) && [...excluded.items, ...excluded.recent].every(row => row.item.id !== target),
      'RECOMMEND_HIDE')
    await owner(path, { action: 'restore', id, target, version: version + 2 })
    const restored = await read()
    check(!pinned(restored) && !hidden(restored), 'RECOMMEND_RESTORE')
    await owner(path, { action: 'policy', version: version + 3, ...policy })
    check((await related()).window === policy.window && (await read()).settings.strict === policy.strict,
      'RECOMMEND_POLICY')
  } finally {
    let current = await read()
    if (pinned(current) || hidden(current)) {
      await owner(path, { action: 'restore', id, target, version: current.settings.version })
      current = await read()
    }
    if (current.settings.window === policy.window && current.settings.strict === policy.strict) {
      await owner(path, { action: 'policy', window, strict, version: current.settings.version })
    }
  }
  const after = await read()
  check(same(after.settings, { window, strict, version: version + 5 }) && (await related()).window === window &&
    !pinned(after) && !hidden(after), 'RECOMMEND_RESTORED')
}

async function schedule({ owner, other, guest, check }, items) {
  const prior = await owner(features)
  const previous = (await guest('/api/discover')).feature
  const starts = Math.max(prior.now, ...prior.entries.filter(row => row.scheduled).map(row => row.ends)) + day
  const title = '联调专题 ' + randomUUID()
  const form = { title, items, tone: 'sea', starts, ends: starts + day }
  const find = async () => (await owner(features)).entries.find(row =>
    row.title === title && same(row.items, items) && !prior.entries.some(old => old.id === row.id))
  try {
    await other(features, { action: 'draft', ...form }, 403)
    const { id } = await owner(features, { action: 'draft', ...form })
    const draft = await find()
    check(draft?.id === id && draft.state === 'draft' && draft.revision === 1 && !draft.missing, 'FEATURE_DRAFT')
    const submit = { action: 'schedule', id, revision: 1, ...form }
    await owner(features, submit)
    await owner(features, submit, 409)
    await owner(features, { action: 'remove', id, revision: 2 }, 409)
    const next = await find()
    check(next.state === 'next' && next.revision === 2 && same((await guest('/api/discover')).feature, previous),
      'FEATURE_SCHEDULE')
  } finally {
    let row = await find()
    if (row?.scheduled) {
      await owner(features, { action: 'pause', id: row.id, revision: row.revision })
      row = await find()
    }
    if (row) await owner(features, { action: 'remove', id: row.id, revision: row.revision })
  }
  check(same((await owner(features)).entries, prior.entries), 'FEATURE_REMOVED')
}

async function picks(actors, items) {
  const { author, owner, guest, check } = actors
  const before = (await owner(curate)).picks
  check(!before.some(row => items.includes(row.work)) && before.length + items.length <= 36, 'PICK_INITIAL')
  const note = '联调专题素材 ' + randomUUID()
  try {
    await author(curate, { action: 'pick', id: items[0], note }, 403)
    for (const id of items) await owner(curate, { action: 'pick', id, note })
    const visible = (await guest('/api/discover')).items
    check(items.every(id => visible.some(row => row.id === id && row.editorNote === note)), 'PICK_VISIBLE')
    await schedule(actors, items)
  } finally {
    for (const row of (await owner(curate)).picks) {
      if (items.includes(row.work) && row.note === note) await owner(curate, { action: 'unpick', id: row.work })
    }
  }
  check(same((await owner(curate)).picks, before) &&
    !(await guest('/api/discover')).items.some(row => items.includes(row.id)), 'PICK_RESTORED')
}

export async function editorialActions({ author, other, owner, guest, check, resource, handle }) {
  const actors = { author, other, owner, guest, check, resource }
  const before = (await author('/api/desk')).works
  const source = before.find(row => row.id === resource)
  check(workId.test(resource) && /^[a-f0-9]{20}$/.test(handle) && source?.creator === handle && source.status === 'published' &&
    source.published && !source.price && !source.hidden, 'EDITORIAL_SOURCE')
  await quality(actors)

  // Scheduling needs three live picks. Only create the two missing pieces
  // and use their unique titles to recover from a lost submit response.
  const suffix = randomUUID()
  const titles = ['联调筛选按钮 ', '联调确认按钮 '].map(label => label + suffix)
  const temporary = row => workId.test(row.id) && row.creator === handle && titles.includes(row.title) &&
    !before.some(prior => prior.id === row.id)
  const items = [resource]
  try {
    for (const title of titles) {
      const work = { title, credit: source.credit, description: '临时专题素材', kind: 'component',
        category: 'buttons', origin: 'original', format: 'html', code: '<button>' + title + '</button>',
        rights: true, license: 'MIT', ai: true }
      const { id, version } = await author(studio, { action: 'submit', work })
      check(workId.test(id) && !items.includes(id), 'EDITORIAL_SUBMIT')
      const pending = await author(studio + '?item=' + id)
      check(temporary(pending) && pending.id === id && pending.title === title &&
        pending.status === 'pending' && pending.version === version, 'EDITORIAL_PENDING')
      await owner('/api/admin/review', { action: 'approve', id, version })
      items.push(id)
    }
    await recommendations(actors, items[1])
    await picks(actors, items)
  } finally {
    const added = (await author('/api/desk')).works.filter(temporary)
    for (const { id, status, version, published } of added) {
      const action = status === 'pending' ? 'withdraw' : 'unpublish'
      const current = published || status === 'pending' ? await author(studio, { action, id, version }) : { version }
      await author(studio, { action: 'delete', id, version: current.version })
    }
    for (const client of [author, other]) {
      for (const row of (await client('/api/inbox')).items) {
        if (added.some(work => row.target === '/community?item=' + work.id && row.text === work.title)) {
          await client('/api/inbox', { action: 'delete', id: row.id })
        }
      }
    }
  }
  check(same((await author('/api/desk')).works, before) &&
    (await guest('/api/community?item=' + resource)).published === source.published, 'EDITORIAL_RESTORED')
}

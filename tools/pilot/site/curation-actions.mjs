// The manual source stores URLs as text only. Built-in feed sync calls external
// sites even in demo mode, so it must never run as part of this scenario.
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { isDeepStrictEqual as same } from 'node:util'

const path = '/api/admin/curate'
const valid = id => typeof id === 'string' && /^[a-f0-9]{20}$/.test(id)

export async function curationActions({ author, other, owner, guest, check }) {
  check(!guest.id && (await guest('/api/policy')).demo === true, 'CURATE_DEMO')
  const actors = [owner.id, author.id, other.id]
  check(actors.every(Boolean) && new Set(actors).size === 3, 'CURATE_ACTORS')
  const before = await owner(path)
  const url = 'https://pilot-' + randomBytes(10).toString('hex') + '.invalid/'
  const channel = { action: 'channel', name: '联调手工来源', url, active: true, auto: false }
  await author(path, channel, 403)
  await owner(path, channel)
  const created = (await owner(path)).channels.find(row => row.url === url)
  check(valid(created?.id) && !before.channels.some(row => row.id === created.id || row.url === url) &&
    created.active === 1 && created.auto === 0 && created.feed === '' && created.total === 0, 'CURATE_CHANNEL')
  const id = created.id
  async function list(state = 'new') {
    const page = await owner(path + '?channel=' + id + '&state=' + state)
    check(page.total === page.items.length && page.items.every(row =>
      valid(row.id) && row.channel === id && row.state === state), 'CURATE_SCOPE')
    return page.items
  }
  try {
    const first = url + 'button', second = url + 'card'
    const candidate = { action: 'candidate', id, source: first + '/?ref=pilot#part', title: '联调按钮' }
    check((await owner(path, candidate)).added === 1, 'CURATE_ADD')
    await owner(path, { ...candidate, source: first }, 409)
    const initial = await list()
    check(initial.length === 1 && initial[0].source === first && !initial[0].work, 'CURATE_CANDIDATE')
    const item = initial[0].id

    const lines = [first, second + '?utm_source=pilot\t联调卡片', second + '#part'].join('\n')
    const inspect = { action: 'inspect', lines }
    await other(path, inspect, 403)
    const { entries, signature } = await owner(path, inspect)
    check(same(entries.map(row => row.state), ['duplicate', 'new', 'duplicate']) &&
      entries[1].channel === id && entries[1].source === second && /^[a-f0-9]{64}$/.test(signature) &&
      same(await list(), initial), 'CURATE_INSPECT')
    const batch = { action: 'batch', lines, signature, selected: [2] }
    await owner(path, { ...batch, selected: [1] }, 409)
    await owner(path, { ...batch, lines: lines.replace('联调卡片', '改动') }, 409)
    check((await owner(path, batch)).added === 1, 'CURATE_BATCH')
    await owner(path, batch, 409)
    const added = await list()
    const card = added.find(row => row.source === second)
    check(added.length === 2 && card && !card.work && card.id !== item &&
      added.some(row => same(row, initial[0])), 'CURATE_SELECTED')

    await owner(path, { action: 'omit', id: item })
    check((await list('dismissed'))[0]?.id === item && same(await list(), [card]), 'CURATE_OMIT')
    await owner(path, { action: 'reopen', id: item })
    check((await list()).some(row => row.id === item && !row.work), 'CURATE_REOPEN')
    const require = createRequire(new URL('../../../prototype/package.json', import.meta.url))
    const cover = require('@napi-rs/canvas').createCanvas(160, 100).toDataURL('image/png')
    const { work } = await owner(path, { action: 'submit', id: item, cover, rights: true,
      description: '仅供联调演练', author: channel.name })
    const submitted = await list('submitted')
    check(/^sw-[a-f0-9]{20}$/.test(work) && submitted.length === 1 && submitted[0].id === item &&
      submitted[0].source === first && submitted[0].work === work, 'CURATE_SUBMIT')
    const studio = '/api/studio', draft = studio + '?item=' + work
    const pending = await owner(draft)
    check(pending.id === work && pending.source === first && pending.origin === 'find' &&
      pending.status === 'pending' && pending.version === 1, 'CURATE_PRIVATE')
    await guest('/api/community?item=' + work, undefined, 404)
    await other(draft, undefined, 404)
    await owner(path, { action: 'omit', id: item }, 409)
    const withdrawn = await owner(studio, { action: 'withdraw', id: work, version: pending.version })
    await owner(studio, { action: 'delete', id: work, version: withdrawn.version })
    await owner(draft, undefined, 404)
    check((await list()).some(row => row.id === item && !row.work), 'CURATE_RELEASED')
    for (const target of [item, card.id]) await owner(path, { action: 'omit', id: target })
  } finally {
    await owner(path, { ...channel, id, active: false })
  }
  const after = await owner(path)
  const closed = after.channels.find(row => row.id === id)
  check(closed?.active === 0 && closed.total === 0 && closed.auto === 0 && closed.checked === null &&
    after.total === before.total && same(after.channels.filter(row => row.id !== id), before.channels) &&
    same(after.items, before.items) && same(after.picks, before.picks), 'CURATE_RESTORED')
}

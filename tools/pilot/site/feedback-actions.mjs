// The caller supplies authenticated clients for the disposable --check-site fixture.
import { isDeepStrictEqual } from 'node:util'

const member = '/api/feedback'
const staff = '/api/admin/feedback'
const inbox = '/api/inbox'

export async function feedbackActions({ author, other, owner, guest, check }) {
  const actors = [author.id, other.id, owner.id]
  check(actors.every(Boolean) && new Set(actors).size === 3 && !guest.id, 'FEEDBACK_ACTORS')
  const before = await author(inbox)
  check(before.unread === 0 && before.items.every(note => note.opened), 'FEEDBACK_INBOX_BASELINE')
  const form = { action: 'create', kind: 'idea', title: 'Pilot feedback', message: 'Check the narrow preview.' }
  await guest(member, form, 401)
  await guest(inbox, undefined, 401)
  await author(staff, undefined, 403)

  async function create(data) {
    const { ok, id, number } = await author(member, data)
    check(ok === true && typeof id === 'string' && /^[0-9a-f]{20}$/.test(id) &&
      number === id.slice(-8).toUpperCase(), 'FEEDBACK_CREATE')
    const { selected } = await author(member + '?item=' + id)
    check(selected?.id === id && selected.number === number && selected.title === data.title &&
      selected.status === 'open' && selected.revision === 1 && selected.messages.length === 1 &&
      selected.messages[0].staff === 0 && selected.messages[0].message === data.message, 'FEEDBACK_CREATED_THREAD')
    return id
  }

  const id = await create(form)
  const act = (action, revision, message) => ({ id, action, revision, message })
  await author(member, form, 409)
  await other(member + '?item=' + id, undefined, 404)
  await other(member, act('follow', 1, 'Wrong account'), 404)
  await other(member, act('close', 1), 404)
  await other(staff, act('claim', 1), 403)
  const foreign = await other(member + '?q=' + id)
  check(foreign.total === 0 && !foreign.items.length && foreign.selected === null, 'FEEDBACK_PRIVATE')

  async function queue(scope, revision, status, mine) {
    const { total, selected } = await owner(staff + '?scope=' + scope + '&q=' + id)
    check(total === 1 && selected?.id === id && selected.status === status && selected.revision === revision &&
      selected.mine === mine && selected.self === false && (mine ? !!selected.handler : selected.handler === null) &&
      (status === 'closed' ? selected.waiting === null : selected.waiting > 0), 'FEEDBACK_QUEUE_' + revision)
  }
  await queue('unassigned', 1, 'open', false)
  await owner(staff, act('claim', 1))
  await queue('mine', 2, 'active', true)
  await owner(staff, act('reply', 1, 'Stale reply'), 409)
  await owner(staff, act('release', 2))
  await queue('unassigned', 3, 'open', false)
  await owner(staff, act('claim', 3))
  const reply = 'Which width?'
  await owner(staff, act('reply', 4, reply))
  const thread = async () => (await author(member + '?item=' + id)).selected
  const answered = await thread()
  check(answered.status === 'replied' && answered.revision === 5 && answered.waiting === null &&
    answered.messages.length === 2 && answered.messages[1].message === reply && answered.messages[1].staff === 1 &&
    !['handler', 'mine', 'self'].some(key => Object.hasOwn(answered, key)), 'FEEDBACK_REPLY')

  // Inbox writes against a foreign id return the caller's inbox unchanged.
  const target = '#feedback=' + id
  const sent = await author(inbox)
  const note = sent.items.find(row => row.target === target)
  check(sent.unread === 1 && note?.kind === 'feedback' && note.text === form.title && note.opened === null &&
    Number.isSafeInteger(note.id), 'FEEDBACK_NOTICE')
  const theirs = await other(inbox)
  check(!theirs.items.some(row => row.id === note.id || row.target === target), 'FEEDBACK_INBOX_HIDDEN')
  for (const action of ['read', 'delete']) {
    const result = await other(inbox, { action, id: note.id })
    check(isDeepStrictEqual(result, theirs) && isDeepStrictEqual(await author(inbox), sent), 'FEEDBACK_INBOX_PRIVATE')
  }
  const read = await author(inbox, { action: 'read', id: note.id })
  check(read.unread === 0 && read.items.find(row => row.id === note.id)?.opened > 0, 'FEEDBACK_READ')
  check(isDeepStrictEqual(await author(inbox, { action: 'read', id: note.id }), read), 'FEEDBACK_READ_RETRY')

  const follow = '375 px'
  await author(member, act('follow', 5, follow))
  await author(member, act('follow', 6, follow), 409)
  await queue('mine', 6, 'active', true)
  await owner(staff, act('resolve', 6, 'Adjusted.'))
  await queue('closed', 7, 'closed', true)
  await owner(staff, act('reply', 7, 'Already closed'), 409)
  await author(member, act('follow', 7, 'Recheck.'))
  await queue('mine', 8, 'active', true)
  await author(member, act('close', 8))
  const closed = await thread()
  check(closed.status === 'closed' && closed.revision === 9 && closed.waiting === null &&
    isDeepStrictEqual(closed.messages.map(row => [row.staff, row.message]), [
      [0, form.message], [1, reply], [0, follow], [1, 'Adjusted.'], [0, 'Recheck.'],
    ]), 'FEEDBACK_CLOSE')

  // A unique path on an existing channel is stored as metadata only. No sync or publication.
  const source = 'https://ui.shadcn.com/swan-check-' + id
  const recommendation = await create({
    ...form, kind: 'recommend', title: 'Pilot recommendation', url: source + '?ref=test',
  })
  const accept = { id: recommendation, action: 'accept', revision: 1, message: 'Added to the candidate list.' }
  await owner(staff, accept)
  await owner(staff, accept, 409)
  const accepted = (await author(member + '?item=' + recommendation)).selected
  check(accepted.accepted && accepted.status === 'closed' && accepted.revision === 2 &&
    accepted.messages.at(-1).message === accept.message && accepted.url === source, 'FEEDBACK_ACCEPT')
  const pool = await owner('/api/admin/curate?q=swan-check-' + id)
  check(pool.total === 1 && pool.items[0]?.source === source && pool.items[0].state === 'new', 'FEEDBACK_CANDIDATE')

  // Only mark all when every unread message belongs to these two new threads.
  const pending = await author(inbox)
  const unread = pending.items.filter(row => row.opened === null)
  check(pending.unread === 2 && unread.length === 2 && [target, '#feedback=' + recommendation].every(link =>
    unread.some(row => row.target === link && row.kind === 'feedback')), 'FEEDBACK_UNREAD')
  const all = await author(inbox, { action: 'readAll' })
  check(all.unread === 0 && unread.every(row => all.items.find(item => item.id === row.id)?.opened > 0), 'FEEDBACK_READ_ALL')
  for (const { id } of [note, ...unread]) await author(inbox, { action: 'delete', id })
  check(isDeepStrictEqual(await author(inbox), before), 'FEEDBACK_INBOX_RESTORED')
}

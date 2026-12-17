// Only the freshly published work on the disposable --check-site listener is eligible.
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'

const rights = '/api/rights'
const cases = '/api/admin/cases'
const byId = (data, id) => data.items.find(row => row.id === id)
const valid = id => typeof id === 'string' && /^[a-f0-9]{20}$/.test(id)

export async function rightsActions({ author, other, owner, guest, check, resource, handle }) {
  const actors = [author.id, other.id, owner.id]
  check(actors.every(Boolean) && new Set(actors).size === 3 && !guest.id && valid(handle) &&
    /^sw-[a-f0-9]{20}$/.test(resource), 'RIGHTS_ACTORS')
  const editor = '/api/studio?item=' + resource
  const source = await author(editor)
  const edition = source.published
  check(source.id === resource && source.creator === handle && source.status === 'published' && !source.price &&
    !source.hidden && Number.isSafeInteger(edition) && edition > 0 && Number.isSafeInteger(source.version), 'RIGHTS_WORK')
  const previous = await owner(cases)
  const marker = randomUUID()
  const privateData = [marker, ...actors]
  function redacted(data, values, label) {
    const json = JSON.stringify(data)
    check(values.every(value => !json.includes(value)), label)
  }
  async function visible(expected) {
    const work = await guest('/api/community?item=' + resource, undefined, expected ? 200 : 404)
    const profile = await guest('/api/creator?id=' + handle)
    const gallery = await guest('/api/gallery?group=creator&sort=latest')
    check(profile.workItems.some(row => row.id === resource) === expected &&
      !!byId(gallery, resource) === expected, 'RIGHTS_PUBLIC_LIST')
    if (expected) check(work.id === resource && work.published === edition && work.code === source.code, 'RIGHTS_EDITION')
    redacted([work, profile, gallery], privateData, 'RIGHTS_PUBLIC_PRIVACY')
  }
  await visible(true)

  // New requests are submitted as forms. Only withdrawal has an action field.
  const form = (kind, label) => ({ kind, subject: label + ' ' + marker, detail: 'Private ' + label + ' ' + marker,
    work: kind === 'privacy' ? '' : resource, confirm: true,
    evidence: kind === 'copyright' ? 'https://evidence.example/' + marker : '' })
  async function submit(client, data) {
    const result = await client(rights, data)
    const row = result.items.find(item => item.subject === data.subject)
    check(valid(row?.id) && !byId(previous, row.id) && row.number === row.id.slice(-8).toUpperCase() &&
      row.status === 'open' && row.kind === data.kind && row.work === data.work && row.detail === data.detail &&
      row.evidence === data.evidence && row.timeline.length === 1 && row.timeline[0].state === 'received' &&
      row.timeline[0].actor === 'member', 'RIGHTS_RECEIVED')
    privateData.push(row.id)
    return row.id
  }
  async function outcome(client, id, status) {
    const row = byId(await client(rights), id)
    check(row?.status === status && row.closed >= row.sent && row.timeline.length === 2 &&
      row.timeline[1].state === status && row.timeline[1].actor === (status === 'withdrawn' ? 'member' : 'staff') &&
      (status === 'withdrawn' || (row.resolution && row.timeline[1].note === row.resolution)) &&
      !Object.hasOwn(row, 'owner') && !Object.hasOwn(row, 'reviewer'), 'RIGHTS_OUTCOME')
  }
  const privacy = form('privacy', 'Withdraw')
  await guest(rights, privacy, 401)
  await other(cases, undefined, 403)
  const id = await submit(author, privacy)
  const withdraw = { action: 'withdraw', id }
  await other(rights, withdraw, 409)
  redacted(await other(rights), [marker, id], 'RIGHTS_PRIVATE_REQUEST')
  await author(rights, withdraw)
  await author(rights, withdraw, 409)
  await outcome(author, id, 'withdrawn')
  for (const [action, status] of [['answer', 'answered'], ['reject', 'rejected']]) {
    const ticket = await submit(author, form('privacy', action))
    const decision = { action, id: ticket, reason: 'Private answer ' + marker }
    await author(cases, decision, 403)
    await owner(cases, decision)
    await owner(cases, decision, 409)
    await outcome(author, ticket, status)
  }

  const claim = form('copyright', 'Review')
  const appeal = form('appeal', 'Restore')
  await author(rights, appeal, 400)
  const complaint = await submit(other, claim)
  await other(rights, claim, 409)
  redacted(await author(rights), [complaint, claim.subject, claim.detail, claim.evidence], 'RIGHTS_CLAIM_PRIVATE')
  const ticket = byId(await owner(cases), complaint)
  check(ticket?.work === resource && ticket.kind === 'copyright' && ticket.subject === claim.subject &&
    !Object.hasOwn(ticket, 'owner') && !Object.hasOwn(ticket, 'reviewer') && !ticket.self &&
    ticket.resource?.visible && ticket.resource.edition === edition, 'RIGHTS_TARGET')
  redacted(ticket, actors, 'RIGHTS_REVIEW_PRIVATE')
  const hide = { action: 'hide', id: complaint, edition, reason: 'Review requested' }
  const restore = id => ({ action: 'restore', id, edition, reason: 'Review complete' })
  let appealId
  try {
    await owner(cases, { ...hide, edition: edition - 1 }, 409)
    await owner(cases, hide)
    await owner(cases, hide, 409)
    await outcome(other, complaint, 'hidden')
    await visible(false)
    await other(rights, appeal, 400)
    appealId = await submit(author, appeal)
    redacted(await other(rights), [appealId, appeal.subject, appeal.detail], 'RIGHTS_APPEAL_PRIVATE')
    await owner(cases, { ...restore(appealId), edition: edition - 1 }, 409)
    await owner(cases, restore(appealId))
  } finally {
    // A lost response may follow a committed hide or appeal. Reuse only this
    // run's pending appeal, and never restore a different work or edition.
    const current = await author(editor)
    if (current.hidden) {
      check(current.id === resource && current.creator === handle && current.published === edition, 'RIGHTS_RECOVERY')
      const pending = data => data.items.find(row => row.kind === 'appeal' && row.subject === appeal.subject &&
        row.work === resource && row.status === 'open')
      const row = pending(await author(rights)) ?? pending(await author(rights, appeal))
      check(valid(row?.id) && !byId(previous, row.id), 'RIGHTS_RECOVERY_APPEAL')
      await owner(cases, restore(row.id))
    }
  }
  await outcome(author, appealId, 'restored')
  await visible(true)
  const after = await author(editor)
  check(after.version === source.version + 2 && !after.hidden && after.published === edition, 'RIGHTS_RESTORED')
  const reviewed = await owner(cases)
  check(previous.items.every(row => same(byId(reviewed, row.id), row)), 'RIGHTS_EXISTING')
}

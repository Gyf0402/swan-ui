// Exercise one fresh, public, free work on the disposable --check-site listener.
import { isDeepStrictEqual } from 'node:util'

const network = '/api/network'
const curate = '/api/admin/curate'
const badges = '/api/admin/badges'
const key = value => typeof value === 'string' && /^[a-f0-9]{20}$/.test(value)
const byId = (rows, id) => rows.find(row => row.id === id)

async function discussion({ author, other, owner, guest, check, resource }, url) {
  const before = await guest(url)
  check(before.work.id === resource && !before.likes.count && !before.comments.items.length, 'SOCIAL_NEW_WORK')
  const like = { action: 'react', work: resource, liked: true }
  for (let i = 0; i < 2; i++) {
    const { likes } = await other(network, like)
    check(likes.count === 1 && likes.liked, 'SOCIAL_LIKE')
  }
  const publicLikes = (await guest(url)).likes
  check(publicLikes.count === 1 && !publicLikes.liked, 'SOCIAL_PUBLIC_LIKES')
  await other(network, { ...like, liked: false })

  const comment = { action: 'comment', work: resource, body: '<b>Preview</b> details' }
  const [top] = (await author(network, comment)).comments.items
  check(key(top?.id) && top.mine && top.body === 'Preview details', 'SOCIAL_COMMENT')
  const { id } = top
  const retry = await author(network, comment)
  check(retry.comments.total === 1 && retry.comments.items[0].id === id, 'SOCIAL_COMMENT_RETRY')
  const edit = { action: 'editComment', id, body: 'Preview updated' }
  await other(network, edit, 404)
  await author(network, edit)
  const reply = { ...comment, parent: id, body: 'Checked on mobile' }
  const [thread] = (await other(network, reply)).comments.items
  const [child] = thread.replies
  check(thread.id === id && thread.edited && thread.body === edit.body && key(child?.id) &&
    child.parent === id && child.mine && child.body === reply.body, 'SOCIAL_REPLY')

  async function visible(expected) {
    const { comments } = await guest(url)
    const [row] = comments.items
    check(expected ? comments.total === 2 && row?.id === id && row.replies[0]?.id === child.id :
      comments.total === 0 && !row, 'SOCIAL_THREAD_VISIBILITY')
  }
  await other(network, { action: 'hideComment', id }, 403)
  await author(network, { action: 'hideComment', id })
  await visible(false)
  await author(network, { action: 'restoreComment', id })
  await visible(true)

  const report = { action: 'reportComment', id, reason: 'other' }
  await author(network, report, 400)
  const ticket = await other(network, report)
  check(ticket.reported && key(ticket.id) && (await other(network, report)).id === ticket.id, 'SOCIAL_REPORT')
  const pending = byId((await owner(curate)).commentReports, ticket.id)
  check(pending?.comment === id && pending.work === resource, 'SOCIAL_REPORT_TARGET')
  const review = { action: 'commentReportReview', id: ticket.id, decision: 'hide' }
  await other(curate, review, 403)
  await owner(curate, review)
  await owner(curate, review, 409)
  await visible(false)
  await owner(curate, { action: 'commentModerate', id, decision: 'restore' })
  await visible(true)
  await other(network, { action: 'deleteComment', id: child.id })
  await author(network, { action: 'deleteComment', id })
  check(isDeepStrictEqual(await guest(url), before), 'SOCIAL_DISCUSSION_RESTORED')
}

async function collections({ author, other, owner, guest, check, resource }, profile, initial) {
  const album = { action: 'album', title: 'Album ' + resource, visibility: 'hidden', items: [resource] }
  await other(network, album, 400)
  const saved = (await author(network, album)).albums.find(row => row.title === album.title)
  check(key(saved?.id) && !byId(initial.albums, saved.id) && saved.items[0] === resource &&
    !byId((await guest(profile)).albums, saved.id), 'SOCIAL_PRIVATE_ALBUM')
  await author(network, { ...album, id: saved.id, visibility: 'public' })
  check(byId((await guest(profile)).albums, saved.id)?.items[0] === resource, 'SOCIAL_ALBUM')
  const remove = { action: 'removeAlbum', id: saved.id }
  await other(network, remove, 404)
  await author(network, remove)

  const topic = { action: 'collectionSave', title: 'Topic ' + resource, kind: 'topic', visibility: 'public',
    items: [resource, resource] }
  const row = (await author(network, topic)).collections.find(entry => entry.title === topic.title)
  check(key(row?.id) && !byId(initial.collections, row.id) && row.state === 'pending' && row.items.length === 1 &&
    row.items[0].work === resource && !byId((await guest(profile)).collections, row.id), 'SOCIAL_TOPIC_PENDING')
  const review = { action: 'collectionReview', id: row.id }
  await author(curate, { ...review, decision: 'approve' }, 403)
  for (const decision of ['approve', 'hide', 'restore']) {
    await owner(curate, { ...review, decision })
    const visible = byId((await guest(profile)).collections, row.id)
    check(decision === 'hide' ? !visible : visible?.items[0].work === resource, 'SOCIAL_TOPIC_VISIBILITY')
  }
  const discard = { action: 'collectionRemove', id: row.id }
  await other(network, discard, 404)
  await author(network, discard)
  const restored = await author(network)
  check(isDeepStrictEqual(restored.collections, initial.collections) &&
    isDeepStrictEqual(restored.albums, initial.albums), 'SOCIAL_COLLECTIONS_RESTORED')
}

async function challenge({ author, other, owner, guest, check, resource }) {
  const title = 'Challenge ' + resource
  const { id } = await owner(curate, { action: 'challengeSave', title })
  const draft = byId((await owner(curate)).challenges, id)
  check(key(id) && draft?.title === title && draft.state === 'draft', 'SOCIAL_CHALLENGE_DRAFT')
  const publicChallenge = async () => byId((await guest('/api/creator?id=community')).challenges, id)
  const state = { action: 'challengeState', id }
  const submit = { action: 'entrySubmit', challenge: id, work: resource }
  await author(network, submit, 409)
  await owner(curate, { ...state, state: 'open' })
  await other(network, submit, 400)
  const entry = (await author(network, submit)).challengeEntries.find(row => row.challenge === id)
  check(key(entry?.id) && entry.work === resource && entry.state === 'pending' &&
    (await publicChallenge())?.entryCount === 0, 'SOCIAL_ENTRY_PENDING')
  await author(network, submit, 409)
  const approve = { action: 'entryReview', id: entry.id, decision: 'approve' }
  await author(curate, approve, 403)
  await owner(curate, approve)
  await owner(curate, approve, 409)
  const published = await publicChallenge()
  check(published?.entryCount === 1 && published.entries[0].id === entry.id &&
    published.entries[0].work === resource, 'SOCIAL_ENTRY_PUBLIC')
  const withdraw = { action: 'entryWithdraw', id: entry.id }
  await other(network, withdraw, 404)
  const result = await author(network, withdraw)
  check(byId(result.challengeEntries, entry.id)?.state === 'withdrawn', 'SOCIAL_ENTRY_WITHDRAWN')
  await owner(curate, { ...state, state: 'review' })
  await author(network, submit, 409)
  await owner(curate, { ...state, state: 'closed' })
  const closed = await publicChallenge()
  check(closed?.state === 'closed' && closed.entryCount === 0, 'SOCIAL_CHALLENGE_CLOSED')
}

export async function socialActions({ author, other, owner, guest, check, resource, handle }) {
  const actors = [author.id, other.id, owner.id]
  check(actors.every(Boolean) && new Set(actors).size === 3 && !guest.id && key(handle) &&
    /^sw-[a-f0-9]{20}$/.test(resource), 'SOCIAL_ACTORS')
  const profile = '/api/creator?id=' + handle
  const initial = await author(network)
  const before = await other(profile)
  check(initial.profile?.handle === handle && !initial.badge && before.following && !before.certified &&
    byId(initial.works, resource)?.creator === handle && byId(before.workItems, resource), 'SOCIAL_AUTHOR')
  const clients = { author, other, owner, guest, check, resource }
  await discussion(clients, '/api/creator?id=work%3A' + resource)
  await collections(clients, profile, initial)
  await challenge(clients)
  check(isDeepStrictEqual(await other(profile), before), 'SOCIAL_PROFILE_RESTORED')

  // Keep the approval for the subsequent commercial checks. The proof is inert metadata.
  const apply = { action: 'apply', proof: 'https://portfolio.example/' + handle, note: 'Pilot designer' }
  for (const action of ['reject', 'approve']) {
    const { badge } = await author(network, apply)
    check(badge?.status === 'pending' && Number.isSafeInteger(badge.updated), 'SOCIAL_APPLICATION')
    await author(network, apply, 409)
    const decision = { action, handle, updated: badge.updated, reason: 'Pilot review' }
    await author(badges, decision, 403)
    await owner(badges, { ...decision, updated: badge.updated - 1 }, 409)
    const { items } = await owner(badges, decision)
    const approved = action === 'approve'
    const reviewed = items.find(row => row.profile?.handle === handle)
    check(reviewed?.status === (approved ? 'approved' : 'rejected') &&
      (await guest(profile)).certified === approved, 'SOCIAL_CERTIFICATION')
  }
}

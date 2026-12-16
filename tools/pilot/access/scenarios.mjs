import assert from 'node:assert/strict'
import { termsVersion } from '../../../prototype/src/community-store.mjs'

const work = {
  title: '蓝屿试验按钮', category: 'buttons', credit: '蓝屿', kind: 'component', format: 'html',
  origin: 'original', description: '按钮样例', tags: '按钮', code: '<button>Island</button>',
  license: 'MIT', rights: true, ai: true,
}
const privateDraft = { ...work, title: '未公开改稿', code: '<button>Private draft</button>', ai: false }
const review = '/api/admin/review'
const inbox = async (actor, kind) => (await actor('/api/inbox')).items.filter(row => row.kind === kind)

async function identity({ guest, author, other, owner, disabled, handle, disabledHandle }) {
  assert.deepEqual(await guest('/api/me'), { user: null })
  assert.deepEqual((await author('/api/me')).user, {
    id: author.id, name: '作者登录名', staff: false, roles: [], permissions: [],
  })
  assert.deepEqual((await owner('/api/me')).user.permissions, ['*'])
  assert.deepEqual(await disabled('/api/me'), { user: null })
  await disabled('/api/account', undefined, 401)
  await disabled.login(403)
  await guest('/api/creator?id=' + disabledHandle, undefined, 404)
  await guest('/api/creator?id=00000000000000000000', undefined, 404)
  const path = '/api/creator?id=' + handle
  for (const actor of [guest, author, other, owner, disabled]) {
    const profile = await actor(path)
    assert.equal(profile.mine, actor === author)
    assert.equal(profile.following, false)
    assert.equal(profile.nickname, '蓝屿')
    assert.ok(!JSON.stringify(profile).includes(author.id))
    assert.doesNotMatch(JSON.stringify(profile), /作者登录名|password|email|login/)
  }
  await other('/api/network', { action: 'profile', owner: author.id, nickname: '他人修改' }, 403)
  await author('/api/network', { action: 'profile', visibility: 'hidden' })
  for (const actor of [guest, other, owner]) await actor(path, undefined, 404)
  assert.equal((await author(path)).nickname, '蓝屿')
  await author('/api/network', { action: 'profile', visibility: 'public' })
  assert.equal((await guest(path)).growth.visibility, 'public')
}

async function account({ guest, author, other, owner, expire }) {
  await guest('/api/account', undefined, 401)
  await guest('/api/desk', undefined, 401)
  assert.deepEqual(await guest('/api/desk?optional=1'), { user: null })
  assert.equal((await author('/api/account', { action: 'consent' })).consent.version, termsVersion)
  assert.equal((await author('/api/account')).sessions, 1)
  await author('/api/state', { save: 'button', visit: 'card' })
  const { folders } = await author('/api/desk', { action: 'newFolder', name: '本人收藏', id: 'button' })
  const folder = folders[0].id
  await other('/api/desk', { action: 'rename', folder, name: '跨账号编辑' }, 404)
  await other('/api/desk', { action: 'unsave', id: 'button' }, 409, author.id)
  await other('/api/state', { save: 'button' }, 409, author.id)
  assert.deepEqual((await other('/api/me')).state.saved, [])
  assert.deepEqual((await author('/api/desk')).folders, [{ id: folder, name: '本人收藏', items: ['button'] }])
  await owner('/api/admin/resources', { ids: ['button'], published: false })
  const me = await author('/api/me')
  assert.deepEqual(me.state.saved, ['button'])
  assert.deepEqual(me.state.recent, ['card'])
  assert.ok(!Object.hasOwn(me.state, '_desk'))
  assert.deepEqual(me.unavailable, ['button'])
  assert.deepEqual((await author('/api/desk')).records.map(row => row.id), ['card'])
  await owner('/api/admin/resources', { ids: ['button'], published: true })
  assert.ok(!Object.hasOwn(await author('/api/me'), 'unavailable'))
  await author('/api/desk', { action: 'unsave', id: 'button' })
  assert.deepEqual((await author('/api/desk')).folders[0].items, [])
  await author('/api/logout', {})
  assert.deepEqual(await author('/api/me'), { user: null })
  await author.login()
  expire(other)
  assert.deepEqual(await other('/api/me'), { user: null })
  await other('/api/state', { save: 'button' }, 401)
  await other.login()
  assert.deepEqual((await other('/api/me')).state.saved, [])
}

async function sharedBoard({ author, other, guest }, resource) {
  const board = await other('/api/boards', { action: 'create', title: '蓝屿项目' })
  const { id, revision } = board
  assert.equal(board.visibility, 'private')
  assert.equal(board.owner.id, other.id)
  await guest('/api/boards?board=' + id, undefined, 401)
  await author('/api/boards?board=' + id, undefined, 404)
  await author('/api/boards', { action: 'save', id, revision, title: '换名' }, 404)
  const added = await other('/api/boards', { action: 'itemAdd', board: id, resource, revision })
  await other('/api/boards', { action: 'save', id, revision, title: '过期写入' }, 409)
  const shared = await other('/api/boards', { action: 'share', id, revision: added.revision })
  assert.equal(shared.title, board.title)
  const token = shared.sharePath.split('board=')[1]
  assert.match(token, /^[a-f0-9]{48}$/)
  return { id, revision: shared.revision, path: '/api/board?share=' + token }
}

// Exercise warmed caches on both sides of each transition. A positive hit
// before removal is required even for recommendations and AI search.
async function publicSurfaces({ guest, handle, author }, id, board, visible) {
  const expected = visible ? [id] : []
  const status = visible ? 200 : 404
  const item = await guest('/api/community?item=' + id, undefined, status)
  const html = await guest('/community?item=' + id, undefined, status)
  const ai = await guest('/api/ai/item?id=' + id, undefined, status)
  const search = await guest('/api/ai/search?source=community&q=' + encodeURIComponent(work.title))
  const index = await guest('/api/community')
  const page = await guest('/api/creator?id=' + handle)
  const shared = await guest(board.path)
  const related = await guest('/api/related?id=button')
  const pins = related.items.filter(row => row.reason === 'pin').map(row => row.item.id)
  assert.deepEqual(pins, expected)
  assert.equal(related.recent.some(row => row.item.id === id), visible)
  assert.deepEqual(index.map(row => row.id), expected)
  assert.deepEqual(search.items.map(row => row.id), expected)
  assert.deepEqual(page.workItems.map(row => row.id), expected)
  assert.deepEqual(page.albums.flatMap(row => row.items), expected)
  assert.deepEqual(shared.items.map(row => row.id), expected)
  assert.equal(shared.cover.itemId, visible ? id : '')
  if (visible) {
    assert.equal(item.title, work.title)
    assert.equal(item.code, work.code)
    assert.ok(html.includes(work.title))
    assert.equal(ai.content, work.code)
    assert.equal(index[0].code, undefined)
    assert.equal(shared.items[0].resource.code, undefined)
  } else {
    assert.ok(!html.includes(work.title))
    assert.ok(!JSON.stringify(related.items).includes(id))
  }
  const outputs = JSON.stringify([item, html, ai, search, index, page, shared, related])
  for (const value of [privateDraft.title, privateDraft.code, author.id, '作者登录名']) assert.ok(!outputs.includes(value))
  return item.published
}

async function community(actors) {
  const { author, other, owner, guest, handle } = actors
  const follow = { action: 'follow', handle, follow: true }
  await other('/api/network', follow)
  await other('/api/network', follow)
  assert.equal((await inbox(author, 'follow')).length, 1)
  assert.equal((await other('/api/creator?id=' + handle)).following, true)
  assert.equal((await guest('/api/creator?id=' + handle)).followers, 1)
  const path = '/api/studio'
  const draft = await author(path, { action: 'save', work })
  const { id } = draft
  await other(path + '?item=' + id, undefined, 404)
  await other(path, { action: 'save', id, version: draft.version, work: privateDraft }, 404)
  const first = await author(path, { action: 'submit', id, version: draft.version, work })
  const back = await author(path, { action: 'withdraw', id, version: first.version })
  await owner(review + '?item=' + id, undefined, 404)
  await owner(review, { action: 'approve', id, version: first.version }, 409)
  await guest('/api/community?item=' + id, undefined, 404)
  const sent = await author(path, { action: 'submit', id, version: back.version, work })
  const approve = { action: 'approve', id, version: sent.version }
  await owner(review, approve)
  await owner(review, approve, 409)
  assert.equal((await inbox(author, 'review')).length, 1)
  const notices = await inbox(other, 'follow')
  assert.deepEqual(notices.map(row => row.target), ['/community?item=' + id])
  await author('/api/inbox', { action: 'read', id: notices[0].id })
  assert.equal((await other('/api/inbox')).unread, 1)
  await owner('/api/admin/recommend', { action: 'pin', version: 0, id: 'button', target: id })
  await author('/api/network', { action: 'album', title: '蓝屿作品集', items: [id] })
  const board = await sharedBoard(actors, id)
  const published = await publicSurfaces(actors, id, board, true)
  assert.ok(Number.isSafeInteger(published) && published > 0)
  const visible = async value => {
    const timestamp = await publicSurfaces(actors, id, board, value)
    assert.equal(timestamp, value ? published : undefined, '公开版时间变动')
  }
  const edit = { action: 'save', id, version: sent.version + 1, work: privateDraft }
  const saved = await author(path, edit)
  await author(path, edit, 409)
  assert.equal((await author(path + '?item=' + id)).code, privateDraft.code)
  await visible(true)
  const next = await author(path, { action: 'submit', id, version: saved.version, work: privateDraft })
  await author(path, { action: 'unpublish', id, version: next.version }, 409)
  const withdrawn = await author(path, { action: 'withdraw', id, version: next.version })
  await visible(true)
  const hide = { ids: [id], published: false }
  await owner('/api/admin/resources', hide)
  await owner('/api/admin/resources', hide)
  await visible(false)
  assert.equal((await inbox(author, 'review')).filter(row => row.label === '作品已下架').length, 1)
  await owner('/api/admin/resources', { ...hide, published: true })
  await visible(true)
  await author(path, { action: 'unpublish', id, version: withdrawn.version })
  await visible(false)
  assert.equal((await inbox(other, 'follow')).length, 1)
  await other('/api/boards', { action: 'unshare', id: board.id, revision: board.revision })
  await guest(board.path, undefined, 404)
}

async function operations({ guest, author, other, disabled, owner, member }) {
  const roles = '/api/admin/roles'
  const users = { owner, guest, author, other, disabled }
  for (const name of ['editor', 'reviewer', 'support', 'finance', 'auditor']) {
    const actor = users[name] = await member(name)
    const assigned = await owner(roles, { id: actor.id, roles: [name], previous: 0 })
    assert.equal(assigned.member.revision, 1)
    assert.deepEqual(await actor('/api/me'), { user: null })
    await actor.login()
    const { user } = await actor('/api/me')
    assert.equal(user.role, 'editor')
    assert.deepEqual(user.roles, [name])
    assert.equal(user.staff, true)
    assert.equal(user.permissions.includes('review.decide'), ['editor', 'reviewer'].includes(name))
    assert.equal(user.permissions.includes('finance.manage'), name === 'finance')
  }
  const { reviewer, editor, auditor, support, finance } = users
  const reads = [
    [review, ['owner', 'editor', 'reviewer', 'auditor']],
    [roles + '?view=staff', ['owner', 'auditor']],
    ['/api/admin/feedback', ['owner', 'editor', 'support', 'auditor']],
    ['/api/admin/audit', ['owner', 'editor', 'auditor']],
    ['/api/admin/overview', ['owner', 'editor', 'reviewer', 'support', 'finance', 'auditor']],
  ]
  for (const [name, actor] of Object.entries(users)) {
    const denied = actor === guest || actor === disabled ? 401 : 403
    for (const [path, allowed] of reads) {
      const body = await actor(path, undefined, allowed.includes(name) ? 200 : denied)
      if (actor === auditor && path === roles + '?view=staff') {
        assert.equal(body.canManage, false)
        assert.ok(body.items.every(entry => !entry.editable && !Object.hasOwn(entry, 'login')))
      }
    }
  }

  const sent = await editor('/api/studio', { action: 'submit', work })
  const { id } = sent
  const approve = { action: 'approve', id, version: sent.version }
  for (const actor of [guest, disabled, author, other, auditor, support, finance, editor]) {
    await actor(review, approve, [guest, disabled].includes(actor) ? 401 : 403)
  }
  await reviewer(review, approve, 409, owner.id)
  assert.equal((await auditor(review)).counts.pending, 1)
  assert.deepEqual(await inbox(editor, 'review'), [])
  const reject = { ...approve, action: 'reject', reason: '请补充说明' }
  await reviewer(review, reject)
  await reviewer(review, reject, 409)
  const rejected = await editor('/api/studio?item=' + id)
  assert.equal(rejected.status, 'rejected')
  assert.equal(rejected.reason, reject.reason)
  const next = await editor('/api/studio', { action: 'submit', id, work, version: rejected.version })
  await reviewer(review, approve, 409)
  await reviewer(review, { ...approve, version: next.version })
  await reviewer(review, { ...approve, version: next.version }, 409)
  assert.deepEqual((await inbox(editor, 'review')).map(row => row.label), ['作品审核通过', '作品需要修改'])
  const { items } = await auditor('/api/admin/audit?q=' + id)
  assert.deepEqual(items.map(row => [row.action, row.actor]), [
    ['通过投稿', 'reviewer'], ['提交审核', 'editor'], ['退回投稿', 'reviewer'], ['提交审核', 'editor'],
  ])
  assert.ok(items[2].detail.includes(reject.reason))
  const published = await guest('/api/community?item=' + id)
  assert.equal((await guest('/api/creator?id=' + published.creator)).nickname, work.credit)
  const hide = { ids: [id], published: false }
  await auditor('/api/admin/resources', hide, 403)
  await reviewer('/api/admin/resources', hide, 403)
  await editor('/api/admin/resources', hide)
  await guest('/api/creator?id=' + published.creator, undefined, 404)

  const revoke = { id: reviewer.id, roles: [], previous: 1 }
  await auditor(roles, revoke, 403)
  await owner(roles, { ...revoke, previous: 0 }, 409)
  await reviewer(review)
  assert.equal((await owner(roles, revoke)).member.revision, 2)
  await reviewer(review, undefined, 401)
  await reviewer.login()
  await reviewer(review, undefined, 403)
  assert.deepEqual((await reviewer('/api/me')).user.roles, [])
}

export const batches = { identity, account, community, operations }

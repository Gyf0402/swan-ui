import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createCanvas } from '@napi-rs/canvas'
import { createSwanServer } from '../server.mjs'
import { openOperations } from '../src/operations.mjs'
import { termsVersion } from '../src/community-store.mjs'

const testItem = {
  title: '社区增长测试作品',
  credit: 'Original Studio',
  description: '用于验证社区增长后端闭环',
  code: '<strong>Growth</strong>',
  category: 'cards',
  origin: 'original',
  format: 'html',
  license: 'MIT',
  rights: true,
}

const pngCover = () => createCanvas(160, 100).toDataURL('image/png')
const creatorUrl = id => '/api/creator?id=' + encodeURIComponent(id)

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'swan-community-growth-'))
  const dbFile = join(folder, 'person.db')
  const opsFile = join(folder, 'ops.db')
  let server
  let base

  const stop = async () => {
    if (!server?.listening) return
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  }

  t.after(async () => {
    await stop()
    await rm(folder, { recursive: true, force: true, maxRetries: 3 })
  })

  server = createSwanServer({
    database: dbFile,
    opsFile,
    site: join(folder, 'blank-site'),
    dist: folder,
    libraryFile: ':memory:',
    motionFile: ':memory:',
    publicOrigin: '',
    cookieName: 'swan_growth_test',
    demo: false,
    autoSources: false,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`

  function client() {
    let cookie = ''
    const call = async (path, body, status = 200, headers = {}) => {
      const method = body === undefined
        ? 'GET'
        : path.startsWith('/api/admin/') || path === '/api/state' || path === '/api/desk'
          ? 'PATCH'
          : 'POST'
      const response = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          origin: base,
          ...(cookie && { cookie }),
          ...(call.id && { 'x-swan-account': call.id }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      const isJson = response.headers.get('content-type')?.includes('json')
      const result = isJson ? await response.json() : Buffer.from(await response.arrayBuffer())
      assert.equal(response.status, status, `${method} ${path}: ${response.status} ${result?.error || ''}`)
      if (result?.user?.id) call.id = result.user.id
      return result
    }
    return call
  }

  const signup = async name => {
    const actor = client()
    const auth = { name, password: randomUUID(), consent: termsVersion }
    await actor('/api/register', auth)
    return Object.assign(actor, { auth })
  }

  const admin = await signup('社区运营组')
  const database = new DatabaseSync(dbFile)
  try {
    openOperations({ db: database, file: opsFile }).bootstrap(admin.id)
  } finally {
    database.close()
  }
  await admin('/api/login', admin.auth)

  async function publish(actor, work = {}, extra = {}) {
    const post = await actor('/api/studio', {
      action: 'submit',
      work: { ...testItem, ...work },
      ...extra,
    })
    await admin('/api/admin/review', { action: 'approve', id: post.id, version: post.version })
    return post.id
  }

  async function pending(actor, work = {}, extra = {}) {
    const post = await actor('/api/studio', {
      action: 'submit',
      work: { ...testItem, ...work },
      ...extra,
    })
    return post.id
  }

  async function updatePublished(actor, id, work = {}) {
    const current = await actor('/api/studio?item=' + encodeURIComponent(id))
    const post = await actor('/api/studio', {
      action: 'submit',
      id,
      version: current.version,
      work: { ...testItem, ...work },
    })
    await admin('/api/admin/review', { action: 'approve', id: post.id, version: post.version })
    return post.id
  }

  return { guest: client(), client, signup, admin, publish, pending, updatePublished, folder, dbFile, opsFile }
}

test('创作者主页扩展配置、作品集可见性与隐藏停用隐私', async t => {
  const { admin, guest, signup, publish } = await fixture(t)
  const creator = await signup('主页私密账号')
  const other = await signup('另一位作者')
  const fan = await signup('主页关注者')

  const otherWork = await publish(other, { title: '他人公开作品' })
  const first = await publish(creator, { title: '主页公开作品一' })
  const second = await publish(creator, { title: '主页公开作品二' })

  await guest('/api/network', undefined, 401)
  const saved = await creator('/api/network', {
    action: 'profile',
    nickname: '主页公开名称',
    bio: '只展示公开简介',
    theme: 'iris',
    cover: pngCover(),
    layout: 'gallery',
    pinned: [first],
    skills: ['UI', 'ui', '动效'],
    links: [{ label: '作品站', url: 'https://creator.example.org/portfolio' }],
    visibility: 'public',
  })

  assert.equal(saved.profile.nickname, '主页公开名称')
  assert.match(saved.growth.cover, /^\/api\/profile-cover\/[0-9a-f]{20}\?v=\d+$/)
  assert.equal((await guest(saved.growth.cover)).toString('ascii',8,12),'WEBP')
  assert.equal(saved.growth.layout, 'gallery')
  assert.equal(saved.growth.visibility, 'public')
  assert.deepEqual(saved.growth.pinned, [first])
  assert.deepEqual(saved.growth.skills, ['UI', '动效'])
  assert.deepEqual(saved.growth.links, [{ label: '作品站', url: 'https://creator.example.org/portfolio' }])
  assert.ok(Array.isArray(saved.feed))
  assert.ok(Array.isArray(saved.albums))
  assert.equal(saved.works.length, 2)
  assert.ok(Array.isArray(saved.collections))
  assert.ok(Array.isArray(saved.challengeEntries))

  for (const invalid of [
    { layout: 'unknown' },
    { visibility: 'private' },
    { pinned: [first, first, first, first] },
    { pinned: [otherWork] },
    { skills: Array.from({ length: 9 }, (_, index) => `技能${index}`) },
    { links: Array.from({ length: 6 }, (_, index) => ({ label: `站${index}`, url: `https://link${index}.example.org/` })) },
    { links: [{ label: '不安全', url: 'http://creator.example.org/' }] },
    { links: [{ label: '重复一', url: 'https://dupe.example.org/' }, { label: '重复二', url: 'https://dupe.example.org/' }] },
  ]) {
    await creator('/api/network', { action: 'profile', ...invalid }, 400)
  }

  const handle = saved.profile.handle
  const publicPage = await guest(creatorUrl(handle))
  assert.equal(publicPage.nickname, '主页公开名称')
  assert.equal(publicPage.works, 2)
  assert.equal(publicPage.workItems.length, 2)
  assert.equal(publicPage.cover, saved.growth.cover)
  assert.equal(publicPage.growth.layout, 'gallery')
  assert.deepEqual(publicPage.relations, { remixes: [], derived: [] })
  assert.deepEqual(publicPage.albums, [])
  assert.deepEqual(publicPage.collections, [])
  assert.deepEqual(publicPage.challengeEntries, [])
  assert.equal(publicPage.mine, false)
  assert.equal((await creator(creatorUrl(handle))).mine, true)
  assert.ok(!JSON.stringify(publicPage).includes(creator.auth.name))

  await other('/api/network', { action: 'album', title: '错误收录', items: [first] }, 400)
  await creator('/api/network', { action: 'album', title: '空作品集', items: [] }, 400)
  const withAlbum = await creator('/api/network', {
    action: 'album',
    title: '公开作品系列',
    blurb: '两件作品',
    items: [first, second],
    visibility: 'public',
  })
  const album = withAlbum.albums.find(item => item.title === '公开作品系列')
  assert.deepEqual(album.items, [first, second])
  assert.equal(album.visibility, 'public')
  assert.equal((await guest(creatorUrl(handle))).albums[0].id, album.id)

  const hiddenAlbum = await creator('/api/network', {
    action: 'album',
    id: album.id,
    title: '公开作品系列',
    blurb: '仅自己可见',
    items: [first],
    visibility: 'hidden',
  })
  assert.equal(hiddenAlbum.albums.find(item => item.id === album.id).visibility, 'hidden')
  assert.equal((await guest(creatorUrl(handle))).albums.length, 0)

  const removedAlbum = await creator('/api/network', { action: 'removeAlbum', id: album.id })
  assert.ok(!removedAlbum.albums.some(item => item.id === album.id))

  await creator('/api/network', { action: 'follow', handle, follow: true }, 400)
  await fan('/api/network', {
    action: 'profile',
    nickname: '主页关注者',
    theme: 'mint',
    visibility: 'public',
  })
  await fan('/api/network', { action: 'follow', handle, follow: true })
  assert.equal((await fan('/api/network')).feed.length, 2)

  const hidden = await creator('/api/network', { action: 'profile', visibility: 'hidden' })
  assert.equal(hidden.profile.nickname, '主页公开名称')
  assert.equal(hidden.growth.visibility, 'hidden')
  await guest(creatorUrl(handle), undefined, 404)
  await fan(creatorUrl(handle), undefined, 404)
  assert.equal((await fan('/api/network')).feed.length, 0)

  await creator('/api/network', { action: 'profile', visibility: 'public' })
  assert.equal((await guest(creatorUrl(handle))).works, 2)
  await admin('/api/admin/users', { id: creator.id, disabled: true })
  await guest(creatorUrl(handle), undefined, 404)
  await guest(creatorUrl('work:' + first), undefined, 404)
})

test('点赞唯一、评论消毒幂等、回复层级、编辑删除权限与通知去重', async t => {
  const { creator, admin, guest, signup, publish, pending } = await fixture(t)
  const author = await signup('互动作者')
  const fanA = await signup('互动访客甲')
  const fanB = await signup('互动访客乙')
  await author('/api/network', {
    action: 'profile',
    nickname: '互动作者',
    theme: 'iris',
    visibility: 'public',
  })
  const authorHandle = (await author('/api/network')).profile.handle
  const work = await publish(author, { title: '互动作品' })
  const privateWork = await pending(author, { title: '尚未公开作品' })

  for (const body of ['', '字', '字'.repeat(601), '<b></b>']) {
    await fanA('/api/network', { action: 'comment', work, body }, 400)
  }
  await fanA('/api/network', { action: 'comment', work: privateWork, body: '不能评论草稿' }, 404)
  await fanA('/api/network', { action: 'react', work: privateWork, liked: true }, 404)

  const liked = await fanA('/api/network', { action: 'react', work, liked: true })
  assert.equal(liked.likes.count, 1)
  assert.equal(liked.likes.liked, true)
  const likedAgain = await fanA('/api/network', { action: 'react', work, liked: true })
  assert.equal(likedAgain.likes.count, 1)
  assert.equal((await fanB('/api/network', { action: 'react', work, liked: true })).likes.count, 2)

  const social = await fanA(creatorUrl('work:' + work))
  assert.equal(social.work.id, work)
  assert.equal(social.likes.count, 2)
  assert.equal(social.likes.liked, true)
  assert.equal((await fanA('/api/network', { action: 'react', work, liked: false })).likes.count, 1)
  assert.equal((await fanA(creatorUrl('work:' + work))).likes.liked, false)

  const rawComment = '<img src=x onerror=alert(1)>你好 <script>世界</script>'
  const first = await fanA('/api/network', { action: 'comment', work, body: rawComment })
  const top = first.comments.items.find(item => item.body === '你好 世界')
  assert.ok(top)
  assert.equal(top.author.nickname, '社区成员')
  assert.equal(top.author.handle, '')
  assert.equal(top.mine, true)
  assert.equal(top.canManage, true)
  assert.ok(!JSON.stringify(first).includes('<script'))

  const duplicate = await fanA('/api/network', { action: 'comment', work, body: rawComment })
  assert.equal(duplicate.comments.items.filter(item => item.id === top.id).length, 1)
  assert.equal(duplicate.comments.total, 1)
  assert.equal((await author('/api/inbox')).items.filter(item => item.label === '你的作品有新评论').length, 1)

  const replyResult = await author('/api/network', {
    action: 'comment',
    work,
    parent: top.id,
    body: '作者回复',
  })
  const reply = replyResult.comments.items.find(item => item.id === top.id).replies[0]
  assert.equal(reply.parent, top.id)
  assert.equal(reply.body, '作者回复')
  await fanB('/api/network', { action: 'comment', work, parent: reply.id, body: '不能回复回复' }, 404)
  assert.equal((await fanA('/api/inbox')).items.filter(item => item.label === '有人回复了你的评论').length, 1)

  const edited = await fanA('/api/network', { action: 'editComment', id: top.id, body: ' 更新后的评论 ' })
  const editedTop = edited.comments.items.find(item => item.id === top.id)
  assert.equal(editedTop.body, '更新后的评论')
  assert.equal(editedTop.edited, true)
  await fanB('/api/network', { action: 'editComment', id: top.id, body: '越权编辑' }, 404)
  await fanA('/api/network', { action: 'editComment', id: top.id, body: '字' }, 400)

  await fanA('/api/network', { action: 'hideComment', id: top.id, reason: '试图自隐藏' }, 403)
  const hidden = await author('/api/network', { action: 'hideComment', id: top.id, reason: '暂时隐藏' })
  const hiddenTop = hidden.comments.items.find(item => item.id === top.id)
  assert.equal(hiddenTop.state, 'hidden')
  assert.equal(hiddenTop.reason, '暂时隐藏')
  const publicWithHiddenThread = await guest(creatorUrl('work:' + work))
  assert.equal(publicWithHiddenThread.comments.total, 0)
  assert.equal(publicWithHiddenThread.comments.items.length, 0)
  assert.ok(!JSON.stringify(publicWithHiddenThread).includes('更新后的评论'))
  assert.ok(!JSON.stringify(publicWithHiddenThread).includes('作者回复'))
  assert.ok(!JSON.stringify(publicWithHiddenThread).includes('暂时隐藏'))
  assert.ok(!JSON.stringify(publicWithHiddenThread).includes('"state":"hidden"'))
  assert.equal(
    (await guest(creatorUrl(authorHandle))).workItems.find(item => item.id === work).comments,
    0,
  )
  const restored = await author('/api/network', { action: 'restoreComment', id: top.id })
  assert.equal(restored.comments.items.find(item => item.id === top.id).state, 'visible')
  await fanA('/api/network', { action: 'restoreComment', id: top.id }, 403)

  const second = await fanA('/api/network', { action: 'comment', work, body: '另一条独立评论' })
  const secondTop = second.comments.items.find(item => item.body === '另一条独立评论')
  await fanB('/api/network', { action: 'deleteComment', id: secondTop.id }, 403)
  const afterDelete = await fanA('/api/network', { action: 'deleteComment', id: secondTop.id })
  assert.ok(!afterDelete.comments.items.some(item => item.id === secondTop.id))
  assert.equal((await author('/api/inbox')).items.filter(item => item.label === '你的作品有新评论').length, 1)

  const third = await fanB('/api/network', { action: 'comment', work, body: '作者可删除的评论' })
  const thirdTop = third.comments.items.find(item => item.body === '作者可删除的评论')
  await author('/api/network', { action: 'deleteComment', id: thirdTop.id })
  const moderatorView = await author(creatorUrl('work:' + work))
  assert.equal(moderatorView.comments.items.find(item => item.id === thirdTop.id).state, 'deleted')
  assert.equal(moderatorView.comments.items.find(item => item.id === thirdTop.id).body, '')

  const adminComment = await fanB('/api/network', { action: 'comment', work, body: '运营可删除的评论' })
  const adminCommentId = adminComment.comments.items.find(item => item.body === '运营可删除的评论').id
  await admin('/api/network', { action: 'deleteComment', id: adminCommentId })
})

test('评论举报去重、运营队列与隐藏恢复删除闭环', async t => {
  const { creator, admin, guest, signup, publish } = await fixture(t)
  const author = await signup('举报作者')
  const commenter = await signup('评论发布者')
  const reporter = await signup('评论举报者')
  const work = await publish(author, { title: '评论举报作品' })

  const posted = await commenter('/api/network', { action: 'comment', work, body: '等待举报的评论' })
  const commentId = posted.comments.items.find(item => item.body === '等待举报的评论').id
  await commenter('/api/network', { action: 'reportComment', id: commentId, reason: 'spam' }, 400)
  await reporter('/api/network', { action: 'reportComment', id: commentId, reason: 'invalid' }, 400)
  await guest('/api/admin/curate', undefined, 401)
  await commenter('/api/admin/curate', undefined, 403)

  const reported = await reporter('/api/network', {
    action: 'reportComment',
    id: commentId,
    reason: 'spam',
    note: '重复推广',
  })
  assert.equal(reported.reported, true)
  const duplicate = await reporter('/api/network', {
    action: 'reportComment',
    id: commentId,
    reason: 'spam',
    note: '重复提交',
  })
  assert.equal(duplicate.id, reported.id)

  const board = await admin('/api/admin/curate')
  for (const key of [
    'comments',
    'commentReports',
    'workReports',
    'collections',
    'challenges',
    'pendingEntries',
  ]) {
    assert.ok(Array.isArray(board[key]), key)
  }
  assert.ok(board.moderation)
  assert.equal(board.comments.find(item => item.id === commentId).reports, 1)
  assert.equal(board.commentReports.filter(item => item.id === reported.id).length, 1)
  assert.equal(board.moderation.commentReports, board.commentReports.length)

  await admin('/api/admin/curate', {
    action: 'commentReportReview',
    id: reported.id,
    decision: 'hide',
    reason: '核实为推广',
  })
  await admin('/api/admin/curate', {
    action: 'commentReportReview',
    id: reported.id,
    decision: 'hide',
    reason: '重复处理',
  }, 409)
  assert.ok(!((await guest(creatorUrl('work:' + work))).comments.items).some(item => item.id === commentId))
  const ownerHidden = await author(creatorUrl('work:' + work))
  assert.equal(ownerHidden.comments.items.find(item => item.id === commentId).state, 'hidden')
  assert.equal(ownerHidden.comments.items.find(item => item.id === commentId).reason, '核实为推广')
  assert.equal((await commenter('/api/inbox')).items.filter(item => item.label === '你的评论已被隐藏').length, 1)

  await admin('/api/admin/curate', {
    action: 'commentModerate',
    id: commentId,
    decision: 'restore',
  })
  assert.ok((await guest(creatorUrl('work:' + work))).comments.items.some(item => item.id === commentId))
  await admin('/api/admin/curate', {
    action: 'commentModerate',
    id: commentId,
    decision: 'hide',
    reason: '运营再次隐藏',
  })
  assert.ok(!(await guest(creatorUrl('work:' + work))).comments.items.some(item => item.id === commentId))
  await admin('/api/admin/curate', {
    action: 'commentModerate',
    id: commentId,
    decision: 'restore',
  })

  const second = await commenter('/api/network', { action: 'comment', work, body: '举报应被驳回' })
  const secondId = second.comments.items.find(item => item.body === '举报应被驳回').id
  const dismissedReport = await reporter('/api/network', {
    action: 'reportComment',
    id: secondId,
    reason: 'abuse',
    note: '并非违规',
  })
  await admin('/api/admin/curate', {
    action: 'commentReportReview',
    id: dismissedReport.id,
    decision: 'dismiss',
    reason: '未发现违规',
  })
  assert.ok((await guest(creatorUrl('work:' + work))).comments.items.some(item => item.id === secondId))

  await admin('/api/admin/curate', {
    action: 'commentModerate',
    id: commentId,
    decision: 'delete',
    reason: '最终删除',
  })
  const deleted = await author(creatorUrl('work:' + work))
  assert.equal(deleted.comments.items.find(item => item.id === commentId).state, 'deleted')
  assert.equal(deleted.comments.items.find(item => item.id === commentId).body, '')
  await admin('/api/admin/curate', {
    action: 'commentModerate',
    id: commentId,
    decision: 'restore',
  }, 409)

  const deleting = await commenter('/api/network', { action: 'comment', work, body: '举报后自行删除' })
  const deletingId = deleting.comments.items.find(item => item.body === '举报后自行删除').id
  const beforeDeleteReport = await reporter('/api/network', {
    action: 'reportComment',
    id: deletingId,
    reason: 'privacy',
    note: '核实前已删除',
  })
  await commenter('/api/network', { action: 'deleteComment', id: deletingId })
  const hiddenBeforeDeletedReview = (await commenter('/api/inbox')).items.filter(item => item.label === '你的评论已被隐藏').length
  await admin('/api/admin/curate', {
    action: 'commentReportReview',
    id: beforeDeleteReport.id,
    decision: 'hide',
    reason: '保留删除状态',
  })
  const deletedReported = (await author(creatorUrl('work:' + work))).comments.items.find(item => item.id === deletingId)
  assert.equal(deletedReported.state, 'deleted')
  assert.equal(deletedReported.body, '')
  assert.equal((await commenter('/api/inbox')).items.filter(item => item.label === '你的评论已被隐藏').length, hiddenBeforeDeletedReview)

  const after = await admin('/api/admin/curate')
  assert.ok(!after.commentReports.some(item => item.id === reported.id || item.id === dismissedReport.id))
  assert.equal((await commenter('/api/inbox')).items.filter(item => item.label === '你的评论已被删除').length, 1)
})

test('作品举报去重、管理员驳回与下架后公开接口自动过滤', async t => {
  const { admin, guest, signup, publish } = await fixture(t)
  const author = await signup('作品举报作者')
  const reporterA = await signup('作品举报甲')
  const reporterB = await signup('作品举报乙')
  await author('/api/network', {
    action: 'profile',
    nickname: '作品举报作者',
    theme: 'night',
    visibility: 'public',
  })
  const handle = (await author('/api/network')).profile.handle
  const work = await publish(author, { title: '待核实作品' })

  await reporterA('/api/studio', { action: 'report', id: work, reason: 'invalid', note: '无效类型' }, 400)
  const firstReport = await reporterA('/api/studio', {
    action: 'report',
    id: work,
    reason: 'unsafe',
    note: '内容需要人工核查',
  })
  assert.deepEqual(firstReport, { ok: true, created: true })
  const duplicate = await reporterA('/api/studio', {
    action: 'report',
    id: work,
    reason: 'unsafe',
    note: '重复提交',
  })
  assert.deepEqual(duplicate, { ok: true, created: false })

  const board = await admin('/api/admin/curate')
  const open = board.workReports.filter(item => item.work === work)
  assert.equal(open.length, 1)
  assert.equal(open[0].reason, 'unsafe')
  assert.equal(board.moderation.workReports, board.workReports.length)

  await admin('/api/admin/curate', {
    action: 'workReportReview',
    ticket: open[0].ticket,
    decision: 'dismiss',
    reason: '未发现违规',
  })
  assert.equal((await guest(creatorUrl('work:' + work))).work.id, work)
  assert.equal((await reporterA('/api/inbox')).items.filter(item => item.label === '举报已有处理结果').length, 1)

  await reporterB('/api/studio', {
    action: 'report',
    id: work,
    reason: 'copyright',
    note: '核实版权问题',
  })
  const secondOpen = (await admin('/api/admin/curate')).workReports.find(item => item.work === work)
  assert.ok(secondOpen)
  await admin('/api/admin/curate', {
    action: 'workReportReview',
    ticket: secondOpen.ticket,
    decision: 'hide',
  }, 400)
  await admin('/api/admin/curate', {
    action: 'workReportReview',
    ticket: secondOpen.ticket,
    decision: 'hide',
    reason: '版权核实后下架',
  })

  await guest(creatorUrl('work:' + work), undefined, 404)
  await guest('/api/community?item=' + work, undefined, 404)
  const page = await guest(creatorUrl(handle))
  assert.equal(page.works, 0)
  assert.deepEqual(page.workItems, [])
  assert.ok(!(await guest('/api/community')).some(item => item.id === work))
  assert.ok(!(await admin('/api/admin/curate')).workReports.some(item => item.ticket === secondOpen.ticket))
  assert.equal((await reporterB('/api/inbox')).items.filter(item => item.label === '举报已有处理结果').length, 1)
  assert.equal((await author('/api/inbox')).items.filter(item => item.label === '作品已下架').length, 1)
  await admin('/api/admin/curate', {
    action: 'workReportReview',
    ticket: secondOpen.ticket,
    decision: 'dismiss',
  }, 409)
})

test('公开作品集直发、主题审核、运营隐藏恢复与作品下架过滤', async t => {
  const { admin, guest, signup, publish, pending } = await fixture(t)
  const creator = await signup('合集创作者')
  const other = await signup('合集访客')
  await creator('/api/network', {
    action: 'profile',
    nickname: '合集创作者',
    theme: 'peach',
    visibility: 'public',
  })
  const handle = (await creator('/api/network')).profile.handle
  const first = await publish(creator, { title: '合集作品一' })
  const second = await publish(creator, { title: '合集作品二' })
  const unpublished = await pending(creator, { title: '不可收录草稿' })
  const otherWork = await publish(other, { title: '他人公开作品' })

  await other('/api/admin/curate', undefined, 403)
  await creator('/api/network', {
    action: 'collectionSave',
    title: '无效合集类型',
    kind: 'unknown',
    visibility: 'public',
    items: [first],
  }, 400)
  await creator('/api/network', {
    action: 'collectionSave',
    title: '混入他人作品',
    kind: 'portfolio',
    visibility: 'public',
    items: [otherWork],
  }, 400)
  await creator('/api/network', {
    action: 'collectionSave',
    title: '空合集',
    kind: 'portfolio',
    visibility: 'public',
    items: [],
  }, 400)
  await creator('/api/network', {
    action: 'collectionSave',
    title: '含未公开作品',
    kind: 'portfolio',
    visibility: 'public',
    items: [unpublished],
  }, 400)

  const portfolioPage = await creator('/api/network', {
    action: 'collectionSave',
    title: '公开精选集',
    description: '个人作品组合',
    kind: 'portfolio',
    visibility: 'public',
    items: [first, { work: second, note: '重点推荐' }],
  })
  const portfolio = portfolioPage.collections.find(item => item.title === '公开精选集')
  assert.equal(portfolio.state, 'published')
  assert.equal(portfolio.visibility, 'public')
  assert.deepEqual(portfolio.items.map(item => item.work), [first, second])
  assert.equal(portfolio.items[1].note, '重点推荐')
  assert.ok((await guest(creatorUrl(handle))).collections.some(item => item.id === portfolio.id))
  assert.ok((await guest(creatorUrl('community'))).collections.some(item => item.id === portfolio.id))

  await other('/api/network', {
    action: 'collectionSave',
    id: portfolio.id,
    title: '越权修改',
    kind: 'portfolio',
    visibility: 'public',
    items: [first],
  }, 404)
  await other('/api/network', { action: 'collectionRemove', id: portfolio.id }, 404)

  const topicPage = await creator('/api/network', {
    action: 'collectionSave',
    title: '待审主题合集',
    description: '需运营审核',
    kind: 'topic',
    visibility: 'public',
    items: [first, { work: otherWork, note: '跨创作者策展' }],
  })
  const topic = topicPage.collections.find(item => item.title === '待审主题合集')
  assert.equal(topic.state, 'pending')
  assert.ok(!(await guest(creatorUrl(handle))).collections.some(item => item.id === topic.id))
  assert.ok(!(await guest(creatorUrl('community'))).collections.some(item => item.id === topic.id))
  assert.deepEqual(topic.items.map(item => item.work), [first, otherWork])
  const board = await admin('/api/admin/curate')
  assert.equal(board.collections.find(item => item.id === topic.id).state, 'pending')
  assert.equal(board.collections.find(item => item.id === topic.id).items, 2)
  assert.ok(board.moderation.collections >= 1)

  await admin('/api/admin/curate', { action: 'collectionReview', id: topic.id, decision: 'approve' })
  assert.ok((await guest(creatorUrl(handle))).collections.some(item => item.id === topic.id))
  assert.ok((await guest(creatorUrl('community'))).collections.some(item => item.id === topic.id))
  await admin('/api/admin/curate', { action: 'collectionReview', id: topic.id, decision: 'approve' }, 409)

  await admin('/api/admin/curate', {
    action: 'collectionReview',
    id: topic.id,
    decision: 'hide',
    reason: '暂时下线',
  })
  assert.ok(!(await guest(creatorUrl(handle))).collections.some(item => item.id === topic.id))
  assert.equal(
    (await creator('/api/network')).collections.find(item => item.id === topic.id).visibility,
    'hidden',
  )
  await admin('/api/admin/curate', { action: 'collectionReview', id: topic.id, decision: 'restore' })
  assert.ok((await guest(creatorUrl(handle))).collections.some(item => item.id === topic.id))

  const rejectedPage = await creator('/api/network', {
    action: 'collectionSave',
    title: '将被退回的主题',
    kind: 'topic',
    visibility: 'public',
    items: [second],
  })
  const rejectedTopic = rejectedPage.collections.find(item => item.title === '将被退回的主题')
  await admin('/api/admin/curate', {
    action: 'collectionReview',
    id: rejectedTopic.id,
    decision: 'reject',
  }, 400)
  await admin('/api/admin/curate', {
    action: 'collectionReview',
    id: rejectedTopic.id,
    decision: 'reject',
    reason: '请补充主题说明',
  })
  assert.equal(
    (await creator('/api/network')).collections.find(item => item.id === rejectedTopic.id).state,
    'rejected',
  )
  assert.ok(!(await guest(creatorUrl(handle))).collections.some(item => item.id === rejectedTopic.id))
  await admin('/api/admin/curate', {
    action: 'collectionReview',
    id: rejectedTopic.id,
    decision: 'restore',
  }, 409)

  const current = await creator('/api/studio?item=' + encodeURIComponent(second))
  await creator('/api/studio', { action: 'unpublish', id: second, version: current.version })
  const filtered = (await guest(creatorUrl(handle))).collections.find(item => item.id === portfolio.id)
  assert.deepEqual(filtered.items.map(item => item.work), [first])
  const hubPortfolio = (await guest(creatorUrl('community'))).collections.find(item => item.id === portfolio.id)
  assert.deepEqual(hubPortfolio.items.map(item => item.work), [first])

  const removed = await creator('/api/network', { action: 'collectionRemove', id: portfolio.id })
  assert.ok(!removed.collections.some(item => item.id === portfolio.id))
  assert.ok(!(await guest(creatorUrl('community'))).collections.some(item => item.id === portfolio.id))
})

test('设计挑战投稿审核、精选排序、撤回与截止状态闭环', async t => {
  const { admin, guest, signup, publish, pending } = await fixture(t)
  const creator = await signup('挑战投稿者')
  const other = await signup('挑战他人')
  await creator('/api/network', {
    action: 'profile',
    nickname: '挑战投稿者',
    theme: 'silver',
    visibility: 'public',
  })

  const now = Date.now()
  await admin('/api/admin/curate', {
    action: 'challengeSave',
    title: '无效时间挑战',
    starts: now,
    ends: now + 60000,
    state: 'draft',
  }, 400)
  const created = await admin('/api/admin/curate', {
    action: 'challengeSave',
    title: '冬季界面挑战',
    brief: '围绕冬季主题创作',
    rules: '仅限原创公开作品',
    theme: 'winter',
    starts: now - 60000,
    ends: now + 86400000,
    state: 'draft',
  })
  const challenge = created.id
  await admin('/api/admin/curate', {
    action: 'challengeSave',
    title: '绕过草稿的挑战',
    starts: now - 60000,
    ends: now + 86400000,
    state: 'open',
  }, 409)
  assert.ok(!(await guest(creatorUrl('community'))).challenges.some(item => item.id === challenge))
  await admin('/api/admin/curate', { action: 'challengeState', id: challenge, state: 'closed' }, 409)
  await admin('/api/admin/curate', { action: 'challengeState', id: challenge, state: 'open' })
  await admin('/api/admin/curate', {
    action: 'challengeSave',
    id: challenge,
    title: '冬季界面挑战 · 加开',
    featured: true,
  })
  const opened = (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge)
  assert.equal(opened.title, '冬季界面挑战 · 加开')
  assert.equal(opened.featured, true)
  assert.equal(opened.entries.length, 0)

  const work1 = await publish(creator, { title: '挑战作品一' })
  const work2 = await publish(creator, { title: '挑战作品二' })
  const work3 = await publish(creator, { title: '挑战作品三' })
  const work4 = await publish(creator, { title: '挑战作品四' })
  const otherWork = await publish(other, { title: '他人挑战作品' })
  const draft = await pending(creator, { title: '未审核挑战作品' })

  const submitEntry = async work => {
    const page = await creator('/api/network', {
      action: 'entrySubmit',
      challenge,
      work,
      note: '投稿说明',
    })
    return page.challengeEntries.find(item => item.challenge === challenge && item.work === work)
  }

  await creator('/api/network', { action: 'entrySubmit', challenge, work: otherWork, note: '越权' }, 400)
  await creator('/api/network', { action: 'entrySubmit', challenge, work: draft, note: '草稿' }, 400)
  const entry1 = await submitEntry(work1)
  assert.equal(entry1.state, 'pending')
  await creator('/api/network', { action: 'entrySubmit', challenge, work: work1, note: '重复' }, 409)
  assert.equal(
    (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge).entries.length,
    0,
  )
  let board = await admin('/api/admin/curate')
  assert.ok(board.pendingEntries.some(item => item.id === entry1.id))
  assert.ok(Array.isArray(board.challenges))
  await admin('/api/admin/curate', { action: 'entryReview', id: entry1.id, decision: 'approve' })
  await admin('/api/admin/curate', { action: 'entryReview', id: entry1.id, decision: 'approve' }, 409)

  const entry2 = await submitEntry(work2)
  await admin('/api/admin/curate', { action: 'entryReview', id: entry2.id, decision: 'reject' }, 400)
  await admin('/api/admin/curate', {
    action: 'entryReview',
    id: entry2.id,
    decision: 'reject',
    reason: '请补充说明',
  })
  const resubmitted2 = await submitEntry(work2)
  assert.equal(resubmitted2.id, entry2.id)
  assert.equal(resubmitted2.state, 'pending')
  await admin('/api/admin/curate', { action: 'entryReview', id: entry2.id, decision: 'approve' })
  const approvedAt2 = (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge)
    .entries.find(item => item.id === entry2.id).approvedAt

  const entry3 = await submitEntry(work3)
  await admin('/api/admin/curate', { action: 'entryReview', id: entry3.id, decision: 'feature' }, 409)
  await admin('/api/admin/curate', { action: 'entryReview', id: entry3.id, decision: 'approve' })
  await creator('/api/network', { action: 'entrySubmit', challenge, work: work4, note: '第四件' }, 400)

  const voter1 = await signup('挑战投票一')
  const voter2 = await signup('挑战投票二')
  await voter1('/api/network', { action: 'react', work: work1, liked: true })
  await voter1('/api/network', { action: 'react', work: work1, liked: true })
  await voter2('/api/network', { action: 'react', work: work1, liked: true })
  await voter1('/api/network', { action: 'react', work: work2, liked: true })
  await admin('/api/admin/curate', { action: 'entryReview', id: entry2.id, decision: 'feature' })
  let entries = (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge).entries
  assert.deepEqual(entries.map(item => item.work), [work2, work1, work3])
  assert.equal(entries[0].editorPick, true)
  assert.equal(entries.find(item => item.work === work1).likes, 2)
  assert.equal(entries.find(item => item.id === entry2.id).approvedAt, approvedAt2)
  await admin('/api/admin/curate', { action: 'entryReview', id: entry2.id, decision: 'unfeature' })
  entries = (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge).entries
  assert.deepEqual(entries.map(item => item.work), [work1, work2, work3])
  assert.equal(entries.find(item => item.id === entry2.id).approvedAt, approvedAt2)

  await voter1('/api/network', { action: 'entryWithdraw', id: entry1.id }, 404)
  const withdrawn3 = await creator('/api/network', { action: 'entryWithdraw', id: entry3.id })
  assert.equal(withdrawn3.challengeEntries.find(item => item.id === entry3.id).state, 'withdrawn')
  assert.ok(!(await admin('/api/admin/curate')).pendingEntries.some(item => item.id === entry3.id))
  const resubmitted3 = await submitEntry(work3)
  assert.equal(resubmitted3.id, entry3.id)
  assert.equal(resubmitted3.state, 'pending')

  const current2 = await creator('/api/studio?item=' + encodeURIComponent(work2))
  await creator('/api/studio', { action: 'unpublish', id: work2, version: current2.version })
  entries = (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge).entries
  assert.deepEqual(entries.map(item => item.work), [work1])
  assert.ok(!(await creator('/api/network')).challengeEntries.some(item => item.work === work2))

  await admin('/api/admin/curate', { action: 'challengeState', id: challenge, state: 'review' })
  await creator('/api/network', { action: 'entrySubmit', challenge, work: work4, note: '已截止' }, 409)
  await creator('/api/network', { action: 'entryWithdraw', id: entry2.id }, 409)
  await admin('/api/admin/curate', { action: 'challengeState', id: challenge, state: 'closed' })
  await admin('/api/admin/curate', { action: 'challengeState', id: challenge, state: 'open' }, 409)
  assert.equal(
    (await guest(creatorUrl('community'))).challenges.find(item => item.id === challenge).state,
    'closed',
  )
})

test('二创关系、关注动态、审核通知去重与停用作者作品过滤', async t => {
  const { admin, guest, signup, publish, updatePublished } = await fixture(t)
  const creator = await signup('原作账号')
  const remixer = await signup('二创作者账号')
  const fan = await signup('关系关注者')

  await creator('/api/network', {
    action: 'profile',
    nickname: '原作账号',
    theme: 'iris',
    visibility: 'public',
  })
  await remixer('/api/network', {
    action: 'profile',
    nickname: '二创作者账号',
    theme: 'mint',
    visibility: 'public',
  })
  await fan('/api/network', {
    action: 'profile',
    nickname: '关系关注者',
    theme: 'lagoon',
    visibility: 'public',
  })
  const creatorHandle = (await creator('/api/network')).profile.handle
  const remixerHandle = (await remixer('/api/network')).profile.handle
  const fanHandle = (await fan('/api/network')).profile.handle

  await fan('/api/network', { action: 'follow', handle: creatorHandle, follow: true })
  await fan('/api/network', { action: 'follow', handle: creatorHandle, follow: true })
  await fan('/api/network', { action: 'follow', handle: creatorHandle, follow: false })
  await fan('/api/network', { action: 'follow', handle: creatorHandle, follow: true })
  const followNotes = (await creator('/api/inbox')).items.filter(item => item.label === '有新关注')
  assert.equal(followNotes.length, 1)
  assert.equal(followNotes[0].target, '/community?author=' + fanHandle)

  const original = await publish(creator, { title: '可被二创的原作', credit: 'Original Studio' })
  const second = await publish(creator, { title: '即将撤下的作品', credit: 'Original Studio' })
  let fanInbox = await fan('/api/inbox')
  assert.equal(
    fanInbox.items.filter(item => item.label === 'Original Studio 发布了作品' && item.text === '可被二创的原作').length,
    1,
  )
  assert.equal(
    fanInbox.items.filter(item => item.label === 'Original Studio 发布了作品' && item.text === '即将撤下的作品').length,
    1,
  )

  await updatePublished(creator, original, { title: '可被二创的原作', credit: 'Original Studio' })
  await updatePublished(creator, original, { title: '可被二创的原作', credit: 'Original Studio' })
  fanInbox = await fan('/api/inbox')
  assert.equal(
    fanInbox.items.filter(item => item.label === 'Original Studio 更新了作品' && item.text === '可被二创的原作').length,
    1,
  )

  const remix = await publish(remixer, {
    title: '原作二创版本',
    credit: 'Remix Studio',
    origin: 'remix',
    source: '/community?item=' + original,
    author: 'Original Studio',
    changes: '调整颜色与排版',
    license: 'MIT',
    code: '<strong>Remix</strong>',
  })
  const originalPage = await guest(creatorUrl(creatorHandle))
  assert.deepEqual(originalPage.relations.derived.map(item => item.id), [remix])
  assert.equal(originalPage.works, 2)
  const remixerPage = await guest(creatorUrl(remixerHandle))
  assert.deepEqual(remixerPage.relations.remixes.map(item => item.id), [remix])
  assert.deepEqual((await fan('/api/network')).feed.map(item => item.id).sort(), [original, second].sort())

  const secondCurrent = await creator('/api/studio?item=' + encodeURIComponent(second))
  await creator('/api/studio', { action: 'unpublish', id: second, version: secondCurrent.version })
  assert.deepEqual(
    (await guest(creatorUrl(creatorHandle))).workItems.map(item => item.id),
    [original],
  )
  await guest(creatorUrl('work:' + second), undefined, 404)
  assert.deepEqual((await fan('/api/network')).feed.map(item => item.id), [original])

  await admin('/api/admin/users', { id: remixer.id, disabled: true })
  await guest(creatorUrl(remixerHandle), undefined, 404)
  await guest(creatorUrl('work:' + remix), undefined, 404)
  assert.deepEqual((await guest(creatorUrl(creatorHandle))).relations.derived, [])
})

test('评论编辑、举报与作品举报接口执行幂等和限速', async t => {
  const { admin, signup, publish } = await fixture(t)
  const author = await signup('限速测试作者')
  const spammer = await signup('限速评论员')
  const reporter = await signup('限速举报员')
  const probe = await signup('无效回复探测员')
  const work = await publish(author, { title: '防刷测试作品' })

  await spammer('/api/network', { action: 'comment', work, body: ['不是文本'] }, 400)
  let firstCommentId
  const commentIds = []
  for (let index = 0; index < 12; index++) {
    const result = await spammer('/api/network', {
      action: 'comment',
      work,
      body: `限速评论${String(index).padStart(2, '0')}号`,
    })
    const created = result.comments.items.find(item => item.body === `限速评论${String(index).padStart(2, '0')}号`)
    commentIds.push(created.id)
    if (index === 0) firstCommentId = created.id
  }
  await spammer('/api/network', { action: 'comment', work, body: '第十三条不同评论' }, 429)

  for (let index = 0; index < 12; index++) {
    await probe('/api/network', {
      action: 'comment',
      work,
      parent: 'missing-parent-' + index,
      body: '回复目标不存在',
    }, 404)
  }
  const probeResult = await probe('/api/network', { action: 'comment', work, body: '无效回复不应耗尽额度' })
  const probeComment = probeResult.comments.items.find(item => item.body === '无效回复不应耗尽额度')
  assert.ok(probeComment)

  for (let index = 0; index < 12; index++) {
    await spammer('/api/network', {
      action: 'editComment',
      id: firstCommentId,
      body: `编辑内容${String(index).padStart(2, '0')}号`,
    })
  }
  await spammer('/api/network', {
    action: 'editComment',
    id: firstCommentId,
    body: '第十三次编辑内容',
  }, 429)

  let reportId
  for (let index = 0; index < 12; index++) {
    const result = await reporter('/api/network', {
      action: 'reportComment',
      id: firstCommentId,
      reason: 'spam',
      note: `重复举报${index}`,
    })
    assert.equal(result.reported, true)
    if (index === 0) reportId = result.id
    else assert.equal(result.id, reportId)
  }
  for (let index = 1; index < 12; index++) {
    const result = await reporter('/api/network', {
      action: 'reportComment',
      id: commentIds[index],
      reason: 'spam',
      note: `不同评论举报${index}`,
    })
    assert.equal(result.reported, true)
  }
  await reporter('/api/network', {
    action: 'reportComment',
    id: probeComment.id,
    reason: 'spam',
    note: '第十三个不同举报',
  }, 429)
  const board = await admin('/api/admin/curate')
  assert.equal(board.commentReports.filter(item => item.id === reportId).length, 1)
  assert.equal(board.comments.find(item => item.id === firstCommentId).reports, 1)

  assert.deepEqual(
    await reporter('/api/studio', {
      action: 'report',
      id: work,
      reason: 'broken',
      note: '首次提交',
    }),
    { ok: true, created: true },
  )
  assert.deepEqual(
    await reporter('/api/studio', {
      action: 'report',
      id: work,
      reason: 'broken',
      note: '重复提交',
    }),
    { ok: true, created: false },
  )
  assert.equal((await admin('/api/admin/curate')).workReports.filter(item => item.work === work).length, 1)
})

test('运营人员不能审核自己的合集、评论、举报与挑战投稿', async t => {
  const { admin, signup, publish } = await fixture(t)
  const staff = await signup('自助审核测试作者')
  const other = await signup('举报测试提交者')
  await staff('/api/network', {
    action: 'profile',
    nickname: '自助审核测试作者',
    theme: 'iris',
    visibility: 'public',
  })
  const work = await publish(staff, { title: '运营人员自己的作品' })
  const otherWork = await publish(other, { title: '运营人员评论的作品' })
  await admin('/api/admin/users', { id: staff.id, role: 'editor' })
  await staff('/api/login', staff.auth)

  const commented = await staff('/api/network', {
    action: 'comment',
    work: otherWork,
    body: '运营人员自己的评论',
  })
  const comment = commented.comments.items.find(item => item.body === '运营人员自己的评论')
  const commentReport = await other('/api/network', {
    action: 'reportComment',
    id: comment.id,
    reason: 'other',
    note: '举报运营人员评论',
  })
  await staff('/api/admin/curate', {
    action: 'commentModerate',
    id: comment.id,
    decision: 'hide',
    reason: '自审尝试',
  }, 403)
  await staff('/api/admin/curate', {
    action: 'commentReportReview',
    id: commentReport.id,
    decision: 'hide',
    reason: '自审尝试',
  }, 403)

  await other('/api/studio', {
    action: 'report',
    id: work,
    reason: 'other',
    note: '举报运营人员作品',
  })
  const reportedWork = (await admin('/api/admin/curate')).workReports.find(item => item.work === work)
  assert.ok(reportedWork)
  await staff('/api/admin/curate', {
    action: 'workReportReview',
    ticket: reportedWork.ticket,
    decision: 'dismiss',
    reason: '自审尝试',
  }, 403)

  const topicPage = await staff('/api/network', {
    action: 'collectionSave',
    title: '运营人员的主题合集',
    description: '必须经过其他运营审核',
    kind: 'topic',
    visibility: 'public',
    items: [work],
  })
  const topic = topicPage.collections.find(item => item.title === '运营人员的主题合集')
  assert.equal(topic.state, 'pending')
  await staff('/api/admin/curate', {
    action: 'collectionReview',
    id: topic.id,
    decision: 'approve',
  }, 403)

  const now = Date.now()
  const created = await admin('/api/admin/curate', {
    action: 'challengeSave',
    title: '自审拦截挑战',
    brief: '验证投稿不能自审',
    theme: 'test',
    starts: now - 60000,
    ends: now + 86400000,
    state: 'draft',
  })
  await admin('/api/admin/curate', { action: 'challengeState', id: created.id, state: 'open' })
  const submitted = await staff('/api/network', {
    action: 'entrySubmit',
    challenge: created.id,
    work,
    note: '运营人员投稿',
  })
  const entry = submitted.challengeEntries.find(item => item.challenge === created.id && item.work === work)
  await staff('/api/admin/curate', {
    action: 'entryReview',
    id: entry.id,
    decision: 'approve',
  }, 403)
})

test('停用与注销账号的评论正文及回复立即隐藏并从公开接口清除', async t => {
  const { admin, guest, signup, publish, opsFile } = await fixture(t)
  const author = await signup('评论隐私作者')
  const retiring = await signup('即将注销的评论员')
  const replier = await signup('回复评论员')
  await author('/api/network', {
    action: 'profile',
    nickname: '评论隐私作者',
    theme: 'lagoon',
    visibility: 'public',
  })
  const authorHandle = (await author('/api/network')).profile.handle
  const work = await publish(author, { title: '评论隐私作品' })

  const posted = await retiring('/api/network', {
    action: 'comment',
    work,
    body: '注销前留下的敏感评论正文',
  })
  const comment = posted.comments.items.find(item => item.body === '注销前留下的敏感评论正文')
  const replied = await replier('/api/network', {
    action: 'comment',
    work,
    parent: comment.id,
    body: '回复中也包含需要一并隐藏的内容',
  })
  assert.equal(replied.comments.total, 2)
  const ownerInbox = JSON.stringify(await author('/api/inbox'))
  assert.ok(!ownerInbox.includes('注销前留下的敏感评论正文'))
  assert.ok(!ownerInbox.includes('回复中也包含需要一并隐藏的内容'))
  assert.ok(ownerInbox.includes('打开作品查看评论。'))
  const commenterInbox = JSON.stringify(await retiring('/api/inbox'))
  assert.ok(!commenterInbox.includes('回复中也包含需要一并隐藏的内容'))
  assert.ok(commenterInbox.includes('打开作品查看回复。'))
  const exported = await retiring('/api/account', {action:'export',password:retiring.auth.password})
  assert.ok(exported.comments.some(item => item.id === comment.id && item.body === '注销前留下的敏感评论正文'))
  assert.ok(Array.isArray(exported.publicCollections) && Array.isArray(exported.challengeEntries))
  assert.ok(Array.isArray(exported.followers) && Array.isArray(exported.following))

  const closed = await retiring('/api/account', {
    action: 'close',
    password: retiring.auth.password,
    confirm: retiring.auth.name,
    understood: true,
  })
  assert.equal(closed.signedOut, true)

  const hidden = await guest(creatorUrl('work:' + work))
  assert.equal(hidden.comments.total, 0)
  assert.equal(hidden.comments.items.length, 0)
  const hiddenJson = JSON.stringify(hidden)
  assert.ok(!hiddenJson.includes('注销前留下的敏感评论正文'))
  assert.ok(!hiddenJson.includes('回复中也包含需要一并隐藏的内容'))
  const profileAfterClose = await guest(creatorUrl(authorHandle))
  assert.equal(profileAfterClose.workItems.find(item => item.id === work).comments, 0)
  const hubJson = JSON.stringify(await guest('/api/community'))
  assert.ok(!hubJson.includes('注销前留下的敏感评论正文'))
  assert.ok(!hubJson.includes('回复中也包含需要一并隐藏的内容'))

  const db = new DatabaseSync(opsFile)
  try {
    db.exec('PRAGMA busy_timeout=4000')
    db.prepare('UPDATE deletion_requests SET due=0 WHERE owner=?').run(retiring.id)
  } finally {
    db.close()
  }
  await guest('/api/policy')
  const afterDelete = await guest(creatorUrl('work:' + work))
  assert.equal(afterDelete.comments.total, 0)
  assert.equal(afterDelete.comments.items.length, 0)
  const verify = new DatabaseSync(opsFile)
  try {
    const remaining = verify.prepare(
      "SELECT count(*) n FROM work_comments WHERE owner=? OR body LIKE '%敏感评论正文%' OR body LIKE '%一并隐藏%'",
    ).get(retiring.id).n
    const reply = verify.prepare('SELECT count(*) n FROM work_comments WHERE id=?').get(
      replied.comments.items.find(item => item.id === comment.id).replies[0].id,
    ).n
    assert.equal(remaining, 0)
    assert.equal(reply, 0)
  } finally {
    verify.close()
  }
})

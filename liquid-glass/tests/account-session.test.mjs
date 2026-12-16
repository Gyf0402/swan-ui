import test from 'node:test'
import assert from 'node:assert/strict'
import { createAccountSessionController } from '../src/site/account-session.ts'

const userA = (saved = []) => ({
  user: { id: 'acc-a', name: '用户A' },
  state: { saved, recent: [] },
})

const userB = (saved = []) => ({
  user: { id: 'acc-b', name: '用户B' },
  state: { saved, recent: [] },
})

function createHarness(initialProfile, responder) {
  let profile = initialProfile
  const requests = []
  const modals = []

  const controller = createAccountSessionController({
    getProfile: () => profile,
    setProfile: next => {
      profile = next
    },
    openSignIn: onSignedIn => {
      modals.push(onSignedIn)
    },
    async patchState(accountId, action, slug) {
      requests.push({ accountId, action, slug })
      return responder(accountId, action, slug, requests.length)
    },
  })

  return {
    controller,
    getProfile: () => profile,
    setProfile: next => {
      profile = next
    },
    requests,
    modals,
  }
}

test('收藏首次 401/409 后立即停止写入并最多打开一个登录框；取消或切号均不重放旧账号操作', async () => {
  const h = createHarness(userA([]), async () => ({ status: 401, ok: false }))

  await h.controller.change('bookmark', 'glass-card')
  assert.equal(h.requests.length, 1, '首次失效后立即停止，不重复发写请求')
  assert.deepEqual(h.requests[0], { accountId: 'acc-a', action: 'save', slug: 'glass-card' })
  assert.equal(h.getProfile(), null)
  assert.equal(h.modals.length, 1, '打开一个登录框')

  // 切换到另一个账号 B 登录：不应重放账号 A 的收藏
  const onSignedIn = h.modals[0]
  h.setProfile(userB([]))
  onSignedIn(userB([]))
  await Promise.resolve()
  assert.equal(h.requests.length, 1, '切换到账号 B 不重放旧账号 A 的操作')
})

test('原账号重登录后仅在未达成目标时续做一次；已收藏项目不会反向取消，连续失效不会无限重试', async () => {
  // 场景 1：原账号重新登录时目标已达成（已在其他端收藏）-> 不反向取消
  const alreadySaved = createHarness(userA([]), async () => ({ status: 409, ok: false }))
  await alreadySaved.controller.change('bookmark', 'glass-card')
  assert.equal(alreadySaved.requests.length, 1)
  assert.equal(alreadySaved.modals.length, 1)

  const signedAWithItem = userA(['glass-card'])
  alreadySaved.setProfile(signedAWithItem)
  alreadySaved.modals[0](signedAWithItem)
  await Promise.resolve()
  assert.equal(alreadySaved.requests.length, 1, '已收藏项目不再发写请求，避免反向 unsave')

  // 场景 2：原账号重新登录时仍未收藏 -> 续做一次，若仍返回 401 则立即停止且不再弹窗
  const repeatedFail = createHarness(userA([]), async () => ({ status: 401, ok: false }))
  await repeatedFail.controller.change('bookmark', 'glass-card')
  assert.equal(repeatedFail.requests.length, 1)
  assert.equal(repeatedFail.modals.length, 1)

  const signedAEmpty = userA([])
  repeatedFail.setProfile(signedAEmpty)
  repeatedFail.modals[0](signedAEmpty)
  await new Promise(r => setTimeout(r, 0))
  assert.equal(repeatedFail.requests.length, 2, '仅续做一次，连续失效不无限重试')
  assert.equal(repeatedFail.requests[1].action, 'save')
  assert.equal(repeatedFail.modals.length, 1, '续做再次失效不重复弹登录框')

  // 场景 3：原账号重新登录后续做成功 -> 正常更新收藏态
  let calls = 0
  const recover = createHarness(userA([]), async (_acc, action, slug) => {
    calls++
    if (calls === 1) return { status: 401, ok: false }
    return { status: 200, ok: true, profile: userA(action === 'save' ? [slug] : []) }
  })
  await recover.controller.change('bookmark', 'glass-card')
  recover.setProfile(userA([]))
  recover.modals[0](userA([]))
  await new Promise(r => setTimeout(r, 0))
  assert.equal(recover.requests.length, 2)
  assert.deepEqual(recover.getProfile()?.state.saved, ['glass-card'])
})

test('延迟返回的旧账号 401 不会清空新账号状态，浏览历史写入失败也不弹出收藏登录框', async () => {
  let resolveOld
  const oldReq = new Promise(resolve => {
    resolveOld = resolve
  })

  const h = createHarness(userA([]), async (_acc, action) => {
    if (action === 'save') return oldReq
    return { status: 401, ok: false }
  })

  // 发起旧账号 A 的收藏请求（挂起）
  const pendingBookmark = h.controller.change('bookmark', 'glass-card')
  // 期间已切换为账号 B
  h.setProfile(userB(['other-item']))
  // 旧账号 A 的延迟 401 回来
  resolveOld({ status: 401, ok: false })
  await pendingBookmark

  assert.equal(h.getProfile()?.user.id, 'acc-b', '旧账号延迟 401 不清空新账号 B 状态')
  assert.equal(h.modals.length, 0, '旧账号延迟失效不为新账号弹窗')

  // 浏览历史 visit 写入遇到 401：清空当前失效态，但不弹出登录框
  await h.controller.change('visit', 'glass-card')
  assert.equal(h.getProfile(), null)
  assert.equal(h.modals.length, 0, '浏览历史写入失败不弹出收藏登录框')
})

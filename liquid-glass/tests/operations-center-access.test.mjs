import test from 'node:test'
import assert from 'node:assert/strict'
import { ROLE_CATALOG } from '../../prototype/src/ops-roles.mjs'
import {
  canHandleQueue,
  canOpenQueue,
  resolveTodayPlan,
} from '../src/site/ops/operations-access.ts'

const ROLES = {
  owner: { owner: true, permissions: ['*'] },
  ...Object.fromEntries(ROLE_CATALOG.map(({ id, permissions }) => [id, { owner: false, permissions }])),
}

const makeQueue = (counts = {}) => [
  { key: 'cases', title: '版权与申诉', href: '#manage/cases', hours: 24, n: counts.cases ?? 0, oldest: null, late: counts.casesLate ?? 0 },
  { key: 'reports', title: '作品举报', href: '#review/reports', hours: 24, n: counts.reports ?? 0, oldest: null, late: counts.reportsLate ?? 0 },
  { key: 'feedback', title: '用户反馈', href: '#manage/feedback/issues', hours: 24, n: counts.feedback ?? 0, oldest: null, late: counts.feedbackLate ?? 0 },
  { key: 'works', title: '投稿审核', href: '#review/pending', hours: 48, n: counts.works ?? 0, oldest: null, late: counts.worksLate ?? 0 },
  { key: 'recommend', title: '用户推荐', href: '#manage/feedback/recommend', hours: 48, n: counts.recommend ?? 0, oldest: null, late: counts.recommendLate ?? 0 },
  { key: 'badges', title: '设计师认证', href: '#manage/badges', hours: 72, n: counts.badges ?? 0, oldest: null, late: counts.badgesLate ?? 0 },
]

test('空队列下：站长可回退浏览候选池，审核员/客服/只读不触发无效主跳转', () => {
  const queue = makeQueue()
  const ownerPlan = resolveTodayPlan(queue, 0, 0, ROLES.owner)
  assert.equal(ownerPlan.top, null)
  assert.deepEqual(ownerPlan.primaryAction, { href: '#manage/curate', label: '浏览候选' })

  const reviewerPlan = resolveTodayPlan(queue, 0, 0, ROLES.reviewer)
  assert.equal(reviewerPlan.top, null)
  assert.equal(reviewerPlan.primaryAction, null)
  assert.equal(reviewerPlan.canOpenContent, true)
  assert.equal(reviewerPlan.canOpenSupport, false)

  const supportPlan = resolveTodayPlan(queue, 0, 0, ROLES.support)
  assert.equal(supportPlan.top, null)
  assert.equal(supportPlan.primaryAction, null)
  assert.equal(supportPlan.canOpenContent, false)
  assert.equal(supportPlan.canOpenSupport, true)

  const auditorPlan = resolveTodayPlan(queue, 0, 0, ROLES.auditor)
  assert.equal(auditorPlan.top, null)
  assert.equal(auditorPlan.primaryAction, null)
  assert.equal(auditorPlan.readOnly, true)
})

test('只读标识不依赖服务端返回哪些队列，财务角色没有财务队列时也不会被误标', () => {
  for (const role of ['owner', 'editor', 'reviewer', 'support', 'finance', 'auditor']) {
    assert.equal(resolveTodayPlan([], 0, 0, ROLES[role]).readOnly, role === 'auditor', role)
  }
  const queue = makeQueue({ works: 2, worksLate: 1 })
  const plan = resolveTodayPlan(queue, 2, 1, ROLES.finance)
  assert.equal(plan.readOnly, false)
  assert.equal(plan.actionableTotal, 0)
  assert.equal(plan.actionableLate, 0)
  assert.equal(plan.primaryAction, null)
  assert.equal(plan.items.some(row => row.canOpen), false)
  assert.equal(resolveTodayPlan(queue, 2, 1, ROLES.auditor).readOnly, true)
})

test('混合队列下：各角色保留全站总数，同时按优先级跳过无权队列并区分可处理项', () => {
  const queue = makeQueue({ feedback: 2, feedbackLate: 1, works: 1, badges: 1 })
  const total = 4
  const late = 1

  const ownerPlan = resolveTodayPlan(queue, total, late, ROLES.owner)
  assert.equal(ownerPlan.total, 4)
  assert.equal(ownerPlan.actionableTotal, 4)
  assert.equal(ownerPlan.primaryAction?.href, '#manage/feedback/issues')

  const reviewerPlan = resolveTodayPlan(queue, total, late, ROLES.reviewer)
  assert.equal(reviewerPlan.total, 4)
  assert.equal(reviewerPlan.actionableTotal, 2)
  assert.equal(reviewerPlan.actionableLate, 0)
  assert.equal(reviewerPlan.primaryAction?.href, '#review/pending')
  assert.equal(canOpenQueue(ROLES.reviewer, 'feedback'), false)
  assert.equal(canOpenQueue(ROLES.reviewer, 'works'), true)

  const supportPlan = resolveTodayPlan(queue, total, late, ROLES.support)
  assert.equal(supportPlan.total, 4)
  assert.equal(supportPlan.actionableTotal, 2)
  assert.equal(supportPlan.actionableLate, 1)
  assert.equal(supportPlan.primaryAction?.href, '#manage/feedback/issues')
  assert.equal(canOpenQueue(ROLES.support, 'works'), false)
  assert.equal(canOpenQueue(ROLES.support, 'feedback'), true)

  const auditorPlan = resolveTodayPlan(queue, total, late, ROLES.auditor)
  assert.equal(auditorPlan.total, 4)
  assert.equal(auditorPlan.actionableTotal, 0)
  assert.equal(auditorPlan.primaryAction, null)
  assert.equal(canOpenQueue(ROLES.auditor, 'works'), true)
  assert.equal(canHandleQueue(ROLES.auditor, 'works'), false)
})

test('仅无权限队列下：审核员/客服/只读均不触发无效跳转，站长正常进入首个非空队列', () => {
  // 仅剩普通反馈：审核员无权处理
  const onlyFeedback = makeQueue({ feedback: 1 })
  const reviewerPlan = resolveTodayPlan(onlyFeedback, 1, 0, ROLES.reviewer)
  assert.equal(reviewerPlan.total, 1)
  assert.equal(reviewerPlan.actionableTotal, 0)
  assert.equal(reviewerPlan.top, null)
  assert.equal(reviewerPlan.primaryAction, null)

  // 仅剩投稿审核：客服无权处理
  const onlyWorks = makeQueue({ works: 1 })
  const supportPlan = resolveTodayPlan(onlyWorks, 1, 0, ROLES.support)
  assert.equal(supportPlan.total, 1)
  assert.equal(supportPlan.actionableTotal, 0)
  assert.equal(supportPlan.top, null)
  assert.equal(supportPlan.primaryAction, null)

  // 只读角色在任意非空队列下均无主处理按钮
  const auditorPlan = resolveTodayPlan(onlyWorks, 1, 0, ROLES.auditor)
  assert.equal(auditorPlan.total, 1)
  assert.equal(auditorPlan.actionableTotal, 0)
  assert.equal(auditorPlan.primaryAction, null)

  // 站长在任意非空队列下均可进入处理
  const ownerPlan = resolveTodayPlan(onlyWorks, 1, 0, ROLES.owner)
  assert.equal(ownerPlan.actionableTotal, 1)
  assert.equal(ownerPlan.primaryAction?.href, '#review/pending')
})

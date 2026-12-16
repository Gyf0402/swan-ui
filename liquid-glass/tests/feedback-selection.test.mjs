import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFeedbackQuery, nextStaffSelectionAfterAction } from '../src/site/space/feedback-selection.ts'

test('默认展示的反馈 A 接手后锁定 item=A，不跳到未分配队列的下一项 B', () => {
  const { nextPicked, needsRetry } = nextStaffSelectionAfterAction('', 'fb-a', 'claim')
  assert.equal(nextPicked, 'fb-a')
  assert.equal(needsRetry, false)
  const query = buildFeedbackQuery('unassigned', 1, '', nextPicked)
  assert.equal(query, 'scope=unassigned&page=1&q=&item=fb-a')
})

test('手动选中 A 后接手或退回，保持选中 A 并触发刷新以同步最新处理人与修订号', () => {
  const claimed = nextStaffSelectionAfterAction('fb-a', 'fb-a', 'claim')
  assert.equal(claimed.nextPicked, 'fb-a')
  assert.equal(claimed.needsRetry, true)

  const released = nextStaffSelectionAfterAction('fb-a', 'fb-a', 'release')
  assert.equal(released.nextPicked, 'fb-a')
  assert.equal(released.needsRetry, true)
})

test('回复、采纳或结束后清空选中以便回到列表处理下一条', () => {
  for (const action of ['reply', 'resolve', 'accept']) {
    const next = nextStaffSelectionAfterAction('fb-a', 'fb-a', action)
    assert.equal(next.nextPicked, '')
    assert.equal(next.needsRetry, false)
  }
})

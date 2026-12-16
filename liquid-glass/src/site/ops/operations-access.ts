export type QueueKey =
  | 'feedback'
  | 'cases'
  | 'reports'
  | 'works'
  | 'recommend'
  | 'badges'
  | 'payouts'
  | 'refunds'

export type QueueRow = {
  key: QueueKey
  title: string
  n: number
  oldest: number | null
  href: string
  hours: number
  late: number
}

export type OpsAccess = {
  owner: boolean
  permissions?: readonly string[]
}

export type QueueAccessRow = QueueRow & {
  canOpen: boolean
  canHandle: boolean
}

export const QUEUE_PERMISSIONS: Record<QueueKey, { read: string; handle: string }> = {
  cases: { read: 'review.read', handle: 'trust.manage' },
  reports: { read: 'review.read', handle: 'review.decide' },
  feedback: { read: 'support.read', handle: 'support.manage' },
  works: { read: 'review.read', handle: 'review.decide' },
  recommend: { read: 'support.read', handle: 'support.manage' },
  badges: { read: 'review.read', handle: 'trust.manage' },
  refunds: { read: 'finance.read', handle: 'finance.manage' },
  payouts: { read: 'finance.read', handle: 'finance.manage' },
}

export function hasOpsPermission(access: OpsAccess, permission: string): boolean {
  if (access.owner) return true
  if (access.permissions) {
    return access.permissions.includes('*') || access.permissions.includes(permission)
  }
  return permission !== 'owner'
}

export function canOpenQueue(access: OpsAccess, key: QueueKey): boolean {
  return hasOpsPermission(access, QUEUE_PERMISSIONS[key].read)
}

export function canHandleQueue(access: OpsAccess, key: QueueKey): boolean {
  const spec = QUEUE_PERMISSIONS[key]
  return hasOpsPermission(access, spec.read) && hasOpsPermission(access, spec.handle)
}

export function resolveTodayPlan(
  queue: readonly QueueRow[],
  total: number,
  late: number,
  access: OpsAccess,
) {
  const items: QueueAccessRow[] = queue.map(row => ({
    ...row,
    canOpen: canOpenQueue(access, row.key),
    canHandle: canHandleQueue(access, row.key),
  }))
  const actionableTotal = items.reduce((sum, row) => sum + (row.canHandle ? row.n : 0), 0)
  const actionableLate = items.reduce((sum, row) => sum + (row.canHandle ? row.late : 0), 0)
  const top = items.find(row => row.canHandle && row.n > 0) ?? null
  const canOpenContent = hasOpsPermission(access, 'content.read')
  const canEditContent = hasOpsPermission(access, 'content.edit')
  const canOpenSupport = hasOpsPermission(access, 'support.read')
  const canOpenReview = hasOpsPermission(access, 'review.read')
  // /today only includes the finance queues for owners in demo mode.
  const readOnly = !canEditContent && !Object.values(QUEUE_PERMISSIONS).some(
    ({ handle }) => hasOpsPermission(access, handle),
  )

  const primaryAction = top
    ? { href: top.href, label: '去处理' }
    : total === 0 && canEditContent
      ? { href: '#manage/curate', label: '浏览候选' }
      : null

  return {
    items,
    total,
    late,
    actionableTotal,
    actionableLate,
    top,
    primaryAction,
    readOnly,
    canOpenContent,
    canOpenSupport,
    canOpenReview,
  }
}

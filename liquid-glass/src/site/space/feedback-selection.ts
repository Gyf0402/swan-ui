export type StaffFeedbackAction = 'claim' | 'release' | 'accept' | 'reply' | 'resolve'
export type FeedbackAction = StaffFeedbackAction | 'follow' | 'close'

// A default selection and a return to the list both have an empty item.
// Track navigation separately so even A → B → A supersedes an old action.
export function createFeedbackNavigation() {
  let version = 0
  return {
    invalidate() { version++ },
    beginAction() {
      const started = ++version
      return () => started === version
    },
  }
}

export function nextStaffSelectionAfterAction(
  currentPicked: string,
  rowId: string,
  action: StaffFeedbackAction,
): { nextPicked: string; needsRetry: boolean } {
  if (action === 'claim' || action === 'release') {
    return {
      nextPicked: rowId,
      needsRetry: currentPicked === rowId,
    }
  }
  return {
    nextPicked: '',
    needsRetry: currentPicked === '',
  }
}

export function buildFeedbackQuery(
  scope: string,
  page: number,
  query: string,
  item: string,
) {
  const params = new URLSearchParams({ scope, page: String(page), q: query })
  if (item) params.set('item', item)
  return params.toString()
}

export type AccountProfile = {
  user: { name: string; id: string; role?: 'owner' | 'editor' | 'user' }
  state: { saved: string[]; recent: string[] }
}

export type BookmarkIntent = 'save' | 'unsave'

export type StatePatchAction = 'visit' | BookmarkIntent

export type PendingBookmark = {
  accountId: string
  slug: string
  intent: BookmarkIntent
}

export function bookmarkIntentFor(profile: AccountProfile, slug: string): BookmarkIntent {
  return profile.state.saved.includes(slug) ? 'unsave' : 'save'
}

export function shouldReplayBookmark(
  pending: PendingBookmark,
  signed: AccountProfile,
): boolean {
  if (signed.user.id !== pending.accountId) return false
  const isSaved = signed.state.saved.includes(pending.slug)
  return pending.intent === 'save' ? !isSaved : isSaved
}

export type AccountSessionHost = {
  getProfile: () => AccountProfile | null
  setProfile: (next: AccountProfile | null) => void
  openSignIn: (onSignedIn: (signed: AccountProfile) => void) => void
  patchState: (
    accountId: string,
    action: StatePatchAction,
    slug: string,
  ) => Promise<{ status: number; ok: boolean; profile?: AccountProfile }>
}

export function createAccountSessionController(host: AccountSessionHost) {
  async function execute(
    operation: 'visit' | 'bookmark',
    slug: string,
    signed: AccountProfile | null,
    explicitIntent?: BookmarkIntent,
    allowReauth = true,
  ): Promise<void> {
    if (!signed) return
    const accountId = signed.user.id
    const action: StatePatchAction =
      operation === 'visit'
        ? 'visit'
        : explicitIntent ?? bookmarkIntentFor(signed, slug)

    const response = await host.patchState(accountId, action, slug)

    if (response.status === 401 || response.status === 409) {
      const current = host.getProfile()
      // Ignore stale 401/409 from a previous account once another account is active.
      if (current && current.user.id !== accountId) return
      if (current?.user.id === accountId) {
        host.setProfile(null)
      }
      if (operation === 'bookmark' && allowReauth) {
        const pending: PendingBookmark = {
          accountId,
          slug,
          intent: action as BookmarkIntent,
        }
        host.openSignIn(nextSigned => {
          if (!shouldReplayBookmark(pending, nextSigned)) return
          void execute('bookmark', slug, nextSigned, pending.intent, false).catch(() => {})
        })
      }
      return
    }

    if (!response.ok || !response.profile) {
      throw new Error('save')
    }

    const key = operation === 'visit' ? 'recent' : 'saved'
    const current = host.getProfile()
    if (current?.user.id === accountId) {
      host.setProfile({
        ...current,
        state: { ...current.state, [key]: response.profile.state[key] },
      })
    }
  }

  return {
    change(operation: 'visit' | 'bookmark', slug: string, signed?: AccountProfile | null) {
      return execute(operation, slug, signed ?? host.getProfile(), undefined, true)
    },
  }
}

// Opt-in GET projections. The server resolves the current session before
// dispatch. Role policy and the published work graph stay with their owners.
export function createAccessReader({ db, library, platform, check }) {
  function me(viewer) {
    const membership = viewer && platform.roles.effective(viewer.id)
    if (!membership || membership.disabled) return { user: null }
    const { id, name, staff, roles, permissions, base, owner } = membership
    const role = staff ? (owner ? 'owner' : 'editor') : base
    const { _desk, ...state } = JSON.parse(viewer.state)
    const ids = [...new Set([...state.saved, ...state.recent])]
    const names = ids.length ? library.names(ids) : {}
    const unavailable = ids.filter(id => !library.visible(id))
    return {
      user: { id, name, ...(role !== 'user' && { role }), roles, permissions, staff },
      state,
      ...(Object.keys(names).length && { names }),
      ...(unavailable.length && { unavailable }),
    }
  }

  // Older creators can have a published edition without a profiles row.
  // Resolve that handle too, but never use a private draft as a public name.
  const profile = db.prepare(`
    SELECT a.id, p.handle, p.nickname, p.bio, p.url, p.theme, p.updated,
      p.avatar IS NOT NULL AS picture,
      EXISTS (SELECT 1 FROM ops.badges WHERE owner=a.id AND status='approved') AS certified,
      EXISTS (SELECT 1 FROM ops.follows WHERE target=a.id AND follower=$viewer) AS following,
      (SELECT count(*) FROM ops.follows f
        JOIN main.accounts member ON member.id=f.follower
        LEFT JOIN ops.people people ON people.id=f.follower
        WHERE f.target=a.id AND coalesce(people.disabled,0)=0) AS followers
    FROM main.accounts a
    LEFT JOIN ops.people status ON status.id=a.id
    LEFT JOIN ops.profiles p ON p.owner=a.id
    LEFT JOIN ops.profile_growth g ON g.owner=a.id
    WHERE a.id=coalesce((SELECT owner FROM ops.profiles WHERE handle=$handle),
                        (SELECT owner FROM ops.works WHERE creator=$handle LIMIT 1))
      AND coalesce(status.disabled,0)=0
      AND (a.id=$viewer OR coalesce(g.visibility,'public')='public')`)

  function creator(handle, viewer) {
    const row = profile.get({ $handle: handle, $viewer: viewer?.id ?? null })
    check(row, '创作者未公开主页或已停用。', 404)
    const { cover, growth, workItems, albums, relations, collections, challengeEntries } =
      platform.publicCreator(handle, viewer)
    return {
      handle: row.handle ?? handle,
      nickname: row.nickname ?? workItems[0]?.credit,
      theme: row.theme ?? 'lagoon',
      bio: row.bio ?? '',
      url: row.url ?? '',
      certified: !!row.certified,
      avatar: row.picture ? `/api/avatar/${row.handle}?v=${row.updated}` : '',
      cover, growth, followers: row.followers, works: workItems.length,
      workItems, albums, relations, collections, challengeEntries,
      mine: viewer?.id === row.id, following: !!row.following,
    }
  }

  const accepts = (path, params) => path === '/api/me' ||
    (path === '/api/creator' && /^[a-f0-9]{20}$/.test(params.get('id')))
  return {
    accepts,
    read(path, params, viewer) {
      check(accepts(path, params), '未找到页面', 404)
      return path === '/api/me' ? me(viewer) : creator(params.get('id'), viewer)
    },
  }
}

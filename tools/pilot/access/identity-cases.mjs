import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'

export class IdentityCaseError extends Error {}

// Use the existing profile write so the three visibility phases have real
// versioned URLs. No image, session or account database is part of the report.
export function fixtureAvatar() {
  const require = createRequire(new URL('../../../prototype/package.json', import.meta.url))
  return require('@napi-rs/canvas').createCanvas(160, 100).toDataURL('image/png')
}

// Observe commits from the HTTP server on both files, including baseline reads
// and writes outside the candidate reader's own total_changes() interval.
export async function observeRead({ database, opsFile }, request) {
  const observers = []
  try {
    for (const file of [database, opsFile]) observers.push(new DatabaseSync(file, { readOnly: true }))
    const versions = () => observers.map(db => db.prepare('PRAGMA data_version').get().data_version)
    const before = versions()
    const result = await request()
    if (!isDeepStrictEqual(before, versions())) throw new IdentityCaseError('身份读取改变了业务状态')
    return result
  } finally {
    for (const db of observers) db.close()
  }
}

const plan = [
  ...['guest', 'author', 'owner', 'disabled'].map(actor => ['me', actor]),
  ['disabled-profile', 'guest'], ['missing-profile', 'guest'],
  ...['guest', 'author', 'other', 'owner', 'disabled'].map(actor => ['public', actor]),
  ...['guest', 'other', 'owner', 'author'].map(actor => ['hidden', actor]),
  ['republished', 'guest'],
]

function me(actor, id) {
  if (actor === 'guest' || actor === 'disabled') return { user: null }
  const owner = actor === 'owner'
  return {
    user: owner
      ? { id, name: '站长', role: 'owner', roles: ['owner'], permissions: ['*'], staff: true }
      : { id, name: '作者登录名', roles: [], permissions: [], staff: false },
    state: { saved: [], recent: [], resources: ['glass', 'studio'], preferences: {} },
  }
}

function creator(handle, avatar, mine, visibility) {
  return {
    handle, nickname: '蓝屿', theme: 'iris', bio: '', url: '', certified: false, avatar, cover: '',
    growth: { cover: '', layout: 'editorial', pinned: [], skills: [], links: [], visibility },
    followers: 0, works: 0, workItems: [], albums: [], relations: { remixes: [], derived: [] },
    collections: [], challengeEntries: [], mine, following: false,
  }
}

// Validate the entire wire value before replacing fixture IDs. Never include
// untrusted keys, response bodies or diff values in an exception.
export function identityCases(actors) {
  const cases = []
  const times = []
  function record(client, path, status, body) {
    const [phase, actor] = plan[cases.length] ?? []
    const scenario = phase + '-' + actor
    const check = ok => {
      if (!ok) throw new IdentityCaseError('身份契约不匹配：' + scenario)
    }
    check(actor && client === actors[actor])
    const self = actor === 'author'
    const hidden = phase === 'hidden'
    const missing = phase === 'missing-profile'
    const disabled = phase === 'disabled-profile'
    const unavailable = missing || disabled || (hidden && !self)
    check(status === (unavailable ? 404 : 200))
    const route = phase === 'me' ? '/api/me' : '/api/creator'
    const target = missing ? 'missing' : disabled ? 'disabled' : 'author'
    const handle = missing ? '00000000000000000000' : disabled ? actors.disabledHandle : actors.handle
    const sample = { version: 1, scenario, identity: actor, method: 'GET', route, status }
    if (phase === 'me') {
      check(path === route && isDeepStrictEqual(body, me(actor, client.id)))
      sample.body = body.user ? { ...body, user: { ...body.user, id: 'account-' + actor } } : body
    } else {
      check(path === route + '?id=' + handle)
      sample.query = { id: 'profile-' + target }
      if (unavailable) {
        check(isDeepStrictEqual(body, { error: '创作者未公开主页或已停用。' }))
        sample.body = body
      } else {
        const time = /[?]v=(\d{13})$/.exec(body?.avatar)?.[1]
        const rank = hidden ? 1 : phase === 'republished' ? 2 : 0
        check(time && (rank === 0 || time > times[rank - 1]))
        check(times[rank] === undefined || time === times[rank])
        const visibility = hidden ? 'hidden' : 'public'
        const avatar = '/api/avatar/' + handle + '?v=' + time
        check(isDeepStrictEqual(body, creator(handle, avatar, self, visibility)))
        times[rank] = time
        sample.body = { ...body, handle: sample.query.id, avatar: '/api/avatar/profile-author?v=t' + rank }
      }
    }
    cases.push(sample)
  }
  function finish() {
    if (cases.length !== plan.length) throw new IdentityCaseError('身份用例不完整')
    return cases
  }
  return { record, finish }
}

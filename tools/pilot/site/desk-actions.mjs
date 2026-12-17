import { isDeepStrictEqual as same } from 'node:util'

// Only the freshly registered account may have its history cleared.
export async function deskActions({ author, other, guest, check }) {
  const path = '/api/desk'
  const edit = (action, args = {}, status = 200) => author(path, { action, ...args }, status)
  const visit = async id => {
    const { state } = await author('/api/state', { visit: id })
    check(state && !Object.hasOwn(state, '_desk'), 'DESK_PRIVATE_STATE')
  }
  const empty = desk => desk.user?.id === author.id && desk.paused === false &&
    same(desk.saved, []) && same(desk.recent, []) && same(desk.records, []) &&
    same(desk.folders, []) && same(desk.savedAt, {}) && same(desk.recentAt, {})

  await guest(path, undefined, 401)
  await guest(path, { action: 'save', id: 'button' }, 401)
  check(same(await guest(path + '?optional=1'), { user: null }), 'DESK_GUEST')
  check(author.id && author.id !== other.id && empty(await author(path)), 'DESK_INITIAL')
  const peer = await other(path)
  check(peer.user?.id === other.id && Array.isArray(peer.folders), 'DESK_PEER')

  const saved = await edit('save', { id: 'card' })
  check(same(saved.saved, ['card']) && saved.savedAt?.card > 0, 'DESK_SAVE')
  const created = await edit('newFolder', { name: '试用收藏', id: 'card' })
  const folder = created.folders?.[0]?.id
  const contents = (name, items) => [{ id: folder, name, items }]
  check(typeof folder === 'string' && folder.length > 0 &&
    same(created.folders, contents('试用收藏', ['card'])), 'DESK_NEW_FOLDER')
  await edit('newFolder', { name: ' 试用收藏 ' }, 409)
  const file = (include, status) => edit('file', { id: 'button', folder, include }, status)
  await file(true, 409)
  await edit('save', { id: 'button' })
  const both = ['button', 'card']
  const filed = await file(true)
  check(same(filed.saved, both) && same(filed.folders, contents('试用收藏', both)), 'DESK_FILE')
  const removed = await file(false)
  check(same(removed.saved, both) && same(removed.folders, contents('试用收藏', ['card'])), 'DESK_UNFILE')
  await file(true)
  const renamed = await edit('rename', { folder, name: '控件' })
  check(same(renamed.folders, contents('控件', both)), 'DESK_RENAME')

  const theirs = await other(path)
  check(same(theirs.folders, peer.folders) && !theirs.folders.some(row => row.id === folder), 'DESK_ISOLATION')
  await other(path, { action: 'rename', folder, name: '跨账号编辑' }, 404)
  check(same((await author(path)).folders, renamed.folders) &&
    same((await other(path)).folders, peer.folders), 'DESK_DENIED_RENAME')

  await visit('card')
  const paused = await edit('pause', { paused: true })
  check(paused.paused === true && paused.recentAt?.card > 0 && same(paused.recent, ['card']), 'DESK_PAUSE')
  await visit('button')
  const frozen = await author(path)
  check(frozen.paused === true && same(frozen.recent, ['card']) &&
    same(frozen.recentAt, paused.recentAt), 'DESK_PAUSED_VISIT')
  await edit('pause', { paused: false })
  await visit('button')
  const resumed = await author(path)
  check(resumed.paused === false && same(resumed.recent, both) && resumed.recentAt?.button > 0, 'DESK_RESUME')
  const forgotten = await edit('forget', { id: 'card' })
  check(same(forgotten.recent, ['button']) && same(forgotten.recentAt, { button: resumed.recentAt.button }) &&
    same(forgotten.saved, both), 'DESK_FORGET')
  const cleared = await edit('clear')
  check(same(cleared.recent, []) && same(cleared.recentAt, {}) && same(cleared.saved, both) &&
    same(cleared.folders, renamed.folders), 'DESK_CLEAR')

  const unsaved = await edit('unsave', { id: 'button' })
  check(same(unsaved.saved, ['card']) && same(unsaved.savedAt, saved.savedAt) &&
    same(unsaved.folders, contents('控件', ['card'])), 'DESK_UNSAVE')
  const deleted = await edit('deleteFolder', { folder })
  check(same(deleted.folders, []) && same(deleted.saved, ['card']), 'DESK_DELETE_FOLDER')
  await edit('unsave', { id: 'card' })
  check(empty(await author(path)), 'DESK_RESTORED')
}

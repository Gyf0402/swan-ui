// Only called with the temporary accounts and HTTP clients from --check-site.
import { randomUUID } from 'node:crypto'

const path = '/api/boards'
const boardId = /^[a-f0-9]{20}$/
const sharePath = /^\/dashboard\?board=([a-f0-9]{48})$/
const ordered = (rows, ...ids) => Array.isArray(rows) && rows.length === ids.length &&
  rows.every((row, index) => row.id === ids[index])

function metadataOnly(value) {
  return !value || typeof value !== 'object' || Object.entries(value).every(([key, entry]) =>
    !['code', 'files', 'html', 'sourceCode', 'raw', 'email', 'owner'].includes(key) && metadataOnly(entry))
}

export async function boardActions({ author, other, guest, check }) {
  check(author.id && other.id && author.id !== other.id && !guest.id, 'BOARD_ACTORS')
  const before = new Set((await author(path)).boards.map(row => row.id))
  const glass = await author(path + '?catalog=1&source=glass&limit=2')
  const creators = await author(path + '?catalog=1&source=creator&limit=48')
  const locked = creators.items.find(item => item.status === 'locked' && !item.exportable)?.id
  check(glass.items.length === 2 && glass.items.every(item => item.status === 'ready' && item.exportable) &&
    locked && metadataOnly([glass, creators]), 'BOARD_CATALOG')
  const [first, second] = glass.items.map(item => item.id)
  const lockedNote = '未购买条目的私有备注'
  const title = '联调 ' + randomUUID()
  const copyTitle = title + ' 副本'
  const created = new Set()

  function remember(board, name) {
    check(boardId.test(board.id) && !before.has(board.id) && !created.has(board.id) &&
      board.owner?.id === author.id && board.owner.mine && board.title === name, 'BOARD_OWNER')
    created.add(board.id)
    check(board.revision === 1 && board.visibility === 'private' && board.sharePath === '', 'BOARD_PRIVATE')
    return board
  }

  async function change(board, action, data = {}) {
    const target = ['save', 'share', 'unshare'].includes(action) ? { id: board.id } : { board: board.id }
    const next = await author(path, { action, ...target, ...data, revision: board.revision })
    check(next.id === board.id && next.owner?.id === author.id && next.revision === board.revision + 1, 'BOARD_REVISION')
    return next
  }

  function publicPath(board) {
    const token = sharePath.exec(board.sharePath)?.[1]
    check(board.visibility === 'public' && token, 'BOARD_SHARE')
    return '/api/board?share=' + token
  }

  function exported(result) {
    const manifest = result.manifest
    check(result.format === 'swan-ui.project-board/v1' && manifest?.board?.title === title &&
      manifest.policy?.metadataOnly === true && manifest.policy.sourceCodeIncluded === false &&
      manifest.policy.untrustedData === true && ordered(manifest.resources, first, second) &&
      manifest.resources[0].note === '首屏按钮' && metadataOnly(result), 'BOARD_EXPORT')
    const contents = JSON.stringify(result)
    check(!contents.includes(locked) && !contents.includes(lockedNote), 'BOARD_REDACTION')
  }

  let live
  try {
    let board = remember(await author(path, { action: 'create', title }), title)
    const { id, revision } = board
    const detail = path + '?board=' + id
    const edit = { action: 'save', id, revision, title: '不应覆盖' }
    await guest(detail, undefined, 401)
    await guest(path, edit, 401)
    await other(detail, undefined, 404)
    await other(path, edit, 404)

    board = await change(board, 'sectionAdd', { title: '页面' })
    board = await change(board, 'sectionAdd', { title: '细节' })
    const [main, extra] = board.sections.map(section => section.id)
    board = await change(board, 'sectionSave', { section: main, title: '首页' })
    board = await change(board, 'sectionOrder', { order: [extra, main] })
    check(ordered(board.sections, extra, main) && board.sections[1].title === '首页', 'BOARD_SECTIONS')
    for (const resource of [first, second]) board = await change(board, 'itemAdd', { resource })
    board = await change(board, 'itemAdd', { resource: locked, note: lockedNote })
    board = await change(board, 'itemSave', { item: first, sectionId: main, note: '首屏按钮' })
    board = await change(board, 'itemMove', { item: second, direction: 'up' })
    check(ordered(board.items, second, first, locked), 'BOARD_MOVE')
    board = await change(board, 'arrange', { items: [first, { id: second, sectionId: extra }, locked] })
    board = await change(board, 'save', { theme: 'mint', cover: locked })
    check(ordered(board.items, first, second, locked) && board.items[0].sectionId === main &&
      board.items[1].sectionId === extra && board.items[2].note === lockedNote &&
      board.counts.locked === 1 && board.cover.itemId === locked &&
      board.theme === 'mint' && metadataOnly(board.items), 'BOARD_ARRANGE')
    await author(path, edit, 409)
    const current = await author(detail)
    check(current.title === title && current.revision === board.revision, 'BOARD_CONFLICT')

    const own = await author(path, { action: 'export', id })
    exported(own)
    check(own.boardId === id && own.manifest.skipped?.locked === 1, 'BOARD_SKIPPED')
    board = await change(board, 'share')
    const shared = publicPath(board)
    const view = await guest(shared)
    const download = await guest(shared + '&export=1')
    exported(download)
    check(ordered(view.items, first, second) && view.cover.itemId === first && view.title === title &&
      metadataOnly(view) && !Object.hasOwn(download.manifest, 'skipped'), 'BOARD_PUBLIC')
    const publicData = JSON.stringify([view, download])
    check([id, author.id, locked, lockedNote].every(value => !publicData.includes(value)), 'BOARD_REDACTION')
    await other(detail, undefined, 404)
    await other(path, { action: 'export', id }, 404)
    await other(path, { action: 'delete', id, revision: board.revision }, 404)

    let copy = remember(await author(path, { action: 'duplicate', id, title: copyTitle }), copyTitle)
    const section = copy.sections[1].id
    check(section !== main && copy.items[0].sectionId === section &&
      ordered(copy.items, first, second, locked), 'BOARD_DUPLICATE')
    copy = await change(copy, 'sectionRemove', { section })
    check(copy.sections.length === 1 && copy.items[0].sectionId === '', 'BOARD_SECTION_REMOVE')
    copy = await change(copy, 'itemRemove', { item: locked })
    check(ordered(copy.items, first, second) && copy.coverRef === '', 'BOARD_ITEM_REMOVE')
    copy = await change(copy, 'itemsRemove', { items: [first, second] })
    check(copy.items.length === 0 && ordered((await other(shared)).items, first, second), 'BOARD_ITEMS_REMOVE')

    board = await change(board, 'unshare')
    check(board.visibility === 'private' && board.sharePath === '', 'BOARD_UNSHARE')
    await guest(shared, undefined, 404)
    await guest(shared + '&export=1', undefined, 404)
    await other(shared, undefined, 404)
    board = await change(board, 'share')
    live = publicPath(board)
    check(live !== shared && (await guest(live)).title === title, 'BOARD_ROTATE')
    await guest(shared, undefined, 404)
  } finally {
    // The write may have succeeded even if the response was lost. Restrict
    // recovery to this run's unique titles and exclude every pre-existing ID.
    const mine = (await author(path)).boards.filter(row => boardId.test(row.id) && !before.has(row.id) &&
      (created.has(row.id) || row.title === title || row.title === copyTitle))
    const removed = await Promise.allSettled(mine.map(async ({ id, revision }) => {
      const result = await author(path, { action: 'delete', id, revision })
      return result.ok === true && result.id === id
    }))
    check(removed.every(result => result.status === 'fulfilled' && result.value), 'BOARD_DELETE')
  }
  const remaining = (await author(path)).boards
  check(remaining.length === before.size && remaining.every(row => before.has(row.id)), 'BOARD_CLEANUP')
  for (const id of created) await author(path + '?board=' + id, undefined, 404)
  await guest(live, undefined, 404)
}

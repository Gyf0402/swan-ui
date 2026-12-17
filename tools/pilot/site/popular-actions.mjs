import { isDeepStrictEqual as same } from 'node:util'

// The last showcase starts without saves in this fixture. Use existing
// actors only. A save changes the rank without a publication revision bump.
export async function popularActions({ author, other, owner, guest, check }) {
  const voters = [author, other, owner], id = 'site-arc'
  const rank = () => guest('/api/popular')
  const revision = async () => (await guest('/api/gallery')).revision
  const initial = await rank()
  const before = await revision()
  check(new Set(voters.map(actor => actor.id)).size === 3 && Number.isInteger(before) &&
    Array.isArray(initial) && !initial.includes(id), 'RANK_BASE')
  for (const actor of voters) {
    const desk = await actor('/api/desk')
    check(!desk.saved.includes(id), 'RANK_INITIAL')
  }
  const vote = async (actor, save) => {
    const desk = await actor('/api/desk', { action:save ? 'save' : 'unsave', id })
    check(desk.saved.includes(id) === save, 'RANK_DESK')
  }
  await vote(author, true)
  await vote(other, true)
  await vote(other, true)
  check(same(await rank(), initial), 'RANK_TWO')
  await vote(owner, true)
  const listed = await rank()
  check(listed.filter(key => key === id).length === 1 && same(listed.filter(key => key !== id), initial), 'RANK_THREE')
  check(await revision() === before, 'RANK_REVISION')
  await vote(author, false)
  check(same(await rank(), initial), 'RANK_WITHDRAW')
  await vote(other, false)
  await vote(owner, false)
  check(same(await rank(), initial) && await revision() === before, 'RANK_CLEAN')
}

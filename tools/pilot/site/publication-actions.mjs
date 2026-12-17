import { socialActions } from './social-actions.mjs'
import { commerceActions } from './commerce-actions.mjs'
import { editorialActions } from './editorial-actions.mjs'
import { rightsActions } from './rights-actions.mjs'

// One fresh author, an existing reader, a moderator and an anonymous reader.
// No requests are replayed against a second writer.
export async function publicationActions(actors) {
  const { author, other, owner, guest, check } = actors
  const network='/api/network', studio='/api/studio', review='/api/admin/review'
  const profile = { action:'profile', nickname:'联调新作者', theme:'iris' }
  const { profile:{ handle } } = await author(network, profile)
  check(/^[a-f0-9]{20}$/.test(handle), 'PROFILE')
  const address = '/api/creator?id=' + handle
  const follow = { action:'follow', handle, follow:true }
  check((await other(address)).following===false, 'UNFOLLOWED')
  await other(network,follow)
  await other(network,follow)
  const watcher=await other(address)
  check(!watcher.mine && watcher.following && watcher.followers===1, 'FOLLOW')
  check((await guest(address)).following===false, 'GUEST_FOLLOW')
  await author(network,{ ...profile, visibility:'hidden' })
  for (const actor of [guest,other,owner]) await actor(address,undefined,404)
  check((await author(address)).mine===true, 'HIDDEN_AUTHOR')
  await author(network,{ ...profile, visibility:'public' })
  check((await other(address)).following===true, 'FOLLOW_RESTORED')

  const work = { title:'联调状态切换按钮', category:'buttons', credit:profile.nickname,
    kind:'component', format:'html', origin:'original', description:'独立演练',
    tags:'按钮',code:'<button>Fixture</button>', license:'MIT', rights:true, ai:true }
  const { id,version } = await author(studio,{action:'save',work})
  check(/^sw-[a-f0-9]{20}$/.test(id) && Number.isSafeInteger(version), 'DRAFT')
  const item = '/api/community?item=' + id
  async function visible(ok) {
    const result=await guest(item,undefined,ok?200:404)
    const gallery=await guest('/api/gallery?group=creator&sort=latest')
    const published=gallery.items.find(entry=>entry.id===id)
    const page=await guest(address)
    check(!!published===ok && page.workItems.some(entry=>entry.id===id)===ok, 'PUBLIC_LIST')
    if (ok) {
      check(result.title===work.title && result.code===work.code && published.work.title===work.title, 'PUBLIC_ITEM')
      check(!Object.hasOwn(published.work,'code') && !JSON.stringify([gallery,page]).includes(author.id), 'PUBLIC_KEYS')
    }
  }
  await other(studio+'?item='+id,undefined,404)
  await other(studio,{action:'history',id},404)
  await visible(false)
  const submitted=await author(studio,{action:'submit',id,version,work})
  const withdrawn=await author(studio,{action:'withdraw',id,version:submitted.version})
  await owner(review,{action:'approve',id,version:submitted.version},409)
  const returned=await author(studio,{action:'submit',id,version:withdrawn.version,work})
  await owner(review,{action:'reject',id,version:returned.version,reason:'演练中退回一次'})
  await visible(false)
  const again=await author(studio,{action:'submit',id,version:returned.version+1,work})
  const accept={action:'approve',id,version:again.version}
  await author(review,accept,403)
  await owner(review,accept)
  await owner(review,accept,409)
  await visible(true)
  const published={ ...actors, resource:id, handle }
  await socialActions(published)
  await commerceActions(published)
  const report={action:'report',id,reason:'broken',note:'仅供临时演练'}
  check((await other(studio,report)).created===true, 'REPORT_FIRST')
  check((await other(studio,report)).created===false, 'REPORT_REPEAT')
  await editorialActions(published)
  const reason='联调举报处置'
  const tickets=async()=> (await owner(review+'?status=reports')).items.filter(row=>row.id===id)
  for (const action of ['workReportReview','resolve','hide']) {
    if (action!=='workReportReview') check((await other(studio,report)).created,'REPORT_NEW')
    const matches=await tickets()
    check(matches.length===1 && !!matches[0].ticket,'REPORT_FOUND')
    const {ticket}=matches[0]
    const viaCurate=action==='workReportReview'
    const endpoint=viaCurate ? '/api/admin/curate' : review
    const input={action,ticket,reason,...(viaCurate && {decision:'dismiss'})}
    await owner(endpoint,input)
    await owner(endpoint,input,409)
    check((await tickets()).length===0,'REPORT_CLOSED')
    await visible(action!=='hide')
  }
  await owner('/api/admin/resources',{ids:[id],published:true})
  await visible(true)
  await rightsActions(published)
  const current=await author(studio+'?item='+id)
  check(current.version>again.version+1,'MODERATION_VERSION')
  await author(studio,{action:'save',id,version:again.version+1,work},409)
  const edit={action:'save',id,version:current.version,
    work:{...work,title:'未提交的新稿',code:'<button>Draft</button>',ai:false}}
  const saved=await author(studio,edit)
  await author(studio,edit,409)
  const log=await author(studio,{action:'history',id})
  check(log.items.length>0 && !Object.hasOwn(log.items[0],'code'), 'HISTORY')
  check((await author(studio+'?item='+id)).code===edit.work.code, 'SAVED')
  await visible(true)
  const removed=await author(studio,{action:'unpublish',id,version:saved.version})
  await visible(false)
  await author(studio,{action:'delete',id,version:removed.version})
  await author(studio+'?item='+id,undefined,404)
  await other(network,{...follow,follow:false})
  check((await guest(address)).followers===0, 'UNFOLLOW')
}

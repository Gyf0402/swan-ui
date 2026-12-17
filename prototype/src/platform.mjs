import { foundation,termsVersion } from './community-store.mjs'
import { memberLife } from './member-life.mjs'
import { network } from './creator-network.mjs'
import { creatorInsights } from './creator-insights.mjs'
import { openMarket } from './demo-commerce.mjs'
import { rights } from './rights.mjs'
import { curator } from './curation.mjs'
import { support } from './support.mjs'
import { operationsCenter } from './operations-center.mjs'
import { editions } from './editorial.mjs'
import { recommendations } from './recommendations.mjs'
import { memberAdmin } from './member-admin.mjs'
import { projectBoards, publicationBoardResources } from './project-boards.mjs'
import { opsRoles, requiredPermission } from './ops-roles.mjs'
import { opsQuality } from './ops-quality.mjs'

export const memberPaths=['account','network','inbox','rights','market','insights','feedback','boards'].map(k=>'/api/'+k)
export const staffPaths=['badges','cases','curate','business','delivery','feedback','today','readiness','health','features','member','recommend','roles','quality'].map(k=>'/api/admin/'+k)

export function openPlatform(options,hooks) {
  const ctx=foundation(options)
  const roles=opsRoles(ctx,{onAuthChanged:(id,record)=>hooks.authChanged?.(id,record)})
  ctx.roles=roles
  ctx.role=(actor,ownerOnly=false)=>roles.require(actor,ownerOnly?'owner':'dashboard.read')
  const quality=opsQuality(ctx,{roles})
  const life=memberLife(ctx),social=network(ctx),market=openMarket(ctx),editor=curator(ctx,options.demo ? hooks?.fixtureDirectory : undefined)
  const cases=rights(ctx,social)
  const feedback=support(ctx,editor),center=operationsCenter(ctx,life)
  const editorial=editions(ctx,editor)
  const members=memberAdmin(ctx,life,market)
  const related=recommendations(ctx,editor)
  const insights=creatorInsights(ctx)
  const boards=projectBoards(ctx,{
    ...publicationBoardResources(options.publishing,market.publicWork,ctx.ownerOf),
    publicAuthor:owner=>social.publicIdentity(owner,null).nickname,
  })
  Object.assign(hooks,{
    memberDirectory:members.directory,authChanged:life.invalidate,
    isStaff:account=>roles.isStaff(account),
    authorizeAdmin(account){return roles.require(account,'dashboard.read')},
    identity:ctx.identity,certified:ctx.certified,photo:social.photo,priced:market.setPrice,onReview:social.reviewed,
    onVisibility:social.workChange,
    submitted(actor,work,id){
      life.allowed(actor.id)
      editor.submission(work,id)
    },
    approving:market.sale,
    reported(reporter){ctx.notify(reporter,'case','举报已有处理结果','感谢你帮助维护社区。','#rights')},
    onEdition:editor.reconcile,
  })
  function access(owner) {
    return {handle:ctx.identity(owner)||null,avatar:social.photo(owner,true),unread:ctx.news(owner),verified:!!life.info(owner).verified,
      certified:ctx.certified(owner),membership:market.memberUntil(owner),demo:ctx.demo}
  }
  function user(path,actor,body,member,peer,params){
    if(path==='/api/feedback')return feedback(actor,body,params)
    if(path==='/api/account')return life.handle(actor,body,member,peer)
    if(path==='/api/network')return social.update(actor,body,member)
    if(path==='/api/rights')return cases.submit(actor,body)
    if(path==='/api/inbox')return social.messages(actor.id,body)
    if(path==='/api/insights')return params?.has('item')?insights(actor.id,params.get('item'),params.get('days')):social.metrics(actor.id)
    if(path==='/api/market')return market.handle(actor,body)
    if(path==='/api/boards')return boards.handle(actor,body,params)
    ctx.check(false,'未知请求。',404)
  }
  function staff(path,actor,body,params,member,request) {
    const method=request?.method||(body?'PATCH':'GET')
    roles.require(actor,requiredPermission(method,path,body))
    if(path==='/api/admin/health')return options.health?.()
    if(path==='/api/admin/roles')return roles.handle(actor,body,params,request)
    if(path==='/api/admin/quality')return quality.handle(actor,body,params,request)
    if(path==='/api/admin/business'&&body){
      if(body.action==='settings')roles.assertFinanceSettings(actor)
      else if(options.demo)roles.assertFinanceDecision(actor,body)
    }
    if(path==='/api/admin/recommend')return related.manage(actor,body,params)
    if(path==='/api/admin/member')return members.manage(actor,body,params,member)
    if(path==='/api/admin/feedback')return feedback(actor,body,params,true)
    if(path==='/api/admin/today')return center.today(actor,body)
    if(path==='/api/admin/readiness')return center.readiness(actor,body)
    if(path==='/api/admin/features')return editorial.manage(actor,body)
    if(path==='/api/admin/badges')return social.badges(actor,body)
    if(path==='/api/admin/cases')return cases.review(actor,body)
    if(path==='/api/admin/curate')return editor.handle(actor,body,params,member)
    if(path==='/api/admin/delivery')return life.configure(actor,body,member)
    if(path==='/api/admin/business')return market.admin(actor,body)
    ctx.check(false,'未知请求。',404)
  }
  function validateConsent(data){
    ctx.check(data.consent===termsVersion,'注册前请阅读并确认最新版隐私与版权说明。')
  }
  return {life,user,staff,access,unread:ctx.news,validateConsent,publicCreator:social.publicPage,profileImage:social.profileImage,
    publicWork:market.publicWork,related:related.list,discover:editorial.discover,recordWork:insights.record,
    publicBoard:boards.publicView,publicBoardExport:boards.exportPublic,eraseBoards:boards.eraseOwner,
    roles,quality,authorizeStaff:(actor,method,path,body)=>roles.require(actor,requiredPermission(method,path,body)),
    close(){life.stop();editor.stop()}}
}

import { createHash } from 'node:crypto'
import { day } from './community-store.mjs'

const hour=3600000
const signature=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const definitions=[
  ['transport','公网访问与证书','从外网验证 HTTPS、证书续期、反向代理、域名跳转及手机端访问。',30],
  ['filing','运营资质与隐私公示','核对实际运营主体、适用的备案信息、联系渠道、协议和申诉入口。',90],
  ['rights','资源与 AI 授权','核对公开作品、图片、代码和 AI 索引的授权范围，抽查署名和下架流程。',30],
  ['recovery','备份恢复演练','用最近的一组同批次备份在隔离环境恢复账号库、运营库和邮件密钥，验证一次登录与作品预览。',30],
  ['alerts','故障通知与回退','验证外部存活探测、磁盘告警、负责人通知和上一个版本的回退步骤。',30],
  ['journey','真实用户走查','分别用两台设备验收邮箱收信、找回密码、投稿、交叉审核、反馈和注销。',14],
]
const count=(query,...args)=>({query,args})
export function operationsCenter(ctx,life){
  const {get,rows,run,role,ops,check,tx,demo,secure,deployment,config,audit,publishing}=ctx
  function today(actor,body){
    role(actor)
    check(!body,'此处只支持读取。',405)
    const owner=ops.role(actor.id)==='owner'
    const now=Date.now(),start=Math.floor((now+8*hour)/day)*day-8*hour
    const queue=[]
    function add(key,title,href,hours,from){
      const row=get('SELECT COUNT(*) n,MIN(since) oldest,COUNT(CASE WHEN since<=? THEN 1 END) late FROM ('+from+')',now-hours*hour)
      queue.push({key,title,href,hours,...row})
    }
    add('cases','版权与申诉','#manage/cases',24,'SELECT sent since FROM ops.cases WHERE closed IS NULL')
    add('reports','作品举报','#review/reports',24,'SELECT sent since FROM ops.reports WHERE closed IS NULL')
    add('feedback','用户反馈','#manage/feedback/issues',24,"SELECT waiting since FROM ops.feedback WHERE waiting IS NOT NULL AND kind<>'recommend'")
    add('works','投稿审核','#review/pending',48,"SELECT updated since FROM ops.works WHERE status='pending'")
    add('recommend','用户推荐','#manage/feedback/recommend',48,"SELECT waiting since FROM ops.feedback WHERE waiting IS NOT NULL AND kind='recommend'")
    add('badges','设计师认证','#manage/badges',72,"SELECT updated since FROM ops.badges WHERE status='pending'")
    if(owner&&demo){
      // Historical demo orders have no application timestamp. Never treat
      // the payment date as the beginning of a refund request.
      add('refunds','模拟退款','#manage/business',48,"SELECT NULL since FROM ops.orders WHERE state='refunding'")
      add('payouts','模拟结算','#manage/business',72,"SELECT sent since FROM ops.settlements WHERE state='pending'")
    }
    queue.sort((a,b)=>Number(!!b.late)-Number(!!a.late)||Number(!!b.n)-Number(!!a.n)||
      (a.oldest||now)+a.hours*hour-((b.oldest||now)+b.hours*hour))
    const summary={
      accounts:count('ops.people WHERE created>=?',start),
      published:count('ops.editions WHERE published>=?',start),
      messages:count('ops.feedback_notes WHERE staff=1 AND sent>=?',start),
      incoming:count('ops.feedback WHERE created>=?',start),
      pool:count("ops.candidates WHERE state='new'"),
      available:count("ops.channels WHERE active=1"),
      outages:count("ops.channels WHERE active=1 AND lastError<>''"),
      stale:count("ops.channels WHERE active=1 AND auto=1 AND (checked IS NULL OR checked<?)",now-2*day),
      mine:count('ops.feedback WHERE assigned=? AND waiting IS NOT NULL',actor.id)
    }
    const metrics=Object.fromEntries(Object.entries(summary).map(([name,item])=>[name,get('SELECT COUNT(*) n FROM '+item.query,...item.args).n]))
    return {now,start,metrics,queue,total:queue.reduce((n,v)=>n+v.n,0),late:queue.reduce((n,v)=>n+v.late,0),
      picks:get('SELECT count(*) n FROM ops.spotlight').n,autoSources:!!ctx.autoSources,demo}
  }

  function readiness(actor,body){
    role(actor,true)
    const now=Date.now()
    const policy=life.policy(),settings=ops.config(),mail=config('mailStatus'),env=deployment
    const granular=typeof ctx.roles?.staffWith==='function'
    const editors=granular
      ?ctx.roles.staffWith('review.decide').filter(person=>!person.roleLabels.includes('站长')).length
      :(()=>{const users=rows("SELECT p.role,count(*) n FROM ops.people p JOIN main.accounts a ON a.id=p.id WHERE p.role IN ('editor','owner') AND p.disabled=0 GROUP BY p.role")})().find(x=>x.role==='editor')?.n||0
    const smtpOk=!!(!demo&&policy.email&&mail.accepted&&mail.accepted>(mail.failed||0)&&now-mail.accepted<30*day)
    const archives=env.web.length>0||env.ai.length>0
    const sourceIssues=get("SELECT COUNT(*) n FROM ops.channels WHERE active=1 AND (lastError<>'' OR (auto=1 AND (checked IS NULL OR checked<? OR ?=0)))",now-2*day,Number(!!ctx.autoSources)).n
    const catalog=publishing.catalog()
    const publicCount=catalog.filter(r=>!r.snapshot&&!r.site&&publishing.visible(r.id)).length
    const entries=[]
    function add(id,title,good,info,href,optional=false){
      entries.push({id,title,info,href,status:good?'pass':optional?'review':'blocked'})
    }
    add('origin','公开访问地址',secure&&!demo,secure?env.origin+' 已配置，仍需从外网实测。':demo?'当前为独立演示环境，数据和登录入口与正式站隔离。':'当前为本机访问。部署时配置 SWAN_PUBLIC_ORIGIN。','')
    add('contact','公开运营主体与联系邮箱',!!policy.operator&&!!policy.contact,
      policy.operator&&policy.contact?'已填写，请核对对外展示的主体和申诉渠道。':'请补充网站运营主体和可收取申诉的邮箱。','#manage/delivery')
    add('mail','验证邮件投递',smtpOk,demo?'演示验证码只在本机展示。':!policy.email?'未启用 SMTP，用户无法通过邮件找回密码。':
      smtpOk?'近 30 天有邮件被服务器接收，仍需确认实际收件。':mail.failed>=Number(mail.accepted||0)&&mail.failed?'最近一次邮件发送失败，请检查配置。':'当前配置缺少近期成功记录，请发送验证邮件。','#manage/delivery')
    add('people','交叉审核人员',editors>0,editors?'在岗运营 '+editors+' 人，可交叉处理本人的申请。':'当前只有站长能处理审核，请安排独立复核人员。','#users',true)
    const seats=settings.inviteOnly?ops.invitationSeats():0
    add('register','注册方式与邀请名额',settings.registration&&(!settings.inviteOnly||seats>0),
      settings.inviteOnly?'仅限邀请注册，目前剩余 '+seats+' 个名额。':settings.registration?'已开放新用户注册。':'已暂停注册。小范围测试可使用仅限邀请注册。','#settings',true)
    add('verify','投稿邮箱门槛',policy.requireVerified&&policy.email,policy.requireVerified?'已要求验证邮箱后投稿。':'建议在确认邮件能收到后开启投稿验证。','#manage/delivery',true)
    add('catalog','公开内容储备',publicCount>0,'可见的内置与社区资源共 '+publicCount+' 项，已排除私人快照。','#resources')
    add('sources','来源更新状态',!sourceIssues,sourceIssues?sourceIssues+' 个来源读取失败或自动更新超过两天未完成。':'已启用来源未发现同步故障，手动更新由编辑安排。','#manage/channels',true)
    add('private','第三方快照公开范围',!archives,archives?
      '已启用的公开来源有 '+[...new Set([...env.web,...env.ai])].join('、')+'，请逐项复核对外授权。':'当前没有向公网开放私人快照或对应的 AI 数据。','',true)
    add('payments','真实交易关闭',true,demo?'仅隔离环境内的模拟订单有效。':'当前没有真实扣款、退款或转账通道。','#manage/business')
    const bindings={
      filing:[policy.operator,policy.contact,policy.version],rights:[env.web,env.ai,policy.version],
      journey:[settings.inviteOnly?'invite':settings.registration,policy.requireVerified,mail.generation],recovery:[mail.generation]
    }
    const sign=item=>signature([item,demo,env.origin,bindings[item]||[]])
    if(body)tx(()=>{
      const {id,confirmed,previous}=body
      const spec=definitions.find(([item])=>item===id)
      check(spec&&typeof confirmed==='boolean','请选择有效的人工验收项。')
      const prior=get('SELECT confirmed FROM ops.validations WHERE item=?',id)
      check((prior?.confirmed||0)===previous&&sign(id)===body.signature,'配置或验收状态已更新，请刷新后重试。',409)
      if(confirmed)run('INSERT OR REPLACE INTO ops.validations VALUES(?,?,?,?)',id,actor.id,now,sign(id))
      else run('DELETE FROM ops.validations WHERE item=?',id)
      audit(actor,confirmed?'确认上线验收':'撤回上线验收',spec[1],demo?'仅演示环境':'人工核对')
    })
    const manual=definitions.map(([id,title,info,days])=>{
      const row=get('SELECT confirmed,signature FROM ops.validations WHERE item=?',id)
      const current=sign(id)
      const status=!row?'todo':row.signature!==current?'changed':row.confirmed+days*day<=now?'expired':'pass'
      return {id,title,info,days,status,signature:current,confirmed:row?.confirmed||0}
    })
    return {now,demo,entries,manual}
  }
  return {today,readiness}
}

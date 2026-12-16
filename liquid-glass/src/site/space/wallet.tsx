import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { dashboardPath, localizedPath, type Locale } from '../i18n'
import { useAccount } from '../account'
import { api, useData, type Work } from './model'
import { copyFor } from './lex'
import { words } from './words'
import { Dialog } from './preview'
import { Icon } from './controls'
import { Action, DialogActions, PortalInput, State, fields, money, shortDate, useTask, type Area } from './portal'
import { Income } from './income'
import { incomeWords, yuan, type Statement } from './income-model'
import './wallet.css'

type StateKey='paid'|'pending'|'cancelled'|'refunding'|'refunded'
type Order={id:string;sku:string;title:string;kind:string;price:number;listPrice:number;discount:number;campaignDiscount:number;couponDiscount:number;couponCode:string;refunded:number;refundCut:number;requested:number;requestedCut:number;netPrice:number;netCut:number;platformFee:number;created:number;paid?:number;ends?:number;startsAt?:number;endsAt?:number;currentUntil?:number;change?:string;state:StateKey;refused:string;note:string}
type Plan={days:number;enabled:boolean;title:string}
export type Market={
  statement:Statement
  settings:{monthly:number;yearly:number;share:number;min:number;max:number;plans:{monthly:Plan;yearly:Plan};campaign:{enabled:boolean;kind:'percent'|'fixed';value:number;scope:string;min:number;starts:number|null;ends:number|null;label:string};paymentMode:'demo';realPayments:false}
  memberUntil:number;certified:boolean;orders:Order[]
  membership:{active:boolean;currentUntil:number;currentPlan:string;futureStart:number;latestEnd:number}
  spending:{spent:number;refunded:number;pendingRefund:number;netSpent:number;discount:number}
  sales:(Order&{cut:number;paid:number})[]
  payouts:{id:string;amount:number;state:string;sent:number;note:string}[]
  balance:{gross:number;listGross:number;refunded:number;sold:number;earned:number;refundCut:number;reversed:number;settled:number;pending:number;hold:number;frozen:number;available:number;platformFee:number;withdrawable:number}
}
type Offer={id:string;sku:string;title:string;kind:string;price:number;listPrice:number;campaignDiscount:number;couponDiscount:number;discount:number;couponCode:string;startAt?:number;startsAt?:number;endsAt:number;currentUntil:number;change:string}
type Pending=Offer&{startsAt:number;endsAt:number;currentUntil:number;change:string}
type Checkout={locale:Locale;account:string;refresh:()=>void;initial?:Pending}

const commercial={
  zh:{days:'天',list:'原价',campaign:'活动优惠',couponOff:'优惠码优惠',total:'实付金额',demoPay:'演示支付 · 不会扣款',coupon:'优惠码',couponHint:'应用后由服务器重新核算，优惠只写入演示账目。',apply:'应用优惠码',current:'当前有效期',period:'本次时段',projected:'续期后到期',renewal:'续期',upgrade:'升级为',downgrade:'改为',newPlan:'开通',start:'生效',end:'到期',frozen:'冻结中',pendingSettle:'待结算',finance:'资金明细',netSales:'净成交额',platform:'平台分成',reversed:'退款冲回',netSpent:'净消费',spent:'累计实付',refundedTotal:'累计退款',pendingRefund:'待退',customPayout:'按金额申请',amount:'申请金额（元）',note:'备注（选填）',refundAmount:'退款金额（元）',refundable:'最多可退',demoRefund:'退款与结算仅更新演示账目，不会产生真实资金往来。'},
  en:{days:'d',list:'Regular price',campaign:'Campaign',couponOff:'Coupon',total:'Demo total',demoPay:'Demo payment · no charge',coupon:'Promo code',couponHint:'The server recalculates the total and records only demo balances.',apply:'Apply code',current:'Current access',period:'Added period',projected:'Access after renewal',renewal:'Renew',upgrade:'Upgrade to',downgrade:'Switch to',newPlan:'Start',start:'Starts',end:'Ends',frozen:'Frozen',pendingSettle:'Pending payouts',finance:'Balance breakdown',netSales:'Net sales',platform:'Platform share',reversed:'Refunded creator share',netSpent:'Net spent',spent:'Lifetime charged',refundedTotal:'Refunded',pendingRefund:'Pending refunds',customPayout:'Request custom amount',amount:'Amount (CNY)',note:'Note (optional)',refundAmount:'Refund amount (CNY)',refundable:'Refundable',demoRefund:'Refunds and payouts only update demo balances. No real funds move.'},
  ko:{days:'일',list:'정가',campaign:'캠페인 할인',couponOff:'쿠폰 할인',total:'체험 결제액',demoPay:'모의 결제 · 실제 청구 없음',coupon:'할인 코드',couponHint:'서버가 금액을 다시 계산하며 모의 장부에만 기록됩니다.',apply:'코드 적용',current:'현재 이용 기간',period:'추가 기간',projected:'갱신 후 만료',renewal:'갱신',upgrade:'업그레이드',downgrade:'변경',newPlan:'시작',start:'시작',end:'만료',frozen:'보류 중',pendingSettle:'정산 대기',finance:'자금 내역',netSales:'순매출',platform:'플랫폼 몫',reversed:'환불 차감',netSpent:'순사용액',spent:'누적 결제',refundedTotal:'누적 환불',pendingRefund:'환불 대기',customPayout:'금액 직접 신청',amount:'신청 금액(CNY)',note:'메모(선택)',refundAmount:'환불 금액(CNY)',refundable:'최대 환불',demoRefund:'환불과 정산은 모의 잔액만 변경하며 실제 자금은 이동하지 않습니다.'},
  ja:{days:'日',list:'通常価格',campaign:'キャンペーン',couponOff:'クーポン',total:'デモ支払額',demoPay:'デモ決済・実際の請求なし',coupon:'プロモコード',couponHint:'サーバーが金額を再計算し、デモ帳簿だけに記録します。',apply:'コードを適用',current:'現在の有効期間',period:'追加期間',projected:'更新後の期限',renewal:'更新',upgrade:'アップグレード',downgrade:'変更',newPlan:'開始',start:'開始',end:'終了',frozen:'保留中',pendingSettle:'精算待ち',finance:'資金内訳',netSales:'純売上',platform:'プラットフォーム配分',reversed:'返金による戻し',netSpent:'純支出',spent:'累計支払',refundedTotal:'累計返金',pendingRefund:'返金待ち',customPayout:'金額を指定して申請',amount:'申請額（元）',note:'メモ（任意）',refundAmount:'返金額（元）',refundable:'返金可能額',demoRefund:'返金と精算はデモ残高のみを更新し、実際の資金は移動しません。'},
  tr:{days:'gün',list:'Normal fiyat',campaign:'Kampanya',couponOff:'Kupon',total:'Demo tutarı',demoPay:'Demo ödeme · ücret alınmaz',coupon:'Promosyon kodu',couponHint:'Sunucu tutarı yeniden hesaplar ve yalnızca demo bakiyesine yazar.',apply:'Kodu uygula',current:'Mevcut erişim',period:'Eklenen dönem',projected:'Yenileme sonrası bitiş',renewal:'Yenile',upgrade:'Yükselt',downgrade:'Geçiş yap',newPlan:'Başlat',start:'Başlangıç',end:'Bitiş',frozen:'Dondurulmuş',pendingSettle:'Bekleyen ödemeler',finance:'Bakiye dökümü',netSales:'Net satış',platform:'Platform payı',reversed:'İade edilen üretici payı',netSpent:'Net harcama',spent:'Toplam ödenen',refundedTotal:'Toplam iade',pendingRefund:'İade bekleyen',customPayout:'Özel tutar talep et',amount:'Talep tutarı (CNY)',note:'Not (isteğe bağlı)',refundAmount:'İade tutarı (CNY)',refundable:'İade edilebilir',demoRefund:'İadeler ve ödemeler yalnızca demo bakiyesini değiştirir, gerçek para hareket etmez.'}
} as const
const commercialFor=(locale:Locale)=>commercial[locale]

const refundNotice={
  zh:{plan:'审核期间会暂停本次会员权益。退款未通过或仅退部分金额时，权益恢复。',component:'部分退款保留购买权限。累计退满后，收回本次购买的访问权限。'},
  en:{plan:'This pass pauses during review. Access resumes if the refund is declined or only part of the price is refunded.',component:'A partial refund keeps your access. A full refund removes the access granted by this purchase.'},
  ko:{plan:'심사 중에는 이 회원권이 정지됩니다. 환불이 거절되거나 일부만 환불되면 다시 이용할 수 있습니다.',component:'부분 환불 시 구매 권한이 유지됩니다. 전액 환불 시 이 구매로 얻은 권한은 해제됩니다.'},
  ja:{plan:'審査中はこのプランの利用が一時停止します。申請の却下または一部返金で利用を再開できます。',component:'一部返金では利用権を維持します。全額返金すると、この購入による利用権は終了します。'},
  tr:{plan:'İnceleme sırasında bu üyelik duraklatılır. İade reddedilirse veya kısmi iade yapılırsa erişim yeniden açılır.',component:'Kısmi iadede erişim devam eder. Tam iadede bu satın alımla tanınan erişim sona erer.'},
}

function planLabel(locale:Locale,plan:'monthly'|'yearly',days:number){
  return copyFor(locale)[plan].replace(/^\d+/,String(days))
}

function planAction(locale:Locale,change:string){
  const x=commercialFor(locale)
  return change==='upgrade'?x.upgrade:change==='downgrade'?x.downgrade:change==='renewal'?x.renewal:x.newPlan
}

// Only translate the default plan title. Preserve custom titles and historical orders.
function itemName(item:Pick<Order,'kind'|'title'|'sku'|'startsAt'|'endsAt'>,locale:Locale){
  const labelDays=item.kind==='plan' && /^Swan Pro · (\d+) 天$/.exec(item.title)?.[1]
  if(!labelDays)return item.title
  const duration=item.startsAt&&item.endsAt?(item.endsAt-item.startsAt)/86400000:0
  const days=duration>0&&Number.isInteger(duration)?duration:Number(labelDays)
  return 'Swan Pro · '+planLabel(locale,item.sku==='yearly'?'yearly':'monthly',days)
}

function useCheckout({locale,account,refresh}:Checkout){
  const couponId=useId()
  const [current,select]=useState<Pending>()
  const [couponInput,setCouponInput]=useState('')
  const t=copyFor(locale),w=words(locale),x=commercialFor(locale)
  const {run,message,busy,clear}=useTask(locale)
  useEffect(()=>{setCouponInput(current?.couponCode||'')},[current?.id,current?.couponCode])
  const create=(sku:string,plan=false,couponCode='',actor=account)=>void run(async()=>{
    const quote=await api<{offer:Offer}>('/api/market',{action:plan?'planQuote':'quote',sku,...(couponCode?{couponCode}:{})},actor).catch(error=>{refresh();throw error})
    const offer=quote.offer
    const order=await api<Pending>('/api/market',{action:plan?'planOrder':'order',sku,expected:offer.price,...(couponCode?{couponCode}:{})},actor).catch(error=>{refresh();throw error})
    select({...order,title:offer.title,kind:offer.kind,listPrice:offer.listPrice,campaignDiscount:offer.campaignDiscount,couponDiscount:offer.couponDiscount,discount:offer.discount,couponCode:offer.couponCode,
      startsAt:offer.startsAt??offer.startAt??order.startsAt,endsAt:offer.endsAt??order.endsAt??0,currentUntil:offer.currentUntil??0,change:offer.change||''})
  })
  const applyCoupon=()=>void run(async()=>{
    if(!current)return
    const code=couponInput.trim()
    const preview=await api<{offer:Offer}>('/api/market',{action:current.kind==='plan'?'planQuote':'quote',sku:current.sku,couponCode:code},account).catch(error=>{refresh();throw error})
    const order=await api<Pending>('/api/market',{action:'reprice',id:current.id,couponCode:code,expected:preview.offer.price},account).catch(error=>{refresh();throw error})
    select({...order,title:preview.offer.title,kind:preview.offer.kind,currentUntil:preview.offer.currentUntil??current.currentUntil,change:preview.offer.change||current.change})
    refresh()
  })
  const finish=(action:'cancel'|'pay')=>void run(async()=>{
    await api('/api/market',{action,id:current!.id,confirmDemo:action==='pay'},account).catch(error=>{refresh();throw error})
    select(undefined);refresh()
  })
  const canApply=!!current && !busy && couponInput.trim()!==(current.couponCode||'')
  const dialog=current?<Dialog title={t.buy} onClose={()=>{if(!busy){select(undefined);clear();refresh()}}}>
    <div className="sp-form sp-checkout wallet-form">
      <div className="wallet-item">
        <b>{current.kind==='plan'&&planAction(locale,current.change)+' '}{itemName(current,locale)}</b>
      </div>
      {current.kind==='plan'&&current.startsAt>0&&current.endsAt>0&&<dl className="wallet-breakdown">
        {current.currentUntil>0&&<div><dt>{x.current}</dt><dd>{new Date(current.currentUntil).toLocaleDateString(locale)}</dd></div>}
        <div><dt>{x.period}</dt><dd>{new Date(current.startsAt).toLocaleDateString(locale)} → {new Date(current.endsAt).toLocaleDateString(locale)}</dd></div>
        <div><dt>{x.projected}</dt><dd>{new Date(current.endsAt).toLocaleDateString(locale)}</dd></div>
      </dl>}
      <div className="wallet-code">
        <label htmlFor={couponId}>{x.coupon}</label>
        <div>
          <PortalInput id={couponId} value={couponInput} maxLength={24} autoComplete="off" placeholder="SWAN10"
            disabled={busy} onChange={event=>setCouponInput(event.target.value.toUpperCase())}
            onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&canApply){event.preventDefault();applyCoupon()}}}/>
          <Action plain disabled={!canApply} click={applyCoupon}>{x.apply}</Action>
        </div>
        <p>{x.couponHint}</p>
      </div>
      <dl className="wallet-breakdown" aria-live="polite" aria-atomic="true">
        {current.listPrice>current.price&&<>
          <div><dt>{x.list}</dt><dd>{money(current.listPrice)}</dd></div>
          {current.campaignDiscount>0&&<div><dt>{x.campaign}</dt><dd>− {money(current.campaignDiscount)}</dd></div>}
          {current.couponDiscount>0&&<div><dt>{x.couponOff}{current.couponCode?' · '+current.couponCode:''}</dt><dd>− {money(current.couponDiscount)}</dd></div>}
        </>}
        <div className="wallet-total"><dt>{x.total}</dt><dd>{money(current.price)}</dd></div>
      </dl>
      <p className="wallet-note" role="note"><Icon name="wallet" size={16}/>{x.demoPay}</p>
      {message}
      <footer>
        <DialogActions label={t.buy} disabled={busy} secondary={w.cancel} onSecondary={()=>finish('cancel')}
          primary={t.pay} onPrimary={()=>finish('pay')}/>
      </footer>
    </div>
  </Dialog>:message
  const resume=(order:Order)=>select({...order,startsAt:order.startsAt||order.paid||order.created,endsAt:order.endsAt||order.ends||0,currentUntil:order.currentUntil||0,change:order.change||''})
  return {create,select:resume,busy,dialog}
}

export function usePurchase(locale:Locale,work:Work|undefined,reload:()=>void){
  const {profile,enter}=useAccount()
  const t=copyFor(locale)
  const {create,busy,dialog}=useCheckout({account:profile?.user.id||'',locale,refresh:reload})
  const intent=useRef<{owner:string;id:string;price:number}|null>(null)
  // When a guest signs in the public detail is replaced by the member version.
  // Only resume once we know the member still needs this exact offer.
  useEffect(()=>{
    const request=intent.current
    if(!request||!work||!profile)return
    intent.current=null
    if(work.id===request.id&&request.owner===profile.user.id&&request.price===work.price&&!work.unlocked){
      create(work.id)
    }
  },[profile,work,create])
  if(!work?.price||work.unlocked)return null
  const price=work.price
  return <div className="sp-purchase">
    <Action disabled={busy} click={()=>profile?create(work.id):enter(actor=>{
      intent.current={owner:actor.user.id,id:work.id,price}
    })}>{t.buy} · {money(price)}</Action>
    <small data-swan-hint={t.previewOnly}>{t.demo}{work.included&&<> · <a className="sp-link" href={dashboardPath(locale,'wallet')}>{t.included}<Icon name="out" size={13}/></a></>}</small>
    {dialog}
  </div>
}

export function Wallet({locale,desk,income,refresh}:Area&{income:boolean}){
  const {data,...status}=useData<Market>('/api/market')
  const [refund,choose]=useState<Order>()
  const [payout,openPayout]=useState<'full'|'custom'>()
  const [requested,request]=useState(0)
  const payoutToken=useRef('')
  const {busy,run,message,clear}=useTask(locale)
  const t=copyFor(locale),w=words(locale),x=commercialFor(locale)
  const reload=()=>{status.retry();void refresh()}
  const checkout=useCheckout({account:desk.user.id,locale,refresh:reload})
  if(!data)return <State locale={locale} {...status}/>
  const {balance:b,settings,orders,memberUntil}=data
  const membership=data.membership||{active:false,currentUntil:memberUntil,currentPlan:'',futureStart:0,latestEnd:memberUntil}
  const active=memberUntil>Date.now()
  const details=(id:string,stamp:number)=>shortDate(stamp,locale)+' · #'+id.slice(-8)
  const isLiveCampaign=settings.campaign?.enabled&&(settings.campaign.starts==null||settings.campaign.starts<=Date.now())&&
    (settings.campaign.ends==null||settings.campaign.ends>=Date.now())&&settings.campaign.value>0
  const change=(plan:'monthly'|'yearly')=>{
    if(!membership.active)return 'new'
    if(membership.currentPlan===plan)return 'renewal'
    if(membership.currentPlan==='monthly'&&plan==='yearly')return 'upgrade'
    if(membership.currentPlan==='yearly'&&plan==='monthly')return 'downgrade'
    return 'renewal'
  }
  const act=(body:unknown)=>void run(async()=>{
    await api('/api/market',body,desk.user.id)
    choose(undefined);openPayout(undefined);reload()
  },w.done)
  const label=incomeWords(locale)
  const minimum=Math.min(settings.min||1,b.withdrawable)
  const beginPayout=(mode:'full'|'custom')=>{
    clear()
    request(b.withdrawable)
    payoutToken.current='ui-'+Date.now()+'-'+Math.random().toString(36).slice(2,10)
    openPayout(mode)
  }
  const empty=<p className="sp-zero">{t.noOrder}</p>
  const refundable=refund?Math.max(0,refund.price-refund.refunded):0
  const plans=(['monthly','yearly'] as const).filter(plan=>settings.plans?.[plan]?.enabled!==false)
  const preferred=plans.find(plan=>change(plan)==='renewal')??plans[0]
  const campaign=settings.campaign
  const discounted=plans.filter(plan=>isLiveCampaign&&['all','plan',plan].includes(campaign.scope)&&settings[plan]>=campaign.min)
  const sharedOffer=discounted.length>0&&discounted.length===plans.length
  const offerText=isLiveCampaign&&(campaign.label||x.campaign)+' · −'+(campaign.kind==='percent'?campaign.value+'%':money(campaign.value))
  const closeRefund=()=>{if(!busy){clear();choose(undefined)}}
  const closePayout=()=>{if(!busy){clear();openPayout(undefined)}}
  const purchaseInfo=(order:Order)=><div className="wallet-info">
    <b>{itemName(order,locale)}</b>
    <p>{details(order.id,order.created)}</p>
    <div className="wallet-adjustments">
      {order.listPrice>order.price&&<span>{x.list} {money(order.listPrice)}</span>}
      {order.campaignDiscount>0&&<span>{x.campaign} −{money(order.campaignDiscount)}</span>}
      {order.couponDiscount>0&&<span>{x.couponOff} −{money(order.couponDiscount)}</span>}
      {order.couponCode&&<code>{order.couponCode}</code>}
      {order.refunded>0&&<span>{x.refundedTotal} {money(order.refunded)}</span>}
      {order.state==='refunding'&&<span>{x.pendingRefund} {money(order.requested)}</span>}
    </div>
    {order.refused&&<p>{order.refused}</p>}
  </div>
  return <div className={'sp-stack swan-wallet'+(income?' earn':'')}>
    {income?<Income data={data} locale={locale} finance={x.finance} message={!payout&&message} actions={
      data.certified?<GlassButtonGroup aria-label={label.payout} disabled={busy||b.withdrawable<=0} className="sp-group bg-white">
        <GlassButtonGroupItem onClick={()=>beginPayout('full')}><Icon name="out" size={15}/>{label.full}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem onClick={()=>beginPayout('custom')}>{x.customPayout}</GlassButtonGroupItem>
      </GlassButtonGroup>:
      <GlassButton asChild material="tinted" className="bg-white"><a href="#profile">{t.badgeApply}<Icon name="out" size={14}/></a></GlassButton>
    }/>:<section className="sn-panel wallet-membership">
      <div className="wallet-pro">
        <div>
          <div className="wallet-brand">
            <h3><img src="/swan.svg" width="27" height="27" alt=""/>Swan Pro</h3>
            {active&&<span className="sp-valid"><Icon name="check" size={15}/>{t.until} {new Date(memberUntil).toLocaleDateString(locale)}</span>}
          </div>
          <p>{t.memberHelp}</p>
          <p className="wallet-note"><Icon name="wallet" size={15}/>{t.demo}{sharedOffer&&<span>{offerText}</span>}</p>
        </div>
        {plans.length>0&&<GlassButtonGroup aria-label="Swan Pro" orientation="vertical" disabled={checkout.busy}
          className="sp-plans bg-surface text-foreground">{plans.map((plan,index)=>{
          const kind=change(plan),days=settings.plans?.[plan]?.days||(plan==='monthly'?30:365)
          return <Fragment key={plan}>
            {index>0&&<GlassButtonGroupSeparator/>}
            <GlassButtonGroupItem data-primary={plan===preferred} onClick={()=>checkout.create(plan,true)}>
              <span>{planLabel(locale,plan,days)}
                {!sharedOffer&&discounted.includes(plan)&&<small>{offerText}</small>}
              </span>
              <strong>{money(settings[plan])}</strong>
              <span className="wallet-plan-action">{planAction(locale,kind)}<Icon name="out" size={13}/></span>
            </GlassButtonGroupItem>
          </Fragment>
        })}</GlassButtonGroup>}
      </div>
      <dl className="sp-numbers sn-rail">
        <div><dt>{x.spent}</dt><dd>{money(data.spending?.spent||0)}</dd></div>
        <div><dt>{x.refundedTotal}</dt><dd>{money(data.spending?.refunded||0)}</dd>{(data.spending?.pendingRefund||0)>0&&<dd className="wallet-pending">{x.pendingRefund} {money(data.spending.pendingRefund)}</dd>}</div>
        <div><dt>{x.netSpent}</dt><dd>{money(data.spending?.netSpent||0)}</dd></div>
      </dl>
    </section>}
    {checkout.dialog}
    {!income&&!refund&&!payout&&message}
    {income?<section className="wallet-offer">
      <div><h3>{t.offer}</h3><p>{t.editor} {money(settings.min)} – {money(settings.max)}</p></div>
      <GlassButton asChild size="sm"><a href={data.certified?'#new':'#profile'}>{data.certified?w.newWork:t.badgeApply}<Icon name="out" size={14}/></a></GlassButton>
    </section>:null}
    {!income&&<section className="sp-box wallet-history wallet-orders"><h3>{t.purchases}</h3>
      {orders.length?orders.map(o=><div className="sp-row wallet-entry" key={o.id}>
        {purchaseInfo(o)}
        <strong>{money(o.price)}</strong>
        <span className="wallet-state" data-state={o.state}>{t[o.state]}</span>
        <div className="sn-actions">
          {o.state==='pending'&&<>
            <GlassButtonGroupItem disabled={busy} onClick={()=>act({action:'cancel',id:o.id})}>{w.cancel}</GlassButtonGroupItem>
            <GlassButtonGroupItem disabled={checkout.busy} onClick={()=>checkout.select(o)}>{t.pay}</GlassButtonGroupItem>
          </>}
          {(o.state==='paid'||o.state==='refunding')&&o.kind==='component'&&<a className="sp-link" href={localizedPath('/community?item='+o.sku,locale)}>{t.go}<Icon name="out" size={13}/></a>}
          {o.state==='paid'&&!o.refused&&o.price>o.refunded&&<GlassButtonGroupItem onClick={()=>{clear();choose(o)}}>{t.refund}</GlassButtonGroupItem>}
        </div>
      </div>):empty}
    </section>}
    {refund&&<Dialog title={t.refund} onClose={closeRefund}><form className="sp-form wallet-form" onSubmit={event=>{const v=fields(event);act({...v,action:'refund',id:refund.id,amount:Math.round(Number(v.amount)*100)})}}>
      <div className="wallet-item"><b>{itemName(refund,locale)}</b><span>{x.refundable} {money(refundable)}</span></div>
      <label>{x.refundAmount}
        <PortalInput name="amount" type="number" required min="0.01" max={(refundable/100).toFixed(2)} step="0.01" defaultValue={(refundable/100).toFixed(2)}/>
      </label>
      <label>{t.note}<textarea className="sn-field" name="note" required maxLength={320}/></label>
      <p>{refundNotice[locale][refund.kind==='plan'?'plan':'component']} {x.demoRefund}</p>
      {message}
      <footer><DialogActions label={t.refund} disabled={busy} secondary={w.cancel} onSecondary={closeRefund} primary={t.send}/></footer>
    </form></Dialog>}
    {payout&&<Dialog title={payout==='full'?label.full:x.customPayout} onClose={closePayout}><form className="sp-form wallet-form earn-form" onSubmit={event=>{
      const v=fields(event)
      act({action:'withdraw',amount:Math.round(Number(v.amount)*100),note:v.note||'',requestId:payoutToken.current})
    }}>
      <div className="wallet-item"><b>{label.available}</b><strong>{yuan(b.withdrawable)}</strong></div>
      <label>{x.amount}
        <PortalInput name="amount" type="number" required min={(minimum/100).toFixed(2)} max={(b.withdrawable/100).toFixed(2)}
          readOnly={payout==='full'} step="0.01" defaultValue={(b.withdrawable/100).toFixed(2)}
          onChange={e=>request(Math.round(e.currentTarget.valueAsNumber*100))}/>
      </label>
      <div className="earn-estimate">
        <span>{label.min} {yuan(minimum)}</span>
        <span>{label.after} <b>{requested>=minimum&&requested<=b.withdrawable?yuan(b.withdrawable-requested):'—'}</b></span>
      </div>
      <label>{x.note}<PortalInput name="note" maxLength={160}/></label>
      <p>{x.demoRefund}</p>
      {message}
      <footer><DialogActions label={label.payout} disabled={busy} secondary={w.cancel} onSecondary={closePayout} primary={t.settle}
        primaryDisabled={b.withdrawable<=0||!(requested>=minimum&&requested<=b.withdrawable)}/></footer>
    </form></Dialog>}
  </div>
}

import { createCanvas } from '@napi-rs/canvas'
import { foundation, key, day } from '../src/community-store.mjs'
import { openMarket } from '../src/demo-commerce.mjs'
import { openStudio } from '../src/studio.mjs'

// These two self-contained components and their corresponding cover drawings
// belong only to the disposable demo catalog.
const focusSource=`<style>
.orbit{position:relative;width:244px;aspect-ratio:1;border-radius:50%;display:grid;place-content:center;color:#f2f9ff;text-align:center;background:#10172b;box-shadow:inset 0 0 24px #5883ff47,0 32px 58px #02081e80;font:500 44px system-ui;letter-spacing:-2px}
.orbit::before,.orbit::after{content:"";position:absolute;inset:7px;border-radius:50%}
.orbit::before{mask:radial-gradient(closest-side,transparent 83%,black 84%);background:repeating-conic-gradient(#7ddfff 0 1deg,#294fba 1.1deg 2deg,transparent 2.1deg 4deg);animation:orbit-turn 40s linear infinite}
.orbit::after{inset:32px;border:1px solid #518cf14a}
.orbit small{font:600 11px system-ui;letter-spacing:4px;color:#9dbfff;margin-top:8px}
@keyframes orbit-turn{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){.orbit::before{animation:none}}
</style>
<div class="orbit" role="timer">24:00<small>FOCUS</small></div>`
const switchSource=`<style>
.lilac{position:relative;display:inline-block}
.lilac input{position:absolute;inset:0;opacity:0}
.lilac span{display:flex;align-items:center;width:134px;height:72px;border-radius:999px;background:#d1cce0;box-shadow:inset 0 1px 4px #22174a3b,0 4px 14px #5948b02d;cursor:pointer;transition:background .4s}
.lilac span:before{content:"";display:block;margin-left:6px;width:60px;height:60px;border-radius:50%;background:radial-gradient(circle at 38% 28%,white,#fcfaff 58%,#e0d8ff);box-shadow:0 3px 8px #4c248d56;transition:transform .56s cubic-bezier(.3,1.46,.37,1)}
.lilac input:checked+span{background:linear-gradient(105deg,#ab81ff,#6d46fb)}
.lilac input:checked+span:before{transform:translateX(62px)}
.lilac input:focus-visible+span{outline:3px solid #5131b9;outline-offset:5px}
@media(prefers-reduced-motion:reduce){.lilac span,.lilac span:before{transition:none}}
</style>
<label class="lilac"><input type="checkbox" role="switch" aria-label="柔光模式" checked><span></span></label>`

function cover(dial){
  const canvas=createCanvas(960,600),g=canvas.getContext('2d')
  const gradient=(t,a,b)=>{t.addColorStop(0,a);t.addColorStop(1,b);return t}
  const bg=gradient(g.createLinearGradient(100,30,740,525),dial?'#070c21':'#f7f6ff',dial?'#102854':'#d5cafb')
  g.fillStyle=bg;g.fillRect(0,0,960,600)
  g.save();g.translate(480,300)
  const disk=(x,y,r,color)=>{g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=color;g.fill()}
  const pill=(x,y,w,h,color)=>{g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,h/2);g.fill()}
  if(dial){
    for(let i=0;i<80;i++){
      g.strokeStyle='rgba(139,181,255,'+(.017+(.065*Math.sin(i*.13)**2))+')'
      g.beginPath();g.ellipse(0,0,236+i*7.2,200+i*3.9,-.6+i*.001,0,2*Math.PI);g.stroke()
    }
    g.shadowBlur=52;g.shadowColor='#497fff7d'
    disk(0,0,202,gradient(g.createLinearGradient(0,-205,0,205),'#252f53','#080f21'))
    g.shadowBlur=0
    g.lineWidth=2
    for(let i=0;i<90;i++){
      const a=Math.PI*2*i/90
      g.rotate(a);g.fillStyle=i>64?'#415481':i>42?'#81eaff':'#4e91ff';g.fillRect(-2,-189,4,26);g.rotate(-a)
    }
    disk(0,0,145,'#384b72');disk(0,0,144,'#10172b')
    g.fillStyle='white';g.textAlign='center';g.font='bold 72px Arial';g.fillText('24:00',0,12)
    g.font='bold 17px Arial';g.fillStyle='#9dbfff';g.fillText('F O C U S',0,62)
  }else{
    for(let i=0;i<50;i++){
      g.strokeStyle='rgba(255,255,255,'+(.44-i*.006)+')'
      g.beginPath();g.ellipse(0,0,328+i*6.4,248+i*6.4,-1.1+i*.016,0,Math.PI*2);g.stroke()
    }
    g.shadowBlur=65;g.shadowColor='#6445de48';g.shadowOffsetY=36
    pill(-214,-115,428,230,gradient(g.createLinearGradient(-145,-120,140,100),'#ab81ff','#6d46fb'))
    g.shadowBlur=20;g.shadowColor='#4c248d66';g.shadowOffsetY=12
    const thumb=gradient(g.createRadialGradient(90,-24,2,102,-2,98),'#ffffff','#ece5ff')
    disk(99,0,96,thumb)
    g.shadowBlur=0;g.shadowOffsetY=0
    disk(98,-3,93,gradient(g.createLinearGradient(0,-89,0,90),'#ffffff','#faf7ff'))
  }
  g.restore()
  return canvas.toBuffer('image/webp',91)
}

export function seedPlatform(db,ops,people,now) {
  const check=(ok,reason)=>{if(!ok)throw Error(reason)}
  const hooks={}
  const studio=openStudio(db,ops,check,hooks)
  const ctx=foundation({db,ops,check,studio,demo:true})
  const {run,identity,notify}=ctx
  const market=openMarket(ctx)
  Object.assign(hooks,{priced:market.setPrice,approving:market.sale,certified:ctx.certified,identity})
  const creator=people[19],other=people[4],boss=people[0]
  function profile(i,theme,bio,status=''){
    const {id,name}=people[i]
    const handle=identity(id)||key()
    run('INSERT INTO ops.profiles VALUES(?,?,?,?,?,?,NULL,?)',id,handle,name,bio,'',theme,now-day*3)
    if(status)run("INSERT INTO ops.badges VALUES(?,?,?,?,?,?,?)",id,status,'https://example.com/portfolio/'+i,
      '独立完成界面设计与交互动效，附个人作品集与设计过程。','',now-day*(i%10),status==='pending'?null:boss.id)
  }
  profile(19,'lagoon','研究触感和声音，把有趣的交互做成组件。','approved')
  profile(4,'night','独立设计师 · 在光影和代码之间寻找灵感。','approved')
  profile(6,'iris','用三张卡片讲好一个故事。','pending')
  profile(7,'peach','喜欢画云、写 CSS，也喜欢收集日落。')
  profile(13,'mint','一边画，一边做。')
  const paid=(who,dial)=>{
    const work={origin:'original',title:dial?'Orbit · 专注表盘':'Lilac · 柔光开关',credit:who.name,kind:'component',
      description:dial?'深蓝色的环形刻度盘，配合缓慢旋转的光轨。示例含静态时间读数和降低动效适配。':'一枚带有轻微回弹的紫罗兰开关，使用原生勾选控件，兼容键盘操作。',
      category:dial?'cards':'forms',format:'code',code:dial?focusSource:switchSource,license:'reference',
      price:dial?3900:1900,included:dial,tags:dial?'表盘, 专注, 动效':'开关, 微交互',rights:true}
    const record=studio.save(who,{action:'submit',work},cover(dial))
    studio.decide(boss,{...record,action:'approve'})
    return record.id
  }
  const lilac=paid(creator,false),orbit=paid(other,true)
  const creatorWork=studio.index().filter(w=>w.creator===identity(creator.id)&&w.id!==lilac)
  const album=(who,title,blurb,ids)=>run('INSERT INTO ops.albums VALUES(?,?,?,?,?,?)',key(),who.id,title,blurb,JSON.stringify(ids),now-day)
  album(creator,'小而美的交互','从音乐播放到触感切换，试试这些细节。',[creatorWork.find(w=>w.kind==='component').id,lilac])
  album(creator,'品牌与排版','留白、节奏与图形。',creatorWork.filter(w=>w.kind==='site').map(w=>w.id))
  album(other,'夜间模式','界面里的星轨。',studio.index().filter(w=>w.creator===identity(other.id)).map(w=>w.id))
  for(const i of [4,7,13])run('INSERT INTO ops.follows VALUES(?,?,?)',creator.id,people[i].id,now-i*day)
  people.forEach(({id},i)=>{
    if(i%4!==2&&i!==19)run('INSERT INTO ops.follows VALUES(?,?,?)',id,creator.id,now-Math.round(i*.4*day))
    if(i!==4&&i!==19&&i%3===1)run('INSERT INTO ops.follows VALUES(?,?,?)',id,other.id,now-i*day)
    if(i===19||i===0)return
    const state=JSON.parse(ctx.get('SELECT state FROM accounts WHERE id=?',id).state)
    for(const [k,item] of [lilac,orbit].entries()){
      if((i+3*k)%5===0||i%6===0)continue
      state.saved.push(item)
      state._desk.savedAt[item]=now-Math.round(((i*i*13+k*5+i*7)%43+i/70)*day)
    }
    run('UPDATE accounts SET state=? WHERE id=?',JSON.stringify(state),id)
  })
  for(const [j,i] of [12,13,14,17,20,21,24,29,31].entries()){
    const buyer=people[i],sku=j<6?lilac:orbit
    const {id}=market.handle(buyer,{action:'order',sku,expected:j<6?1900:3900})
    market.handle(buyer,{action:'pay',id,confirmDemo:true})
    if(j===2)market.handle(buyer,{action:'refund',id,note:'演示订单，想改用另一个组件。'})
    // A repeat sale on the same day and a quiet day exercise both states of the chart.
    const paid = now - day * ([0, 1, 1, 3, 4, 6][j] ?? j + 1) - (j===2 ? 1800000 : 0)
    run('UPDATE ops.orders SET created=?,paid=? WHERE id=?',paid-27000,paid,id)
  }
  const {available}=market.account(other.id).balance
  market.handle(other,{action:'withdraw',amount:available})
  // Use the same order and refund paths as the walkthrough. The creator
  // shortcut keeps its free tier so the purchase flow is still available.
  for(const [i,age,mode] of [[4,3,'yearly'],[38,2,'monthly'],[23,4,'monthly'],[9,26,'monthly'],
    [27,7,'monthly'],[42,4,'refund'],[2,35,'monthly'],[33,48,'monthly'],[20,20,'yearly']]){
    const person=people[i],sku=mode==='yearly'?'yearly':'monthly'
    const {id}=market.handle(person,{action:'order',sku,expected:market.settings()[sku]})
    market.handle(person,{action:'pay',id,confirmDemo:true})
    if(mode==='refund'){
      market.handle(person,{action:'refund',id,note:'演示已退款的会员订单。'})
      market.admin(boss,{action:'approve',id,type:'refund'})
    }
    const paid=now-age*day
    run('UPDATE ops.orders SET created=?,paid=?,ends=?,returned=? WHERE id=?',
      paid-35000,paid,paid+day*(sku==='yearly'?365:30),mode==='refund'?paid+day:null,id)
  }
  run("INSERT INTO ops.cases(id,kind,owner,work,subject,evidence,detail,sent) VALUES(?,?,?,?,?,?,?,?)",key(),'copyright',people[17].id,lilac,
    '请核对开关作品的素材来源','https://example.com/design-source','模拟申请，演示举证、核查和作者申诉的处理过程。',now-900000)
  run('DELETE FROM ops.inbox WHERE owner=?',creator.id)
  notify(creator.id,'account','设计师认证通过','已点亮主页标记，可以发布付费组件。','#profile')
  notify(creator.id,'review','你的投稿通过了审核','Lilac · 柔光开关','/community?item='+lilac)
  notify(creator.id,'order','收到一笔模拟收益','Lilac · 柔光开关 · 分成 ¥15.20','#income')
  notify(creator.id,'follow','小夏 关注了你','去看看这位作者的作品。','/community?author='+identity(people[7].id))
  notify(creator.id,'follow','夜航船 发布了新作品','Orbit · 专注表盘','/community?item='+orbit)
  const ids=ctx.rows('SELECT id FROM ops.inbox WHERE owner=? ORDER BY id DESC',creator.id)
  ids.forEach(({id},i)=>run('UPDATE ops.inbox SET sent=?,opened=? WHERE id=?',now-(i*i*4+.1)*3600000,i>2?now-30000:null,id))
  run('INSERT OR REPLACE INTO ops.spotlight VALUES(?,?,?,?)',creatorWork[0].id,'呼吸感十足的细节，适合研究界面里的节奏。',boss.id,now+500)
  run('INSERT OR REPLACE INTO ops.spotlight VALUES(?,?,?,?)',orbit,'在深色界面用刻度和留白表达时间。',boss.id,now+600)
  const picks=ctx.rows("SELECT work FROM ops.spotlight ORDER BY updated DESC LIMIT 6").map(x=>x.work)
  const start=Math.floor(now/60000)*60000
  run("INSERT INTO ops.features VALUES(?,?,?,'sea',?,?,?,1,?,1)",key(),'让时间有了形状',
    '从专注表盘到交互卡片，看看颜色、刻度与动效怎样把变化说清楚。',JSON.stringify(picks),start-day,start+6*day,now)
  ctx.put('policy',{operator:'天鹅 UI · 独立演示环境',contact:'help@example.com',requireVerified:false})
  const samples=[
    [19,'preview','手机横屏时卡片预览偏小','在手机上打开卡片，横屏之后文字很小。能否加一个全屏操作？',29,'card'],
    [7,'idea','希望可以按交互方式筛选','想找拖拽、悬停和长按类的效果，现在要挨个点进去看。',16,'',0],
    [4,'recommend','shadcn/ui · 组件文档','希望把这套组件文档加入来源导航，方便查看原项目的更新。',7,'',null,'https://ui.shadcn.com/docs'],
    [13,'content','开关的键盘操作说明','希望在示例旁说明空格键也能切换状态。',2,'switch'],
    [19,'account','在哪里能看到我提交的作品？','上周提交了一个开关组件，想看看它的审核进度。',44,'',1,'','打开工作台的「我的作品」，可以看到每个版本的审核状态和反馈。']
  ]
  for(const [index,kind,title,message,age,resource,agent,url='',reply] of samples){
    const id=key(),sent=now-age*3600000,assigned=people[agent]?.id||null
    run('INSERT INTO ops.feedback VALUES(?,?,?,?,?,?,?,NULL,?,?,?,?,?)',id,people[index].id,kind,title,resource,url,
      assigned,reply?'replied':assigned?'active':'open',sent,reply?sent+day:sent,reply?null:sent,assigned?2:1)
    run('INSERT INTO ops.feedback_notes(thread,staff,message,sent) VALUES(?,0,?,?)',id,message,sent)
    if(reply)run('INSERT INTO ops.feedback_notes(thread,staff,message,sent) VALUES(?,1,?,?)',id,reply,sent+day)
  }
  // Reserved .example domains never send external mail.
  run('INSERT INTO ops.emails VALUES(?,?,?)',boss.id,'owner@demo.example',now-day)
  for(const i of [19,4,9,12,13,24,38])run('INSERT INTO ops.emails VALUES(?,?,?)',people[i].id,'member'+i+'@demo.example',now-day)
  ctx.change()
}

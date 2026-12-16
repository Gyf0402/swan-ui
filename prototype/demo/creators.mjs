// Disposable, first-party UI samples for the isolated walkthrough only.
import { randomUUID } from 'node:crypto'
import { openStudio } from '../src/studio.mjs'
const mood = `<style>
body{background:radial-gradient(ellipse at 15% 18%,#ffd0d6 0,transparent 50%),radial-gradient(ellipse at 85% 80%,#ff703a,transparent 56%),linear-gradient(35deg,#ff9e40,#ff5276);color:#fff}
main{width:492px;background:#190c2de0;box-shadow:0 24px 65px #59122a60;border:1px solid #fff4;border-radius:43px;padding:31px 33px;backdrop-filter:blur(16px)}
header,footer{display:flex;align-items:center;gap:19px}strong{display:block;font-size:27px;letter-spacing:-.7px}small{font-size:18px;color:#fffe;opacity:.7}i{width:62px;height:62px;display:block;border-radius:17px;background:repeating-radial-gradient(ellipse at 12% 80%,#ffae48 0 4px,#f25561 8px,#32102d 13px);box-shadow:inset 0 0 0 1px #fff3}
label{display:grid;margin-left:auto;place-items:center;background:white;border-radius:50%;font-size:21px;color:#251329;width:54px;height:54px;cursor:pointer}
input{opacity:0;position:absolute;width:0}label:after{content:'Ⅱ';font-weight:bold}input:checked+label:after{content:'▶'}section{height:95px;display:flex;gap:5px;align-items:center;margin:17px 0 8px}b{width:6px;display:block;border-radius:15px;background:linear-gradient(#ffa964,#ff878e);animation:beat .9s ease-in-out infinite alternate}b:nth-child(n+23){opacity:.32}
footer{justify-content:space-between;font-size:15px;opacity:.72}main:has(:checked) b{animation-play-state:paused}@keyframes beat{to{transform:scaleY(.38)}}
</style><main><header><i></i><div><strong>Afterglow</strong><small>Studio 07</small></div><input id="pause" type="checkbox"><label for="pause" aria-label="Pause"></label></header><section>${Array.from({length:39},(_,i)=>'<b style="height:'+Math.round((Math.sin(.65*i)**2*.55+.45)*(i<10?25+i*6:80-(i-10)*.96))+'px;animation-delay:-'+(i*17%99)+'0ms"></b>').join('')}</section><footer><span>1:24</span><span>3:08</span></footer></main>`

const toggle=`<style>
body{background:#d8e9fc}
label{width:328px;height:148px;position:relative;display:block;cursor:pointer;overflow:hidden;border-radius:90px;background:linear-gradient(#3895fd,#8acfff);box-shadow:inset 0 5px 13px #112a6859,0 2px 2px white,0 17px 47px #315fb023;transition:background .45s}
input{position:absolute;opacity:0}
i{position:absolute;width:134px;height:134px;left:7px;top:7px;border-radius:50%;background:linear-gradient(165deg,#fffce6,#ffd431 75%);box-shadow:inset 0 -6px 14px #ff9613,0 6px 10px #23468f35,0 0 0 27px #ffffff24,0 0 0 58px #ffffff18,0 0 0 94px #ffffff1c;transition:.54s cubic-bezier(.28,.96,.28,1.16)}
b{position:absolute;inset:auto -25px -42px auto;border-radius:54%;width:130px;height:136px;background:white;box-shadow:-80px 27px 0 -9px white,-127px 51px white,-159px 88px white,-6px -23px #b6ddff,-77px 9px #b6ddff,-130px 33px #b6ddff;transition:.52s}
em{font:34px system-ui;position:absolute;color:white;top:-116px;left:43px;transform:rotate(15deg);transition:.55s}
input:checked+label{background:#192966}
input:checked+label i{transform:translateX(180px);background:#d8dded;box-shadow:inset -12px -6px 10px #b3b9d3,0 0 0 27px #ffffff14,0 0 0 58px #ffffff0d,0 0 0 94px #ffffff0c}
input:checked+label b{translate:0 128px}input:checked+label em{top:38px}
input:focus-visible+label{outline:4px solid blue;outline-offset:8px}
body:has(:checked){background:#101b38}
</style><input id="sky" type="checkbox"><label for="sky" aria-label="日夜切换"><em>✦ · ˚ ✧</em><b></b><i></i></label>`

const site=`<style>
body{background:#e7eadc;color:#151917;overflow:hidden;display:block;font-family:Arial,sans-serif}main{position:relative;min-height:100vh;padding:5vw}
i{position:absolute;z-index:-1;display:block;height:110vw;width:104vw;right:-46vw;top:-14vw;border-radius:50%;transform:rotate(-28deg) scaleX(.71);background:repeating-radial-gradient(ellipse at 33% 47%,transparent 0 4px,#103d32 5px 6px,#809779 7px 8px,transparent 8px 12px);transition:transform 1.5s ease}
main:hover i{transform:rotate(-16deg) scaleX(.85)}
header,footer{display:flex;align-items:center;justify-content:space-between;font-size:1.9vw}b{font-size:3.8vw;letter-spacing:-.2vw}h1{font:500 12vw/.88 Georgia,serif;letter-spacing:-.65vw;margin:10vh 0 5vh}h1 em{letter-spacing:-.55vw}button{border:none;border-radius:99px;color:#fff;background:#16251d;padding:1.7vw 2.8vw;font:500 2vw Arial;cursor:pointer}button:hover{background:#1b6d53}footer{font-size:1.6vw;position:absolute;bottom:5vw;left:5vw;right:5vw}
</style><main><i></i><header><b>Forma®</b><span>Work　　Studio　　Index ↗</span></header><h1>Natural<br><em>rhythm.</em></h1><button>Explore work　 ↗</button><footer><span>Independent design studio</span><span>01 / 04</span></footer></main>`
const neon=`<style>
body{color:white;background:radial-gradient(ellipse at 50% 132%,#312ab4,transparent 60%),#0d0d16}
button{background:linear-gradient(161deg,#3e3459,#151421 70%) padding-box,conic-gradient(from var(--x),#fdeffa,#be92ff,#7169fa,#321449,#fec2ff,#ffeffd) border-box;border:3px solid transparent;border-radius:70px;box-shadow:inset 0 0 24px #ae8bfc42,0 12px 60px #8d59ff54,0 0 12px #ea75ff45;padding:23px 48px;display:flex;align-items:center;gap:19px;color:white;font:550 26px system-ui;letter-spacing:-.5px;transition:transform .32s;cursor:pointer;animation:spin 3s linear infinite}
@property --x{syntax:'<angle>';inherits:false;initial-value:0deg}@keyframes spin {to{--x:360deg}}
button:hover{transform:scale(1.08)}button:active{transform:scale(.95)}b{color:#eccaff;font-size:33px;line-height:1;transition:transform .62s}button:hover b{transform:rotate(135deg)}
</style><button><b>✦</b>Generate</button>`
const flow=`<style>
body{background:linear-gradient(120deg,#ebe6fa,#e8dfff 74%,#ddd1fb);color:#232335}main{display:flex;gap:18px;align-items:center;transform:rotate(-4deg)}
section{width:205px;height:336px;position:relative;border-radius:26px;background:white;padding:20px 14px;box-shadow:0 20px 38px #35188016;transition:transform .45s}
section:hover{transform:translateY(-14px)}
section:nth-child(2){background:#5336ce;color:white;margin-top:-31px}b{display:block;font-size:20px;line-height:1.2;margin-top:18px}small{font-size:12px}i{display:grid;place-items:center;width:124px;height:124px;margin:17px auto 0;background:linear-gradient(135deg,#c8a4ff,#7845fb 60%,#4505f3);border-radius:40% 60% 32% 68%;color:white;font:55px system-ui;box-shadow:inset 7px 4px 7px #fff5;transform:rotate(-9deg)}
section:nth-child(2) i{background:linear-gradient(135deg,#ffd8ed,#ff7979);border-radius:50%}section:nth-child(3) i{background:linear-gradient(165deg,#a6efcd,#21968a);border-radius:34%}
span{display:block;position:absolute;inset:auto 14px 14px;text-align:center;border-radius:33px;background:#282434;color:white;padding:10px;font-size:13px}section:nth-child(2) span{background:white;color:#2b1161}
</style><main><section><small>01 / 03</small><i>✦</i><b>Find a little<br>inspiration.</b><span>Next →</span></section><section><small>02 / 03</small><i>♡</i><b>Save what<br>you love.</b><span>Next →</span></section><section><small>03 / 03</small><i>↗</i><b>Make it<br>your own.</b><span>Get started</span></section></main>`

export function seedStudio(db,ops,accounts,ids,now) {
  const studio=openStudio(db,ops,(ok,reason)=>{if(!ok)throw new Error(reason)})
  const owner=accounts[0],creator=accounts[19]
  const put=(actor,title,description,code,category,tags,mode='published',extra={})=>{
    const item=studio.save(actor,{action:mode==='draft'?'save':'submit',work:{kind:'component',origin:'original',title,
      category,description,code,tags,format:'html',license:'MIT',rights:true,credit:actor.name,...extra}})
    if(mode==='published')studio.decide(owner,{...item,action:'approve'})
    if(mode==='rejected')studio.decide(owner,{...item,action:'reject',reason:'请补充深色模式的适配说明，并核对交互状态。'})
    return item.id
  }
  const neonId=put(accounts[4],'星轨生成按钮','沿着轮廓流动的光，悬停时星芒会转动。',neon,'buttons','AI 按钮 渐变')
  const flowId=put(accounts[6],'三步新手引导','沿着三张卡片体验「发现、收藏、创作」的流程。',flow,'onboarding','应用 引导 移动端','published',{kind:'inspiration'})
  const siteId=put(creator,'Forma · 设计工作室','一道会跟着悬停变化的线条纹理，搭配大字号衬线字。',site,'hero','作品集 排版 品牌','published',{kind:'site'})
  const skyId=put(accounts[7],'昼夜切换开关','点击太阳，在蓝天和月夜之间切换。',toggle,'forms','天气 开关 动效')
  const musicId=put(creator,'落日声波播放器','用纯 CSS 表现波形的律动，点暂停冻结波形。仅演示视觉交互，不播放音乐。',mood,'media','音频 播放器 封面')
  const remixId=put(accounts[13],'薄荷星轨按钮','为深色创作工具设计的清凉薄荷色。',neon.replaceAll('#be92ff','#6affbb').replaceAll('#ae8bfc42','#00e5985a').replaceAll('#312ab4','#077256').replaceAll('#eccaff','#69ffdf').replaceAll('Generate','Compose'),'buttons','薄荷 二创 按钮','published',{origin:'remix',author:accounts[4].name,source:'/community?item='+neonId,changes:'调整了流光配色和底部的环境光，更新了文案。'})
  put(creator,'黄昏开关','为晚间专注模式设计的橘色切换动效。',toggle.replaceAll('#d8e9fc','#ffefe2').replaceAll('#3895fd','#eb774f').replaceAll('#8acfff','#ffac64'),'forms','黄昏 开关','pending',{origin:'remix',author:accounts[7].name,source:'/community?item='+skyId,changes:'将日间场景改为日落橙，保留月夜的静谧色调。'})
  put(accounts[18],'霓虹律动 · 冷色版','纯 CSS 波形和播放器交互演示。',mood.replaceAll('#ffd0d6','#affaff').replaceAll('#ff703a','#4528df').replaceAll('#ff9e40','#5060ff').replaceAll('#ff5276','#8897ff'),'media','音乐 动效','pending',{origin:'remix',author:creator.name,source:'/community?item='+musicId,changes:'将暖色背景换成了蓝紫色。'})
  put(accounts[32],'Mono · 黑白首屏','单色的工作室页面，使用悬停改变曲线的方向。',site.replaceAll('#e7eadc','#ededed').replaceAll('#103d32','#141414').replaceAll('#809779','#a7a7a7'),'hero','单色 网页','pending',{kind:'site',origin:'remix',author:creator.name,source:'/community?item='+siteId,changes:'调整页面和圆弧为黑白色阶。'})
  put(creator,'新手引导 · 黑莓','移动端三步引导的黑莓版本。',flow.replaceAll('#5336ce','#391951'),'onboarding','黑莓 引导','draft',{kind:'inspiration',origin:'remix',author:accounts[6].name,source:'/community?item='+flowId,changes:'调整了中间卡片颜色。'})
  studio.save(accounts[14],{action:'report',id:musicId,reason:'other',note:'演示反馈，建议给暂停按钮补充更醒目的状态提示。'})
  const examples=['card',musicId,skyId,'sample-glass-sign-in',siteId,'tabs',neonId,'scene-login','slider',flowId,'sweep','dialog',remixId,'button']
  const hour=3600000
  const update=db.prepare('UPDATE accounts SET state=? WHERE id=?')
  const read=db.prepare('SELECT state FROM accounts WHERE id=?')
  accounts.forEach(({id},i)=>{
    const state=JSON.parse(read.get(id).state)
    const sample=i===19||i===0
    state.saved=sample?examples:[...new Set([...state.saved,...examples.filter((_,j)=>(i*17+j*31)%43<34-j*2)])]
    state.recent=sample?[skyId,'card',neonId,siteId,'sample-glass-sign-in',flowId,musicId,'slider','tabs','scene-login','button',remixId]:state.saved.slice(0,(i*5)%7)
    const folder=(name,...indices)=>({id:randomUUID(),name,items:indices.map(k=>examples[k])})
    state._desk={paused:false,folders:sample?[folder('交互动效',0,2,5,6,8,10),folder('下一版首页',1,3,4,7,9),folder('玻璃材质',0,3,5,11)]:[],
      savedAt:Object.fromEntries(state.saved.map((item,k)=>[item,now-(sample?k*9:(i*11+k*3)%19*20)*hour])),
      recentAt:Object.fromEntries(state.recent.map((item,k)=>[item,now-[.06,.27,.73,1.5,3,24,25,28,52,76,151,190][k]*hour]))}
    update.run(JSON.stringify(state),id)
  })
}

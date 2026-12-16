import {collection} from '../../liquid-glass/src/site/collection/catalog.ts'
import {categories} from '../../liquid-glass/src/site/collection/classify.ts'
import {originals} from '../../liquid-glass/src/site/collection/showcase/manifest.ts'
import {galleryIndex} from './gallery-tiles.mjs'
import {day} from './community-store.mjs'

const builtins=new Map(collection.map(e=>[e.id,e]))
const projects=new Map(originals.map(project=>[project.id,project]))
const bucket=new Map(Object.entries(categories).map(([key,v])=>[v.zh,key]))
// Small public deployments can start with the glass library alone. These
// symmetric pairs are explicit examples of controls used together, not votes.
const pairings=new Map()
for(const [left,right] of [
  ['button','action-button'],['action-button','button-group'],['action-button','popover'],
  ['button','button-group'],['button-group','tabs'],['badge','card'],['select','date-reel'],
  ['search','input'],['search','select'],['switch','checkbox'],['slider','switch'],
  ['menu','dropdown-menu'],['popover','dropdown-menu'],['dialog','slide-to-confirm'],
  ['toast','slide-to-confirm'],['dialog','input'],['card','accordion'],['card','tabs'],
  ['sweep','slide-to-confirm'],['sweep','button'],
]){
  for(const [id,target] of [[left,right],[right,left]]){
    if(!pairings.has(id))pairings.set(id,new Set())
    pairings.get(id).add(target)
  }
}
// Original full-page studies pair with the reusable controls used to build them.
for(const [project,studies] of [
  ['site-tide',['sample-budget-range-slider','sample-tilt-pass']],
  ['site-atelier',['sample-tier-pricing','sample-glass-sign-in']],
  ['site-arc',['sample-signal-data-grid','sample-quick-command']],
]){
  for(const sample of studies)for(const [id,target] of [[project,sample],[sample,project]]){
    if(!pairings.has(id))pairings.set(id,new Set())
    pairings.get(id).add(target)
  }
}
const rules={window:14,strict:false,version:0}
const omit=new Set(('a the and for with in on of an to by from base this one my ui react js ts tsx tailwind css shadcn components component next new using simple custom example demo design website web page app 组件 示例 页面 设计 网站 开源 天鹅 21st').split(' '))
const concepts=[
 ['waveform','waveform|wave form|audio visuali[sz]|sound visual|音频波形|声纹|声音可视化|波形|파형|音声波|dalga formu'],
 ['audio','audio|sound|music|voice|microphone|player|waveform|音频|音楽|音乐|声纹|波形|오디오|müzik'],
 ['sign-in','sign ?in|login|log in|authenti|登录|登入|登陆|ログイン|로그인|giriş'],
 ['sign-up','sign ?up|register|registration|注册|登録|회원가입|kayıt'],
 ['search','search|查找|搜索|检索|検索|검색|arama'],
 ['otp','passcode|verification code|one time password|\\botp\\b|验证码|認証コード|인증 코드'],
 ['password','password|密码|パスワード|비밀번호|şifre'],
 ['calendar','calendar|date picker|datepicker|日期|日历|カレンダー|달력|takvim'],
 ['switch','switch|toggle|开关|切换|スイッチ|스위치|anahtar'],
 ['theme','theme|dark mode|主题|夜间模式|ダークモード|테마|tema'],
 ['payment','checkout|payment|paywall|支付|结算|付款|決済|결제|ödeme'],
 ['price','pricing|price|subscription|plan select|定价|价格|订阅|料金|요금|fiyat'],
 ['code','code block|snippet|代码块|代码片段|コード表示|코드 블록'],
 ['upload','file drop|upload|上传|アップロード|업로드|yükle'],
 ['copy','copy|clipboard|复制|剪贴板|コピー|복사|kopya'],
 ['remove','delete|remove|trash|删除|移除|ごみ箱|삭제|silme'],
 ['share','shar(e|ing)|分享|共有|공유|paylaş'],
 ['download','download|下载|ダウンロード|다운로드|indir'],
 ['action','action panel|action menu|floating action|操作按钮|浮动按钮'],
 ['confirm','confirm|verify|确认|确定|確認|확인|onay'],
 ['filter','filter|筛选|过滤|フィルタ|필터'],
 ['input','input|text field|输入框|输入栏|入力欄|입력창'],
 ['menu','menu|drop ?down|菜单|下拉|メニュー|메뉴|menü'],
 ['dialog','dialog|modal|弹窗|对话框|ダイアログ|모달'],
 ['tooltip','tooltip|工具提示|悬浮提示|ツールチップ|툴팁'],
 ['notification','toast|notification|snackbar|通知|轻提示|알림|bildirim'],
 ['progress','progress|进度|進捗|진행률|ilerleme'],
 ['loading','loading|spinner|loader|加载|ローディング|로딩'],
 ['carousel','carousel|slides?how|轮播|カルーセル|캐러셀'],
 ['slider','slider|range input|滑块|滑杆|スライダー|슬라이더'],
 ['tabs','\\btabs?\\b|segmented control|选项卡|标签页|タブ|탭'],
 ['cursor','pointer|cursor|光标|指针|カーソル|커서'],
 ['chat','assistant|chat|copilot|聊天|对话助手|チャット|채팅'],
 ['profile','profile|user card|个人资料|用户卡|プロフィール|프로필'],
 ['weather','weather|forecast|天气|天気|날씨|hava durumu'],
 ['portfolio','portfolio|作品集|ポートフォリオ|포트폴리오|portfolyo'],
 ['chart','\\bchart|graph|图表|グラフ|차트|grafik'],
 ['table','\\btable|data grid|表格|データ表|테이블'],
 ['button','\\bbutton|按钮|按键|ボタン|버튼|düğme'],
 ['card','\\bcards?\\b|卡片|卡牌|カード|카드|kart'],
 ['hero','\\bhero\\b|首屏|头图|ヒーロー|히어로'],
 ['glass','glass|玻璃|ガラス|유리|cam efekti'],
 ['shader','shader|webgl|着色器|シェーダー|셰이더'],
 ['three','three ?js|\\b3d\\b|三维|立体'],
].map(([key,re])=>[key,new RegExp(re,'i')])
const style=new Set(['button','card','hero','glass','three','shader'])
const simple=new Set(['auth','buttons','pricing','onboarding','tables','charts','commerce','code','ai'])
const norm=s=>String(s||'').normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const unique=s=>new Set(s.split(/\s+/).filter(w=>w.length>1&&!omit.has(w)&&!/^\d+$/.test(w)))
const problem=r=>r.snapshot&&(r.snapshot.issue||(!r.snapshot.count&&!r.snapshot.image?'absent':null))
const safe=r=>({id:r.id,title:r.title,author:r.author,source:r.source,path:r.path,category:r.category,kind:r.kind,issue:problem(r)||undefined})
const timeOf=r=>r.work?.published||r.snapshot?.importedAt||r.site?.importedAt||0
const short=(s,n)=>s.length>n?s.slice(0,n):s
const ruleWindows=new Set([0,7,14,30,60])
const stringList=(value,max)=>Array.isArray(value)?[...new Set(value.filter(item=>typeof item==='string'&&item.length>0&&item.length<=192))].slice(0,max):[]
const safePolicy=value=>({
  window:ruleWindows.has(value?.window)?value.window:rules.window,
  strict:value?.strict===true,
  version:Number.isSafeInteger(value?.version)&&value.version>=0?value.version:0,
})
function describe(r){
  const project=projects.get(r.id)
  const entry=builtins.get(r.id)
  const shape=entry?.sample||entry?.scene
  const name=norm([r.title,project&&Object.values(project.title).join(' '),entry?.title.en,entry?.slug].join(' '))
  const tags=norm([...(r.snapshot?.tags||[]),r.work?.tags,shape?.keywords,project?.tags,
    project&&Object.values(project.category)].join(' '))
  const terms=unique(name+' '+tags)
  const facets=new Set(),styles=new Set()
  for(const [key,pattern] of concepts)if(pattern.test(name+' '+tags)){
    terms.add(key)
    ;(style.has(key)?styles:facets).add(key)
  }
  const category=project?'original-'+project.topic:r.snapshot?.category||r.work?.category||bucket.get(r.category)||
    (r.site&&!/^(other|website|其他)$/i.test(r.site.category)?norm(r.site.category):'other')
  const related=new Set([...(shape?.related??[]),...(pairings.get(r.id)??[])])
  if(entry?.sample?.scene)related.add('scene-'+entry.sample.scene)
  return {r,category,name,tags,terms,facets,styles,related,time:timeOf(r),
    key:norm(r.title).replace(/ (?:v|version)?\d+$/,'')||r.id,
    by:r.work?.creator||(r.snapshot?.author?norm(r.author):r.source==='community'?norm(r.author):''),
    search:norm([r.id,r.title,r.category,r.author,r.source,name,tags].join(' '))}
}
export function buildRelatedIndex(records) {
  const rows=new Map(),byCategory=new Map(),inverted=new Map(),explicit=new Map()
  function add(map,key,id){
    let values=map.get(key)
    if(!values)map.set(key,values=[])
    values.push(id)
  }
  for(const r of records){
    if(r.work?.hidden)continue
    const d=describe(r)
    rows.set(r.id,d)
    if(d.category!=='other')add(byCategory,r.kind+'~'+d.category,r.id)
    for(const term of d.terms)add(inverted,term,r.id)
    for(const id of d.related)add(explicit,id,r.id)
  }
  const weights=new Map([...inverted].map(([key,ids])=>[key,Math.min(15,Math.ceil(3+2*Math.log((rows.size+3)/(ids.length+1))))]))
  function match(id,options={}){
    const now=options.now??Date.now(),policy=safePolicy(options.policy??rules)
    const pins=stringList(options.pins,3),blocked=new Set(stringList(options.exclude,48))
    const featured=options.featured??new Set(),popular=options.popular??new Map(),sort=options.sort??'relevant'
    const origin=rows.get(id)
    if(!origin)return []
    const candidates=new Set([...pins,...origin.related,...(explicit.get(id)||[]),...(byCategory.get(origin.r.kind+'~'+origin.category)||[])])
    for(const term of origin.terms)for(const row of inverted.get(term)||[])candidates.add(row)
    const result=[]
    const horizon=policy.window*day
    for(const key of candidates){
      if(key===id||blocked.has(key))continue
      const target=rows.get(key)
      if(!target)continue
      const {r}=target
      const rank=pins.indexOf(key)
      const pinned=rank!==-1
      const paired=origin.related.has(key)||target.related.has(id)
      const sameKind=origin.r.kind===r.kind
      const same=sameKind&&origin.category!=='other'&&origin.category===target.category
      const common=[...origin.terms].filter(t=>target.terms.has(t))
      const matching=[...origin.facets].filter(t=>target.facets.has(t))
      const styleMatch=[...origin.styles].some(t=>target.styles.has(t))
      const specific=common.filter(t=>!style.has(t)&&!simple.has(t)&&!['media','images','text','animated','animation','effect','motion','icon','form','input','text','section','background','dark','light','modern','nav','design','liquid'].includes(t))
      const sameFamily=origin.r.site&&target.r.site&&origin.r.site.type===target.r.site.type
      const familyEligible=same&&(styleMatch||simple.has(origin.category)||sameFamily||(!policy.strict&&origin.facets.size===0))
      // An explicit editor decision may override a failed visual audit.
      // Untested content is still eligible as soon as the publisher approves it.
      if(!pinned&&problem(r))continue
      if(!paired&&!pinned){
        if(!sameKind)continue
        // Never promote an unrelated item on recency or votes alone. Named
        // jobs (e.g. copy, search, waveform) must share a job or a rarer term.
        const specificEnough=specific.some(t=>weights.get(t)>=9&&!origin.facets.has(t))
        if(!matching.length&&!specificEnough&&origin.facets.size)continue
        if(!matching.length&&!specific.length&&!familyEligible)continue
        if(!same&&!matching.length&&(!specificEnough||policy.strict&&specific.length<2))continue
        if(policy.strict&&!matching.length&&!specificEnough&&!styleMatch&&!sameFamily)continue
        if(origin.r.work?.origin==='remix'&&origin.r.work.source===r.path||r.work?.origin==='remix'&&r.work.source===origin.r.path)continue
      }
      const fresh=horizon>0&&target.time>0&&target.time<=now&&now-target.time<horizon
      const recent=fresh?Math.ceil(8*(1-(now-target.time)/horizon)):0
      const signals=[same?26:0,paired?(sameKind?31:19):0,styleMatch?15:0,sameFamily?6:0,
        Math.min(43,common.reduce((n,t)=>n+(weights.get(t)||0),0)),
        Math.min(50,matching.length*27),featured.has(key)?6:0,recent,
        Math.min(5,Math.floor(Math.log2(1+(popular.get(key)||0)))),target.name===origin.name?3:0]
      const score=signals.reduce((sum,n)=>sum+n,0)
      const reason=pinned?'pin':paired?'pair':matching.length?'purpose':same&&styleMatch?'style':specific.length?'topic':'category'
      if(sort==='new'&&!fresh)continue
      result.push({target,score,rank,pinned,reason,fresh,featured:featured.has(key),
        ...(options.explain?{signals}:null)})
    }
    result.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.rank-b.rank||
      (sort==='new'?b.target.time-a.target.time:0)||b.score-a.score||b.target.time-a.target.time||
      (a.target.r.id<b.target.r.id?-1:1))
    const names=new Set(),authors=new Map(),out=[]
    let complements=0
    for(const it of result){
      const {target:d}=it
      if(!it.pinned&&(names.has(d.key)||d.by&&(authors.get(d.by)||0)>=2))continue
      if(!it.pinned&&it.reason==='pair'&&origin.r.kind==='component'&&d.r.kind!=='site'&&complements++>=2)continue
      names.add(d.key)
      if(d.by)authors.set(d.by,(authors.get(d.by)||0)+1)
      out.push(it)
      if(out.length===6)break
    }
    return out
  }
  return {match,rows}
}

export function recommendations(ctx,editor,clock=Date.now){
  const {db,check,publishing,config,put,audit,role,change,tx,get,run,rankings}=ctx
  db.exec('CREATE TABLE IF NOT EXISTS ops.related_rules (id TEXT PRIMARY KEY,pins TEXT NOT NULL,excluded TEXT NOT NULL) STRICT')
  let records,engine,coverage
  function current(){
    const items=publishing.liveCatalog()
    const cache=galleryIndex(publishing.library)
    if(items!==records||coverage!==cache){
      const snapshots=new Map(cache.entries.map(s=>[s.id,s]))
      engine=buildRelatedIndex(items.map(r=>r.snapshot?{...r,snapshot:snapshots.get(r.id)||r.snapshot}:r))
      records=items
      coverage=cache
    }
    return engine
  }
  const policy=()=>safePolicy(config('related',rules))
  function read(id){
    const row=get('SELECT pins,excluded FROM ops.related_rules WHERE id=?',id)
    if(!row)return {pins:[],exclude:[]}
    let pins=[],exclude=[]
    try{pins=stringList(JSON.parse(row.pins),3)}catch{/* Corrupt rules fall back to automatic ranking. */}
    try{exclude=stringList(JSON.parse(row.excluded),48)}catch{/* Corrupt rules never remove candidates. */}
    return {pins,exclude}
  }
  function options(id,settings){
    return {policy:settings,now:clock(),...read(id),featured:new Set(editor.spots().map(e=>e.id)),
      popular:new Map(rankings.rank(30).map(r=>[r.id,r.saves]))}
  }
  function list(params){
    const id=params.get('id')
    const engine=current()
    check(engine.rows.has(id),'资源不存在或已下架。',404)
    const settings=policy()
    const info=options(id,settings)
    const pack=({target,reason,fresh})=>({item:target.r,reason,fresh})
    return {items:engine.match(id,info).map(pack),recent:settings.window?engine.match(id,{...info,sort:'new'}).map(pack):[],window:settings.window}
  }
  function manage(actor,body,params){
    role(actor)
    if(body)return tx(()=>{
      const settings=policy()
      check(Number.isSafeInteger(body.version)&&body.version===settings.version,'推荐策略已更新，请刷新后重试。',409)
      const next={...settings,version:settings.version+1}
      if(body.action==='policy'){
        check([0,7,14,30,60].includes(body.window)&&typeof body.strict==='boolean','请选择推荐范围和新作周期。')
        Object.assign(next,{window:body.window,strict:body.strict})
        audit(actor,'调整推荐策略','related',(body.strict?'精准':'均衡')+' · 新作 '+body.window+' 天')
      }else{
        const {id,target,action}=body
        const rows=current().rows
        check(rows.has(id),'当前资源已不可见。',409)
        check(id!==target&&typeof target==='string'&&target.length<=192&&['pin','hide','restore'].includes(action),'请检查推荐项。')
        const old=read(id)
        if(action==='restore')check(old.pins.includes(target)||old.exclude.includes(target),'这条规则已经移除。',409)
        else check(rows.has(target),'推荐项已下架或不可用。',409)
        const pins=old.pins.filter(k=>k!==target),exclude=old.exclude.filter(k=>k!==target)
        if(action==='pin')pins.unshift(target)
        if(action==='hide')exclude.unshift(target)
        check(pins.length<=3&&exclude.length<=48,'每项最多置顶 3 条、排除 48 条。请先恢复旧规则。')
        if(!pins.length&&!exclude.length)run('DELETE FROM ops.related_rules WHERE id=?',id)
        else run('INSERT OR REPLACE INTO ops.related_rules VALUES(?,?,?)',id,JSON.stringify(pins),JSON.stringify(exclude))
        audit(actor,({pin:'置顶相关推荐',hide:'排除相关推荐',restore:'恢复自动推荐'})[action],id,short(rows.get(target)?.r.title||target,120)+' · '+target)
      }
      put('related',next);change()
      return {ok:true}
    })
    const engine=current(),settings=policy(),rows=engine.rows
    const id=params.get('id')||rows.keys().next().value
    const query=norm(ctx.text(params.get('q'),100))
    const terms=[...unique(query)]
    if(!terms.length&&query)terms.push(query)
    const hits=[],inspect=params.get('check')==='1',now=clock(),days=settings.window*day
    const pool={eligible:0,fresh:0,needsReview:0}
    for(const d of rows.values()){
      const issue=problem(d.r)
      if(issue)pool.needsReview++
      else{
        pool.eligible++
        if(days&&d.time>0&&d.time<=now&&now-d.time<days)pool.fresh++
      }
      if(inspect&&!issue||!terms.every(t=>d.search.includes(t)))continue
      if(hits.length<20)hits.push(d)
      else if(query&&norm(d.r.title)===query){hits.pop();hits.unshift(d)}
    }
    const results=hits.sort((a,b)=>Number(norm(b.r.title)===query)-Number(norm(a.r.title)===query)).map(d=>safe(d.r))
    const row=rows.get(id)
    if(params.has('find'))return {results}
    if(!row)return {settings,results,pool,current:null,items:[],excluded:[],unavailable:[]}
    const info=options(id,settings)
    const items=engine.match(id,{...info,explain:true}).map(x=>({...safe(x.target.r),reason:x.reason,score:x.score,signals:x.signals,fresh:x.fresh,featured:x.featured}))
    const excluded=info.exclude.map(k=>rows.get(k)).filter(Boolean).map(d=>safe(d.r))
    const unavailable=[...info.pins,...info.exclude].filter(k=>!rows.has(k))
    return {settings,results,pool,current:safe(row.r),items,excluded,unavailable}
  }
  return {list,manage}
}

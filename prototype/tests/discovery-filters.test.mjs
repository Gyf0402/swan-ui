import assert from 'node:assert/strict'
import test from 'node:test'
import {declaredDetails,flag,hasFlag} from '../../liquid-glass/src/site/collection/search-meta.ts'
import {
  activeDiscoveryFilters,availableDiscoveryFilters,encodeDiscoveryFilters,factOptions,factsOf,filterDiscovery,
  licenseKey,matchesDiscovery,parseDiscoveryFilters,relaxOrder,sameDiscoveryFilters,suggestFilterRelaxation,toggleDiscoveryValue,
} from '../../liquid-glass/src/site/collection/search-filters.ts'
import {buildGrid} from '../../liquid-glass/src/site/collection/grid.ts'
import {
  applyRecommendationControls,defaultRecommendationPreferences,parseRecommendationPreferences,tightenPreferences,
} from '../../liquid-glass/src/site/collection/search-preferences.ts'
import {filterLabels,formatRelaxSuggestion} from '../../liquid-glass/src/site/collection/search-filter-labels.ts'
import {indexCreators,searchCatalog,snapshotDocument} from '../../liquid-glass/src/site/collection/search-catalog.ts'
import {collection} from '../../liquid-glass/src/site/collection/catalog.ts'
import {buildRelatedIndex} from '../src/recommendations.mjs'

const day=86400000
const snap=(id,title,bits)=>({kind:'snapshot',id,slug:id,title:{zh:title,en:title,ko:title,ja:title,tr:title},
  info:{id,title,category:'buttons',author:'author',tags:[],image:true,count:1},document:snapshotDocument({id,title,category:'buttons',author:'author',tags:[],image:true,count:1})})
const work=(id,kind,overrides={})=>{const title='Creator '+id;return {kind:'creator',id,slug:id,title:{zh:title,en:title,ko:title,ja:title,tr:title},work:{id,kind,origin:'original',title,credit:'Maker',author:'Maker',description:'',tags:'',category:'buttons',
  source:'mirror',changes:'',license:'MIT',format:'html',ai:true,published:Date.now(),picture:false,creator:'u1',...overrides}}}

test('声明事实位图和许可映射只覆盖已知字段',()=>{
  const bits=declaredDetails('MIT',['react','next','tailwindcss','framer-motion','gsap','three'])
  for(const key of ['react','next','tailwind','motion','gsap','three','mit'])assert.ok(hasFlag(bits,key),key)
  assert.ok(!hasFlag(bits,'vue'))
  assert.equal(licenseKey('Apache-2.0'),'apache')
  assert.equal(licenseKey('CC BY 4.0'),'ccby')
  assert.equal(licenseKey('CC0 1.0'),'cc0')
  assert.equal(licenseKey('reference'),'reference')
  assert.equal(licenseKey(''),'unreported')
  assert.equal(licenseKey('custom terms'),'other')
  assert.equal(licenseKey(null),undefined)
  assert.equal(declaredDetails('',[]),flag('unreported'))
  assert.equal(declaredDetails('MIT',['react@19','@radix-ui/react-dialog']),flag('mit')|flag('react'))
})

test('高级筛选按枚举校验 URL，支持组内或与组间且，并隐藏无数据项',()=>{
  const parsed=parseDiscoveryFilters({stack:'VUE, vapor, react,react',effect:'motion,three,wat',license:'MIT,unknown'})
  assert.deepEqual(parsed,{stack:['react','vue'],effect:['motion','three'],license:['mit']})
  assert.equal(activeDiscoveryFilters(parsed),5)
  assert.equal(parseDiscoveryFilters({stack:'__proto__'}).stack.length,0)
  assert.deepEqual(encodeDiscoveryFilters(parsed),{stack:'react,vue',effect:'motion,three',license:'mit'})
  const next=toggleDiscoveryValue(parsed,'stack','next')
  assert.deepEqual(next.stack,['react','next','vue'])
  assert.deepEqual(toggleDiscoveryValue(next,'stack','vue').stack,['react','next'])
  assert.ok(sameDiscoveryFilters(parseDiscoveryFilters(encodeDiscoveryFilters(next)),next))

  const bits=new Map([
    ['a',declaredDetails('MIT',['react','framer-motion'])],
    ['b',declaredDetails('',['next'])],
  ])
  const glass=collection.find(entry=>entry.kind==='glass')
  const creator=work('creator-a','component',{license:'Apache-2.0',format:'html'})
  const rows=[...glass?[glass]:[],creator,snap('a','React motion',bits.get('a')),snap('b','Next item',bits.get('b'))]
  assert.deepEqual(factsOf(rows[0],bits).stack,['react'])
  assert.deepEqual(factsOf(rows[1],bits),{stack:['html'],effect:[],license:['apache']})
  assert.deepEqual(factsOf(rows[2],bits),{stack:['react'],effect:['motion'],license:['mit']})
  assert.equal(factsOf(rows[3],bits).license[0],'unreported')
  assert.ok(matchesDiscovery(factsOf(rows[2],bits),parsed))
  assert.ok(matchesDiscovery(factsOf(rows[0],bits),{stack:['react'],effect:[],license:[]}))

  const scoped=filterDiscovery(rows,{stack:['react'],effect:[],license:[]},bits)
  assert.equal(scoped.rows.length,3)
  assert.equal(scoped.counts.stack.react,3)
  assert.equal(scoped.counts.stack.next,1)
  assert.equal(scoped.counts.effect.motion,1)
  const both=filterDiscovery(rows,{stack:['react'],effect:['motion'],license:[]},bits)
  assert.deepEqual(both.rows.map(row=>row.id),['a'])
  assert.equal(both.counts.stack.react,1)
  assert.equal(both.counts.stack.next??0,0)
  const options=factOptions(both.counts,{stack:['react'],effect:['motion'],license:[]})
  assert.deepEqual(options.effect.map(row=>row.value),['motion'])
  const available=availableDiscoveryFilters({stack:['react','vue','html'],effect:['motion','gsap'],license:['mit','cc0']},rows,bits)
  assert.deepEqual(available,{stack:['react','html'],effect:['motion'],license:['mit']})
  assert.deepEqual(tightenPreferences({version:1,enabled:true,focus:'balanced',dismissed:['a','a']}).dismissed,['a'])
})

test('空关键词返回全量轻量目录，供高级筛选组合，有关键词时仍只返回命中项',()=>{
  const visible=collection.filter(entry=>entry.kind!=='scene')
  const inspiration=work('creator-idea','inspiration')
  const component=work('creator-ui','component')
  const posts=indexCreators([component,inspiration])
  const snapshot=snap('21st-aaaaaaaaaaaaaaaaaaaa','Waveform panel',declaredDetails('MIT',['react']))
  const all=searchCatalog('',[...visible,collection.find(entry=>entry.kind==='scene')],posts,[snapshot])
  assert.ok(all.library.some(row=>row.kind==='glass'))
  assert.equal(all.library.filter(row=>row.kind==='snapshot').length,1)
  assert.ok(all.library.some(row=>row.id==='creator-ui'))
  assert.ok(all.scenes.length>0)
  assert.ok(all.ideas.some(row=>row.id==='creator-idea'))
  assert.equal(all.scores.size,0)
  const found=searchCatalog('waveform panel',visible,posts,[snapshot])
  assert.deepEqual(found.library.filter(row=>row.kind==='snapshot').map(row=>row.id),[snapshot.id])
  assert.equal(searchCatalog('no-such-ui-term-zz',visible,posts,[snapshot]).library.length,0)
})

test('推荐控制仅本地隐藏与重排，关闭后恢复服务器顺序，状态可撤销且有界',()=>{
  const rows=[
    {item:{id:'pin'},reason:'pin',fresh:false},
    {item:{id:'style'},reason:'style',fresh:false},
    {item:{id:'fresh'},reason:'topic',fresh:true},
    {item:{id:'purpose'},reason:'purpose',fresh:false},
  ]
  const base=defaultRecommendationPreferences()
  assert.deepEqual(applyRecommendationControls(rows,{...base,dismissed:['style','fresh']}).items.map(row=>row.item.id),['pin','purpose'])
  assert.equal(applyRecommendationControls(rows,{...base,dismissed:['style','fresh'],enabled:false}).hidden,0)
  assert.deepEqual(applyRecommendationControls(rows,{...base,dismissed:['style'],enabled:false}).items.map(row=>row.item.id),['pin','style','fresh','purpose'])
  assert.deepEqual(applyRecommendationControls(rows,{...base,focus:'fresh'}).items.map(row=>row.item.id),['pin','fresh','style','purpose'])
  assert.deepEqual(applyRecommendationControls(rows,{...base,focus:'style',dismissed:['pin']}).items.map(row=>row.item.id),['style','purpose','fresh'])
  const cleaned=parseRecommendationPreferences({enabled:false,focus:'unknown',dismissed:['ok','ok',null,42,'x'.repeat(193),...Array.from({length:90},(_,i)=>'id-'+i)]})
  assert.equal(cleaned.enabled,false)
  assert.equal(cleaned.focus,'balanced')
  assert.equal(cleaned.dismissed.length,60)
  assert.equal(new Set(cleaned.dismissed).size,60)
  assert.equal(cleaned.dismissed[0],'ok')
})

test('相关推荐去重兜底不吞掉表情标题，新作窗口不提升未来时间，损坏规则安全降级',()=>{
  const now=Date.UTC(2026,11,15)
  function row(id,title,offset=0,author='author-'+id){
    return {id,title,author,kind:'component',source:'21st',category:'按钮',
      snapshot:{id,title,category:'buttons',author,tags:[],count:1,importedAt:offset==null?undefined:now+offset*day}}
  }
  const matcher=buildRelatedIndex([
    row('origin','🎛️'),row('spark','✨',-1,'one'),row('moon','🌙',-2,'two'),row('future','🚀',4,'three'),
  ])
  const policy={window:14,strict:false,version:0}
  const found=matcher.match('origin',{now,policy})
  assert.ok(found.some(item=>item.target.r.id==='spark'))
  assert.ok(found.some(item=>item.target.r.id==='moon'))
  const future=found.find(item=>item.target.r.id==='future')
  assert.equal(future?.fresh,false)
  assert.ok(!matcher.match('origin',{now,policy,sort:'new'}).some(item=>item.target.r.id==='future'))
  const robust=matcher.match('origin',{now,policy:{window:999,strict:'yes',version:'bad'},
    pins:['spark','spark',null,{}],exclude:['moon',null,'x'.repeat(300)],explain:true})
  assert.equal(robust[0].target.r.id,'spark')
  assert.ok(!robust.some(item=>item.target.r.id==='moon'))
  assert.ok(robust.every(item=>item.signals.length===10))
})

test('五种语言的高级筛选文案没有分隔符残留，每个筛选项都有译文',()=>{
  for(const locale of ['zh','en','ko','ja','tr']){
    const text=filterLabels(locale)
    for(const value of Object.values(text)){
      assert.equal(typeof value,'string')
      assert.ok(value.length>0,locale)
      assert.ok(!value.includes('|'),locale+' '+value)
    }
    for(const key of ['advanced','open','close','stack','effect','license','experiment','clear','relax','relaxOne','react','next','tailwind','html','vue','motion','gsap','three','mit','apache','cc0','ccby','reference','unreported','other'])
      assert.ok(text[key],locale+' '+key)
    const one=formatRelaxSuggestion(locale,'GSAP',1)
    const many=formatRelaxSuggestion(locale,'GSAP',3)
    for(const line of [one,many]){
      assert.ok(line.includes('GSAP'),locale+' '+line)
      assert.ok(!line.includes('{name}')&&!line.includes('{n}')&&!line.includes('|'),locale+' '+line)
    }
    assert.ok(one.includes('1'),locale+' '+one)
    assert.ok(many.includes('3'),locale+' '+many)
  }
  assert.equal(formatRelaxSuggestion('en','GSAP',1),'Remove “GSAP” to see 1 result')
  assert.equal(formatRelaxSuggestion('en','GSAP',3),'Remove “GSAP” to see 3 results')
  assert.equal(formatRelaxSuggestion('zh','动效与渲染',3),'移除「动效与渲染」可看到 3 个结果')
})

test('搜索无结果时的放宽建议：有解稳定选一项且数量与点击后一致，无解与统计不完整不提示',()=>{
  const snapWith=(id,title,category,image)=>({kind:'snapshot',id,slug:id,title:{zh:title,en:title,ko:title,ja:title,tr:title},
    info:{id,title,category,author:'author',tags:[],image,count:1},document:snapshotDocument({id,title,category,author:'author',tags:[],image,count:1})})
  const bits=new Map([
    ['s-react-mit-1',declaredDetails('MIT',['react'])],
    ['s-react-mit-2',declaredDetails('MIT',['react'])],
    ['s-react-mit-3',declaredDetails('MIT',['react'])],
    ['s-vue-gsap-button',declaredDetails('MIT',['vue','gsap'])],
    ['s-vue-three-card',declaredDetails('Apache-2.0',['vue','three'])],
    ['s-nopreview-1',declaredDetails('MIT',['react'])],
  ])
  const entries=[
    snapWith('s-react-mit-1','Glass button 1','buttons',true),
    snapWith('s-react-mit-2','Glass button 2','buttons',true),
    snapWith('s-react-mit-3','Glass button 3','buttons',true),
    snapWith('s-vue-gsap-button','Vue gsap button','buttons',true),
    snapWith('s-vue-three-card','Vue three card','cards',true),
    snapWith('s-nopreview-1','Plain form','forms',false),
    work('creator-html-1','component',{category:'buttons',license:'MIT',format:'html'}),
  ]
  const applyTarget=(state,target)=>({
    ...state,
    group:target==='group'?'all':state.group,
    category:target==='category'?undefined:state.category,
    preview:target==='preview'?false:state.preview,
    discovery:target==='effect'||target==='license'||target==='stack'?{...state.discovery,[target]:[]}:state.discovery,
  })
  const actualCount=(state,list=entries,factMap=bits)=>{
    const base=buildGrid(list,state.group,state.category,'featured',[],[],true,state.preview).filtered
    return activeDiscoveryFilters(state.discovery)>0?filterDiscovery(base,state.discovery,factMap).rows.length:base.length
  }

  // 1. 多项可选时按释放结果数最多优先，且数量与实际过滤一致
  const multi={
    query:'button',entries,group:'all',category:'buttons',preview:false,
    discovery:{stack:['react'],effect:['gsap'],license:['mit']},facts:bits,complete:true,
  }
  assert.equal(actualCount(multi),0)
  const picked=suggestFilterRelaxation(multi)
  assert.deepEqual(picked,{target:'effect',count:3})
  assert.equal(actualCount(applyTarget(multi,picked.target)),picked.count)

  // 2. 释放结果数相同时按 relaxOrder 稳定打破平局，不受条目顺序影响
  const tied={
    query:'button',entries,group:'all',category:'buttons',preview:false,
    discovery:{stack:['html'],effect:['gsap'],license:['mit']},facts:bits,complete:true,
  }
  assert.equal(actualCount(tied),0)
  const tieA=suggestFilterRelaxation(tied)
  const tieB=suggestFilterRelaxation({...tied,entries:[...entries].reverse()})
  assert.deepEqual(tieA,{target:'effect',count:1})
  assert.deepEqual(tieB,tieA)
  assert.ok(relaxOrder.indexOf('effect')<relaxOrder.indexOf('stack'))
  assert.equal(actualCount(applyTarget(tied,tieA.target)),tieA.count)

  // 3. 多值组（effect: gsap + three）移除整组后计数与实际一致
  const multiValue={
    query:'button',entries,group:'all',category:'buttons',preview:false,
    discovery:{stack:['react'],effect:['gsap','three'],license:['mit']},facts:bits,complete:true,
  }
  const multiPick=suggestFilterRelaxation(multiValue)
  assert.deepEqual(multiPick,{target:'effect',count:3})
  assert.equal(actualCount(applyTarget(multiValue,multiPick.target)),multiPick.count)

  // 4. 仅预览筛选挡住结果时建议移除 preview；同时开启 preview 时不建议会连带清空 preview 的 group
  const previewBlocked={
    query:'form',entries,group:'21st',category:'forms',preview:true,
    discovery:{stack:[],effect:[],license:[]},facts:bits,complete:true,
  }
  const previewPick=suggestFilterRelaxation(previewBlocked)
  assert.deepEqual(previewPick,{target:'preview',count:1})
  assert.equal(actualCount(applyTarget(previewBlocked,previewPick.target)),previewPick.count)

  const previewNoSingle={
    query:'form',entries:[work('creator-only-form','component',{category:'forms',license:'MIT',format:'html'})],
    group:'21st',category:'forms',preview:true,
    discovery:{stack:[],effect:[],license:[]},facts:bits,complete:true,
  }
  assert.equal(suggestFilterRelaxation(previewNoSingle),null)

  // 5. 分类（category）与来源（group）放宽：含仅放宽来源有解、放宽分类仍无解的用例
  const categoryBlocked={
    query:'card',entries,group:'creator',category:'cards',preview:false,
    discovery:{stack:[],effect:[],license:[]},facts:bits,complete:true,
  }
  const categoryPick=suggestFilterRelaxation(categoryBlocked)
  assert.deepEqual(categoryPick,{target:'category',count:1})
  assert.equal(actualCount(applyTarget(categoryBlocked,categoryPick.target)),categoryPick.count)

  const onlyGroupEntries=[snapWith('s-card-only','Card only','cards',true)]
  const onlyGroupSolves={
    query:'card',entries:onlyGroupEntries,group:'creator',category:'cards',preview:false,
    discovery:{stack:[],effect:[],license:[]},facts:bits,complete:true,
  }
  assert.equal(actualCount(onlyGroupSolves,onlyGroupEntries),0)
  assert.equal(actualCount(applyTarget(onlyGroupSolves,'category'),onlyGroupEntries),0)
  const onlyGroupPick=suggestFilterRelaxation(onlyGroupSolves)
  assert.deepEqual(onlyGroupPick,{target:'group',count:1})
  assert.equal(actualCount(applyTarget(onlyGroupSolves,onlyGroupPick.target),onlyGroupEntries),onlyGroupPick.count)

  // 6. 无解：空关键词、空命中、任意单项移除仍为 0，以及当前已有结果时均返回 null
  assert.equal(suggestFilterRelaxation({...multi,query:''}),null)
  assert.equal(suggestFilterRelaxation({...multi,query:'   '}),null)
  assert.equal(suggestFilterRelaxation({...multi,entries:[]}),null)
  assert.equal(suggestFilterRelaxation({
    query:'form',entries,group:'creator',category:'forms',preview:false,
    discovery:{stack:['vue'],effect:['three'],license:[]},facts:bits,complete:true,
  }),null)
  assert.equal(suggestFilterRelaxation({
    query:'button',entries,group:'all',category:'buttons',preview:false,
    discovery:{stack:['react'],effect:[],license:['mit']},facts:bits,complete:true,
  }),null)

  // 7. 统计不完整 / 加载中 / 资源访问失败 / 以图搜图（complete: false）时不返回猜测数字
  assert.equal(suggestFilterRelaxation({...multi,complete:false}),null)
  assert.equal(suggestFilterRelaxation({...previewBlocked,complete:false}),null)

  // 8. 视觉详情接口返回 200 但省略了过期快照条目时，必须隐藏建议避免误报数量
  const sameNameSnapshots=[
    snapWith('s-same-react','Pulse Button','buttons',true),
    snapWith('s-same-vue-gsap','Pulse Button','buttons',true),
    snapWith('s-same-react-gsap-stale','Pulse Button','buttons',true),
  ]
  const partialFactMap=new Map([
    ['s-same-react',declaredDetails('MIT',['react'])],
    ['s-same-vue-gsap',declaredDetails('MIT',['vue','gsap'])],
    // 第三条 s-same-react-gsap-stale（实际为 React + GSAP）因过期被视觉索引省略，未出现在 200 响应中
  ])
  const staleSnapshotState={
    query:'Pulse Button',entries:sameNameSnapshots,group:'all',category:undefined,preview:false,
    discovery:{stack:['react'],effect:['gsap'],license:[]},facts:partialFactMap,complete:true,
  }
  assert.equal(actualCount(staleSnapshotState,sameNameSnapshots,partialFactMap),0)
  assert.equal(suggestFilterRelaxation(staleSnapshotState),null)
  // 补齐第三条快照详情后，React + GSAP 实际命中 1 条，不会误报放宽建议
  const completeFactMap=new Map([
    ...partialFactMap,
    ['s-same-react-gsap-stale',declaredDetails('MIT',['react','gsap'])],
  ])
  assert.equal(actualCount(staleSnapshotState,sameNameSnapshots,completeFactMap),1)
  assert.equal(suggestFilterRelaxation({...staleSnapshotState,facts:completeFactMap}),null)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {declaredDetails,flag,hasFlag} from '../../liquid-glass/src/site/collection/search-meta.ts'
import {
  activeDiscoveryFilters,availableDiscoveryFilters,encodeDiscoveryFilters,factOptions,factsOf,filterDiscovery,
  licenseKey,matchesDiscovery,parseDiscoveryFilters,sameDiscoveryFilters,toggleDiscoveryValue,
} from '../../liquid-glass/src/site/collection/search-filters.ts'
import {
  applyRecommendationControls,defaultRecommendationPreferences,parseRecommendationPreferences,tightenPreferences,
} from '../../liquid-glass/src/site/collection/search-preferences.ts'
import {filterLabels} from '../../liquid-glass/src/site/collection/search-filter-labels.ts'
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
    for(const key of ['advanced','open','close','stack','effect','license','experiment','clear','react','next','tailwind','html','vue','motion','gsap','three','mit','apache','cc0','ccby','reference','unreported','other'])
      assert.ok(text[key],locale+' '+key)
  }
})

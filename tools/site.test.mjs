import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {PAGES} from '../liquid-glass/src/docs/directory.ts'
import {FONT_FAMILIES,FONT_KEY,FONT_SIZES,FONT_SIZE_KEY,LOCALES,brand,fontFamilyFrom,fontSizeFrom} from '../liquid-glass/src/site/i18n.ts'
import {headScript} from '../liquid-glass/src/site/head-script.ts'
import {UI} from '../liquid-glass/src/site/ui.ts'
import {RELEASES,changelogGroups} from '../liquid-glass/src/docs/content.ts'
import {pageSource,sourceHref} from '../liquid-glass/src/site/contribute.ts'

const root=new URL('../liquid-glass/src/',import.meta.url)
test('两种语言的开发状态徽章均指向对应语言的站点日志',()=>{
  for(const [locale,file,status] of [['zh','README.md','开发中'],['en','README.en.md','In development']]){
    const readme=readFileSync(new URL('../'+file,import.meta.url),'utf8')
    const log='liquid-glass/public/'+(locale==='zh'?'':'en/')+'changelog.md'
    const badge='docs/images/badges/development-'+locale+'.svg'
    const label=brand(locale)+' · '+status
    const anchor=readme.split('<a href="'+log+'">')[1]?.split('</a>')[0]
    assert.ok(anchor?.includes('src="'+badge+'"')&&anchor.includes('alt="'+label+'"'),file)
    const svg=readFileSync(new URL('../'+badge,import.meta.url),'utf8')
    assert.ok(svg.includes('aria-label="'+label+'"'))
    assert.doesNotMatch(svg,/\d+\.\d+\.\d+/)
  }
})

test('五语日志按日期列出天鹅 UI 的开发记录，上游保留独立版本号',()=>{
  const groups=changelogGroups(RELEASES)
  const site=groups.filter(g=>g.source==='site')
  const glass=groups.filter(g=>g.source==='glass')
  assert.ok(site.length&&glass.length)
  const ids=[...groups.map(g=>g.id),...RELEASES.map(r=>r.anchor)]
  assert.equal(new Set(ids).size,ids.length)
  for(const group of groups){
    assert.ok(group.releases.every(r=>r.source===group.source))
    if(group.source==='site')assert.ok(group.releases.every(r=>r.date===group.label && !/^v\d/.test(r.anchor)))
    else assert.ok(group.releases.every(r=>r.anchor==='v'+r.version))
  }
  for(const locale of LOCALES){
    const path='../public/'+(locale==='zh'?'':locale+'/')+'changelog.md'
    const md=readFileSync(new URL(path,root),'utf8')
    const [updates,history]=md.split('## Liquid Glass UI · '+glass[0].label)
    assert.ok(history?.includes('### v'+glass[0].releases[0].version+' — '),locale)
    for(const day of site)assert.ok(updates.includes('## '+brand(locale)+' · '+day.label),locale)
    assert.doesNotMatch(updates,/^#{2,3}\s+v\d+\./m)
  }
})

test('公开页面的改进入口均有对应源码，译文指向本语言',()=>{
  for(const locale of LOCALES) {
    const prefix=locale==='zh'?'':'/'+locale
    for(const path of ['/','/community','/sites','/inspiration','/components','/components/button','/components/21st','/ai/llms','/privacy','/copyright','/sponsors','/changelog','/admin','/dashboard',...PAGES.map(p=>'/docs/'+p.slug)]) {
      const source=pageSource(prefix+path+'/',locale)
      assert.ok(existsSync(new URL(source,root)),locale+path+' → '+source)
      if(path.startsWith('/docs/') && source.startsWith('docs/'+locale+'/')){
        const body=readFileSync(new URL(source,root),'utf8')
        const slug=path.slice(6)
        assert.ok(body.includes("'"+slug+"'")||body.includes('"'+slug+'"'),slug+' missing from '+source)
      }
    }
  }
})

test('贡献链接不带搜索内容、站内账号、路由参数或哈希',()=>{
  for(const path of ['/community?user=private','/docs/private','/en/sites?project=private#private','/components/private','/private','/__proto__']) {
    const url=new URL(sourceHref(path,'zh'))
    assert.equal(url.origin,'https://github.com')
    assert.ok(url.pathname.startsWith('/ithtelab/swan-ui/blob/main/liquid-glass/src/'))
    assert.equal(url.search+url.hash,'')
    assert.ok(!url.href.includes('private'))
  }
})

test('字体与字号偏好覆盖五语词条、校验回退及防闪烁脚本',()=>{
  assert.equal(fontFamilyFrom('serif'),'serif')
  assert.equal(fontFamilyFrom('mono'),'mono')
  assert.equal(fontFamilyFrom('system'),'system')
  assert.equal(fontFamilyFrom('default'),'default')
  assert.equal(fontFamilyFrom('unknown'),'default')
  assert.equal(fontFamilyFrom(null),'default')
  assert.equal(fontSizeFrom('compact'),'compact')
  assert.equal(fontSizeFrom('comfortable'),'comfortable')
  assert.equal(fontSizeFrom('default'),'default')
  assert.equal(fontSizeFrom('huge'),'default')
  assert.equal(fontSizeFrom(undefined),'default')

  const script=headScript()
  assert.ok(script.startsWith('(function(){try{var t=localStorage'))

  for(const locale of LOCALES){
    const typo=UI[locale].typography
    assert.ok(typo.label&&typo.font&&typo.size,locale)
    for(const family of FONT_FAMILIES)assert.ok(typo.fonts[family],locale+':'+family)
    for(const size of FONT_SIZES)assert.ok(typo.sizes[size],locale+':'+size)
  }
})

test('首屏仅在前台和工作台应用有效的字体与字号，不影响运营后台',()=>{
  function initial(pathname,font,size){
    const attrs={}
    const values=new Map([[FONT_KEY,font],[FONT_SIZE_KEY,size]])
    runInNewContext(headScript(),{
      location:{pathname},
      localStorage:{getItem:key=>values.get(key)??null},
      matchMedia:()=>({matches:false}),
      document:{documentElement:{style:{},setAttribute:(key,value)=>{attrs[key]=value}},addEventListener(){}},
    })
    return attrs
  }
  for(const path of ['/','/en/components','/dashboard']){
    assert.deepEqual(initial(path,'serif','comfortable'),{'data-theme':'light','data-font':'serif','data-font-size':'comfortable'})
  }
  for(const path of ['/admin','/admin/'])assert.deepEqual(initial(path,'mono','compact'),{'data-theme':'light'})
  assert.deepEqual(initial('/dashboard','unknown','huge'),{'data-theme':'light'})
  assert.deepEqual(initial('/dashboard','default','default'),{'data-theme':'light'})
})

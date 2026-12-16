import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {PAGES} from '../liquid-glass/src/docs/directory.ts'
import {LOCALES} from '../liquid-glass/src/site/i18n.ts'
import {pageSource,sourceHref} from '../liquid-glass/src/site/contribute.ts'

const root=new URL('../liquid-glass/src/',import.meta.url)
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

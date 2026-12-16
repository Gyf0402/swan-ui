import test from 'node:test'
import assert from 'node:assert/strict'
import { workFields } from '../src/studio-content.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const fields=input=>workFields(input,false,false,check)
const stable=input=>{
  const first=fields(input)
  assert.deepEqual(fields(first),first)
  assert.deepEqual(fields(fields(first)),first)
  return first
}

test('规范化后的标签与中文来源可重复保存且不会继续增长',()=>{
  const tags=Array.from({length:6},(_,i)=>String(i).repeat(21)).join(',')
  assert.equal(tags.length,131)
  assert.equal(stable({tags}).tags.length,136)
  const source='https://example.org/'+'天'.repeat(71)
  assert.equal(source.length,91)
  assert.equal(stable({source}).source.length,659)
})

test('标签按去重后的内容和紧凑分隔符计长，保留标签数量与单项限制',()=>{
  assert.equal(stable({tags:' UI，UI、组件 #按钮\n组件 '}).tags,'UI, 组件, 按钮')
  const tags=Array.from({length:6},(_,i)=>String(i).repeat(i===5?20:22)).join(',')
  assert.equal(tags.length,135)
  assert.equal(stable({tags}).tags.length,140)
  for(const invalid of [tags+'x','a'.repeat(23),'a,b,c,d,e,f,g','a\u0000b',' '.repeat(141)]){
    assert.throws(()=>fields({tags:invalid}))
  }
  assert.throws(()=>fields({tags:[]}))
})

test('来源按规范化网址的可读长度校验，编码后仍保持同一边界',()=>{
  const source='https://example.org/'+'天'.repeat(630)
  assert.equal(source.length,650)
  stable({source})
  stable({source:new URL(source).href})
  stable({source:'https://example.org/天%20空?name=天#片段'})
  stable({source:'https://example.org/天%not-an-escape'})
  stable({source:'https://example.org/%E0%A4/天'})
  stable({origin:'remix',source:'/community?item=sw-'+'a'.repeat(20)})
  for(const invalid of [source+'天',new URL(source+'天').href,'https://example.org/'+'a'.repeat(631),
    'javascript:open()','http://example.org/','https://127.0.0.1/','https://test.local/',
    'https://user@example.org/','https://example.org:8443/']){
    assert.throws(()=>fields({source:invalid}))
  }
})

test('历史网址的国际化域名、补斜杠与局部异常转义仍能重复保存',()=>{
  for(const source of [
    'https://例子.org/'+'a'.repeat(635),
    'https://example.org?'+'a'.repeat(630),
    'https://example.org/'+'天'.repeat(71)+'%',
    'https://example.org/'+'天'.repeat(71)+'%E0%A4',
  ]){
    assert.ok(source.length<=650)
    const stored=new URL(source).href
    assert.ok(stored.length>650)
    assert.equal(stable({source:stored}).source,stored)
    assert.equal(stable({source}).source,stored)
  }
})

test('已在 650 字符内的规范网址不会因 Unicode 域名展开被拒绝',()=>{
  const source='https://xn--j50iaaaaaaa.org/'+'a'.repeat(622)
  assert.equal(source.length,650)
  assert.equal(new URL(source).href,source)
  assert.equal(stable({source}).source,source)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { canonical, validateMeta, builtin, find, inspect, conflicts, compile } from './community.mjs'
import { writeProject, readProject } from '../liquid-glass/src/site/space/lab-project.ts'
import { cpSync, mkdirSync, mkdtempDisposableSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const source=JSON.parse(readFileSync(new URL('../content/sources/wai-slider-pattern.json',import.meta.url)))
const { rows }=inspect()
const example=rows.find(r=>r.slug==='step-scrubber')

test('组件允许可选的英文说明，导入工程只含源码', t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),'swan-guide-'))
  t.after(()=>temp.remove())
  const base=temp.path
  const dir=join(base,'components','step-scrubber')
  mkdirSync(join(base,'content','sources'),{recursive:true})
  cpSync(new URL('../components/step-scrubber/',import.meta.url),dir,{recursive:true})
  const english=join(dir,'README.en.md')
  const project=()=>inspect(base).rows.find(item=>item.slug==='step-scrubber').project
  writeFileSync(english,'How to try the component. '.repeat(5))
  assert.deepEqual(project(),example.project)
  writeFileSync(english,' ')
  assert.throws(project,/英文 README/)
  unlinkSync(english)
  assert.deepEqual(project(),example.project)
  writeFileSync(join(dir,'other.md'),'extra')
  assert.throws(project,/组件目录只放/)
})

test('站内检索复用五语、登录同义词与实际示例',()=>{
  for(const word of ['登录','登入','login','denglu']) {
    const hits=find(rows,word)
    assert.ok(hits.some(h=>h.row.slug==='glass-sign-in'))
  }
  assert.equal(find(rows,'step-scrubber')[0].row,example)
  assert.equal(find(rows,'章节进度条')[0].row,example)
  assert.ok(find(rows,'潮汐里').some(h=>h.row.slug==='site-tide'))
  assert.ok(find(rows,'安装').some(h=>h.row.slug==='installation'))
})

test('规范化来源，去掉营销参数，保留决定内容的查询参数',()=>{
  assert.equal(canonical(source.url+'?utm_medium=a#demo'),canonical(source.url))
  assert.equal(canonical('https://WWW.example.org/one/?z=b&a=c'),canonical('https://example.org/one?a=c&z=b'))
  assert.notEqual(canonical('https://example.org/item?name=a'),canonical('https://example.org/item?name=b'))
  assert.equal(find(rows,source.url+'?ref=other').length,1)
  assert.match(conflicts(rows,{slug:'new-link',names:[],links:[source.url+'?fbclid=xx']}),/来源重复/)
  assert.match(conflicts(builtin(),{slug:'another',names:[],links:['https://magicui.design/docs/components/orbiting-circles/']}),/来源重复/)
})

test('已有实现、大小写与分隔符变化、相同入口均给出原路径',()=>{
  assert.match(conflicts(builtin(),{slug:'GlassButton',names:[]}),/components\/button/)
  assert.match(conflicts(builtin(),{slug:'new-slider',names:['Range Slider']}),/components\/slider/)
  assert.match(conflicts(rows,{...example,slug:'another',name:'Another',names:['新名字']}),/入口代码重复/)
})

test('来源类型、日期、授权和参数有误时拒收',()=>{
  for(const patch of [{checked:'2026-02-30'},{checked:'2999-01-01'},{url:'http://example.org/'},
    {tags:['ARIA','aria']},{license:'MIT'},{extra:1},{url:'https://example.org/?token=sample'}]){
    assert.throws(()=>validateMeta({...source,...patch},source.slug,'source'))
  }
  assert.throws(()=>validateMeta({...source,slug:'../../tmp'},'../../tmp','source'))
})

test('工作台工程保持可导入，组件模板通过实际编译器',async()=>{
  assert.deepEqual(readProject(writeProject(example.project)),example.project)
  const bundle=await compile(example)
  assert.ok(bundle.deps.includes('react'))
  assert.ok(bundle.css.includes('.swan-step-scrubber'))
})

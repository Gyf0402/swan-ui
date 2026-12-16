import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readSnapshot } from '../src/snapshot-reader.mjs'

async function fixture(t) {
  const base = await mkdtemp(join(tmpdir(), 'swan-reader-'))
  const root = join(base, '21st-components')
  await mkdir(root)
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 3 }))
  return {
    root,
    async put(path, data) {
      const file = join(root, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, typeof data === 'string' ? data : JSON.stringify(data))
      return file
    },
  }
}

test('JSONL 合并相对路径记录、组件详情和本地图片，跳过坏行与重复项', async t => {
  const { root, put } = await fixture(t)
  const index = { component_id: 712, component_slug: 'amber', user: {username:'lin'}, file_path:'data\\lin\\amber.json', category:'Cards' }
  const file = await put('index.jsonl', ['\uFEFF' + JSON.stringify(index), '', '{', JSON.stringify(index)].join('\r\n'))
  const preview = await put('data/lin/amber.webp', 'placeholder')
  await put('data/lin/amber.json', {
    component: {name:'Amber', description:'Simple card', license: {name:'MIT'}, code:'export const Amber = 1',
      tags: [{tag: {name:'Card'}}, {name:'Color'}], dependencies:{react:'19', clsx:'2'}},
    demo_code: 'export default function Demo() {}',
  })
  for (const path of [root, file]) {
    const { total, items, warnings } = await readSnapshot(path)
    assert.equal(total, 3)
    assert.equal(items.length, 1)
    const [item] = items
    assert.equal(item.id, '712')
    assert.equal(item.author, 'lin')
    assert.equal(item.title, 'Amber')
    assert.equal(item.description, 'Simple card')
    assert.equal(item.license, 'MIT')
    assert.equal(item.category, 'Cards')
    assert.equal(item.preview, preview)
    assert.deepEqual(item.dependencies, ['react','clsx'])
    assert.deepEqual(item.tags, ['Card','Color'])
    assert.deepEqual(item.files.map(f=>f.content), ['export const Amber = 1','export default function Demo() {}'])
    assert.ok(warnings.some(m=>m.includes('第 3 行')))
  }
})

test('21st v3 按作者目录读取 body，收录旧索引缺失的同名变体和空源码条目', async t => {
  const { root, put } = await fixture(t)
  const body = {
    name: 'button', title: 'Button', type: 'registry:ui', dependencies: ['motion'],
    files: [{ path: 'src/components/ui/button.tsx', content: 'export default function Button() {}' }],
  }
  await put('index.jsonl', { author: 'lin', slug: 'button', file: 'data/lin/button.json' })
  await put('data/lin/button.json', { body })
  await put('data/lin/button-alt.json', { body: { ...body, cssVars: { light: { accent: 'blue' } } } })
  await put('data/yun/cookies.json', { body: {
    name: 'cookies', title: 'Cookies', type: 'registry:ui', files: [{ path: 'cookies.tsx', content: ' \n' }],
  } })

  const { total, items, warnings } = await readSnapshot(root)
  assert.equal(total, 3)
  assert.equal(items.length, 3)
  const bySlug = Object.fromEntries(items.map(item => [item.id, item]))
  assert.equal(bySlug.button.author, 'lin')
  assert.equal(bySlug.button.title, 'Button')
  assert.deepEqual(bySlug.button.files, body.files)
  assert.deepEqual(bySlug.button.dependencies, ['motion'])
  const variant = bySlug['button-alt']
  assert.equal(variant.url, 'https://21st.dev/@lin/components/button-alt')
  assert.equal(variant.files[1].path, 'registry-config.json')
  assert.equal(JSON.parse(variant.files[1].content).cssVars.light.accent, 'blue')
  assert.equal(bySlug.cookies.url, 'https://21st.dev/@yun/components/cookies')
  assert.deepEqual(bySlug.cookies.files, [])
  assert.ok(warnings.some(message => message.includes('data/yun/cookies.json')))
})

test('读取注册表数组、文件映射和组件依赖，保留多作者的同名组件', async t => {
  const { root, put } = await fixture(t)
  await put('registry.json', { name:'demo', items:[
    {name:'Alpha', slug:'alpha', author:'A', files:[
      { path:'file/button.tsx', type:'registry:ui' },
      { path:'file/style.css', content:'.a { color: red }' },
    ], registryDependencies:['button','https://example.com/external.json'], dependencies:['motion','clsx']},
    {name:'Alpha', slug:'alpha', author:'B', files:{'ui/button.tsx':'export const b = 2'}, tags:'pill, input, pill'},
    {name:'Beta', author:'C', url:'https://21st.dev/@c/components/beta?x=2',preview:'https://example.com/image.png'},
  ]})
  await put('file/button.tsx', 'export const a = 1')
  const { items, total, warnings } = await readSnapshot(root)
  assert.equal(total, 3)
  assert.deepEqual(items.map(x=>x.author), ['A','B','C'])
  assert.deepEqual(items[0].dependencies,['motion','clsx','button'])
  assert.deepEqual(items[0].files, [{path:'file/button.tsx',content:'export const a = 1'},{path:'file/style.css',content:'.a { color: red }'}])
  assert.deepEqual(items[1].tags,['pill','input'])
  assert.equal(items[2].url, 'https://21st.dev/@c/components/beta')
  assert.equal(items[2].preview, undefined)
  assert.ok(warnings.some(m=>m.includes('只有目录信息')))
})

test('目录缺少索引时从作者与组件相对目录归并源码', async t => {
  const { root, put } = await fixture(t)
  await put('data/a/header/index.tsx', 'throw new Error("never execute this")')
  await put('data/a/header/styles.css', 'header { color: green }')
  await put('data/b/header.tsx', 'export const Header = 1')
  await put('data/c/badge.json', { code: 'export const C = 2' })
  await put('data/d/badge.json', { code: 'export const D = 2' })
  const { items } = await readSnapshot(root)
  assert.deepEqual(items.map(x=>x.author).sort(), ['a','b','c','d'])
  assert.deepEqual(items.find(x=>x.author==='a').files.map(x=>x.path).sort(), ['data/a/header/index.tsx','data/a/header/styles.css'])
  assert.deepEqual(items.find(x=>x.author==='c').title, 'badge')
})

test('多级目录索引用作者与 slug 匹配 JSON，纯路径记录也能读取', async t => {
  const { root, put } = await fixture(t)
  await put('archive/index.jsonl', [
    {id:'badge', author:'a', slug:'badge'},
    {id:'badge', author:'b', slug:'badge'},
    'data/c/button.tsx'
  ].map(v=>JSON.stringify(v)).join('\n'))
  await put('archive/data/a/badge.json', {data:{name:'Day',files:[{path:'badge.tsx'}]}})
  await put('archive/data/a/badge.tsx', 'export const A = 1')
  await put('archive/data/b/badge.json', {data:{name:'Night',code:'export const B = 2'}})
  await put('archive/data/c/button.tsx', 'export const Btn = 3')
  const { items, warnings } = await readSnapshot(root)
  assert.deepEqual(warnings,[])
  assert.deepEqual(items.map(i=>[i.author,i.title,i.files.length]), [['a','Day',1],['b','Night',1],['c','button',1]])
})

test('限制文件读取范围，跳过越界路径、链接、非组件文件与远程资源', async t => {
  const { root, put } = await fixture(t)
  const outside = await put('../external/other.tsx', 'external')
  await symlink(dirname(outside),join(root, 'outside'),process.platform === 'win32' ? 'junction' : 'dir')
  await put('.env', 'environment')
  await put('secret.tsx', 'sensitive')
  const file = await put('index.json', {
    name:'Safe', slug:'safe', files:['../external/other.tsx','..\\external\\other.tsx',outside,'outside/other.tsx',
      'secret.tsx','https://example.com/a.tsx',{path:'./.env',content:'ignored'},{path:'../bad.tsx',content:'injected'},
      {path:'good.tsx',content:'valid'}],
  })
  for (const path of [root, file]) {
    const { items } = await readSnapshot(path)
    assert.equal(items.length,1)
    assert.deepEqual(items[0].files,[{path:'good.tsx',content:'valid'}])
  }
})

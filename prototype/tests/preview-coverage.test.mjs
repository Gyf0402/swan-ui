import test from 'node:test'
import assert from 'node:assert/strict'
import {bundlePreview} from '../src/preview-bundle.mjs'

const snapshot = content => ({
  sourceId:'fixture',title:'Fixture',author:'Studio',category:'buttons',
  files:[{path:'src/components/ui/fixture.tsx',content}],
})

test('预览使用同包内部的 TypeScript 文件，支持泛型及唯一的文件别名',async()=>{
  const item=snapshot("import {title} from '@/shared/title';export default function Fixture(){return <button>{title}</button>}")
  item.files.push({path:'src/components/ui/fixture-utils/title.ts',content:"const identity = <T>(x:T):T=>x;export const title=identity('CheckedAlias')"})
  const before=JSON.stringify(item)
  assert.match((await bundlePreview(item)).code,/CheckedAlias/)
  assert.equal(JSON.stringify(item),before)
  item.files.push({path:'src/another/title.ts',content:"export const title='ambiguous'"})
  await assert.rejects(bundlePreview(item),/Unsupported import/)
})

test('预览为 HeroUI 和 Reshaped 载入已安装的 CSS',async()=>{
  const hero=snapshot("import '@heroui/styles/css';export { Button as default } from '@heroui/react'")
  const reshaped=snapshot("import 'reshaped/bundle.css';import 'reshaped/themes/slate/theme.css';export {Button as default} from 'reshaped/bundle'")
  reshaped.author='reshaped'
  const first=await bundlePreview(hero)
  assert.match(first.styles,/\.button\s*\{/)
  assert.doesNotMatch(first.styles,/@import ['"]tailwindcss['"]/)
  const second=await bundlePreview(reshaped)
  assert.match(second.styles,/--rs-color-brand:/)
})

test('只有固定的已安装样式可以解析，虚拟依赖仍限定在组件包内',async()=>{
  for (const path of ['@heroui/styles/../../server.mjs','reshaped/../package.json','fuse.js/../../server.mjs']) {
    await assert.rejects(bundlePreview(snapshot("export {default} from '"+path+"'")),/Unsupported import/)
  }
})

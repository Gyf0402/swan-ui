import test from 'node:test'
import assert from 'node:assert/strict'
import { bundlePreview, previewCache } from '../src/preview-bundle.mjs'
import { frames } from '../src/preview-frame.mjs'

function sample(content) {
  return {id:'component',sourceId:'sample',category:'buttons',title:'Sample',
    files:[{path:'src/components/ui/sample.tsx',content}]}
}

test('预览编译关联同包文件与 CSS，原始内容保持不变',async()=>{
  const item=sample(`import {sub} from "./helpers"
    import {cn} from "@/lib/utils"
    export default function Sample(){return <button className={cn('p-5',sub)}>Sample</button>}`)
  item.files.push({path:'src/components/ui/helpers.ts',content:"export const sub='text-fuchsia-600'"})
  const copy=JSON.stringify(item)
  const output=await bundlePreview(item)
  assert.equal(JSON.stringify(item),copy)
  assert.match(output.styles,/\.p-5\s*\{/)
  assert.match(output.styles,/\.text-fuchsia-600\s*\{/)
  assert.match(output.code,/Sample/)
})

test('预览只处理组件库内容和允许的依赖，遇到缺失文件会回退',async()=>{
  const render=previewCache(new Map())
  for(const path of ['node:fs','../../server.mjs','/unknown','https://example.com/lib.js']){
    const item=sample(`import tool from "${path}"; export default tool`)
    assert.equal(await render(item),null)
  }
  const item=sample('export default function Sample(){return <button>first</button>}')
  const first=render(item)
  assert.equal(first,render(item))
  item.files[0].content='export default function Sample(){return <button>second</button>}'
  assert.notEqual(first,render(item))
  assert.match((await render(item)).code,/second/)
})

test('预览文档中源文件内容不会提前关闭脚本或样式标签',async()=>{
  const item=sample('export default function Demo(){return <div>{"</script><script>extra()</script>"}</div>}')
  item.files.push({path:'styles.css',content:'div::after{content:"</style><script>extra()</script>"}'})
  const html=await frames({get:()=>undefined})(item,false)
  assert.equal(html.match(/<\/script>/gi).length,2)
  assert.equal(html.match(/<\/style>/gi).length,1)
  assert.doesNotMatch(html,/<\/style><script>extra/)
  assert.match(html,/extra\(\)/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {bundlePreview} from '../src/preview-bundle.mjs'
import {creatorModule,registry} from '../src/preview-registry.mjs'
import {adapter,adaptSource} from '../src/preview-adapter.mjs'
import {previewContext} from '../src/preview-adapter-context.mjs'

const file=(name,content)=>({path:'src/components/ui/'+name+'.tsx',content})
function item(content,sourceId='example',author='demo') {
  return {id:'fixture',sourceId,author,title:'Demo',category:'buttons',files:[file(sourceId,content)]}
}
function key(author,slug){
  return '21st-'+createHash('sha256').update(JSON.stringify([author,slug])).digest('hex').slice(0,20)
}

test('已知同作者模块按需解析，本条目文件优先，模块来源和路径必须匹配',async()=>{
  const dep=item("export function Modal(){return <aside>SameAuthorExample</aside>}",'modal','efferd')
  const sample=item("export { Modal as default } from '@/components/ui/modal'",'demo','efferd')
  const wanted=key('efferd','modal')
  let requests=0
  const aliases=registry(id=>{if(id===wanted){requests++;return dep}})
  assert.equal(requests,0)
  const result=await bundlePreview(sample,aliases)
  assert.match(result.code,/SameAuthorExample/)
  assert.equal(requests,1)
  assert.equal(creatorModule(aliases,{...sample,author:'other'},'modal'),undefined)
  assert.equal(creatorModule(aliases,dep,'modal'),undefined)
  sample.files.push(file('modal',"export function Modal(){return <div>OwnModuleFirst</div>}"))
  const local=await bundlePreview(sample,aliases)
  assert.match(local.code,/OwnModuleFirst/)
  assert.doesNotMatch(local.code,/SameAuthorExample/)
  dep.author='other'
  assert.equal(creatorModule(aliases,sample,'modal'),undefined)
  dep.author='efferd';dep.files.push(file('nested/modal','export const Modal=()=><aside/>'))
  assert.equal(creatorModule(aliases,sample,'modal'),undefined)
})

test('同名私有 utils 不会遮盖共享 cn 工具，原始文件不发生变化',async()=>{
  const demo=item("import {cn} from '@/lib/utils';import {label} from './helpers/utils';export default ()=><h2 className={cn('text-sm')}>{label}</h2>")
  demo.files.push(file('helpers/utils',"export const label='RetainPrivateName'"))
  const snapshot=structuredClone(demo)
  assert.match((await bundlePreview(demo)).code,/RetainPrivateName/)
  assert.deepEqual(snapshot,demo)
})

test('新旧 TanStack 表格版本同时可用，旧 VGPU 场景按需加载固定版本',async()=>{
  const oldTable=item("export {useReactTable,getCoreRowModel} from '@tanstack/react-table'")
  const newTable=item("export {createPaginatedRowModel,flexRender} from '@tanstack/react-table'")
  const camera=item("export {perspectiveCamera,orbitControls} from 'vgpu/scene'")
  const modern=item("export {perspective,orbit} from 'vgpu/scene'")
  for(const sample of [oldTable,newTable,camera,modern]){
    assert.ok((await bundlePreview(sample)).code.length>0)
  }
})

test('兼容层只修正有对应记录的重复导出，不变更原始源，网络模块仍然不可用',async()=>{
  const text='export function TextRewind(){return <p>Hello</p>}\nexport { TextRewind }'
  const demo=item(text,'text-rewind','kokonutd')
  assert.match((await bundlePreview(demo)).code,/Hello/)
  assert.equal(demo.files[0].content,text)
  assert.equal(adaptSource({...demo,author:'another'},'example',text,'example'),text)
  const unsupported=item("export { default } from 'https://example.org/missing.js'")
  await assert.rejects(bundlePreview(unsupported),/Unsupported import/)
})

test('可复用页面组合、二维码和已有动画时间轴，缺失入口不生成伪组件',async()=>{
  const cases=[
    item("export { AspectRatio as default } from '@/components/ui/aspect-ratio'"),
    item("export { create } from 'qrcode'"),
    item("export { Timegroup, useTimingInfo } from '@editframe/react'",'shader-dithering','framecn'),
    item("export { VariableFontHover } from '@/components/ui/variable-font-hover'",'m-variable-font-hover-1','cnippet-dev'),
  ]
  for(const sample of cases)assert.ok((await bundlePreview(sample)).code)
  await assert.rejects(bundlePreview({...item(''),files:[]}),/source/)
  await assert.rejects(bundlePreview(item("export {Timegroup} from '@editframe/react'")),/Unsupported import/)
})

test('预览上下文只向匹配的无外层组件添加画布、时间轴和路由',()=>{
  const ctx=(author,slug,src,manifest=false)=>previewContext(item(src,slug,author),src,manifest)
  const mesh="import {useFrame} from '@react-three/fiber';export function ParticleSphere({images}){return <mesh/>}"
  const scene=ctx('vaib215','cosmos-3d-orbit-gallery',mesh)
  assert.match(scene.setup,/preview-scene\.jsx/)
  assert.match(scene.setup,/swan:sample/)
  assert.doesNotMatch(ctx('vaib215','cosmos-3d-orbit-gallery',mesh+';const demo=<Canvas/>').setup,/preview-scene\.jsx/)
  assert.equal(ctx('other','cosmos-3d-orbit-gallery',mesh).setup,'')
  const movie='function Trial(){useCurrentFrame()}'
  assert.match(ctx('snapcn.dev','hero-launch',movie).setup,/preview-video\.jsx/)
  assert.doesNotMatch(ctx('snapcn.dev','hero-launch',movie,true).setup,/preview-video\.jsx/)
  assert.match(ctx('bhomikproductivitylab','a',"import {useNavigate} from 'react-router-dom'").setup,/MemoryRouter/)
  const button="import {TooltipTrigger} from '@/components/ui/tooltip'"
  assert.match(ctx('shadcnspace','foo',button).setup,/TooltipProvider/)
  assert.equal(ctx('shadcnspace','foo',button+';const a=<TooltipProvider/>').setup,'')
})

test('临时预览偏好与主站隔离，不把持久化接口或组件原文注入入口代码',async()=>{
  const source="export default function Demo(){return <div>{localStorage.getItem('example')}{window.localStorage.getItem('label')}</div>}"
  const demo=item(source)
  const preserved=structuredClone(demo)
  const {before,define}=previewContext(demo,source,false)
  assert.equal(define.localStorage,'window.__swanMemory')
  assert.equal(define['window.localStorage'],'window.__swanMemory')
  assert.doesNotMatch(before,/getItem|example/)
  const {code}=await bundlePreview(demo)
  assert.match(code,/__swanMemory/)
  assert.doesNotMatch(code,/localStorage\.getItem/)
  assert.deepEqual(demo,preserved)
  const setter='document.cookie = "theme=dark"'
  const theme=item(setter,'theme-switch','zweiundeins')
  assert.doesNotMatch(adaptSource(theme,'entry',setter,'entry'),/document\.cookie/)
  assert.equal(adaptSource({...theme,author:'other'},'entry',setter,'entry'),setter)
  assert.equal(theme.files[0].content,setter)
})

test('工作流使用 React Flow 13 变更集，仍保留作者的画布边界判断',async()=>{
  const text="import {applyNodeChanges,applyEdgeChanges,ReactFlow} from '@xyflow/react';"+
    "export function update(changes,g){const boundedChanges=changes.map(c=>bound(c));"+
    "const selected=changes.find(c=>c.selected);return [applyNodeChanges(boundedChanges, g.nodes),applyEdgeChanges(changes, g.edges),selected]}"
  const flow=item(text,'interactive-workflow-blueprint','automate_flows')
  const result=adaptSource(flow,'entry',text,'entry')
  assert.match(result,/changes\.toArray\(\)\.map\(c=>bound\(c\)\)/)
  assert.match(result,/new NodeChangeset\(boundedChanges\)\.applyTo\(g.nodes\)/)
  assert.match(result,/changes\.applyTo\(g.edges\)/)
  assert.equal(adaptSource({...flow,author:'other'},'entry',text,'entry'),text)
  assert.ok((await bundlePreview(flow)).code)
})

test('新适配依赖只解析指定入口，样例不写入原始组件内容',async()=>{
  const example=item('import {ThinkingOrb} from "thinking-orbs";export default AiOrb;function AiOrb({state}){return <ThinkingOrb state={state}/>}','ai-orb','konsstepnov')
  const original=structuredClone(example)
  assert.equal(previewContext(example,example.files[0].content,false).sample,true)
  assert.ok((await bundlePreview(example)).code)
  assert.deepEqual(example,original)
  await assert.rejects(bundlePreview(item('import "thinking-orbs/unapproved-entry"')),/Unsupported import/)
})

test('同一作者的上传组件只从已提供的模块恢复缩略图实现',async()=>{
  const dep=item('function FileThumbnail(){return <span>LocalThumbnail</span>}export function FileUpload(){return <FileThumbnail/>}','file-upload','extend-hq')
  const sample=item('import {FileThumbnail} from "@/components/ui/file-thumbnail";export function FileUpload(){return <FileThumbnail/>}','file-upload-2','extend-hq')
  const shared=registry(id=>id===key('extend-hq','file-upload')?dep:undefined)
  assert.match((await bundlePreview(sample,shared)).code,/LocalThumbnail/)
  dep.author='other'
  await assert.rejects(bundlePreview(sample,shared),/Unsupported import/)
})

test('主题卡重用本组件系统图中的既有亮色路径，缺图或图层不符不替代',()=>{
  const example=item('export function ThemeToggle(){}','theme-toggle','campsite')
  const name='@/components/ui/light-theme'
  assert.equal(adapter(example,name),undefined)
  example.files.push(file('system-theme','<g mask="url(#mask1_77_39)"><path fill="#F5F5F5" d="M0 0L2 2"/></g>'))
  assert.match(adapter(example,name),/LightTheme.*M0 0L2 2/)
  assert.equal(adapter({...example,author:'other'},name),undefined)
  example.files[1].content='<g mask="url(#mask1_77_39)"><path fill="#F5F5F5"/><image/></g>'
  assert.equal(adapter(example,name),undefined)
})

test('需要图标组件的侧栏样例按同一作者的导出签名启用',async()=>{
  const src='export function SidebarWithTabs({navItems,renderContent}){const Icon=navItems[0].icon;return <main><Icon/>{renderContent(navItems[0].id)}</main>}'
  const sample=item(src,'sidebar-with-chrome-like-tabs','arunachalam')
  const ctx=previewContext(sample,src,false)
  assert.ok(ctx.sample)
  assert.match(ctx.setup,/meta.icons=/)
  assert.match(ctx.setup,/swan:sample/)
  assert.equal(previewContext({...sample,author:'other'},src,false).sample,false)
  assert.equal(previewContext(sample,'export default ()=>null',false).sample,false)
  assert.ok((await bundlePreview(sample)).code)
})

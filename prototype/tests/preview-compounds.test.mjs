import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import React from 'react'
import {build} from 'esbuild'

// Only compile this repository's adapter here. No external component source or
// untrusted JavaScript is evaluated by the test runner.
const built=await build({
  entryPoints:[fileURLToPath(new URL('../src/preview-compounds.jsx',import.meta.url))],
  bundle:true,write:false,platform:'node',format:'esm',jsx:'transform',
})
const {compound}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))

function parts(keys){
  return Object.fromEntries(keys.split(' ').map(key=>[key,function Fixture(){
    throw new Error('The adapter should never execute a fixture')
  }]))
}
function sample(author,slug,exports,name='default'){
  return compound({React,author,slug,exports,name})
}
function nodes(element){
  if(!React.isValidElement(element))return []
  return [element,...React.Children.toArray(element.props.children).flatMap(nodes)]
}

test('组合适配缺少必要部件、同名异源或已经有示例时应放行',()=>{
  const partsOfSource=parts('AiToolCall AiToolCallHeader AiToolCallContent AiToolCallInput AiToolCallOutput')
  assert.equal(sample('elements-','tool-call',{...partsOfSource,AiToolCallHeader:null}),null)
  assert.equal(sample('other','tool-call',partsOfSource),null)
  assert.equal(sample('elements-','tool-call',partsOfSource,'ToolDemo'),null)
  assert.equal(sample('elements-','tool-call',partsOfSource,'ToolExample'),null)
  assert.equal(sample('elements-','tool-call',undefined),null)
})

test('从原模块取玻璃 Dock 的实际图标项，并限制在匹配的作者和组件中',()=>{
  const x=parts('GlassDock GlassDockItem')
  const view=sample('deepraj21','glass-dock',x)
  assert.equal(view.type,x.GlassDock)
  const items=nodes(view).filter(e=>e.type===x.GlassDockItem)
  assert.deepEqual(items.map(i=>i.props.label),['Home','Saved','Add'])
  assert.ok(items.every(i=>React.isValidElement(i.props.children)))
  assert.equal(sample('other','glass-dock',x),null)
  assert.equal(sample('deepraj21','glass-dock',{...x,GlassDockItem:undefined}),null)
})

test('双层聊天输入、任务进度与同名代码模块均调用本条目的导出',()=>{
  const x=parts('ChatInput ChatInputTextArea ChatInputSubmit')
  const tree=nodes(sample('Alwurts','chat-input',x))
  for(const part of Object.values(x))assert.ok(tree.some(e=>e.type===part))
  const progress=parts('Thinking ThinkingTrigger ThinkingContent ThinkingActivity')
  const activity=nodes(sample('victor-teles','thinking',progress)).find(e=>e.type===progress.ThinkingActivity)
  assert.equal(activity.props.type,'progress')
  const one=parts('CodeBlock CodeBlockCode')
  const two=parts('Code CodeHeader CodeFilename CodeLanguage CodeContent CodePre')
  assert.ok(nodes(sample('ibelick','code-block',one)).some(e=>e.type===one.CodeBlockCode&&e.props.code))
  assert.ok(nodes(sample('russellbloxwich','code-block',two)).some(e=>e.type===two.CodePre))
  assert.equal(sample('russellbloxwich','code-block',one),null)
})

test('识别具名别名、树形条目和默认隐藏的消息，不为缺样式的色板编造样式',()=>{
  const x=parts('BjorkBreadcrumb BjorkBreadcrumbList BjorkBreadcrumbItem BjorkBreadcrumbLink BjorkBreadcrumbSeparator BjorkBreadcrumbPage')
  assert.equal(nodes(sample('isaiahbjork','primitive-breadcrumb',x)).filter(e=>e.type===x.BjorkBreadcrumbItem).length,3)
  const y=parts('Tree TreeItem TreeItemExpandButton TreeItemContent')
  for(const slug of ['tree','tree-2']){
    const view=sample('jolbol1',slug,y)
    assert.deepEqual(view.props.defaultExpandedKeys,['src'])
    assert.equal(nodes(view).filter(e=>e.type===y.TreeItem).length,3)
  }
  const bubble=sample('framecn','message-bubble',parts('MessageBubble'))
  assert.equal(bubble.props.state,'visible')
  assert.equal(sample('murad-sinatra','swatch',parts('Swatch SwatchGroup')),null)
})

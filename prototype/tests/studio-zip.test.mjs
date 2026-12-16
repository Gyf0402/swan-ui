import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, crc32 } from 'node:zlib'
import { projectZip, readZip, zipLimit } from '../../liquid-glass/src/site/space/lab-zip.ts'
import { projectIssue } from '../../liquid-glass/src/site/space/lab-project.ts'

const project={entry:'src/动画.tsx',files:[
  {path:'index.html',content:'<h1>Hello</h1>'},
  {path:'src/动画.tsx',content:'export default function App(){return <span>🌸</span>}\r\n'},
  {path:'src/Empty.css',content:''},
]}
const credit={title:'初夏',credit:'Robin',author:'Lee',source:'https://example.org/original',changes:'新配色',license:'MIT',notice:'Keep attribution.'}

test('普通 ZIP 保留 UTF-8、嵌套路径、原始文本、显式入口、署名与许可',async()=>{
  const bytes=projectZip(project,credit)
  const text=new TextDecoder().decode(bytes)
  for(const token of ['SWAN-PROJECT.txt',...Object.values(credit)])assert.ok(text.includes(token))
  assert.deepEqual(await readZip(bytes.buffer),project)
  const largest={entry:'主.ts',files:[{path:'主.ts',content:'叶'.repeat(96000)}]}
  assert.deepEqual(await readZip(projectZip(largest,credit).buffer),largest)
})

// An independent ZIP 2.0 writer for raw DEFLATE and streaming descriptors.
function compressed(name,content,descriptor=false,advertised){
  const file=Buffer.from(name),data=Buffer.from(content),stream=deflateRawSync(data)
  const size=advertised??data.length
  const header=Buffer.alloc(30),entry=Buffer.alloc(46),trailer=Buffer.alloc(22)
  const extra=Buffer.alloc(descriptor?16:0)
  header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800|(descriptor?8:0),6)
  header.writeUInt16LE(8,8);header.writeUInt16LE(file.length,26)
  const sizes=Buffer.alloc(12)
  sizes.writeUInt32LE(crc32(data));sizes.writeUInt32LE(stream.length,4);sizes.writeUInt32LE(size,8)
  if(descriptor){extra.writeUInt32LE(0x08074b50);sizes.copy(extra,4)}
  else sizes.copy(header,14)
  entry.writeUInt32LE(0x02014b50);header.copy(entry,6,4);sizes.copy(entry,16)
  trailer.writeUInt32LE(0x06054b50);trailer.writeUInt16LE(1,8);trailer.writeUInt16LE(1,10)
  trailer.writeUInt32LE(entry.length+file.length,12)
  trailer.writeUInt32LE(header.length+file.length+stream.length+extra.length,16)
  return Uint8Array.from(Buffer.concat([header,file,stream,extra,entry,file,trailer])).buffer
}

test('第三方 DEFLATE 与数据描述符均可导入，缺少清单时推断入口',async()=>{
  for(const descriptor of [false,true]){
    const path='demo/App.tsx',content='export default function App(){return <span>Hello</span>}'
    const data=await readZip(compressed(path,content,descriptor))
    assert.deepEqual(data,{entry:path,files:[{path,content}]})
  }
})

test('拒绝损坏、超限、加密、符号链接、二进制、无效路径与重名工程',async()=>{
  for(const name of ['../a.ts','X:/a.js','/a.ts','a\\b.ts','node_modules/test.js','NUL.js','LPT¹.ts','package.json','note.zip','a//b.ts']){
    await assert.rejects(readZip(compressed(name,'text')))
  }
  for(const input of [
    new ArrayBuffer(zipLimit+1),new ArrayBuffer(20),compressed('main.js','abc\0def'),
    compressed('main.js',Buffer.from([255,255])),compressed('main.ts','x'.repeat(96001)),
    compressed('main.ts','x'.repeat(330000)),compressed('main.ts','x'.repeat(330000),true,5),
  ])await assert.rejects(readZip(input))
  const data=projectZip(project,credit)
  for(const change of [
    (v)=>v.setUint8(42,123),
    (v,head)=>v.setUint16(head+8,0x801,true),
    (v,head)=>v.setUint32(head+38,0xa1ff0000,true),
    (v,head)=>v.setUint16(head+10,99,true),
    (v,head)=>v.setUint32(head+42,0xffffffff,true),
    (v)=>v.setUint16(26,1,true),
  ]){
    const bad=data.slice(),v=new DataView(bad.buffer)
    change(v,v.getUint32(bad.length-6,true))
    await assert.rejects(readZip(bad.buffer))
  }
  for(const name of ['App.js','APP.JS/a.ts']){
    assert.equal(projectIssue({entry:'app.js',files:[{path:'app.js',content:''},{path:name,content:''}]}),'duplicate')
  }
})

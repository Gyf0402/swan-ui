import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editorAdapter, readProject, writeProject } from '../src/site/space/lab-project.ts'
import { projectZip, readZip } from '../src/site/space/lab-zip.ts'
import { previewFailure } from '../src/site/space/lab-compile.ts'
import { labWords } from '../src/site/space/lab-words.ts'
import { writing } from '../src/site/space/writing.ts'

const imported={
  entry:'index.html',files:[
    {path:'index.html',content:'<button>Index</button>'},
    {path:'Card.tsx',content:'export default function Card(){return <button>First</button>}'},
    {path:'theme.css',content:'button{color:blue}\r\n'},
  ],
}
test('the adapter keeps standalone input and packed projects distinct',()=>{
  for(const [code,html,entry] of [['',true,'index.html'],['export const count = 1',false,'App.tsx'],['let n = 3',false,'main.js']]){
    assert.deepEqual(editorAdapter.open(code,html),{project:{entry,files:[{path:entry,content:code}]},packed:false})
  }
  assert.deepEqual(editorAdapter.open(writeProject(imported),false),{project:imported,packed:true})
  assert.equal(editorAdapter.open(writeProject(imported),true).packed,false)
})
test('entry selection and a single-file edit preserve other files and round-trip through JSON and ZIP',async()=>{
  const source=editorAdapter.open(writeProject(imported),false).project
  const next=editorAdapter.replace({...source,entry:'Card.tsx'},'Card.tsx','export default () => <button>編集</button>')
  assert.deepEqual(source,imported)
  assert.equal(next.files[0],source.files[0])
  assert.equal(next.files[2],source.files[2])
  const {code}=editorAdapter.serialize(next)
  assert.deepEqual(readProject(code),next)
  const zip=projectZip(next,{title:'Test',credit:'Pilot',author:'',source:'',changes:'',license:'MIT',notice:''})
  assert.deepEqual(await readZip(zip.buffer),next)
  assert.equal(JSON.parse(code).swanStudio,1)
})
test('editor mutations cannot serialize invalid project structures',()=>{
  for(const entry of ['missing.tsx','theme.css']){
    assert.deepEqual(editorAdapter.serialize({...imported,entry}),{error:'entry'})
  }
  const duplicate=[...imported.files,{path:'CARD.tsx',content:''}]
  assert.deepEqual(editorAdapter.serialize({...imported,files:duplicate}),{error:'duplicate'})
  for(const [value,error] of [['\0','binary'],['x'.repeat(96001),'tooBig']]){
    assert.deepEqual(editorAdapter.serialize(editorAdapter.replace(imported,'Card.tsx',value)),{error})
  }
})
test('compiler transport states permit retries independently of source diagnostics',()=>{
  assert.equal(previewFailure(429),'compilerBusy')
  for(const status of [undefined,0,408,500,502,503,504])assert.equal(previewFailure(status),'offline')
  for(const status of [200,400,401,403,404,409,422])assert.equal(previewFailure(status),undefined)
})
test('five localizations include preview, recovery and conflict actions',()=>{
  const locales=['zh','en','ko','ja','tr']
  for(const [get,keys] of [
    [labWords,['olderPreview','compilerBusy','offline','retryPreview','lastSaved','privateRestore','restoredFrom','canEdit']],
    [writing,['saveConflict','conflictHelp','copyDraft','copyCover','reload','replaceLocal','failedCopy']],
  ]){
    for(const key of keys){
      const labels=locales.map(locale=>get(locale)[key])
      assert.ok(labels.every(value=>value?.trim()),key)
      assert.equal(new Set(labels).size,5,key)
    }
  }
})

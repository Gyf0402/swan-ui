import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import * as project from '../src/site/space/lab-project.ts'
import { words } from '../src/site/space/words.ts'
import { copyFor } from '../src/site/space/lex.ts'
import { labWords } from '../src/site/space/lab-words.ts'
import { writing } from '../src/site/space/writing.ts'
import { DEFAULT_LOCALE, localeFromParam, localizedPath } from '../src/site/i18n.ts'

// Run the component callbacks without opening a server, a real session or a database.
// Children are inert elements. Each render explicitly runs changed effects and cleanup.
async function fixture(file,entry,overrides={}){
  const path=new URL('../src/site/space/'+file,import.meta.url)
  const {code}=await transformWithOxc(readFileSync(path,'utf8'),file,{jsx:{runtime:'automatic'}})
  const slots=[],effects=[],listeners=new Map(),storage=new Map()
  let index=0
  function useState(initial){
    const i=index++
    if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial
    return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next}]
  }
  function useEffect(setup,deps){
    const i=index++,old=slots[i]
    if(old&&deps?.every((v,j)=>v===old.deps[j]))return
    effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:setup()}})
  }
  const jsx=(type,props)=>({type,props})
  const scope={
    ...project,words,writing,copyFor,labWords,DEFAULT_LOCALE,localeFromParam,localizedPath,
    useState,useEffect,useLayoutEffect:useEffect,useRef:value=>useState(()=>({current:value}))[0],
    memo:x=>x,useMemo:fn=>fn(),useCallback:fn=>fn,_jsx:jsx,_jsxs:jsx,_Fragment:'fragment',
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:{addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),
      requestAnimationFrame:fn=>fn(),setTimeout:()=>1,clearTimeout:()=>{}},
    ...overrides,
  }
  const source=code.replace(/^import .*;$/gm,line=>{
    for(const name of line.match(/\{(.*)\}/)?.[1].split(',')??[]){
      const key=name.trim().split(' as ').at(-1)
      if(!(key in scope))scope[key]=key
    }
    return ''
  }).replace(/^export /gm,'')
  const component=runInNewContext(source+'\n'+entry,scope)
  function render(...args){
    index=0
    const view=component(...args)
    if(view?.props?.ref&&overrides.host)view.props.ref.current=overrides.host
    for(const run of effects.splice(0))run()
    return view
  }
  return {render,listeners,storage}
}

function elements(node){
  if(Array.isArray(node))return node.flatMap(elements)
  return node?.props?[node,...elements(node.props.children)]:[]
}
const props=(node,type)=>elements(node).find(x=>x.type===type)?.props

test('first save transfers newer input before navigation and later saves do not suppress pagehide',async()=>{
  const {render,storage,listeners}=await fixture('lab-draft.ts','useLabDraft')
  const draft=(key,code,dirty=true)=>render('alice',key,{form:{code,rights:true},amount:'3'},dirty,false)
  const read=k=>JSON.parse(storage.get('swan:studio:alice:'+k)??'null')
  const work='work:one'
  const first=draft('new','first')
  listeners.get('pagehide')()
  draft('new','still typing')
  first.saved('one',false)
  assert.equal(read(work).form.code,'still typing')
  assert.equal(read(work).form.rights,undefined)
  const second=draft(work,'still typing')
  assert.equal(read('new'),null)
  second.saved('one',true)
  draft(work,'still typing',false)
  assert.equal(read(work),null)
  const third=draft(work,'third')
  listeners.get('pagehide')()
  assert.equal(read(work).form.code,'third')
  draft(work,'newer')
  third.saved('one',false)
  assert.equal(read(work).form.code,'newer')
  draft(work,'newer').clear()
  draft(work,'newer',false)
  assert.equal(read(work),null)
  draft(work,'after discard')
  listeners.get('pagehide')()
  assert.equal(read(work).form.code,'after discard')
})

test('an edit made while the request is in flight stays dirty on both initial and repeat saves',async()=>{
  const saves=[]
  let complete
  const location={hash:'#new'}
  const {render}=await fixture('editor.tsx','FormEditor',{
    AbortController,useTheme:()=>['light'],useData:()=>({}),useLabFullscreen:()=>({}),
    useLabDraft:()=>({saved:(id,clean)=>saves.push([id,clean])}),
    api:()=>new Promise(resolve=>{complete=resolve}),
    location,window:{addEventListener(){},removeEventListener(){},setTimeout(){},clearTimeout(){},
      history:{replaceState:(_,__,hash)=>{location.hash=hash}}},
  })
  const view=()=>render({locale:'en',account:'alice',access:{}})
  const type=source=>props(view(),'LabEditor').update(source)
  const save=()=>props(view(),'form').onSubmit({preventDefault(){},nativeEvent:{}})
  type('a')
  for(const [version,next] of [[1,'b'],[2,'c'],[3,null]]){
    const inFlight=save()
    if(next)type(next)
    complete({version,id:'one',updated:10})
    await inFlight
    assert.equal(location.hash,'#edit=one')
    assert.equal(props(view(),'LabEditor').code,next??'c')
  }
  assert.deepEqual(saves,[['one',false],['one',false],['one',true]])
})

test('account deletion is scoped to its dialog and user, with legacy signed-out recovery',async()=>{
  const key='swan:pending-close'
  const record={account:'alice',cancelToken:'example',dueAt:Date.now()+86400000,graceHours:24}
  const stubs={useTask:()=>({clear:()=>{}}),useData:()=>({data:{policy:{email:true}}}),recoveryWords:()=>({})}
  const {render,storage}=await fixture('security.tsx','AccountSafety',stubs)
  storage.set(key,JSON.stringify(record))
  const view=(id='alice')=>render({locale:'en',desk:{user:{id}}})
  const open=title=>elements(view()).find(n=>n.type==='Action'&&n.props.children===title).props.click()
  for(const name of ['Verify email','Change password','Export personal data']){
    open(name)
    const dialog=props(view(),'Dialog')
    assert.equal(dialog.title,name)
    assert.ok(props(dialog.children,'form'))
    dialog.onClose()
    assert.equal(props(view(),'Dialog'),undefined)
  }
  open('Delete account')
  assert.equal(props(view(),'code').children,'example')
  assert.equal(props(view('bob'),'code'),undefined)
  assert.equal(JSON.parse(storage.get(key)).account,'alice')
  const guest=await fixture('security.tsx','Recover',stubs)
  guest.storage.set(key,JSON.stringify({...record,account:undefined}))
  guest.render({locale:'en'})
  assert.ok(elements(guest.render({locale:'en'})).some(n=>n.props.children==='Cancel deletion now'))
})

test('textarea offsets, line jumps and highlights use LF while downloads keep original line endings',async()=>{
  const {render}=await fixture('lab-editor.tsx','LabEditor')
  const code='x😃\r\nYY\rthird\nlast\r'
  const view=issue=>render({code,locale:'en',issue,work:{}})
  const first=view()
  const textarea=props(first,'textarea')
  assert.equal(textarea.value,'x😃\nYY\nthird\nlast\n')
  assert.equal(elements(first).find(n=>n.props.source)?.props.source().project.files[0].content,code)
  let range
  textarea.ref.current={focus(){},setSelectionRange:(...args)=>{range=args},scrollTo(){},scrollIntoView(){}}
  const next=view({line:3})
  assert.deepEqual(range,[7,12])
  props(next,'textarea').onKeyDown({ctrlKey:true,key:'g',nativeEvent:{},preventDefault(){}})
  const number=elements(view()).find(n=>n.props.type==='number').props
  assert.equal(number.max,5)
  number.onChange({currentTarget:{value:'5'}})
  elements(view()).find(n=>n.props.type==='number').props.onKeyDown({key:'Enter',nativeEvent:{},preventDefault(){}})
  assert.deepEqual(range,[18,18])
})

test('dialog requires a matching backdrop press, release and click and keeps localized glass controls',async()=>{
  const document={documentElement:{lang:'en'},body:{style:{}}}
  const {render,listeners}=await fixture('preview.tsx','Dialog',{document,host:{showModal(){},close(){}}})
  let closed=0
  const view=()=>render({title:'Test',onClose:()=>closed++})
  for(const lang of ['zh','en','ko','ja','tr']){
    document.documentElement.lang=lang
    assert.equal(props(view(),'GlassButton')['aria-label'],words(lang).close)
  }
  const dialog=view().props
  const box={getBoundingClientRect:()=>({left:50,top:50,right:150,bottom:150})}
  const e={currentTarget:box,target:box,isPrimary:true,pointerId:4,button:0,clientX:1,clientY:1,detail:1,nativeEvent:{pointerId:4}}
  for(const reset of [dialog.onPointerCancel,dialog.onLostPointerCapture,listeners.get('blur')]){
    dialog.onPointerDownCapture(e);reset();dialog.onPointerUpCapture(e);dialog.onClick(e)
  }
  for(const invalid of [{target:{}},{pointerId:5},{isPrimary:false},{button:2},{clientX:75,clientY:75}]){
    dialog.onPointerDownCapture({...e,...invalid});dialog.onPointerUpCapture(e);dialog.onClick(e)
    dialog.onPointerDownCapture(e);dialog.onPointerUpCapture({...e,...invalid});dialog.onClick(e)
  }
  assert.equal(closed,0)
  dialog.onPointerDownCapture(e);dialog.onPointerUpCapture(e);dialog.onClick(e);dialog.onClick(e)
  assert.equal(closed,1)
})

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { highlight } from '../code'
import type { Locale } from '../i18n'
import type { SourceIssue } from './lab-frame'
import { Dialog } from './preview'
import { Icon } from './controls'
import { labWords } from './lab-words'
import { words } from './words'
import { writing } from './writing'
import { FileTab, ProjectDownloads, type ProjectSource } from './lab-view'
import { ExpandButton } from './lab-fullscreen'
import { readZip, zipLimit } from './lab-zip'
import type { Fields } from './model'
import { orbit } from './lab-sample'
import {
  editorAdapter, fileLimit, folderPath, primary, projectIssue, readProject, sourceAccept,
  sourceLimit, validEntry, validPath, type Project, type SourceFile,
} from './lab-project'
import './lab-editor.css'

type Props={
  locale:Locale; code:string; html:boolean; sample:string
  issue?:SourceIssue; disabled:boolean; error?:string; savedCode?:string
  revision:number; savedRevision?:number; version?:number; restored?:number
  work:Fields; update:(source:string,launch?:'run'|'project')=>void; expand?:()=>void
}
type Operation='add'|'remove'|'rename'|(Project&{archive?:boolean})
type FileAction='add'|'remove'|'rename'|'entry'
const singleLimit=48000
const guide={
  zh:['试用 HTML 示例','导入与预览说明'], en:['Try an HTML example','Import and preview help'],
  ko:['HTML 예시','가져오기 및 미리보기 도움말'], ja:['HTML サンプル','読み込みとプレビューのヘルプ'],
  tr:['HTML örneği','İçe aktarma ve önizleme yardımı'],
} as const

// A single toolbar lens handles both directions of transfer. Read the committed
// project only when exporting so edits don't re-render the toolbar.
const Transfers=memo(function Transfers({locale,upload,directory,disabled,reading,folder,source}:{
  locale:Locale;upload:RefObject<HTMLInputElement|null>;directory:RefObject<HTMLInputElement|null>
  disabled:boolean;reading:boolean;folder:boolean;source?:ProjectSource
}){
  const l=labWords(locale)
  return <GlassButtonGroup size="sm" tempo="quick" className="wl-transfers bg-surface text-foreground" aria-label={l.editor} disabled={disabled}>
    <GlassButtonGroupItem disabled={reading} className="wl-import" aria-label={l.import} data-swan-hint={l.import} onClick={()=>upload.current?.click()}>
      <Icon name="upload" size={16}/><span>{l.import}</span>
    </GlassButtonGroupItem>
    {folder&&<GlassButtonGroupItem disabled={reading} className="wl-folder" aria-label={l.folder} data-swan-hint={l.folder} onClick={()=>directory.current?.click()}>
      <Icon name="folder" size={16}/><span>{l.folder}</span>
    </GlassButtonGroupItem>}
    {source&&<GlassButtonGroupSeparator/>}
    {source&&<ProjectDownloads source={source} locale={locale}/>}
  </GlassButtonGroup>
})

const FileTools=memo(function FileTools({locale,active,canLaunch,disabled,request}:{
  locale:Locale;active:boolean;canLaunch:boolean;disabled:boolean;request:(action:FileAction)=>void
}){
  const l=labWords(locale),t=words(locale)
  return <GlassButtonGroup size="sm" tempo="quick" className="wl-tools bg-surface text-foreground" aria-label={t.sourceCode} disabled={disabled}>
    <GlassButtonGroupItem aria-label={l.newFile} data-swan-hint={l.newFile} className="wl-new" onClick={()=>request('add')}>
      <Icon name="new" size={17}/>
    </GlassButtonGroupItem>
    {active&&<>
      {canLaunch&&<GlassButtonGroupItem aria-label={l.entryUse} data-swan-hint={l.entryUse} onClick={()=>request('entry')}>
        <Icon name="play" size={14}/>
      </GlassButtonGroupItem>}
      <GlassButtonGroupItem aria-label={l.rename} data-swan-hint={l.rename} onClick={()=>request('rename')}>
        <Icon name="edit" size={15}/>
      </GlassButtonGroupItem>
      <GlassButtonGroupSeparator/>
      <GlassButtonGroupItem className="wl-delete" aria-label={t.remove} data-swan-hint={t.remove} onClick={()=>request('remove')}>
        <Icon name="remove" size={15}/>
      </GlassButtonGroupItem>
    </>}
  </GlassButtonGroup>
})

const SyntaxBlock=memo(function SyntaxBlock({content}:{content:string}){
  return <>{highlight(content,'tsx')}</>
})

// Scrolling updates only the visible line numbers and the syntax overlay.
// Keep the native input and its selection outside this render path.
const CodeOverlay=memo(function CodeOverlay({field,value,path,starts,line}:{
  field:RefObject<HTMLTextAreaElement|null>;value:string;path?:string;starts:number[];line:number
}){
  const [{top,left},scroll]=useState({top:0,left:0})
  const [visibleLines,setVisibleLines]=useState(26)
  const syntax=useMemo(()=>{
    if(!value||value.length>16000||/\.css$/i.test(path??''))return null
    // Reuse unchanged blocks while typing. Comments and template strings can
    // cross line boundaries and must be coloured in one pass.
    if(starts.length<=32||value.includes('`')||value.includes('/*'))return highlight(value,'tsx')
    const blocks=[]
    for(let i=0;i<starts.length;i+=32){
      blocks.push(<SyntaxBlock key={i} content={value.slice(starts[i],starts[i+32])}/>)
    }
    return blocks
  },[value,path,starts])
  useEffect(()=>{
    const input=field.current
    if(!input)return
    const follow=()=>scroll({top:input.scrollTop,left:input.scrollLeft})
    follow()
    input.addEventListener('scroll',follow)
    const observer=new ResizeObserver(()=>setVisibleLines(Math.ceil(input.clientHeight/22)+1))
    observer.observe(input)
    return ()=>{input.removeEventListener('scroll',follow);observer.disconnect()}
  },[field])
  return <>
    <div className="wl-row" aria-hidden style={{transform:'translateY('+((line-1)*22-top)+'px)'}}/>
    <div aria-hidden className="wl-lines">
      <div style={{transform:'translateY(-'+top%22+'px)'}}>{Array.from({length:visibleLines},(_,i)=>i+1+Math.floor(top/22))
        .filter(n=>n<=starts.length).map(n=><span key={n} data-current={n===line||undefined}>{n}</span>)}</div>
    </div>
    {syntax&&<pre className="wl-syntax" aria-hidden><code style={{transform:'translate('+-left+'px,'+-top+'px)'}}>{syntax}</code></pre>}
  </>
})

export function LabEditor({code,html,sample,locale,issue,disabled,error,work,update,savedCode,expand,revision,savedRevision,version,restored}:Props){
  const t=useMemo(()=>words(locale),[locale]),l=labWords(locale),w=writing(locale)
  const {project:source,packed}=useMemo(()=>editorAdapter.open(code,html),[code,html])
  const project=packed?source:null
  const files=project?.files
  const baseline=useMemo(()=>savedCode===undefined?undefined:editorAdapter.open(savedCode,false).project,[savedCode])
  const [current,choose]=useState('')
  const [message,tell]=useState('')
  const [path,name]=useState('')
  const [pending,ask]=useState<Operation>()
  const [over,hover]=useState(false)
  const [reading,busy]=useState(false)
  const [help,showHelp]=useState(false)
  const helpButton=useRef<HTMLButtonElement>(null)
  const closeHelp=useCallback(()=>{
    showHelp(false)
    helpButton.current?.focus()
  },[])
  useEffect(()=>{
    if(!help)return
    // Handle Escape before the fullscreen shortcut on window. Dialogs keep their own Escape.
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||document.querySelector('dialog[open]'))return
      const workspace=helpButton.current?.closest('.we-workspace')
      if(workspace?.getAttribute('data-fullscreen')==='preview')return
      const inside=e.target instanceof Node&&workspace?.contains(e.target)
      if(!inside&&!workspace?.hasAttribute('data-fullscreen'))return
      e.preventDefault()
      closeHelp()
    }
    document.addEventListener('keydown',escape)
    return ()=>document.removeEventListener('keydown',escape)
  },[help,closeHelp])
  const [line,select]=useState(1)
  const [jump,destination]=useState<string>()
  const field=useRef<HTMLTextAreaElement>(null)
  const upload=useRef<HTMLInputElement>(null)
  const directory=useRef<HTMLInputElement>(null)
  const [folder,inspect]=useState<{file:File;path:string;checked:boolean}[]>([])
  const selection=folder.filter(entry=>entry.checked)
  const [canPickFolder,setCanPickFolder]=useState(false)
  useEffect(()=>{
    if(directory.current&&'webkitdirectory' in directory.current){
      directory.current.webkitdirectory=true
      setCanPickFolder(true)
    }
  },[])
  const active=files?.find(f=>f.path===current)??files?.find(f=>f.path===project?.entry)
  // Textarea selection offsets use LF. Keep the original file for exports.
  const content=active?.content??code
  const value=useMemo(()=>content.replace(/\r\n?/g,'\n'),[content])
  const entry=source.entry
  const transfer=useRef({project:source,work})
  useLayoutEffect(()=>{transfer.current={project:source,work}},[source,work])
  const download=useCallback(()=>transfer.current,[])
  const selectFile=useCallback((path:string)=>{choose(path);tell('')},[])
  const count=files?.reduce((n,file)=>n+file.content.length,0)??code.length
  const limit=project?sourceLimit:singleLimit
  const starts=useMemo(()=>{
    const offsets=[0]
    for(let i=value.indexOf('\n');i!==-1;i=value.indexOf('\n',i+1))offsets.push(i+1)
    return offsets
  },[value])
  const lines=starts.length
  function lineAt(offset:number){
    let low=0,high=lines
    while(low<high){
      const mid=(low+high)>>>1
      if(starts[mid]<=offset)low=mid+1
      else high=mid
    }
    return low
  }
  const marked=useRef<SourceIssue|undefined>(undefined)
  const latest=useRef(code)
  useLayoutEffect(()=>{latest.current=code},[code])
  useLayoutEffect(()=>{
    select(1)
    if(field.current)field.current.scrollTo({top:0,left:0})
  },[active?.path])
  useEffect(()=>{
    if(!issue||issue===marked.current)return
    if(issue.file&&files?.some(f=>f.path===issue.file)&&active?.path!==issue.file){choose(issue.file);return}
    const el=field.current
    if(!el)return
    marked.current=issue
    const n=Math.min(lines,issue.line||1)
    const start=starts[n-1]
    el.focus({preventScroll:true})
    el.setSelectionRange(start,n<lines?starts[n]-1:value.length)
    el.scrollTo({top:Math.max(0,(n-4)*22),left:0})
    el.scrollIntoView({block:'center'})
    select(n)
  },[issue,active,lines,files,value,starts])
  const apply=useCallback((next:Project,file=next.entry,launch?:'run')=>{
    const result=editorAdapter.serialize(next)
    if('error' in result){tell(l[result.error]);return}
    update(result.code,launch??'project')
    choose(file);ask(undefined);tell('')
    if(launch){select(1);field.current?.scrollTo({top:0,left:0})}
  },[l,update])
  const activePath=active?.path
  const request=useCallback((action:FileAction)=>{
    if(action==='entry'){
      if(activePath)apply({...transfer.current.project,entry:activePath})
      return
    }
    tell('');name(action==='rename'?activePath??'':'');ask(action)
  },[activePath,apply])
  function type(content:string){
    tell('')
    if(!project||!active){update(content);return}
    const result=editorAdapter.serialize(editorAdapter.replace(project,active.path,content))
    if('error' in result){tell(l[result.error]);return}
    update(result.code)
  }
  function close(){ask(undefined);tell('')}
  function goToLine(){
    if(jump===undefined)return
    const number=Number(jump)
    if(!Number.isInteger(number)||number<1||number>lines)return
    const start=starts[number-1]
    destination(undefined)
    window.requestAnimationFrame(()=>{
      const el=field.current
      if(!el)return
      el.focus({preventScroll:true})
      el.setSelectionRange(start,start)
      el.scrollTo({top:Math.max(0,(number-4)*22),left:0})
      select(number)
    })
  }
  function editFile(){
    if(typeof pending!=='string')return
    const dest=path.trim().normalize('NFC')
    if(pending!=='remove'&&!validPath(dest)){tell(l.filename);return}
    const prev=source
    let entry=prev.entry
    let files:SourceFile[]
    if(pending==='add'){
      files=[...(code.trim()?prev.files:[]),{path:dest,content:''}]
      apply({files,entry:code.trim()?entry:dest},dest)
    }else if(pending==='rename'){
      files=prev.files.map(f=>f===active?{...f,path:dest}:f)
      apply({files,entry:entry===active?.path?dest:entry},dest)
    }else{
      files=prev.files.filter(f=>f!==active)
      if(!files.length){update('','project');choose('');close();return}
      if(entry===active?.path)entry=primary(files)
      apply({files,entry})
    }
  }
  function pickFolder(list:FileList|null){
    if(disabled||reading||!list?.length)return
    close()
    const files=[]
    for(let n=0;n<list.length;n++){
      const file=list.item(n)!
      const path=folderPath(file.webkitRelativePath)
      if(!path)continue
      files.push({file,path,checked:false})
      if(files.length>240){tell(l.folderLimit);return}
    }
    if(!files.length){tell(l.folderNone);return}
    files.sort((a,b)=>a.path.localeCompare(b.path))
    inspect(files.map(entry=>({...entry,checked:files.length<=fileLimit})))
  }
  async function importFiles(list:File[],relative?:string[]){
    if(disabled||reading||!list.length)return
    tell('')
    if(list.length>fileLimit){tell(l.count);return}
    if(list.reduce((n,file)=>n+file.size,0)>zipLimit){tell(l.tooBig);return}
    if(list.some(file=>/\.zip$/i.test(file.name))){
      if(list.length!==1){tell(l.zipInvalid);return}
      busy(true)
      try{ask({...await readZip(await list[0].arrayBuffer()),archive:true})}
      catch{tell(l.zipInvalid)}
      finally{busy(false)}
      return
    }
    const paths=relative??list.map(file=>(file.webkitRelativePath||file.name).normalize('NFC'))
    if(!paths.every(validPath)){tell(l.filename);return}
    busy(true)
    try{
      const decoder=new TextDecoder('utf-8',{fatal:true})
      const files=await Promise.all(list.map(async(file,i)=>({
        path:paths[i],content:decoder.decode(await file.arrayBuffer()),
      })))
      const swan=files.length===1&&/\.swan\.json$/i.test(files[0].path)
      const next=swan?readProject(files[0].content):{entry:primary(files),files}
      if(!next){tell(l.corrupt);return}
      const reason=projectIssue(next)
      if(reason&&!(reason==='entry'&&code.trim())){tell(l[reason]);return}
      if(latest.current.trim()||code!==latest.current)ask(next)
      else apply(next,next.entry,'run')
    }catch{tell(l.binary)}
    finally{busy(false)}
  }
  const onIssue=message&&<small className="uc-error" role="alert">{message}</small>
  return <div className="we-source wl-editor" data-over={over||undefined}
    onDragOver={e=>{if(!disabled&&e.dataTransfer.types.includes('Files')){e.preventDefault();hover(true)}}}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))hover(false)}}
    onDrop={e=>{e.preventDefault();hover(false);void importFiles(Array.from(e.dataTransfer.files))}}>
    <div className="wl-actions">
      <h2><svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>
      </svg>{l.editor}</h2>
      <Transfers locale={locale} upload={upload} directory={directory} folder={canPickFolder}
        disabled={disabled} reading={reading} source={code.trim()?download:undefined}/>
      <input hidden data-directory="" ref={directory} type="file" multiple onChange={e=>{pickFolder(e.target.files);e.target.value=''}}/>
      <input hidden data-project="" multiple ref={upload} type="file" accept={sourceAccept}
        onChange={e=>{void importFiles(Array.from(e.target.files||[]));e.target.value=''}}/>
      {expand&&<ExpandButton label={l.fullscreen} onClick={expand}/>}
    </div>
    <div className="wl-pad">
      <div className="wl-filebar">
        {project&&active?<div className="wl-files" role="group" aria-label={l.editor}>
          {project.files.map(f=><FileTab key={f.path} path={f.path} selected={active===f} entry={project.entry===f.path?l.entryLabel:undefined}
            changed={baseline&&baseline.files.find(s=>s.path===f.path)?.content!==f.content?l.changed:undefined}
            onSelect={selectFile}/>)}
        </div>:code.trim()?<span className="wl-single">{entry}</span>:
          <GlassButtonGroup size="sm" tempo="quick" className="wl-samples bg-surface text-foreground" aria-label={w.sample} disabled={disabled}>
            {html&&<GlassButtonGroupItem className="we-add" aria-label={guide[locale][0]} onClick={()=>update(sample)}>
              <Icon name="play" size={14}/><span>{guide[locale][0]}</span><span aria-hidden>HTML</span>
            </GlassButtonGroupItem>}
            {html&&<GlassButtonGroupSeparator/>}
            <GlassButtonGroupItem className="wl-sample" aria-label={l.react} onClick={()=>apply(orbit,orbit.entry,'run')}>
              <Icon name="play" size={14}/><span>{l.react}</span><span aria-hidden>React</span>
            </GlassButtonGroupItem>
          </GlassButtonGroup>}
        <FileTools locale={locale} active={!!active} disabled={disabled} request={request}
          canLaunch={!!active&&entry!==active.path&&validEntry(active.path)}/>
      </div>
      <div className="wl-code">
        <CodeOverlay key={'overlay:'+active?.path} field={field} path={active?.path} value={value} starts={starts} line={line}/>
        <textarea id="we-snippet" key={active?.path??'snippet'} aria-label={active?.path||t.sourceCode} className="we-code"
          rows={12} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" ref={field}
          maxLength={Math.max(0,limit-count+value.length)}
          value={value} placeholder={html?'<button>…</button>':'export default function App() {\n  return <button>…</button>\n}'}
          onKeyDown={e=>{
            if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='g'&&!e.nativeEvent.isComposing){
              e.preventDefault();destination(String(line))
            }
          }}
          onChange={e=>type(e.target.value)} onSelect={e=>select(lineAt(e.currentTarget.selectionStart))}/>
      </div>
      <div className="wl-status">
        <button type="button" aria-keyshortcuts="Control+g Meta+g" title={l.jumpLine} onClick={()=>destination(String(line))}>{l.location} {line}</button>
        {project&&<span className="wl-entry"><Icon name="play" size={12}/>{l.entryLabel}<bdi>{entry}</bdi></span>}
        <span className="wl-count">{count.toLocaleString(locale)} / {limit.toLocaleString(locale)}</span>
        <button type="button" ref={helpButton} className="wl-info" aria-expanded={help} aria-controls={help?'wl-help':undefined}
          aria-label={guide[locale][1]} data-swan-hint={guide[locale][1]} onClick={()=>showHelp(!help)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-3h.01"/>
          </svg>
        </button>
      </div>
      <div className="wl-versions" data-edit-revision={revision} data-saved-revision={savedRevision}>
        <span>{l.current} <b>r{revision}</b></span>
        <span>{l.lastSaved} {version===undefined?'—':<b>v{version} · r{savedRevision}</b>}</span>
        {restored!==undefined&&<span>{l.restoredFrom} <b>v{restored}</b></span>}
      </div>
    </div>
    {over&&<div className="wl-drag" aria-hidden><Icon name="upload" size={20}/>{l.drop}</div>}
    {!pending&&onIssue}
    {error&&<small className="uc-error" role="alert">{error}
      <GlassButton size="sm" material="tinted" className="we-add bg-surface" disabled={disabled} onClick={()=>update(code,'run')}>{l.run} →</GlassButton>
    </small>}
    {help&&<section id="wl-help" className="wl-help" tabIndex={0} aria-label={guide[locale][1]}>
      {html&&code.trim()?<p>{w.htmlHelp}</p>:<ol role="list">
        <li><strong>{l.pickFiles}</strong>{l.pickHelp}</li>
        <li><strong>{l.checkEntry}</strong>{l.entryHelp.replace('{react}',orbit.entry)}</li>
        <li><strong>{l.seePreview}</strong>{l.previewHelp}</li>
      </ol>}
      <div>
        <span>{l.importLimits
          .replace('{single}',singleLimit.toLocaleString(locale))
          .replace('{files}',String(fileLimit))
          .replace('{chars}',sourceLimit.toLocaleString(locale))}</span>
        <button type="button" onClick={closeHelp}>{t.close}<Icon name="close" size={14}/></button>
      </div>
    </section>}
    {jump!==undefined&&<Dialog title={l.jumpLine} onClose={()=>destination(undefined)}>
      <label>{l.location} · 1–{lines}
        <input type="number" inputMode="numeric" min={1} max={lines} value={jump} autoFocus
          onFocus={e=>e.currentTarget.select()} onChange={e=>destination(e.currentTarget.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();goToLine()}}}/>
      </label>
      <footer><GlassButton size="sm" type="button" disabled={!Number.isInteger(Number(jump))||Number(jump)<1||Number(jump)>lines} onClick={goToLine}>{l.jumpLine}</GlassButton></footer>
    </Dialog>}
    {folder.length>0&&<Dialog title={l.folder} onClose={()=>inspect([])}>
      <p>{l.folderInfo}</p>
      <div className="wl-directory" role="group" aria-label={l.folder}>
        {folder.map(({path:filePath,file,checked},i)=><button key={i} type="button" aria-pressed={checked}
          disabled={!checked&&selection.length>=fileLimit}
          onClick={()=>inspect(folder.map((file,j)=>i===j?{...file,checked:!checked}:file))}>
          <i aria-hidden>{checked&&<svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 8l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}</i>
          <bdi>{filePath}</bdi><small>{Math.ceil(file.size/1024)} KB</small>
        </button>)}
      </div>
      <footer><span aria-live="polite">{selection.length} / {fileLimit}</span>
        <GlassButton type="button" size="sm" disabled={reading||disabled||!selection.length}
          onClick={()=>{inspect([]);void importFiles(selection.map(row=>row.file),selection.map(row=>row.path))}}>
          {l.import}
        </GlassButton>
      </footer>
    </Dialog>}
    {pending&&<Dialog title={typeof pending==='object'?l.import:pending==='remove'?l.remove:pending==='rename'?l.rename:l.newFile} onClose={close}>
      {typeof pending==='object'?<>
        {pending.archive&&<><p>{l.zipReview}</p><p className="wl-paths">{l.entryLabel} · {pending.entry}</p></>}
        {!!code.trim()&&<p>{l.importConfirm}</p>}
        {!pending.archive&&<p className="wl-paths">{pending.files.map(f=>f.path).join(' · ')}</p>}
        {pending.archive&&<div className="wl-inspect">{pending.files.map(file=><details key={file.path} className="swan-disclosure">
          <summary>{file.path}</summary><pre tabIndex={0}>{file.content}</pre>
        </details>)}</div>}
        {onIssue}
        <footer>
          {!!code.trim()&&<GlassButton size="sm" type="button" onClick={()=>{
            apply({...source,files:[...source.files,...pending.files]},pending.files[0].path)
          }}>{l.append}</GlassButton>}
          {pending.entry&&<GlassButton size="sm" type="button" onClick={()=>apply(pending,pending.entry,'run')}>{code.trim()?l.replace:l.import}</GlassButton>}
        </footer>
      </>:<>
        {pending==='remove'?<p className="wl-paths">{active?.path}</p>:<label>{l.path}
          <input value={path} placeholder="src/Button.tsx" spellCheck={false} maxLength={150} onChange={e=>name(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();editFile()}}}/>
        </label>}
        {onIssue}
        <footer><GlassButton size="sm" type="button" onClick={editFile}>
          {pending==='remove'?t.remove:pending==='rename'?l.rename:l.add}
        </GlassButton></footer>
      </>}
    </Dialog>}
  </div>
}

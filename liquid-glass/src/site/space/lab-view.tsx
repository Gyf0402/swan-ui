import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { highlight } from '../code'
import { measure } from '../activity'
import type { Locale } from '../i18n'
import { readProject, singleProject, writeProject, type Project } from './lab-project'
import { projectZip } from './lab-zip'
import type { Fields, Work } from './model'
import { countCopy } from './creator-activity'
import { labWords } from './lab-words'
import { words } from './words'
import { Icon } from './controls'
import './lab-frame.css'

type Credit=Pick<Fields,'credit'|'source'|'title'|'author'|'license'|'price'|'origin'|'changes'>
function downloadProject(project:Project,work?:Credit,locale:Locale='zh') {
  const l=labWords(locale)
  const zip=work&&projectZip(project,{
    title:work.title,credit:work.credit,license:work.price?'reference':work.license,
    source:work.price?'':work.source.startsWith('/community?')?location.origin+work.source:work.source,
    author:work.origin==='remix'?work.author:'',changes:work.origin==='remix'?work.changes:'',
    notice:work.price?l.paidNotice:work.license==='reference'?l.privateNotice:l.licenseNotice,
  })
  const resource=URL.createObjectURL(zip?new Blob([zip],{type:'application/zip'}):
    new Blob([writeProject(project)],{type:'application/json;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=resource
  a.download=(project.entry.split('/').at(-1)?.split('.')[0]||'studio')+(zip?'.zip':'.swan.json')
  document.body.appendChild(a)
  a.click();a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(resource),1000)
}

export type ProjectSource=()=>{project:Project;work:Credit}
export function ProjectDownloads({source,locale}:{source:ProjectSource;locale:Locale}){
  const l=labWords(locale)
  const [failed,fail]=useState(false)
  function download(zip:boolean){
    try{
      const {project,work}=source()
      downloadProject(project,zip?work:undefined,locale);fail(false)
    }catch{fail(true)}
  }
  return <>
    {([false,true] as const).map(zip=><GlassButtonGroupItem className="wl-download" key={String(zip)}
      aria-label={zip?l.zip:l.export} data-swan-hint={zip?l.zip:l.export+' · .swan.json'} onClick={()=>download(zip)}>
      <svg aria-hidden width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
      </svg>{zip?'ZIP':'JSON'}
    </GlassButtonGroupItem>)}
    {failed&&<small role="alert" className="uc-error wl-download-error">{l.corrupt}</small>}
  </>
}

type TabProps={
  path:string; selected:boolean; onSelect:(path:string)=>void; entry?:string; changed?:string
}

export const FileTab=memo(function FileTab({path,selected,onSelect,entry,changed}:TabProps){
  const tab=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if(!selected||!tab.current)return
    // Keep the active filename visible without moving the surrounding page.
    const node=tab.current,strip=node.parentElement!
    const start=node.offsetLeft, end=start+node.offsetWidth
    if(start<strip.scrollLeft)strip.scrollLeft=start
    else if(end>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=end-strip.clientWidth
  },[path,selected,changed])
  return <button type="button" ref={tab} className="wl-file" title={path} aria-pressed={selected}
    aria-label={[path,entry,changed].filter(Boolean).join(' · ')} onClick={()=>onSelect(path)}>
    <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM14 2v6h5"/>
      <path d={entry?'M10 11v6l5-3Z':'M9 12h6m-6 4h4'}/>
    </svg>
    <span className="wl-filename" dir="rtl"><bdi>{path}</bdi></span>
    {changed&&<span className="wl-modified" title={changed} aria-hidden><Icon name="edit" size={12}/></span>}
  </button>
})

export const SourceView=memo(function SourceView({code,locale,allowed=false,work}:{code:string;locale:Locale;allowed?:boolean;work?:Work}){
  const project=useMemo(()=>readProject(code),[code])
  const [current,choose]=useState('')
  const [status,say]=useState('')
  const t=words(locale),l=labWords(locale)
  const source=useMemo(()=>project??singleProject(code),[project,code])
  const file=source.files.find(v=>v.path===(current||source.entry))||source.files[0]
  const raw=!project&&(!allowed||!work)
  const content=useMemo(()=>!raw&&file.content.length<=16000&&!/\.css$/i.test(file.path)?
    highlight(file.content,'tsx'):file.content,[raw,file])
  useEffect(()=>{
    if(!status)return
    const timer=window.setTimeout(()=>say(''),1800)
    return ()=>window.clearTimeout(timer)
  },[status])
  if(raw)return <pre tabIndex={0}><code>{code}</code></pre>
  async function copy(){
    try{
      await navigator.clipboard.writeText(file.content)
      if(work&&allowed)countCopy(work)
      measure('copy');say(t.copied)
    }catch{say(t.failed)}
  }
  return <section className="wl-source">
    <div className="wl-filebar">
      <div className="wl-files" role="group" aria-label={t.sourceCode}>{source.files.map(x=>
        <FileTab key={x.path} path={x.path} selected={x===file} entry={source.entry===x.path?l.entryLabel:undefined}
          onSelect={()=>{choose(x.path);say('')}}/>)}</div>
      {allowed&&<GlassButtonGroup size="sm" tempo="quick" className="wl-tools bg-surface text-foreground" aria-label={t.sourceCode}>
        {project&&<GlassButtonGroupItem onClick={()=>void copy()} aria-label={l.currentFile} data-swan-hint={l.currentFile}>
          <Icon name={status===t.copied?'check':'pin'} size={14}/><span role="status">{status||l.currentFile}</span>
        </GlassButtonGroupItem>}
        {project&&work&&<GlassButtonGroupSeparator/>}
        {work&&<ProjectDownloads source={()=>({project:source,work})} locale={locale}/>}
      </GlassButtonGroup>}
    </div>
    <pre key={file.path} tabIndex={0}><code>{content}</code></pre>
  </section>
})

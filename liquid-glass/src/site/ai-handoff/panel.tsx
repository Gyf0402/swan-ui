import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Toolbar } from '@ui-sdk/react/toolbar'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { Popover } from 'radix-ui'
import { localizedPath, PACKAGE_MANAGERS, PM_KEY, type PackageManager } from '../i18n'
import { measure } from '../activity'
import { clients, getCLI, primary, prompt, registry, targets, type Asset, type Target } from './handoff'
import { Glyph, Mark } from './icons'
import type { AgentMenuProps } from './index'
import { describe, download, preview, source, Unavailable } from './load'
import { createLibrary } from './local-library'
import { buildLocalLibraryItem } from './panel-save'
import { words } from './words'
import './panel.css'

export type PanelProps = AgentMenuProps & {
  quick:boolean; anchor:HTMLButtonElement; interactive:()=>void; done:(message?:string)=>void
  panelId:string; initialFocus?:'first'|'last'
}
// Keep all seven targets in view when a card sits in the middle of a grid.
// Short handsets use a bottom sheet anchored to the visible viewport.
function placement(anchor:HTMLButtonElement):'sheet'|'top'|'bottom'|'left'|'right' {
  const r=anchor.getBoundingClientRect()
  const w=document.documentElement.clientWidth
  const h=document.documentElement.clientHeight
  if(w<570)return 'sheet'
  if(h-r.bottom>586)return 'bottom'
  if(r.top>586)return 'top'
  if(r.left>328 || w-r.right>328)return r.left>w-r.right?'left':'right'
  return 'sheet'
}
function usePlacement(anchor:HTMLButtonElement,direct:boolean){
  const [place,set]=useState<ReturnType<typeof placement>>('bottom')
  useLayoutEffect(()=>{
    if(direct)return
    const update=()=>set(placement(anchor))
    update()
    window.addEventListener('resize',update)
    return ()=>window.removeEventListener('resize',update)
  },[anchor,direct])
  const sheet=place==='sheet'
  const target=useMemo(()=>({current:sheet?{
    getBoundingClientRect:()=>new DOMRect(document.documentElement.clientWidth/2,document.documentElement.clientHeight-6,0,0),
  }:anchor}),[sheet,anchor])
  return {target,place}
}
function manager():PackageManager {
  try{
    const v=localStorage.getItem(PM_KEY)
    return PACKAGE_MANAGERS.find(p=>p===v)??'npm'
  }catch{return 'npm'}
}
// One body of glass for the commands that sit together: the file toolbar, and a
// stacked one for the delivery commands. A row is never its own lens.
function FileActions({grouped,label,vertical,children}:{grouped?:boolean;label:string;vertical?:boolean;children:ReactNode}){
  const orientation=vertical?'vertical':'horizontal'
  const group=<GlassButtonGroup orientation={orientation} aria-label={label} size="sm"
    className={'ah-actions '+(vertical?'ah-commands ':'')+'bg-surface text-foreground dark:bg-neutral-800'}>
    {children}
  </GlassButtonGroup>
  // A grouped trigger's context crosses the portal. The glass body becomes a
  // ToolbarGroup, so the enclosing toolbar must own its orientation and focus.
  return grouped?<Toolbar orientation={orientation} aria-label={label}>{group}</Toolbar>:group
}
// Rows disabled while a request runs stay out of the arrow keys and Home/End.
const disabled=':disabled,[aria-disabled=true]'
const actions=`:is(.ah-command,.ah-option,.ah-icon):not(${disabled}),a[href]`
// The panel walks its own rows in the capture phase: a glass toolbar's roving
// focus would otherwise move onto a disabled item before this runs.
function keyboard(e:KeyboardEvent) {
  if(e.defaultPrevented||!(e.target instanceof HTMLElement)||e.target instanceof HTMLTextAreaElement||e.ctrlKey||e.metaKey||e.altKey)return
  // The SDK keeps disabled buttons focusable. Let it move along the file
  // toolbar only while its commands are available.
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    if(e.target.matches(disabled)){e.preventDefault();e.stopPropagation()}
    return
  }
  if(e.key!=='ArrowUp'&&e.key!=='ArrowDown'&&e.key!=='Home'&&e.key!=='End')return
  const buttons=[...e.currentTarget.querySelectorAll<HTMLElement>(actions)]
  e.preventDefault()
  e.stopPropagation()
  const total=buttons.length
  if(!total)return
  const i=buttons.indexOf(document.activeElement as HTMLElement)
  const next=e.key==='ArrowDown'?(i+1)%total:e.key==='ArrowUp'?(i<=0?total-1:i-1):e.key==='Home'?0:total-1
  buttons[next]?.focus()
}

export function Panel({id,title,locale,image,example,anchor,quick,interactive,done,panelId,initialFocus,grouped}:PanelProps) {
  const t=words(locale)
  const ref=useRef<HTMLDivElement>(null),manualRef=useRef<HTMLTextAreaElement>(null)
  const refocus=useRef(true)
  const entry=useRef(initialFocus)
  const {target,place}=usePlacement(anchor,quick)
  const [selected,select]=useState('')
  const [files,choose]=useState(false)
  const [item,set]=useState<Asset>()
  const [issue,warn]=useState('')
  const [saved,markSaved]=useState(false)
  const [manual,showManual]=useState('')
  const [photo,savePhoto]=useState<Blob>()
  const [busy,lock]=useState(false)
  // The state lands a render later: a second press in the same tick would read
  // `busy` as false and send the request twice.
  const running=useRef(false)
  const [attempt,retry]=useState(0)
  const active=useRef<AbortController|null>(null)
  const close = () =>{active.current?.abort();done()}
  function error(e:unknown) {
    interactive()
    markSaved(false)
    if(e instanceof Unavailable){set(undefined);warn(t.blocked);focusRow(actions)}
    else warn(t.fail)
  }
  async function text(value:string,label:string,signal:AbortSignal,isPrompt=false){
    signal.throwIfAborted()
    try{
      await navigator.clipboard.writeText(value)
      if(isPrompt)measure('prompt')
      if(!signal.aborted)done(label)
    }catch{if(!signal.aborted){interactive();showManual(value)}}
  }
  useEffect(()=>{
    const control=active.current=new AbortController()
    const {signal}=control
    async function start(){
      try{
        const current=await describe(id,locale,signal)
        signal.throwIfAborted()
        set(current)
        if(quick&&!attempt)await text(prompt(current,locale,location.origin,undefined,example),'',signal,true)
      }catch(e){if(!signal.aborted)error(e)}
    }
    void start()
    return ()=>control.abort()
  },[id,locale,attempt])
  useEffect(()=>{
    if(manual){manualRef.current?.focus();manualRef.current?.select()}
    else if(ref.current&&document.activeElement!==anchor&&!ref.current.contains(document.activeElement))ref.current.focus()
  },[manual,files,photo])
  useEffect(()=>{
    const panel=ref.current
    if(!entry.current||!panel||(!item&&!issue))return
    const rows=panel.querySelectorAll<HTMLElement>(actions)
    if(document.activeElement===panel)rows[entry.current==='first'?0:rows.length-1]?.focus()
    entry.current=undefined
  },[item,issue])
  const path=item&&(selected&&item.files.includes(selected)?selected:primary(item))
  const windows=/Windows/i.test(navigator.userAgent)
  const code=item&&path?getCLI(item,locale,location.origin,path,manager(),windows):undefined
  function focusRow(selector:string){
    requestAnimationFrame(()=>{
      const panel=ref.current
      const current=panel?.querySelector<HTMLElement>(selector)??panel?.querySelector<HTMLElement>(actions)
      current?.focus()
    })
  }
  function pick(next?:string){
    if(next)select(next)
    choose(!files)
    focusRow(files?'.ah-actions .ah-option':'[data-current=true]')
  }
  function reset(){
    warn('');markSaved(false);showManual('');savePhoto(undefined);choose(false)
    if(!item){
      entry.current='first'
      ref.current?.focus({preventScroll:true})
      retry(n=>n+1)
    }
    else focusRow(files?'.ah-actions .ah-icon':actions)
  }
  function saveLocal(item:Asset){
    warn('');markSaved(false)
    try{
      const store=createLibrary(window.localStorage)
      store.add(buildLocalLibraryItem(item) as Parameters<typeof store.add>[0])
      window.dispatchEvent(new CustomEvent('swan-ai:library-changed'))
      markSaved(true)
    }catch{
      warn(t.saveFailed)
    }
  }
  async function act(key:'copy'|'file'|'download'|'image'|'cli'|'save',tool?:Target){
    if(!item||!path||running.current||!active.current)return
    const {signal}=active.current
    running.current=true;lock(true);warn('')
    try{
      if(key==='file'||key==='download'){
        const content=await source(id,locale,path,signal)
        signal.throwIfAborted()
        if(key==='file')await text(content,path.split('/').at(-1)??'',signal)
        else{
          const name=path.split(/[\\/]/).at(-1)??''
          const clean=name.normalize('NFC').replace(/[^\p{L}\p{N}._-]/gu,'_').slice(-115)
          const safe=/^[\p{L}\p{N}_][\p{L}\p{N}_.-]*\.(?:[jt]sx?|[mc]js|css|json|html?|txt|md|vue|svelte)$/iu.test(clean)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(clean)
          download(new Blob([content],{type:'text/plain;charset=utf-8'}),safe?clean:'swan-source.txt')
          done()
        }
      } else {
        // An open menu cannot retain access after moderation or a change
        // in the creator's AI permission.
        const current=await describe(id,locale,signal)
        signal.throwIfAborted()
        if(key==='save'){
          saveLocal(current)
          focusRow('.ah-commands [data-saved]')
        } else if(key==='copy'){
          await text(prompt(current,locale,location.origin,tool,example),tool?clients[tool].name:'',signal,true)
        } else if(key==='cli'){
          if(!current.files.includes(path))throw new Unavailable()
          const cmd=getCLI(current,locale,location.origin,path,manager(),windows)
          if(!cmd)throw Error()
          await text(cmd,'CLI',signal)
        } else if(image){
          const blob=await preview(image,signal)
          signal.throwIfAborted()
          try {
            await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
            if(!signal.aborted)done('PNG')
          }catch{if(!signal.aborted)savePhoto(blob)}
        }
      }
    } catch(e){
      if(!signal.aborted){
        if(key==='image'&&!(e instanceof Unavailable))warn(t.noImage)
        else error(e)
      }
    } finally { running.current=false;if(!signal.aborted)lock(false) }
  }
  if(quick)return null
  const list=item&&item.files.length>1
  const current=path?.split(/[\\/]/).at(-1)
  return <Popover.Root open onOpenChange={open=>{if(!open)close()}}>
    <Popover.Anchor virtualRef={target}/>
    <Popover.Portal container={anchor.closest('dialog,[data-swan-popup-root]')||document.body}>
      <Popover.Content ref={ref} id={panelId} className="ah-panel" data-glass-skip="" aria-label={t.copyFor+' · '+title}
        sideOffset={8} collisionPadding={12} data-sheet={place==='sheet'||undefined}
        side={place==='sheet'?'top':place} align={place==='top'||place==='bottom'?'end':'center'} onKeyDownCapture={keyboard}
        onOpenAutoFocus={e=>{e.preventDefault();ref.current?.focus()}}
        onEscapeKeyDown={e=>{if(files||manual||photo){e.preventDefault();reset()}}}
        onCloseAutoFocus={e=>{e.preventDefault();if(refocus.current&&anchor.isConnected)anchor.focus({preventScroll:true})}}
        onInteractOutside={e=>{
          if(e.target instanceof Node&&anchor.contains(e.target))e.preventDefault()
          else refocus.current=false
        }}
        onClick={e=>e.stopPropagation()}>
        <div className="ah-scroll" aria-busy={busy||(!item&&!issue)}>
          <div className="ah-head">
            {(files||manual||photo)&&<button type="button" aria-label={t.back} aria-keyshortcuts="Escape" onClick={reset}><Glyph name="back"/></button>}
            <strong dir="auto" title={files?t.choose:title}>{files?t.choose:title}</strong>
            <button type="button" aria-label={t.close} onClick={close}
              aria-keyshortcuts={files||manual||photo?undefined:'Escape'}>
              {!files&&!manual&&!photo&&<kbd className="sn-kbd" aria-hidden>Esc</kbd>}
              <Glyph name="close"/>
            </button>
          </div>
          {issue&&<div className="ah-notice" role="alert">{issue}</div>}
          {manual?<><p className="ah-notice">{t.manual}</p>
            <textarea rows={7} aria-label={t.manual} readOnly ref={manualRef} onFocus={e=>e.currentTarget.select()} value={manual}/>
            <FileActions label={t.all} grouped={grouped} vertical>
              <GlassButtonGroupItem className="ah-command" onClick={()=>manualRef.current?.select()}><Glyph name="copy"/>{t.all}</GlassButtonGroupItem>
            </FileActions></>:
          photo?<FileActions label={t.saveImage} grouped={grouped} vertical>
              <GlassButtonGroupItem className="ah-command" onClick={()=>{download(photo,'swan-preview.png');done()}}><Glyph name="download"/>{t.saveImage}</GlassButtonGroupItem>
            </FileActions>:
          !item?issue?<FileActions label={t.retry} grouped={grouped} vertical>
              <GlassButtonGroupItem className="ah-command" onClick={reset}><Glyph name="retry"/>{t.retry}</GlassButtonGroupItem>
            </FileActions>:<p role="status" className="ah-notice">{t.pending}</p>:
          files?<>{item.files.map(f=><button type="button" className="ah-option ah-filename"
            key={f} data-current={path===f||undefined} aria-pressed={path===f} onClick={()=>pick(f)}>
            <Glyph name="file"/><bdi>{f}</bdi>{path===f&&<Glyph name="check" size={15}/>}</button>)}</>:
          <>
            <FileActions label={title} grouped={grouped} vertical>
              <GlassButtonGroupItem className="ah-command" disabled={busy} onClick={()=>void act('copy')}>
                <Glyph name="copy"/>{t.quick}
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator/>
              <GlassButtonGroupItem className="ah-command" data-saved={saved||undefined} disabled={busy} onClick={()=>void act('save')}>
                <Glyph name={saved?'check':'save'}/>{t.saveLibrary}
              </GlassButtonGroupItem>
              {image&&<><GlassButtonGroupSeparator/>
                <GlassButtonGroupItem className="ah-command" disabled={busy} onClick={()=>void act('image')}>
                  <Glyph name="photo"/>{t.image}
                </GlassButtonGroupItem></>}
              {code&&<><GlassButtonGroupSeparator/>
                <GlassButtonGroupItem className="ah-command" disabled={busy} title={code} onClick={()=>void act('cli')}>
                  <Glyph name="cli"/>{registry(item)?t.installer:t.cli}
                </GlassButtonGroupItem></>}
            </FileActions>
            {saved&&!issue&&<div className="ah-saved" role="status">{t.savedLibrary}</div>}
            {item.sourceAvailable===false?<p className="ah-foot">{t.noSource}</p>:
              <FileActions label={t.files} grouped={grouped}>
                <GlassButtonGroupItem title={t.copy+' · '+path} aria-label={t.copy+' · '+path} className="ah-option"
                  disabled={busy} onClick={()=>void act('file')}><Glyph name="code"/><bdi>{current}</bdi></GlassButtonGroupItem>
                {list&&<GlassButtonGroupItem data-swan-hint={t.choose} aria-label={t.choose} className="ah-icon" disabled={busy} onClick={()=>pick()}>{item.files.length}<Glyph name="arrow" size={13}/></GlassButtonGroupItem>}
                <GlassButtonGroupSeparator/>
                <GlassButtonGroupItem data-swan-hint={t.download} aria-label={t.download} className="ah-icon" disabled={busy}
                  onClick={()=>void act('download')}><Glyph name="download" size={16}/></GlassButtonGroupItem>
              </FileActions>}
            <div className="ah-divider">{t.copyFor}</div>
            {targets.map(tool=><button key={tool} type="button" className="ah-option ah-tool" disabled={busy} onClick={()=>void act('copy',tool)}>
              <Mark tool={tool}/>{clients[tool].name}
              <kbd className="sn-kbd" aria-hidden><Glyph name="enter" size={13}/></kbd>
              <Glyph name="copy" size={15}/>
            </button>)}
            <div className="ah-bottom"><span>{t.noSend}</span>
              <a href={localizedPath('/docs/ai',locale)}>{t.setup}<Glyph name="go" size={13}/></a>
            </div>
          </>}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

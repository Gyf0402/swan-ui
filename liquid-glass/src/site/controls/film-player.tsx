import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { LOCALES, LANGUAGE_NAMES, type Locale } from '../i18n'
import { SwanSelect } from './choice'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import './film-player.css'

const text={
  zh:['播放','暂停','播放进度','静音','取消静音','音量','字幕','关闭字幕','倍速','全屏','退出全屏','画中画'],
  en:['Play','Pause','Seek','Mute','Unmute','Volume','Subtitles','Off','Speed','Full screen','Exit full screen','Picture in picture'],
  ja:['再生','一時停止','再生位置','ミュート','ミュート解除','音量','字幕','オフ','再生速度','全画面','全画面を終了','ピクチャーインピクチャー'],
  ko:['재생','일시정지','탐색','음소거','음소거 해제','볼륨','자막','끄기','재생 속도','전체 화면','전체 화면 종료','화면 속 화면'],
  tr:['Oynat','Duraklat','Oynatma konumu','Sessiz','Sesi aç','Ses','Altyazı','Kapalı','Hız','Tam ekran','Tam ekrandan çık','Resim içinde resim'],
}
const glyphs={
  play:'M7 4.8 20 12 7 19.2Z',
  pause:'M7.5 5.5h2v13h-2ZM15 5.5h2v13h-2Z',
  audio:'M3 9h4l5-4v14l-5-4H3ZM16 8.3q3.6 3.7 0 7.4M19 5.4q6 6.6 0 13.2',
  mute:'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
  full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  normal:'M9 4v5H4m11-5v5h5M4 15h5v5m11-5h-5v5',
  pip:'M12 12h9v7h-9ZM21 9V5H3v14h6',
}
function Glyph({name}:{name:keyof typeof glyphs}){
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill={name==='play'||name==='pause'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={glyphs[name]}/>
  </svg>
}
const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
const loaded=(ratio:number)=>({'--range-progress':(100*ratio)+'%'}) as CSSProperties
type Props={
  player:RefObject<HTMLVideoElement|null>
  locale:Locale
  title:string
  sync:()=>void
  failed:()=>void
}
type FilmElement=HTMLVideoElement&{webkitEnterFullscreen?:()=>void}

export function FilmPlayer({player,locale,title,sync,failed}:Props){
  const shell=useRef<HTMLDivElement>(null)
  const hide=useRef(0)
  const [playing,play]=useState(false)
  const [awake,show]=useState(true)
  const [speed,rate]=useState(1)
  const [volume,level]=useState(1)
  const [caption,choose]=useState<Locale|''>(locale)
  const lastCaption=useRef(locale)
  const [line,write]=useState('')
  const [duration,length]=useState(0)
  const [position,seek]=useState(0)
  const [full,expand]=useState(false)
  const [pip,allowPip]=useState(false)
  const [canExpand,allowFull]=useState(false)
  const t=text[locale]
  useEffect(()=>{
    lastCaption.current=locale
    choose(locale)
  },[locale])
  function selectCaption(next:Locale|''){
    if(next)lastCaption.current=next
    choose(next)
  }
  function wake(){
    show(true)
    window.clearTimeout(hide.current)
    hide.current=window.setTimeout(()=>show(false),2300)
  }
  useEffect(()=>{
    const video:FilmElement|null=player.current
    const resized=()=>{expand(document.fullscreenElement===shell.current);wake()}
    allowFull(!!(document.fullscreenEnabled && shell.current?.requestFullscreen) || !!video?.webkitEnterFullscreen)
    allowPip(!!document.pictureInPictureEnabled&&!!video?.requestPictureInPicture)
    document.addEventListener('fullscreenchange',resized)
    return ()=>{
      window.clearTimeout(hide.current)
      document.removeEventListener('fullscreenchange',resized)
    }
  },[player])
  // Keep the original VTT tracks. Draw the active text above the controls, so
  // neither a short screen nor scrubbing covers the line being spoken.
  useEffect(()=>{
    const video=player.current
    if(!video)return
    let selected:TextTrack|undefined
    for(const track of Array.from(video.textTracks)){
      track.mode=track.language===caption?'hidden':'disabled'
      if(track.language===caption)selected=track
    }
    const refresh=()=>{
      const cues=Array.from(selected?.activeCues??[]) as VTTCue[]
      write(cues.map(c=>c.text).join('\n'))
    }
    refresh()
    selected?.addEventListener('cuechange',refresh)
    return ()=>selected?.removeEventListener('cuechange',refresh)
  },[caption,player,duration])
  function toggle(){
    const v=player.current
    if(!v)return
    wake()
    if(v.paused)void v.play().catch(()=>play(false))
    else v.pause()
  }
  function silence(){
    const v=player.current
    if(!v)return
    if(v.volume===0){v.volume=1;v.muted=false}
    else v.muted=!v.muted
  }
  function jump(time:number){
    const v=player.current
    if(!v||!duration)return
    v.currentTime=Math.max(0,Math.min(time,duration))
    seek(v.currentTime)
  }
  async function fullscreen(){
    const target=shell.current,video=player.current as FilmElement|null
    if(!target||!video)return
    try{
      if(document.fullscreenElement===target)await document.exitFullscreen()
      else if(document.fullscreenEnabled&&typeof target.requestFullscreen==='function')await target.requestFullscreen()
      else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen()
      else allowFull(false)
    }catch(error){
      const unsupported=!(document.fullscreenEnabled&&target.requestFullscreen)&&!video.webkitEnterFullscreen
      if(unsupported||(error instanceof DOMException&&error.name==='NotSupportedError'))allowFull(false)
    }
  }
  async function picture(){
    const video=player.current
    if(!video)return
    try{
      if(document.pictureInPictureElement)await document.exitPictureInPicture()
      else if(document.pictureInPictureEnabled&&typeof video.requestPictureInPicture==='function')await video.requestPictureInPicture()
      else allowPip(false)
    }catch(error){
      if(!document.pictureInPictureEnabled||(error instanceof DOMException&&error.name==='NotSupportedError'))allowPip(false)
    }
  }
  return <div className="swan-film" ref={shell} role="group" aria-label={title}
    data-awake={(!playing||awake)||undefined} onPointerMove={wake} onFocus={wake}
    onKeyDown={event=>{
      const el=event.target as HTMLElement
      if(event.defaultPrevented ||event.altKey||event.ctrlKey||event.metaKey||el.closest('input,select,textarea,[contenteditable],[role=combobox],[role=listbox]'))return
      if(event.shiftKey&&event.key.toLowerCase()==='c')return
      if(event.key.startsWith('Arrow') && el.closest('[role=toolbar]'))return
      switch(event.key.toLowerCase()){
        case 'k':toggle();break
        case 'm':silence();break
        case 'c':choose(caption?'':lastCaption.current);break
        case 'f':void fullscreen();break
        case 'arrowleft':jump(position-5);break
        case 'arrowright':jump(position+5);break
        default:return
      }
      event.preventDefault()
      wake()
    }}>
    <video ref={player} aria-label={title} src="/film/swan-ui.mp4" poster="/film/swan-ui.webp" playsInline autoPlay
      onError={failed}
      onLoadedMetadata={e=>length(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}
      onTimeUpdate={e=>{seek(e.currentTarget.currentTime);sync()}} onSeeked={sync}
      onPlaying={()=>{play(true);wake()}} onPause={()=>play(false)}
      onRateChange={e=>rate(e.currentTarget.playbackRate)}
      onVolumeChange={e=>level(e.currentTarget.muted?0:e.currentTarget.volume)}>
      {LOCALES.map(lang=><track key={lang} kind="subtitles" label={LANGUAGE_NAMES[lang]} srcLang={lang} src={'/film/swan-ui.'+lang+'.vtt'}/>)}
    </video>
    <button type="button" className="film-surface" aria-label={title+' · '+(playing?t[1]:t[0])} onClick={event=>{
      if(!awake&&playing&&event.nativeEvent instanceof PointerEvent&&event.nativeEvent.pointerType==='touch')wake()
      else toggle()
    }} onDoubleClick={()=>void fullscreen()}/>
    {line&&<div className="film-sub"><span>{line}</span></div>}
    <div className="film-shelf" onPointerDown={wake}>
      <input className="film-timeline" type="range" aria-label={t[2]} min="0" max={duration||1} step=".05"
        disabled={!duration} value={position} aria-valuetext={clock(position)+' / '+clock(duration)}
        style={loaded(position/(duration||1))} onChange={e=>jump(e.target.valueAsNumber)}/>
      <div className="film-tools">
        <GlassButtonGroup size="sm" tempo="quick" aria-label={title} className="bg-neutral-800 text-white">
          <GlassButtonGroupItem aria-label={playing?t[1]:t[0]} onClick={toggle}><Glyph name={playing?'pause':'play'}/></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label={volume?t[3]:t[4]} onClick={silence}><Glyph name={volume?'audio':'mute'}/></GlassButtonGroupItem>
        </GlassButtonGroup>
        <input type="range" className="film-volume" min="0" max="1" step=".01" aria-label={t[5]} value={volume} style={loaded(volume)}
          onChange={e=>{if(player.current){player.current.muted=false;player.current.volume=e.target.valueAsNumber}}}/>
        <time>{clock(position)}<span> / {clock(duration)}</span></time>
        <SwanSelect className="film-rate" aria-label={t[8]} value={speed} onValueChange={next=>{if(player.current)player.current.playbackRate=Number(next)}}>
          {[.5,.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}×</option>)}
        </SwanSelect>
        <SwanSelect className="film-cc" caption="CC" aria-label={t[6]+' · '+(caption?LANGUAGE_NAMES[caption]:t[7])}
          value={caption} onValueChange={next=>selectCaption(next as Locale|'')}>
          <option value="">{t[7]}</option>
          {LOCALES.map(lang=><option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}</option>)}
        </SwanSelect>
        {(pip||canExpand)&&<GlassButtonGroup size="sm" tempo="quick" aria-label={canExpand?t[9]:t[11]} className="film-screen bg-neutral-800 text-white">
          {pip&&<GlassButtonGroupItem className="film-pip" aria-label={t[11]} onClick={()=>void picture()}><Glyph name="pip"/></GlassButtonGroupItem>}
          {canExpand&&<GlassButtonGroupItem aria-label={full?t[10]:t[9]} onClick={()=>void fullscreen()}><Glyph name={full?'normal':'full'}/></GlassButtonGroupItem>}
        </GlassButtonGroup>}
      </div>
    </div>
  </div>
}

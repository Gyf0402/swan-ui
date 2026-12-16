import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { kinds, type Kind } from './model'
import { words } from './words'
import { writing } from './writing'
import type { Locale } from '../i18n'
import './controls.css'

const paths = {
  feedback:'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5.5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h8m-8 4h4',
  day:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-7 8 2 2 4-4',
  launch:'M21 3c-5 0-10 2-13 9l4 4c7-3 9-8 9-13ZM9 10H5l-3 4h5m7 1v4l-4 3v-5m-4 0-3 4m13-12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  star:'M12 2l3 6.7 7 .9-5.2 5 1.35 7.2L12 18.3l-6.15 3.5 1.35-7.2-5.2-5 7-.9Z',
  inbox:'M5.5 9a6.5 6.5 0 1 1 13 0c0 6 2.5 6 2.5 8H3c0-2 2.5-2 2.5-8ZM9.5 20a3 3 0 0 0 5 0',
  stats:'M4 19V9m5 10V4m6 15v-7m5 7V7',
  profile:'M7.6 7.5a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0M3 21q.6-6 9-6t9 6',
  network:'M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M2 20q0-6 7-6t7 6M16 4q6 3 0 7m2 4q4 0 4 5',
  income:'M3 18l6-6 4 3 8-9m-7 0h7v7',
  wallet:'M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M7 15h4',
  security:'M12 2 3.5 5v6.3q0 6.4 8.5 10.7 8.5-4.3 8.5-10.7V5L12 2Zm-4 9 3 3 5-5',
  rights:'M12 3v18m-5 0h10M3 6h18M6 6l-4 9q4 4 8 0L6 6Zm12 0-4 9q4 4 8 0l-4-9Z',
  albums:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Zm0 9 6-6 5 5 3-3 4 4M7 21h10',
  saved:'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z',
  recent:'M3.2 10a9 9 0 1 1 1.2 7M3 5v5h5M12 7v5l3.5 2',
  works:'m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  new:'M5 12h14M12 5v14',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2.2 5.3L21 21',
  folder:'M3 7V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0h10',
  down:'m6 9 6 6 6-6',
  close:'m6 6 12 12M6 18 18 6',
  check:'m4 12 5 5L20 6',
  back:'M20 12H4m7-7-7 7 7 7',
  out:'M5 19 19 5M7 5h12v12',
  hot:'M13 2c2 7-8 6-5 13-2-1-3-3-3-4a8 8 0 1 0 14-2c0 2-1 3-2 3 1-4-1-8-4-10Z',
  pin:'M8 12a4 4 0 0 0 6 0l4-4a4 4 0 0 0-5-6L9 6m7 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 5 6l4-4',
  play:'M6 4v16l13-8Z',
  pause:'M8 5v14M16 5v14',
  remove:'M3 6h18m-13 0 1-3h6l1 3M5 6l1 14h12l1-14M10 10v6m4-6v6',
  upload:'M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3M7 9l5-5 5 5m-5-5v11',
  forward:'m9 6 6 6-6 6',
  lock:'M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 4v3',
  edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15Z',
  more:'M4 12h.2M12 12h.2M20 12h.2',
}
export function Icon({name,size=17,fill=false}:{name:keyof typeof paths;size?:number;fill?:boolean}) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill={fill?'currentColor':'none'} stroke="currentColor" strokeWidth={name==='more'?3.6:1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={paths[name]}/></svg>
}

const searchOptics={shadow:.5,shadowOffset:.68,shadowSoftness:2.5}
export function Search({locale,q,change}:{locale:Locale;q:string;change:(q:string)=>void}) {
  const t=words(locale)
  return <div role="search" className="uc-search"><GlassInput value={q} onValueChange={change} start={<Icon name="search" size={17}/>}
    className="w-full" aria-label={t.search} placeholder={t.search} clearLabel={t.reset}
    optics={searchOptics}
    onKeyDown={e=>{if(e.key==='Escape')change('')}} /></div>
}
export type Filter='all'|Kind
export function Filters({locale,kind,change}:{locale:Locale;kind:Filter;change:(kind:Filter)=>void}) {
  const t=words(locale)
  return <div className="sn-toolbar-rail uc-filter-list">
    <GlassTabs aria-label={writing(locale).kind} value={kind} onValueChange={change} className="uc-kinds uc-filter-tabs"
      options={(['all',...kinds] as const).map(value=>({value,label:t[value]}))}/>
  </div>
}
export function More({locale,load}:{locale:Locale;load:()=>void}) {
  return <div className="uc-more"><GlassButton size="sm" onClick={load}>{words(locale).more}</GlassButton></div>
}
export function Empty({title,action,text,icon='saved'}:{title:string;action:()=>void;text:string;icon?:keyof typeof paths}) {
  return <div className="uc-empty"><span><Icon name={icon} size={27}/></span><h2>{title}</h2>
    <GlassButton size="sm" onClick={action}>{text}</GlassButton></div>
}

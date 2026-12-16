import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import type { Locale } from '../i18n'
import { filterLabels, type FilterLabels } from './search-filter-labels'
import type { DiscoveryFacet, DiscoveryFilters, FactOptions } from './search-filters'

export type DiscoveryDensity='a'|'b'

type Props={
  locale:Locale
  visual:ReactNode
  open:boolean
  onOpenChange:(open:boolean)=>void
  filters:DiscoveryFilters
  options:FactOptions
  activeCount:number
  loading:boolean
  failed:boolean
  factsFiltered?:boolean
  retry:()=>void
  density:DiscoveryDensity
  onDensity:(value:DiscoveryDensity)=>void
  onToggle:(facet:DiscoveryFacet,value:string)=>void
  onClear:()=>void
}

const groups=['stack','effect','license'] as const

function GridGlyph({compact}:{compact:boolean}){
  const n=compact?3:2,step=12/n,side=step-1.4
  return <svg width="15" height="15" viewBox="0 0 14 14" aria-hidden fill="currentColor">
    {Array.from({length:n*n},(_,i)=><rect key={i} x={1.7+(i%n)*step} y={1.7+Math.floor(i/n)*step} width={side} height={side} rx={side*.24}/>)}
  </svg>
}

function label(t:FilterLabels,value:string){
  return t[value as keyof FilterLabels]||value
}

export function DiscoveryFilterControls(props:Props){
  const {locale,open,onOpenChange,filters,options,activeCount,loading,failed,retry,density,onDensity,onToggle,onClear}=props
  const t=filterLabels(locale)
  const id=useId()
  const trigger=id+'-toggle'
  function close(){
    onOpenChange(false)
    document.getElementById(trigger)?.focus()
  }
  function escape(event:KeyboardEvent){
    if(open&&event.key==='Escape'&&!event.defaultPrevented&&!event.nativeEvent.isComposing){
      event.preventDefault()
      close()
    }
  }
  const summary=activeCount?`${t.advanced} · ${activeCount}`:t.advanced
  const failedText=activeCount>0&&(props.factsFiltered??true)?t.failedFiltered:t.failed
  return <>
    <GlassButtonGroup size="sm" tempo="quick" className="sw-search-tools bg-surface text-foreground" aria-label={t.open}>
      {props.visual}
      <GlassButtonGroupSeparator />
      <GlassButtonGroupItem id={trigger} className="sw-advanced-toggle" aria-expanded={open} aria-controls={id}
        aria-label={summary} onClick={()=>onOpenChange(!open)} onKeyDown={escape}>
        <svg aria-hidden viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
          <path d="M2 6h3m4 0h9M2 14h9m4 0h3"/><circle cx="7" cy="6" r="2.15"/><circle cx="13" cy="14" r="2.15"/>
        </svg>
        <span>{t.advanced}</span>
        {!!activeCount&&<b aria-hidden>{activeCount}</b>}
      </GlassButtonGroupItem>
    </GlassButtonGroup>
    <div id={id} className="sw-advanced" hidden={!open} data-density={density} role="region" aria-label={t.advanced}
      onKeyDown={escape}>
      {open&&<>
        <header className="sw-advanced-head">
          <h2>{t.advanced}</h2>
          <GlassButtonGroup size="sm" tempo="quick" className="sw-advanced-actions bg-surface text-foreground" aria-label={t.advanced}>
            <GlassButtonGroupItem disabled={!activeCount} onClick={onClear}>{t.clear}</GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem className="sw-advanced-close" aria-label={t.close} title={t.close} onClick={close}>
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m5 5 10 10M15 5 5 15"/></svg>
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </header>
        {(loading||failed)&&<div className={'sw-facts-status'+(failed?' is-failed':'')} role={failed?'alert':'status'}>
          <span>{failed?failedText:t.loading}</span>
          {failed&&<GlassButton size="sm" onClick={retry}>{t.retry}</GlassButton>}
        </div>}
        <div className="sw-advanced-groups">
          {groups.map(group=>{
            const rows=options[group]
            if(!rows.length)return null
            return <fieldset key={group} className="sw-advanced-group" data-facet={group}>
              <legend>{t[group]}</legend>
              <div className="sw-option-grid">
                {/* Multi-select chips wrap onto multiple rows. Standalone items keep their own tab stops without a lens for every chip. */}
                {rows.map(row=><GlassButtonGroupItem key={row.value}
                  aria-pressed={(filters[group] as readonly string[]).includes(row.value)}
                  onClick={()=>onToggle(group,row.value)}>
                  <svg aria-hidden viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 7 3 3 6-6"/></svg>
                  <span>{label(t,row.value)}</span><span>{row.count.toLocaleString(locale)}</span>
                </GlassButtonGroupItem>)}
              </div>
            </fieldset>
          })}
        </div>
        {!loading&&!failed&&!options.stack.length&&!options.effect.length&&!options.license.length&&<p className="sw-facts-empty">{t.none}</p>}
        <footer className="sw-advanced-foot">
          <span>{t.note}</span>
          <div className="sw-card-layout" title={t.experimentNote}>
            <span>{t.experiment}</span>
            <GlassTabs size="sm" aria-label={t.experiment} value={density} onValueChange={onDensity}
              options={(['a','b'] as const).map(value=>({
                value, icon:<GridGlyph compact={value==='b'}/>, label:value==='a'?t.variantA:t.variantB,
              }))}/>
          </div>
        </footer>
      </>}
    </div>
  </>
}

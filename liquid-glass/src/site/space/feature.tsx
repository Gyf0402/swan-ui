import { useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { FrameSection } from '../chrome'
import { localizedPath, type Locale } from '../i18n'
import { ResourceCard } from './tile'
import { Icon } from './controls'
import { measure } from '../activity'
import { copyFor } from './lex'
import { words } from './words'
import { arranged, useDiscovery, type Feature } from './discovery'
import './feature.css'

export function featureUrl(locale:Locale,id?:string) {
  return localizedPath('/community?tab=picks'+(id?'&feature='+encodeURIComponent(id):''),locale)
}
export function FeatureIntro({locale,feature,active}:{locale:Locale;feature:Feature;active:boolean}){
  const [state,setState]=useState('')
  const t=copyFor(locale),w=words(locale)
  const url=featureUrl(locale,feature.id)
  async function share(){
    try{await navigator.clipboard.writeText(new URL(url,location.href).href);measure('share');setState(t.featureCopied)}
    catch{setState(w.failed)}
    window.setTimeout(()=>setState(''),1800)
  }
  return <section className="ed-banner" data-tone={feature.tone}>
    <div>
      <div className="ed-label"><Icon name="star" size={16}/>{t.feature}</div>
      <h2 className="font-display" dir="auto">{feature.title}</h2>
      {feature.summary&&<p dir="auto">{feature.summary}</p>}
    </div>
    <div className="ed-actions">
      {active?<a href={featureUrl(locale)}><Icon name="back" size={15}/>{t.editPick}</a>:
        <a href={url}>{t.readFeature}<Icon name="forward" size={15}/></a>}
      <GlassButton size="sm" onClick={share} icon={<Icon name="pin" size={15}/>}><span aria-live="polite">{state||t.featureShare}</span></GlassButton>
    </div>
    <span className="ed-stack" aria-hidden><i/><i/><i/></span>
  </section>
}
export function HomeEdit({locale}:{locale:Locale}){
  const {data}=useDiscovery()
  const t=copyFor(locale),front=arranged(data).slice(0,3)
  const feature=data?.feature
  if(front.length<3)return null
  return <FrameSection id="editors" inner="ed-home">
    <div className="ed-top">
      <div>
        {feature&&<div className="ed-label"><Icon name="star" size={15}/>{t.feature}</div>}
        <h2 className="font-display" dir="auto">{feature?.title||t.editPick}</h2>
        {feature?.summary&&<p dir="auto">{feature.summary}</p>}
      </div>
      <a className="ed-all" href={featureUrl(locale,feature?.id)}>{feature?t.readFeature:t.seePicks}<Icon name="forward" size={15}/></a>
    </div>
    <div className="sw-grid">
      {front.map(item=><ResourceCard key={item.id} item={item} locale={locale}/>)}
    </div>
  </FrameSection>
}

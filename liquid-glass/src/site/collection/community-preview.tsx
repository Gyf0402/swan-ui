import type { Locale } from '../i18n'
import LiquidGlassSignIn from '../../community/LiquidGlassSignIn'
import GlassArcPricing from '../../community/GlassArcPricing'
import QuickstartChecklist from '../../community/QuickstartChecklist'
import signIn from '../../community/LiquidGlassSignIn.tsx?raw'
import pricing from '../../community/GlassArcPricing.tsx?raw'
import checklist from '../../community/QuickstartChecklist.tsx?raw'
import OrbitStudy from '../../community/OrbitStudy'
import rawOrbitStudy from '../../community/OrbitStudy.tsx?raw'
import SignalGrid from '../../community/SignalGrid'
import rawSignalGrid from '../../community/SignalGrid.tsx?raw'
import TravelPass from '../../community/TravelPass'
import rawTravelPass from '../../community/TravelPass.tsx?raw'
import SpringDrag from '../../community/SpringDrag'
import rawSpringDrag from '../../community/SpringDrag.tsx?raw'
import BudgetRange from '../../community/BudgetRange'
import rawBudgetRange from '../../community/BudgetRange.tsx?raw'
import QuickSwitch from '../../community/QuickSwitch'
import rawQuickSwitch from '../../community/QuickSwitch.tsx?raw'
import './community.css'

const examples = {
  'orbit-study': { Component:OrbitStudy, source:rawOrbitStudy },
  'signal-data-grid': { Component:SignalGrid, source:rawSignalGrid },
  'tilt-pass': { Component:TravelPass, source:rawTravelPass },
  'spring-drag': { Component:SpringDrag, source:rawSpringDrag },
  'budget-range-slider': { Component:BudgetRange, source:rawBudgetRange },
  'quick-command': { Component:QuickSwitch, source:rawQuickSwitch },
  'glass-sign-in': { Component: LiquidGlassSignIn, source: signIn },
  'tier-pricing': { Component: GlassArcPricing, source: pricing },
  'quickstart-checklist': { Component: QuickstartChecklist, source: checklist },
}

function example(slug: string) {
  if (!Object.hasOwn(examples, slug)) throw new Error('Unknown example: ' + slug)
  return examples[slug as keyof typeof examples]
}

export function communityCode(slug: string): string {
  return example(slug).source
}

export function CommunityPreview({ slug, locale, compact }: { slug: string; locale: Locale; compact?: boolean }) {
  const { Component } = example(slug)
  return (
    <div className="swan-community" data-compact={compact || undefined} data-example={slug} inert={compact}>
      <div className="swan-community-canvas">
        <Component locale={locale} />
      </div>
    </div>
  )
}

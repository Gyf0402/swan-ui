// Declared discovery facts only. Unknown or missing metadata never becomes a
// guessed framework, licence or visual class; it stays outside the facet.
import { flags, hasFlag } from './search-meta.ts'
import type { Category } from './classify.ts'
import { categoryOf, sourceOf, type Filter, type Result } from './grid.ts'

export const discoveryStacks = ['react','next','tailwind','html','vue'] as const
export const discoveryEffects = ['motion','gsap','three'] as const
export const discoveryLicenses = ['mit','apache','cc0','ccby','reference','unreported','other'] as const

export type DiscoveryStack = typeof discoveryStacks[number]
export type DiscoveryEffect = typeof discoveryEffects[number]
export type DiscoveryLicense = typeof discoveryLicenses[number]
export type DiscoveryFacet = 'stack' | 'effect' | 'license'
export type DiscoveryFilters = {stack:DiscoveryStack[];effect:DiscoveryEffect[];license:DiscoveryLicense[]}
export type FactMap = ReadonlyMap<string, number>
export type EntryFacts = {stack:DiscoveryStack[];effect:DiscoveryEffect[];license:DiscoveryLicense[]}
export type FactCounts = {stack:Partial<Record<DiscoveryStack,number>>;effect:Partial<Record<DiscoveryEffect,number>>;license:Partial<Record<DiscoveryLicense,number>>}
export type FactOptions = {stack:{value:DiscoveryStack;count:number}[];effect:{value:DiscoveryEffect;count:number}[];license:{value:DiscoveryLicense;count:number}[]}

export const emptyDiscoveryFilters = ():DiscoveryFilters=>({stack:[],effect:[],license:[]})
export const discoveryFacets:DiscoveryFacet[]=['stack','effect','license']
const stacks=new Set<string>(discoveryStacks)
const effects=new Set<string>(discoveryEffects)
const licenses=new Set<string>(discoveryLicenses)

function clean<const T extends readonly string[]>(raw:unknown,allowed:ReadonlySet<string>,order:T):T[number][] {
  const values=Array.isArray(raw)?raw:[raw]
  const found=new Set<string>()
  for(const value of values){
    if(typeof value!=='string')continue
    for(const part of value.slice(0,640).split(',')){
      const key=part.trim().toLowerCase()
      if(allowed.has(key))found.add(key)
    }
  }
  return order.filter(value=>found.has(value))
}

export function parseDiscoveryFilters(search:Record<string,unknown>):DiscoveryFilters {
  return {
    stack:clean(search.stack,stacks,discoveryStacks),
    effect:clean(search.effect,effects,discoveryEffects),
    license:clean(search.license,licenses,discoveryLicenses),
  }
}

export function encodeDiscoveryFilters(filters:DiscoveryFilters) {
  return {
    stack:filters.stack.length?filters.stack.join(','):undefined,
    effect:filters.effect.length?filters.effect.join(','):undefined,
    license:filters.license.length?filters.license.join(','):undefined,
  }
}

export function activeDiscoveryFilters(filters:DiscoveryFilters){
  return filters.stack.length+filters.effect.length+filters.license.length
}

export function toggleDiscoveryValue<F extends DiscoveryFacet>(filters:DiscoveryFilters,facet:F,value:DiscoveryFilters[F][number]):DiscoveryFilters {
  const current=filters[facet] as string[]
  const next=current.includes(value)?current.filter(item=>item!==value):[...current,value]
  const order=(facet==='stack'?discoveryStacks:facet==='effect'?discoveryEffects:discoveryLicenses) as readonly string[]
  return {...filters,[facet]:order.filter(item=>next.includes(item))} as DiscoveryFilters
}

export function licenseKey(raw:unknown):DiscoveryLicense|undefined {
  if(typeof raw!=='string')return
  const value=raw.trim().toLowerCase()
  if(!value)return 'unreported'
  if(/^mit(?: license)?$/.test(value))return 'mit'
  if(/^apache[- ]2\.0$/.test(value))return 'apache'
  if(/^cc0(?:[- ]1\.0)?$/.test(value))return 'cc0'
  if(/^cc[- ]by[- ]4\.0$/.test(value))return 'ccby'
  if(value==='reference')return 'reference'
  return 'other'
}

function fromBits(bits:number) {
  const stack:DiscoveryStack[]=[],effect:DiscoveryEffect[]=[],license:DiscoveryLicense[]=[]
  for(const key of flags){
    if(!hasFlag(bits,key))continue
    const flag=key as string
    if(stacks.has(flag))stack.push(flag as DiscoveryStack)
    else if(effects.has(flag))effect.push(flag as DiscoveryEffect)
    else if(licenses.has(flag))license.push(flag as DiscoveryLicense)
  }
  return {stack,effect,license}
}

// Built-in glass components and our React community studies declare React and
// MIT in the catalogue. Creator works use their saved licence and format.
// Imported 21st records use only the cached dependency/licence facts.
export function factsOf(entry:Result,bits?:FactMap):EntryFacts {
  if(entry.kind==='snapshot')return bits?.has(entry.id)?fromBits(bits.get(entry.id)!):{stack:[],effect:[],license:[]}
  if(entry.kind==='creator'){
    const license=licenseKey(entry.work.license)
    return {
      stack:entry.work.format==='html'?['html']:[],
      effect:[],
      license:license?[license]:[],
    }
  }
  if(entry.kind==='community'){
    const license=licenseKey(entry.sample.license)
    return {stack:['react'],effect:[],license:license?[license]:[]}
  }
  if(entry.kind==='glass')return {stack:['react'],effect:[],license:['mit']}
  return {stack:[],effect:[],license:[]}
}

const keys=['stack','effect','license'] as const
function matches<F extends DiscoveryFacet>(selected:DiscoveryFilters[F],values:DiscoveryFilters[F]) {
  return !selected.length||values.some(value=>selected.includes(value as never))
}

export function matchesDiscovery(facts:EntryFacts,filters:DiscoveryFilters) {
  return matches(filters.stack,facts.stack)&&matches(filters.effect,facts.effect)&&matches(filters.license,facts.license)
}

// A single predicate keeps rows, category counts and preview counts on the
// same discovery-filtered data, including while declared facts are missing.
export function discoveryMatcher(filters:DiscoveryFilters,facts:FactMap):((entry:Result)=>boolean)|undefined {
  if(activeDiscoveryFilters(filters)===0)return
  return entry=>matchesDiscovery(factsOf(entry,facts),filters)
}

export function filterDiscovery(entries:Result[],filters:DiscoveryFilters,bits:FactMap) {
  const rows=entries.filter(entry=>matchesDiscovery(factsOf(entry,bits),filters))
  const counts:FactCounts={stack:{},effect:{},license:{}}
  // Conventional faceted counts: counts for one facet apply every selection
  // outside that facet, so users can see the effect of toggling alternatives.
  for(const facet of keys){
    const others={...filters,[facet]:[]}
    for(const entry of entries){
      const facts=factsOf(entry,bits)
      if(!matchesDiscovery(facts,others))continue
      for(const value of facts[facet])(counts[facet] as Record<string,number>)[value]=((counts[facet] as Record<string,number>)[value]??0)+1
    }
  }
  return {rows,counts}
}

export function factOptions(counts:FactCounts,filters:DiscoveryFilters):FactOptions {
  const has=(facet:DiscoveryFacet,value:string)=>counts[facet][value as never]>0||filters[facet].includes(value as never)
  return {
    stack:discoveryStacks.filter(value=>has('stack',value)).map(value=>({value,count:counts.stack[value]??0})),
    effect:discoveryEffects.filter(value=>has('effect',value)).map(value=>({value,count:counts.effect[value]??0})),
    license:discoveryLicenses.filter(value=>has('license',value)).map(value=>({value,count:counts.license[value]??0})),
  }
}

// Drop enum values that have no declared fact anywhere in the active catalogue.
// This keeps old or hand-edited links from producing silently empty pages.
export function availableDiscoveryFilters(filters:DiscoveryFilters,entries:Result[],bits:FactMap):DiscoveryFilters {
  const counts:FactCounts={stack:{},effect:{},license:{}}
  for(const entry of entries){
    const facts=factsOf(entry,bits)
    for(const facet of keys)for(const value of facts[facet])(counts[facet] as Record<string,number>)[value]=((counts[facet] as Record<string,number>)[value]??0)+1
  }
  return {
    stack:filters.stack.filter(value=>(counts.stack[value]??0)>0),
    effect:filters.effect.filter(value=>(counts.effect[value]??0)>0),
    license:filters.license.filter(value=>(counts.license[value]??0)>0),
  }
}

export function sameDiscoveryFilters(a:DiscoveryFilters,b:DiscoveryFilters) {
  return keys.every(key=>a[key].length===b[key].length&&a[key].every((value,i)=>value===b[key][i]))
}

// Stable relaxation tiers & tie-breaker order:
// 1. Secondary/advanced refinements first (keep the user's category & source).
// 2. Structural scope filters (category, group) only if no Tier-1 relaxation helps.
// Within each tier, higher unlocked count wins; ties break by this fixed order.
export const relaxTiers = [
  ['effect', 'license', 'preview', 'stack'],
  ['category', 'group'],
] as const
export const relaxOrder = ['effect', 'license', 'preview', 'stack', 'category', 'group'] as const
export type RelaxTarget = typeof relaxOrder[number]
export type RelaxContext = {
  query: string
  entries: Result[]
  group: Filter
  category?: Category
  preview: boolean
  discovery: DiscoveryFilters
  facts: FactMap
  complete: boolean
}
export type RelaxSuggestion = { target: RelaxTarget; count: number }

function countMatches(
  entries: Result[],
  group: Filter,
  category: Category | undefined,
  preview: boolean,
  discovery: DiscoveryFilters,
  facts: FactMap,
) {
  const hasDiscovery = activeDiscoveryFilters(discovery) > 0
  let count = 0
  for (const entry of entries) {
    const source = sourceOf(entry)
    if (source === 'scene') continue
    if (group !== 'all' && group !== source) continue
    if (group === '21st' && preview && entry.kind === 'snapshot' && !(entry.info.tile || entry.info.image)) continue
    if (category && categoryOf(entry) !== category) continue
    if (hasDiscovery && !matchesDiscovery(factsOf(entry, facts), discovery)) continue
    count++
  }
  return count
}

// Suggest at most one verifiable single-filter relaxation from complete local
// data. Prefer secondary refinements over structural scope; within each tier,
// higher unlocked count wins and ties break deterministically by relaxOrder.
export function suggestFilterRelaxation(ctx: RelaxContext): RelaxSuggestion | null {
  if (!ctx.complete || !ctx.query.trim()) return null
  // The visual details endpoint can return 200 while omitting stale snapshot
  // records. Hide relaxation counts whenever any matched snapshot lacks facts.
  if (activeDiscoveryFilters(ctx.discovery) > 0 && ctx.entries.some(entry => entry.kind === 'snapshot' && !ctx.facts.has(entry.id))) {
    return null
  }
  if (countMatches(ctx.entries, ctx.group, ctx.category, ctx.preview, ctx.discovery, ctx.facts) > 0) return null
  for (const tier of relaxTiers) {
    let best: RelaxSuggestion | null = null
    for (const target of tier) {
      let count = 0
      if (target === 'effect') {
        if (!ctx.discovery.effect.length) continue
        count = countMatches(ctx.entries, ctx.group, ctx.category, ctx.preview, { ...ctx.discovery, effect: [] }, ctx.facts)
      } else if (target === 'license') {
        if (!ctx.discovery.license.length) continue
        count = countMatches(ctx.entries, ctx.group, ctx.category, ctx.preview, { ...ctx.discovery, license: [] }, ctx.facts)
      } else if (target === 'preview') {
        if (ctx.group !== '21st' || !ctx.preview) continue
        count = countMatches(ctx.entries, ctx.group, ctx.category, false, ctx.discovery, ctx.facts)
      } else if (target === 'stack') {
        if (!ctx.discovery.stack.length) continue
        count = countMatches(ctx.entries, ctx.group, ctx.category, ctx.preview, { ...ctx.discovery, stack: [] }, ctx.facts)
      } else if (target === 'category') {
        if (!ctx.category) continue
        count = countMatches(ctx.entries, ctx.group, undefined, ctx.preview, ctx.discovery, ctx.facts)
      } else if (target === 'group') {
        // Removing group while preview=1 would implicitly drop preview too.
        if (ctx.group === 'all' || ctx.preview) continue
        count = countMatches(ctx.entries, 'all', ctx.category, false, ctx.discovery, ctx.facts)
      }
      if (count > (best?.count ?? 0)) best = { target, count }
    }
    if (best) return best
  }
  return null
}

import { createHash } from 'node:crypto'

// These slugs are registry items, not npm packages. Read only the listed
// primitives from each item, leaving examples and unrelated utilities alone.
const primitives = [
  'accordion', 'badge', 'breadcrumb', 'button', 'button-group', 'card', 'checkbox',
  'command', 'date-picker', 'drawer', 'empty', 'field-1', 'form', 'input', 'input-group',
  'input-otp', 'item', 'kbd', 'label', 'navigation-menu', 'scroll-area', 'select',
  'separator', 'slider', 'sonner', 'spinner',
  'switch', 'tabs', 'textarea', 'toggle', 'toggle-group', 'tooltip',
]

const sources = [
  ...primitives.map(slug => ['shadcn', slug, [slug]]),
  ['shadcn', 'command', ['dialog']],
  ['shadcn', 'date-picker', ['button', 'checkbox', 'input', 'label', 'popover']],
  // The older date-picker bundles an obsolete Calendar. Prefer the newer
  // DayPicker API when available, then fall back to the original file.
  ['shadcnspace', 'calendar-01', ['calendar']],
  ['shadcn', 'date-picker', ['calendar']],
  ['Codehagen', 'button-group-with-icons', ['button', 'button-group']],
  ['Codehagen', 'expandable-card', ['avatar', 'progress', 'badge', 'checkbox', 'input', 'label', 'card', 'select', 'switch', 'tooltip']],
  ['andrewlu0', 'filters', ['dropdown-menu', 'dialog', 'popover', 'command', 'avatar']],
  ['hibatillah', 'data-table-filter', ['pagination', 'radio-group', 'table', 'separator']],
  ['armandsalle', 'autocomplete', ['skeleton']],
  ['fuma-nama', 'inline-toc', ['collapsible']],
  ['haydenbleasel', 'gantt', ['context-menu']],
  ['larsen66', 'reui-filters', ['alert']],
  ['meschacirung', 'features-9', ['chart']],
  ['mohammadshehadeh', 'ecommerce-04', ['sheet']],
  ['openstatusHQ', 'status-bar', ['hover-card']],
  ['originui', 'alert-dialog', ['alert-dialog']],
  ['originui', 'use-pagination', ['use-pagination']],
  ['originui', 'stepper', ['stepper']],
  ['anubra266', 'timeline-animation', ['timeline-animation']],
  ['sean0205', 'c-sidebar-2', ['sidebar']],
  ['meschacirung','hero-section-3',['animated-group','progressive-blur']],
  ['dillionverma','grid-pattern',['grid-pattern']],
  ['dillionverma','border-beam',['border-beam']],
  ['magicui','globe',['globe']],
  ['ddoemonn','loading-button',['loading-button']],
  ['animbits','text-highlight',['text-highlight']],
  ['kokonutd','ai-input-with-file',['use-auto-resize-textarea']],
  ['danielpetho','vertical-cut-reveal',['vertical-cut-reveal']],
  ['shadcnspace','bento-grid-03',['marquee']],
  ['preetsuthar17','particles',['particles']],
  ['ibelick','infinite-slider',['infinite-slider']],
  ['sean0205', 'menubar', ['menubar']],
  ['shadcnblockscom', 'gallery4', ['carousel']],
  ['shugar','spinner-1',['spinner-1']],
  ['cnippet-dev','random-letter-swap',['random-letter-swap']],
  ['cnippet-dev','variable-font-cursor-proximity',['variable-font-cursor-proximity']],
  ['ElevenLabs-crawled','audio-player',['audio-player']],
  ['ElevenLabs-crawled','orb',['orb']],
  ['cubby-ui','fancy-button',['fancy-button']],
  ['educalvolpz','smooth-button',['smooth-button']],
  ['redpangilinan','credenza',['credenza']],
  ['designali-in','award',['award']],
  // The data table used by the audit-log and inventory examples.
  [null,'21st-12e6663ccb73ccd222b8',['data-table']],
]

// Dependencies specific to one creator must never shadow another author's
// implementation. Every name is a known module inside that creator's own
// submitted registry entries. Look up only the required files, lazily.
const privateModules = new Map(Object.entries({
  'theorcdev':['8bit-badge','8bit-button','8bit-alert','8bit-item','8bit-accordion',
    '8bit-label','8bit-input','8bit-scroll-area',['8bit-health-bar','8bit-game-progress'],['8bit-progress','8bit-game-progress'],
    ['8bit-card','8bit-carousel'],['8bit-separator','8bit-team2']],
  'sean0205':['sortable','rating'],
  'efferd':['modal','menu-toggle-icon','menu-toggle','logo-cloud-3','search-modal','lazy-image','app-store-button'],
  'cnippet-dev':['cnippet-toggle-group','cnippet-toolbar','vertical-cut-reveal','toast','text-generate-effect','parallax-floating',
    ['tabs','segmented-control-tabs']],
  'trophyso':['achievement-badge','leaderboard-podium','leaderboard-rankings','achievement-list'],
  'educalvolpz':['sdf-blob-transition','shader-reveal-transition'],
  'coss.com':['coss-autocomplete','coss-button','coss-avatar','menu','coss-badge','combobox'],
  'unlumen':['highlight'],
  'shoota':['picture'],
  'shadcnspace':[['marquee','bento-grid-03']],
  'ravikatiyar162':['card-2'],
  'odysseyui':['components-primitives-avatar'],
  'ncdai':['glow-card-grid'],
  'ibelick':['prompt-input','code-block',['use-click-outside','morphing-popover']],
  'intentui':['loader'],
  'extend-hq':[['file-thumbnail','file-upload','file-upload']],
  'gpt-vis':['gpt-vis'],
  'glasscn':['liquid-text'],
  'felipemenezes098':['flexnative-tabs'],
  'serafimcloud':[['file-attachment','file-attachment','code']],
}).map(([author,names])=>[author,new Map(names.map(pair=>{
  const [name,slug=name,file=name]=typeof pair==='string'?[pair]:pair
  return [name,{slug,file}]
}))]))
const readers = new WeakMap()
function registryId(author,slug){
  return '21st-' + createHash('sha256').update(JSON.stringify([author,slug])).digest('hex').slice(0,20)
}
export function creatorModule(aliases,item,name) {
  const spec=privateModules.get(item.author)?.get(name)
  const lookup=readers.get(aliases)
  if(!spec || !lookup || spec.slug===item.sourceId)return
  const row=lookup(registryId(item.author,spec.slug))
  if(row?.author!==item.author || row.sourceId!==spec.slug)return
  const files=row.files.filter(f=>f.path.split('/').at(-1).replace(/\.(?:[jt]sx?)$/,'')===spec.file &&
    /\.[jt]sx?$/.test(f.path) && f.content?.trim())
  if(!files.length||files.some(f=>f.content!==files[0].content))return
  const content=normalize(files[0].content)
  if(item.author==='extend-hq'&&name==='file-thumbnail'&&content.includes('function FileThumbnail(')&&
     !content.includes('export function FileThumbnail('))return content+'\nexport {FileThumbnail}'
  if(item.author==='ibelick' && name==='use-click-outside' && content.includes('export function useClickOutside'))
    return content+'\nexport default useClickOutside'
  return content
}

function normalize(code) {
  // Keep relative imports pointing at siblings when moving a module from an
  // example's private directory to the shared virtual components/ui directory.
  return code.replace(/(\bfrom\s*["'])\.\/([\w-]+)(?:\.tsx?)?(?=["'])/g, '$1@/components/ui/$2')
    .replace(/(\bfrom\s*["'])(?:\.\.\/)+lib\/utils(?:\.ts)?(?=["'])/g, '$1@/lib/utils')
}

// Callers must resolve the current component's own files before this map.
// Only strings are returned; never load or run code from the downloaded registry.
export function registry(lookup) {
  const aliases = new Map()
  readers.set(aliases,lookup)
  const seen = new Map()
  for (const [author, slug, names] of sources) {
    // Keep IDs consistent with the author/slug hash used by snapshot-store.
    const key = JSON.stringify([author, slug])
    if (!seen.has(key)) {
      const id = author===null ? slug : registryId(author,slug)
      seen.set(key, lookup(id)?.files ?? [])
    }
    for (const name of names) {
      const alias = '@/components/ui/' + (name === 'field-1' ? 'field' : name)
      if (aliases.has(alias)) continue
      const source = seen.get(key).find(file =>
        [name+'.tsx',name+'.ts'].includes(file.path.split('/').at(-1)) && file.content?.trim())
      if (source) aliases.set(alias, normalize(source.content))
    }
  }
  return aliases
}

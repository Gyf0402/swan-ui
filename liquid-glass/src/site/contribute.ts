import type { Locale } from './i18n'

export const SWAN_REPO = 'https://github.com/ithtelab/swan-ui'

// Keep links deliberately static. A public issue or GitHub URL must never
// receive the current visitor's query, profile, hash, or private object ID.
const pageFiles:Record<string,string> = {
  '':'site/home-copy.ts',
  components:'site/collection/gallery.tsx',
  inspiration:'site/collection/scenes.ts',
  sites:'site/collection/showcase/manifest.ts',
  community:'site/space/community.tsx',
  dashboard:'site/space/workspace.tsx',
  admin:'site/ops/admin.tsx',
  copyright:'site/space/legal.tsx',
  privacy:'site/space/legal.tsx',
  sponsors:'site/sponsors.tsx',
  ai:'site/ai-reader.tsx',
}

export function pageSource(pathname:string,locale:Locale) {
  const [section='',slug=''] = pathname.split(/[?#]/)[0].replace(/^\/(?:en|ko|tr|ja)(?=\/|$)/,'').split('/').slice(1)
  const translated = locale==='zh'||locale==='ja'||locale==='ko'
  if (section==='docs') {
    if(slug==='ai') return 'site/swan-ai.tsx'
    if(!translated) return 'docs/content.ts'
    const group=['accordion','toast','date-reel','sweep'].includes(slug) ? 'motion'
      : ['select','button-group','dropdown-menu','popover','menu','search','input','dialog'].includes(slug) ? 'controls'
      : 'start'
    return 'docs/'+locale+'/'+group+'.ts'
  }
  if(section==='changelog') return translated ? 'docs/'+locale+'/releases.ts' : 'docs/content.ts'
  if(section==='components' && slug) return slug==='21st' ? 'site/collection/snapshot-detail.tsx' : 'site/collection/detail.tsx'
  return Object.hasOwn(pageFiles,section) ? pageFiles[section] : 'site/chrome.tsx'
}

export const sourceHref=(pathname:string,locale:Locale) =>
  SWAN_REPO+'/blob/main/liquid-glass/src/'+pageSource(pathname,locale)

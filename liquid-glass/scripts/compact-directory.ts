import type {Plugin} from 'vite'
import {PAGES,SOON,CHANGE_KINDS,RELEASES,type DocPage} from '../src/docs/content.ts'

// The browser shell uses titles, descriptions and routing metadata only.
// The full article, demo code and changelog stay in their own route chunks.
export function compactDirectory():Plugin{
  return {
    name:'swan-compact-directory',
    enforce:'pre',
    load(id){
      if(!id.replaceAll('\\','/').endsWith('/src/docs/directory.ts'))return
      const meta=({slug,title,description,group,hero,name,signature,verb}:DocPage)=>({slug,title,description,group,hero,name,signature,verb})
      const recent=[...new Set(RELEASES.flatMap(r=>r.changes.map(c=>c.page)))]
      return [
        'export const PAGES='+JSON.stringify(PAGES.map(meta)),
        'export const SOON='+JSON.stringify(SOON.map(meta)),
        'export const CHANGE_KINDS='+JSON.stringify(CHANGE_KINDS),
        'export const CATALOG=PAGES.filter(p=>p.group==="components")',
        'export const pageBySlug=(slug)=>PAGES.find(p=>p.slug===slug)',
        'export const recentPages='+JSON.stringify(recent),
      ].join(';\n')
    },
  }
}

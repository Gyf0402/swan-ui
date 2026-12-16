import {brand,alternateLinks,localeFromParam,localizedPath,shareMeta,SWAN_ORIGIN,type L} from './i18n'

export function docHead(page:{slug:string;title:L;description:L},param:string|undefined,path:string){
  const locale=localeFromParam(param)??'en'
  const title=page.title[locale]+' — '+brand(locale)
  return {meta:[{title},{name:'description',content:page.description[locale]},
    {property:'og:title',content:title},{property:'og:description',content:page.description[locale]},...shareMeta(path,locale)],
    links:[...alternateLinks(path,locale),{rel:'alternate',type:'text/markdown',href:SWAN_ORIGIN+localizedPath('/docs/'+page.slug,locale)+'.md'}]}
}

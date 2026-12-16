import { createFileRoute } from '@tanstack/react-router'
import { Community } from '#/site/space/community'
import { alternateLinks, brand, localeFromParam, localizedPath, shareMeta, SWAN_ORIGIN } from '#/site/i18n'
import { communityName } from '#/site/space/model'

export const Route = createFileRoute('/{-$locale}/community')({
  head: ({params,match}) => {
    const locale = localeFromParam(params.locale) ?? 'zh'
    const description = {
      zh:'浏览创作者的原创、二创与全球设计收录，按收藏热榜发现组件、网站案例和设计灵感。',
      en:'Explore original designs, remixes and curated resources. Find the most saved components, sites and inspiration.',
      ja:'クリエイターの作品と世界のデザイン、人気のコンポーネントを探しましょう。',
      ko:'새로운 창작물과 리믹스, 인기 컴포넌트를 둘러보세요.',
      tr:'Özgün eserleri, remiksleri ve en çok kaydedilen tasarımları keşfedin.',
    }[locale]
    // The HTTP response includes the public edition's metadata. Reuse it when
    // hydrating so the generic feed never gets a second canonical on a work.
    const item=(match.search as Record<string,unknown>).item
    if(typeof document!=='undefined'&&typeof item==='string'&&/^sw-[a-f0-9]{20}$/.test(item)){
      const path='/community?item='+item
      const url=location.origin+localizedPath(path,locale)
      const read=(key:string)=>document.head.querySelector<HTMLMetaElement>('meta[property="og:'+key+'"]')?.content
      const matching=read('url')===url
      const title=matching&&read('title')||communityName[locale]+' · '+brand(locale)
      const summary=matching&&read('description')||description
      const image=matching&&read('image')
      return {
        meta:[{title},{name:'description',content:summary},{property:'og:title',content:title},
          {property:'og:description',content:summary},{property:'og:url',content:url},shareMeta(path,locale)[1],
          ...(image?[{property:'og:image',content:image},{property:'og:image:alt',content:title},
            {name:'twitter:card',content:'summary_large_image'}]:[])],
        links:alternateLinks(path,locale).map(tag=>({...tag,href:tag.href.replace(SWAN_ORIGIN,location.origin)})),
      }
    }
    return {meta:[{title: communityName[locale]+' · '+brand(locale)},{name:'description',content:description},...shareMeta('/community',locale)],links:alternateLinks('/community',locale)}
  },
  component: () => <Community locale={Route.useRouteContext().locale}/>,
})

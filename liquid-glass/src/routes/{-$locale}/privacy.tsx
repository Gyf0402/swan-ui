import { createFileRoute } from '@tanstack/react-router'
import { PolicyPage, policyCopy } from '#/site/space/legal'
import { alternateLinks, brand, localeFromParam, shareMeta } from '#/site/i18n'

export const Route = createFileRoute('/{-$locale}/privacy')({
  head: ({params}) => {
    const locale=localeFromParam(params.locale)??'zh'
    const [title,description]=policyCopy(locale,'privacy')
    return {meta:[{title:title+' · '+brand(locale)},{name:'description',content:description},...shareMeta('/privacy',locale)],links:alternateLinks('/privacy',locale)}
  },
  component: () => <PolicyPage locale={Route.useRouteContext().locale} section="privacy"/>,
})

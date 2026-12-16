import { createFileRoute } from '@tanstack/react-router'
import { SnapshotDetail } from '#/site/collection/snapshot-detail'
import { brand, localeFromParam } from '#/site/i18n'

export const Route = createFileRoute('/{-$locale}/components/21st')({
  head: ({params}) => ({meta: [
    {title: '21st · ' + brand(localeFromParam(params.locale) ?? 'zh')},
    {name: 'robots', content: 'noindex'},
  ]}),
  component: () => <SnapshotDetail locale={Route.useRouteContext().locale} />,
})

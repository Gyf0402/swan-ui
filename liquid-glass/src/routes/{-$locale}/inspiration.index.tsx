import { createFileRoute } from '@tanstack/react-router'
import { collectionHead } from '#/site/collection/labels'
import { Gallery } from '#/site/collection/gallery'

export const Route = createFileRoute('/{-$locale}/inspiration/')({
  head: ({ params }) => collectionHead('inspiration', params.locale),
  component: () => <Gallery section="inspiration" locale={Route.useRouteContext().locale} />,
})

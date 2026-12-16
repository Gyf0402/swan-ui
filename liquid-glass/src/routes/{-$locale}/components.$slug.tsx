import { createFileRoute, notFound } from '@tanstack/react-router'
import { collectionHead } from '#/site/collection/labels'
import { getEntry } from '#/site/collection/catalog'
import { Detail } from '#/site/collection/detail'

export const Route = createFileRoute('/{-$locale}/components/$slug')({
  loader: ({ params }) => {
    if (!getEntry('components', params.slug)) throw notFound()
  },
  head: ({ params }) => collectionHead('components', params.locale, params.slug),
  component: () => {
    const { slug } = Route.useParams()
    return <Detail key={slug} entry={getEntry('components', slug)!} locale={Route.useRouteContext().locale} />
  },
})

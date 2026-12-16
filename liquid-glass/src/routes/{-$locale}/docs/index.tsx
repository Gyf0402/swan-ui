import { createFileRoute } from '@tanstack/react-router'

import { pageBySlug as summary } from '#/docs/directory'
import { pageBySlug } from '#/docs/content'
import { docHead } from '#/site/doc-head'
import { DocArticle } from '#/site/doc-page'

const page = summary('introduction')!

export const Route = createFileRoute('/{-$locale}/docs/')({
  head: ({ params }) => docHead(page, params.locale, '/docs'),
  component: () => <DocArticle page={pageBySlug('introduction')!} locale={Route.useRouteContext().locale} />,
})

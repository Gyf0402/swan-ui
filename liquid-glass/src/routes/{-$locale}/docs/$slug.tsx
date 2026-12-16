import { createFileRoute, notFound } from '@tanstack/react-router'

import { pageBySlug } from '#/docs/content'
import { pageBySlug as summary } from '#/docs/directory'
import { docHead } from '#/site/doc-head'
import { DocArticle } from '#/site/doc-page'
import { SwanAI } from '#/site/swan-ai'

export const Route = createFileRoute('/{-$locale}/docs/$slug')({
  loader: ({ params }) => {
    const page = summary(params.slug)
    if (!page || page.slug === 'introduction') throw notFound()
    return { slug: page.slug }
  },
  head: ({ params }) => {
    const page = summary(params.slug)
    return page ? docHead(page, params.locale, `/docs/${page.slug}`) : {}
  },
  component: DocRoute,
})

function DocRoute() {
  const { slug } = Route.useLoaderData()
  const { locale } = Route.useRouteContext()
  if (slug === 'ai') return <SwanAI locale={locale} />
  return <DocArticle page={pageBySlug(slug)!} locale={locale} />
}

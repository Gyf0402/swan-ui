import { createFileRoute, notFound } from '@tanstack/react-router'
import { aiLabels } from '#/site/ai-labels'
import { isReaderPage, rawFile } from '#/site/ai-pages'
import { AIReader } from '#/site/ai-reader'
import { alternateLinks, brand, localeFromParam, shareMeta, SWAN_ORIGIN } from '#/site/i18n'

export const Route = createFileRoute('/{-$locale}/ai/$document')({
  loader: ({ params }) => {
    if (!isReaderPage(params.document)) throw notFound()
    return { doc: params.document }
  },
  head: ({params}) => {
    const locale = localeFromParam(params.locale) ?? 'zh'
    if (!isReaderPage(params.document)) return {}
    const src = rawFile(params.document,locale)
    const path = '/ai/' + params.document
    return {
      meta: [
        { title: aiLabels(locale)[params.document] + ' · ' + brand(locale) },
        ...shareMeta(path, locale),
      ],
      links: [
        ...alternateLinks(path, locale),
        { rel:'alternate', type:src.endsWith('.md')?'text/markdown':'text/plain', href:SWAN_ORIGIN + src },
      ],
    }
  },
  component: Reader,
})

function Reader() {
  const {locale} = Route.useRouteContext()
  const {doc} = Route.useLoaderData()
  return <AIReader key={doc+locale} locale={locale} doc={doc} />
}

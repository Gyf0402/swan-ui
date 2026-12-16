import { createFileRoute } from '@tanstack/react-router'

import { NotFound } from '#/site/not-found'
import { brand, localeFromParam } from '#/site/i18n'
import { UI } from '#/site/ui'

// A real page so the prerenderer writes /404.html and /tr/404.html (Cloudflare Pages serves the nearest one).
export const Route = createFileRoute('/{-$locale}/404')({
  head: ({ params }) => ({
    meta: [{ title: UI[localeFromParam(params.locale) ?? 'zh'].notFound.title + ' — ' + brand(localeFromParam(params.locale) ?? 'zh') }, { name: 'robots', content: 'noindex' }],
  }),
  component: () => <NotFound locale={Route.useRouteContext().locale} />,
})

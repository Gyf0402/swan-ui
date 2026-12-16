import { Outlet, createFileRoute, notFound, useRouterState } from '@tanstack/react-router'

import { SiteFooter } from '#/site/chrome'
import { SwanAccount } from '#/site/account'
import { SiteHeader } from '#/site/header'
import { PublicationProvider, SiteAnnouncement } from '#/site/publication'
import { localeFromParam } from '#/site/i18n'
import { UI } from '#/site/ui'

// All language prefixes use the same layout.
export const Route = createFileRoute('/{-$locale}')({
  beforeLoad: ({ params }) => {
    const locale = localeFromParam(params.locale)
    if (!locale) throw notFound()
    return { locale }
  },
  component: LocaleLayout,
})

function LocaleLayout() {
  const { locale } = Route.useRouteContext()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // The standalone 404 document is a full-page state. Keeping it outside the
  // site chrome also makes a statically served 404 match direct client hydration.
  if (/^(?:\/(?:en|ko|ja|tr))?\/404\/?$/.test(pathname)) return <Outlet />
  return (
    <PublicationProvider>
      <SwanAccount locale={locale}>
        <div className="flex min-h-dvh flex-col bg-background text-foreground">
          <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2">
            {UI[locale].nav.skip}
          </a>
          <SiteAnnouncement locale={locale} />
          <SiteHeader locale={locale} />
          <div id="content" className="flex-1">
            <Outlet />
          </div>
          <SiteFooter locale={locale} pathname={pathname} />
        </div>
      </SwanAccount>
    </PublicationProvider>
  )
}

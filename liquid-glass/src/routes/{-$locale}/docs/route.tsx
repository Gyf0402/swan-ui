import { Outlet, createFileRoute, useLocation } from '@tanstack/react-router'

import { DocsShell } from '#/site/doc-page'

export const Route = createFileRoute('/{-$locale}/docs')({
  component: DocsLayout,
})

function DocsLayout() {
  const { locale } = Route.useRouteContext()
  const isAI = useLocation({ select: l => /\/docs\/ai\/?$/.test(l.pathname) })
  if (isAI) return <Outlet />
  return (
    <DocsShell locale={locale}>
      <Outlet />
    </DocsShell>
  )
}

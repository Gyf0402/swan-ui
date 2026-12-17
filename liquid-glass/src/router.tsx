import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import { staticNotFoundHistory } from './site/not-found-history'

export function getRouter() {
  return createTanStackRouter({
    routeTree,
    history: staticNotFoundHistory(globalThis.document),
    scrollRestoration: true,
    defaultPreload: 'intent',
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}

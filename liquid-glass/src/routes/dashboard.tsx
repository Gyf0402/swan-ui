import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '#/site/space/workspace'
import { PublicationProvider } from '#/site/publication'

export const Route = createFileRoute('/dashboard')({
  head:()=>({meta:[{title:'我的工作台 · 天鹅 UI'},{name:'robots',content:'noindex,nofollow'}]}),
  component: () => <PublicationProvider><Workspace /></PublicationProvider>,
})

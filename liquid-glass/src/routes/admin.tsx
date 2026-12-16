import { createFileRoute } from '@tanstack/react-router'
import { Admin } from '#/site/ops/admin'

export const Route = createFileRoute('/admin')({
  head: () => ({
    meta: [{title:'运营后台 · 天鹅 UI'}, {name:'robots',content:'noindex,nofollow'}],
  }),
  component: Admin,
})

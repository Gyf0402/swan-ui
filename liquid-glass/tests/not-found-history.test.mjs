import assert from 'node:assert/strict'
import test from 'node:test'
import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { LOCALES, localizedPath } from '../src/site/i18n.ts'
import { staticNotFoundHistory } from '../src/site/not-found-history.ts'

function page(lang, missing) {
  return {
    documentElement: { lang },
    location: { pathname: localizedPath('/components/switch', lang) },
    querySelector: selector => missing && selector === 'main[data-not-found]' ? {} : null,
  }
}

test('静态 404 以预渲染语言匹配路由，保留下架详情的原始地址', async () => {
  for (const locale of LOCALES) {
    const doc = page(locale, true)
    const root = createRootRoute()
    const fallback = createRoute({ getParentRoute: () => root, path: '/{-$locale}/404' })
    const detail = createRoute({ getParentRoute: () => root, path: '/{-$locale}/components/$slug' })
    const router = createRouter({
      routeTree: root.addChildren([fallback, detail]),
      history: staticNotFoundHistory(doc),
    })
    await router.load()
    assert.equal(router.state.matches.at(-1).routeId, fallback.id)
    assert.equal(router.state.location.pathname, localizedPath('/404', locale))
    assert.equal(doc.location.pathname, localizedPath('/components/switch', locale))
  }
})

test('服务端、正常页面与恢复上架后的同一链接使用默认路由历史', () => {
  assert.equal(staticNotFoundHistory(undefined), undefined)
  for (const locale of LOCALES) {
    assert.equal(staticNotFoundHistory(page(locale, false)), undefined)
  }
})

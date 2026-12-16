import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { LOCALES, SWAN_ORIGIN } from '../../liquid-glass/src/site/i18n.ts'
import { community } from '../../liquid-glass/src/site/collection/community.ts'
import { byExample, examplePath, exampleUrl, originals } from '../../liquid-glass/src/site/collection/showcase/manifest.ts'
import { projectHtml, projectReadme, showcaseCopy } from '../../liquid-glass/src/site/collection/showcase/source.ts'
import { catalog as workspaceCatalog } from '../src/workspace-items.ts'
import { publication } from '../src/publication.mjs'
import { createAICatalog } from '../src/ai-catalog.mjs'

const htmlLang = { zh: 'zh-CN', en: 'en', ko: 'ko-KR', ja: 'ja-JP', tr: 'tr-TR' }
const componentId = '21st-' + '5'.repeat(20)
const motionId = 'ms-' + '6'.repeat(20)

test('原创整页目录完整、唯一，并保留天鹅 UI 的独立署名', () => {
  assert.equal(originals.length, 3)
  assert.deepEqual(originals.map(row => row.id), ['site-tide', 'site-atelier', 'site-arc'])
  assert.equal(new Set(originals.map(row => row.id)).size, originals.length)
  for (const project of originals) {
    assert.equal(project.author, '天鹅 UI')
    assert.equal(project.html, true)
    assert.ok(['web', 'app'].includes(project.group))
    assert.ok(['life', 'business', 'creative'].includes(project.topic))
    assert.equal(byExample(project.id), project)
    assert.equal(examplePath(project.id), '/sites?project=' + project.id)
    assert.ok(new Set(project.tags).size >= 10)
    for (const locale of LOCALES) {
      for (const label of [project.title, project.category, project.summary]) {
        assert.equal(typeof label[locale], 'string')
        assert.ok(label[locale].trim())
      }
    }
    assert.ok(workspaceCatalog.some(row =>
      row.id === project.id && row.path === examplePath(project.id) && row.label === '网站案例'))
  }
  assert.equal(byExample('site-missing'), undefined)
  assert.equal(examplePath(''), '/sites?project=')
})

test('原创案例分享地址使用配置的站点域名、当前语言，且仅带案例编号', () => {
  for (const { id } of originals) {
    for (const locale of LOCALES) {
      const prefix = locale === 'zh' ? '' : '/' + locale
      assert.equal(exampleUrl(id, locale), SWAN_ORIGIN + prefix + '/sites?project=' + id)
      const { copyLink, linkCopied, manualLink } = showcaseCopy[locale]
      for (const label of [copyLink, linkCopied, manualLink]) assert.ok(label.trim())
    }
  }
})

test('三个原创案例在五种语言中均自包含、无外网请求、无持久化或脚本注入', () => {
  for (const project of originals) {
    const versions = new Set()
    for (const locale of LOCALES) {
      const html = projectHtml(project.id, locale)
      versions.add(html)
      assert.ok(html.length > 20_000 && html.length < 60_000, project.id + ' ' + locale)
      assert.match(html, /^<!doctype html>/i)
      assert.ok(html.includes('<html lang="' + htmlLang[locale] + '">'))
      assert.ok(html.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'))
      assert.ok(html.includes("default-src 'none'"))
      assert.ok(html.includes("script-src 'unsafe-inline'"))
      assert.ok(html.includes("form-action 'none'"))
      assert.ok(html.includes("parent.postMessage('swan:ready', '*')"))
      assert.ok(html.includes('::-webkit-scrollbar-thumb'))
      assert.doesNotMatch(html, /https?:\/\//i)
      assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]*(?:src|href)\s*=\s*["'](?:https?:|\/\/)/i)
      assert.doesNotMatch(html, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/i)
      assert.doesNotMatch(html, /\b(?:localStorage|sessionStorage|indexedDB|document\.cookie)\b/i)
      assert.doesNotMatch(html, /\b(?:eval|new\s+Function)\s*\(/i)
      assert.doesNotMatch(html, /<form\b|method\s*=\s*["']post/i)
      assert.doesNotMatch(html, /\{\{[A-Za-z0-9_]+\}\}|\[object Object\]/)

      const readme = projectReadme(project.id, locale)
      assert.ok(readme.includes(project.title[locale]))
      assert.ok(readme.includes(project.summary[locale]))
      assert.ok(readme.includes(project.category[locale]))
      assert.ok(readme.includes('天鹅 UI'))
      assert.ok(readme.includes(showcaseCopy[locale].original))
      assert.ok(readme.includes('MIT'))
    }
    assert.equal(versions.size, LOCALES.length, project.id + ' should localize')
  }
  assert.equal(projectHtml('unknown', 'zh'), '')
  assert.equal(projectReadme('unknown', 'zh'), '')
})

test('三页的真实交互入口、键盘逻辑和导出功能不会被空壳替换', () => {
  const tide = projectHtml('site-tide', 'zh')
  assert.match(tide, /role="radiogroup"/)
  assert.match(tide, /ArrowRight[\s\S]*ArrowLeft[\s\S]*Home[\s\S]*End/)
  assert.match(tide, /node\.tabIndex = active \? 0 : -1/)
  assert.match(tide, /data-tide-step="nights"/)
  assert.match(tide, /data-tide-reset/)

  const folio = projectHtml('site-atelier', 'zh')
  assert.match(folio, /role="dialog" aria-modal="true"/)
  assert.match(folio, /aria-haspopup="dialog" aria-expanded="false"/)
  assert.match(folio, /event\.key === 'Escape'/)
  assert.match(folio, /event\.key !== 'Tab'/)
  assert.match(folio, /state\.opener\.focus\(\)/)
  assert.match(folio, /data-folio-checkout/)
  assert.match(folio, /不会.*收费|演示|模拟/)

  const arc = projectHtml('site-arc', 'zh')
  assert.match(arc, /<input id="arc-search"/)
  assert.match(arc, /#arc-search'\)\.addEventListener\('input'/)
  assert.match(arc, /document\.querySelectorAll\('\[data-arc-/)
  assert.match(arc, /text\/csv;charset=utf-8/)
  assert.match(arc, /arc-report-.+\.csv/)
  assert.match(arc, /state\.reported = true/)
  // "全部节目" stores a string in state.show. The completion series must use
  // a numeric show index there or SVG maths emits NaN coordinates on first draw.
  assert.match(arc, /var shows = state\.show === 'all' \? \[0, 1, 2\] : \[Number\(state\.show\)\]/)
  assert.match(arc, /Math\.sin\(i \* 0\.37 \+ shows\[0\]\)/)
  assert.doesNotMatch(arc, /Math\.sin\(i \* 0\.37 \+ state\.show\)/)
})

function previewFixture(hidden = []) {
  let revision = 1
  const hiddenSet = new Set(hidden)
  const ops = {
    revision: () => revision,
    hidden: () => new Set(hiddenSet),
    config: () => ({ registration: true, inviteOnly: false, analytics: true, announcement: 'notice' }),
  }
  const components = [{
    id: componentId, title: 'Glass sign in', category: 'auth', author: 'Example',
    url: 'https://21st.dev/example', license: 'MIT', files: [{ path: 'login.tsx', content: 'export default 1' }],
  }]
  const sites = [{
    id: motionId, title: 'Quiet portfolio', slug: 'quiet', category: 'Portfolio', type: 'website',
    html: true, prompt: 'Portfolio prompt', url: 'https://motionsites.ai/example',
  }]
  const library = {
    index: () => JSON.stringify(components),
    get: id => components.find(row => row.id === id),
    has: id => components.some(row => row.id === id),
    names: ids => Object.fromEntries(ids.filter(id => components.some(row => row.id === id)).map(id => [id, 'Glass sign in'])),
    html: () => undefined,
  }
  const motion = {
    index: () => JSON.stringify(sites),
    get: id => {
      const row = sites.find(item => item.id === id)
      return row && { ...row }
    },
    has: id => sites.some(row => row.id === id),
    html: id => id === motionId ? '<main>Portfolio</main>' : undefined,
    names: ids => Object.fromEntries(ids.filter(id => sites.some(row => row.id === id)).map(id => [id, 'Quiet portfolio'])),
  }
  const studio = { has: () => false, catalog: () => [], index: () => [], detail: () => undefined }
  const publishing = publication(ops, library, motion, studio)
  return {
    publishing, components, sites,
    hide(ids) {
      hiddenSet.clear()
      for (const id of ids) hiddenSet.add(id)
      revision++
    },
  }
}

test('上下架立即作用于原创、示例、导入库、站点地图、工作台与 AI 目录', () => {
  const sample = 'sample-' + community[0].slug
  const fixture = previewFixture(['button', sample, 'site-tide', componentId, motionId])
  const { publishing } = fixture

  assert.equal(publishing.revision(), 1)
  assert.equal(publishing.visible('site-tide'), false)
  assert.equal(publishing.visible(componentId), false)
  assert.equal(publishing.visible(motionId), false)
  assert.equal(publishing.visible('site-atelier'), true)
  assert.deepEqual(publishing.library.get(componentId), undefined)
  assert.equal(JSON.parse(publishing.library.index()).length, 0)
  assert.equal(publishing.motion.get(motionId), undefined)
  assert.equal(publishing.motion.html(motionId), undefined)
  assert.equal(JSON.parse(publishing.motion.index()).length, 0)
  assert.deepEqual(publishing.library.names([componentId]), {})
  assert.equal(publishing.motion.names([motionId])[motionId], undefined)

  const settings = publishing.settings()
  assert.equal(settings.revision, 1)
  assert.ok(settings.hidden.includes('button'))
  assert.ok(settings.hidden.includes(sample))
  assert.ok(settings.hidden.includes('site-tide'))
  assert.equal(publishing.hiddenPath('/components/button'), true)
  assert.equal(publishing.hiddenPath('/en' + '/components/glass-sign-in'), true)
  assert.equal(publishing.hiddenPath('/sites'), false)

  const live = publishing.liveCatalog().map(row => row.id)
  assert.ok(live.includes('site-atelier') && live.includes('site-arc'))
  assert.ok(!live.includes('site-tide') && !live.includes(sample) && !live.includes(componentId) && !live.includes(motionId))

  const origin = 'https://swan.example'
  const before = awaitlessSitemap(publishing, origin + '/components/button', origin + '/en/sites')
  assert.equal(before.includes('/components/button'), false)
  assert.equal(before.includes('/en/sites'), true)

  fixture.hide([])
  assert.equal(publishing.revision(), 2)
  for (const id of ['button', sample, 'site-tide', componentId, motionId]) assert.equal(publishing.visible(id), true)
  assert.equal(publishing.library.get(componentId).id, componentId)
  assert.equal(JSON.parse(publishing.library.index()).length, 1)
  assert.equal(publishing.motion.get(motionId).id, motionId)
  assert.equal(publishing.motion.html(motionId), '<main>Portfolio</main>')
  const after = awaitlessSitemap(publishing, origin + '/components/button', origin + '/en/sites')
  assert.ok(after.includes('/components/button') && after.includes('/en/sites'))
})

function awaitlessSitemap(publishing, componentUrl, sitesUrl) {
  const xml = '<urlset><url><loc>' + componentUrl + '</loc></url><url><loc>' + sitesUrl + '</loc></url></urlset>'
  return publishing.sitemap(xml)
}

test('原始整页通过 AI 目录交付源码与署名，隐藏后不再出现、读取或导出', t => {
  const dir = mkdtempSync(join(tmpdir(), 'swan-showcase-ai-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fixture = previewFixture(['site-tide', componentId, motionId])
  const ai = createAICatalog({
    library: fixture.publishing.library,
    motion: fixture.publishing.motion,
    publication: fixture.publishing,
    site: dir,
  })

  const before = ai.overview()
  assert.equal(before.counts.project, 2)
  assert.equal(before.counts['21st'], 0)
  assert.equal(before.counts.motionsites, 0)
  assert.equal(ai.search({ q: 'Tide island' }).total, 0)
  assert.equal(ai.get({ id: 'site-tide' }), undefined)
  assert.equal(ai.get({ id: componentId }), undefined)
  assert.equal(ai.get({ id: motionId }), undefined)

  const item = ai.get({ id: 'site-atelier', locale: 'en' })
  assert.equal(item.id, 'site-atelier')
  assert.equal(item.path, '/en/sites?project=site-atelier')
  assert.equal(item.project, 'Swan UI')
  assert.equal(item.author, '天鹅 UI')
  assert.equal(item.originalAuthor, '天鹅 UI')
  assert.equal(item.license, 'MIT')
  assert.equal(item.demo, true)
  assert.deepEqual(item.files, ['index.html', 'README.md'])
  assert.equal(item.file, 'index.html')
  assert.ok(item.content.includes('<!doctype html>'))
  assert.ok(item.content.includes('lang="en"'))
  const readme = ai.get({ id: 'site-atelier', locale: 'ja', file: 'README.md' })
  assert.ok(readme.content.includes(showcaseCopy.ja.original))
  assert.ok(readme.content.includes('MIT'))
  assert.equal(ai.get({ id: 'site-atelier', file: '../secret' }), undefined)

  fixture.hide(['site-tide', 'site-atelier', componentId, motionId])
  const after = ai.overview()
  assert.equal(after.counts.project, 1)
  assert.equal(after.counts['21st'], 0)
  assert.equal(after.counts.motionsites, 0)
  assert.equal(ai.search({ q: '折页' }).total, 0)
  assert.equal(ai.get({ id: 'site-atelier' }), undefined)
  assert.equal(ai.get({ id: componentId }), undefined)
  assert.equal(ai.get({ id: motionId }), undefined)
})

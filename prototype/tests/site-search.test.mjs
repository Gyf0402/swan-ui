import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { community } from '../../liquid-glass/src/site/collection/community.ts'
import { originals } from '../../liquid-glass/src/site/collection/showcase/manifest.ts'
import { LOCALES } from '../../liquid-glass/src/site/i18n.ts'
import { siteWords, words } from '../../liquid-glass/src/site/collection/site-words.ts'
import { availableSeries, siteSeries } from '../../liquid-glass/src/site/collection/site-series.ts'
import {
  filterSites, groupOf, indexCreator, indexImported, indexProject, indexSample, matchSites,
  pageSize, parseCreators, parseSites, siteFilters, sitePage, visibleSites,
} from '../../liquid-glass/src/site/collection/site-catalog.ts'

const sampleRows = community.map(indexSample)
const projectRows = originals.map(indexProject)
const builtins = [...projectRows, ...sampleRows]
const key = n => n.toString(16).padStart(20, '0')
const site = (n, values = {}) => ({
  id: 'ms-' + key(n), slug: 'demo-' + n, title: 'Example ' + n, category: 'Hero / Travel',
  type: 'website', image: '', html: n % 2 === 1, ...values,
})
const creator = (n, values = {}) => ({
  id: 'sw-' + key(n), title: 'Creator ' + n, credit: '星帆工作室', author: 'Rinné', kind: 'site', category: 'other',
  description: 'Forest retreat', tags: 'travel, accommodation', source: '', origin: 'original', format: 'html',
  license: 'MIT', ...values,
})
const result = (rows, query = '', filters = {}) => filterSites(matchSites(rows, query), siteFilters(filters))

test('public gallery works without imports, preserves provenance and indexes every locale', () => {
  assert.ok(projectRows.length > 0 && sampleRows.length > 0)
  assert.equal(result(builtins).bySource.project, originals.length)
  assert.equal(result(builtins).bySource.sample, community.length)
  assert.equal(result(builtins).bySource.motionsites, 0)
  assert.equal(result(builtins).byMode.promptOnly, 0)
  for (const locale of LOCALES) {
    const labels = siteWords(locale)
    for (const name of Object.keys(words)) assert.ok(labels[name]?.trim(), name + ' ' + locale)
    for (const row of builtins) {
      const title = (row.project ?? row.sample).title[locale]
      assert.equal(result(builtins, title).hits[0].id, row.id, title)
    }
  }
  assert.equal(result(builtins, 'Vitrine').hits.length, community.filter(item => !item.reference).length)
  assert.equal(result(builtins, 'denglu').hits[0].id, 'sample-glass-sign-in')
  assert.equal(result(builtins, 'travel').hits[0].id, 'site-tide')
  assert.equal(result(builtins, 'ポスター').hits[0].id, 'site-atelier')
  assert.equal(result(builtins, 'ＤＡＳＨＢＯＡＲＤ').hits[0].id, 'site-arc')
})

test('source, topic, group and format counts use the other selected filters', () => {
  const rows = [...builtins, indexImported(site(1)), indexImported(site(2)), indexCreator(creator(1))]
  const travel = result(rows, '', { topic: 'life', mode: 'html' })
  assert.equal(travel.hits.length, 3)
  assert.equal(travel.bySource.allSources, travel.hits.length)
  assert.equal(travel.bySource.creator, 1)
  assert.equal(travel.bySource.motionsites, 1)
  assert.equal(travel.bySource.project, 1)
  assert.equal(travel.byMode.promptOnly, 1)
  assert.equal(travel.byGroup.hero, 1)
  assert.equal(travel.byGroup.web, 2)
  assert.equal(result(rows, '', { mode: 'promptOnly' }).hits[0].id, site(2).id)
  assert.equal(result(rows, '', { source: 'sample', mode: 'html' }).hits.length, 0)
  const selected = result(rows, '', { source: 'project', group: 'web' })
  assert.equal(selected.byTopic.commerce, 1)
  assert.equal(selected.byTopic.creative, 1)
  assert.equal(selected.byTopic.allTopics, 2)
  assert.equal(selected.hits.length, 2)
})

test('creator-only queries include all matching posts once, never other work kinds or hidden records', () => {
  const projects = Array.from({ length: 55 }, (_, i) => creator(i))
  const raw = [...projects, creator(56, { kind: 'component' }), creator(57, { kind: 'inspiration' }), creator(58, { hidden: true })]
  const posts = parseCreators(raw).map(indexCreator)
  const hidden = new Set([projects[2].id, 'site-tide', 'sample-tier-pricing'])
  const rows = visibleSites([...builtins, ...posts, ...posts, indexImported(site(1))], hidden)
  assert.equal(rows.length, builtins.length - 2 + projects.length - 1 + 1)
  assert.equal(rows.some(row => hidden.has(row.id)), false)
  const hits = result(rows, '星帆 forest').hits
  assert.equal(hits.length, 54)
  assert.equal(result(rows, 'rinne').hits.length, hits.length)
  assert.ok(hits.every(row => row.source === 'creator'))
  const cards = [1, 2, 3].flatMap(page => sitePage(hits, page).cards)
  assert.deepEqual(cards.map(row => row.id), hits.map(row => row.id))
  assert.equal(sitePage(hits, 30).page, 3)
  assert.equal(sitePage(hits, 30).cards.length, 54 - pageSize * 2)
})

test('legacy filters remain valid and pages clamp only after matching', () => {
  assert.deepEqual(siteFilters({ group: 'hero', topic: 'ai', mode: 'html', page: '2' }),
    { source: 'allSources', group: 'hero', topic: 'ai', mode: 'html', page: 2 })
  for (const page of [0, false, -1, [3], '2.1', 1.1, '2e4', Infinity, 1e24]) {
    assert.deepEqual(siteFilters({ page, source: 'bad', group: 'bad', topic: 'bad', mode: 'bad' }), siteFilters({}))
  }
  const rows = Array.from({ length: 1025 }, (_, n) => indexImported(site(n)))
  const hits = result(rows, 'travel', { mode: 'html', group: 'hero' }).hits
  assert.equal(hits.length, 512)
  assert.equal(sitePage(hits, 999).page, 22)
  assert.equal(sitePage(hits, 999).cards.length, 8)
  assert.deepEqual(sitePage([], 1), { page: 1, pages: 1, cards: [] })
})

test('malformed data is distinct from an empty library', () => {
  assert.deepEqual(parseSites([]), [])
  assert.deepEqual(parseCreators([]), [])
  for (const value of [null, {}, [null], [site(2, { html: 'true' })], [site(2, { id: 'broken' })], [site(2, { title: '' })]]) {
    assert.throws(() => parseSites(value))
  }
  for (const value of [false, {}, [null], [creator(1, { credit: null })], [creator(1, { id: 'hidden' })]]) {
    assert.throws(() => parseCreators(value))
  }
  for (const [category, group] of [['首屏', 'hero'], ['3D interactive', 'motion'], ['Dashboard', 'app'], ['FAQ section', 'blocks'], ['Portfolio', 'web']]) {
    assert.equal(groupOf({ type: 'website', category }), group)
  }
})

test('shareable collections contain a full page and distinct published studies in editorial order', () => {
  const all = availableSeries(builtins)
  assert.equal(all.length, siteSeries.length)
  assert.ok(all.length >= 3)
  assert.equal(new Set(all.map(row => row.id)).size, all.length)
  for (const item of all) {
    assert.match(item.id, /^[a-z][a-z0-9-]+$/)
    assert.equal(item.cards[0].source, 'project')
    assert.ok(item.cards.length > 1)
    assert.ok(item.cards.slice(1).every(card => card.source === 'sample'))
    assert.deepEqual(item.cards.map(card => card.id), [item.project, ...item.examples])
    assert.equal(new Set(item.examples).size, item.examples.length)
    for (const locale of LOCALES) {
      assert.ok(item.title[locale].trim())
      assert.ok(item.guide[locale].trim())
    }
    for (const card of item.cards) {
      const catalog = availableSeries(visibleSites(builtins, new Set([card.id])))
      assert.ok(!catalog.some(series => series.id === item.id))
    }
  }
})

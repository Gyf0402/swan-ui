import test from 'node:test'
import assert from 'node:assert/strict'
import { createAICatalog } from '../src/ai-catalog.mjs'
import { buildLocalLibraryItem } from '../../liquid-glass/src/site/ai-handoff/panel-save.ts'
import { createLibrary } from '../../liquid-glass/src/site/ai-handoff/local-library.ts'

function memoryStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: k => { map.delete(k) },
    clear: () => { map.clear() },
  }
}

const LOCALES = ['zh', 'en', 'ko', 'ja', 'tr']
const PROJECTS = ['site-tide', 'site-atelier', 'site-arc']

function emptyCatalog() {
  return createAICatalog({
    library: { index: () => '[]', get: () => null },
    motion: { index: () => '[]', get: () => null, html: () => null },
    publication: { revision: () => 1, visible: () => true, hidden: () => [], published: () => [], find: () => null },
  })
}

test('3 个整页案例 × 5 种语言均可保存到本机库、重载后仍指向正确案例且不落盘源码', () => {
  const catalog = emptyCatalog()
  for (const lang of LOCALES) {
    const storage = memoryStorage()
    const store = createLibrary(storage)
    const prefix = lang === 'zh' ? '' : '/' + lang

    for (const id of PROJECTS) {
      const detail = catalog.get({ id, locale: lang })
      assert.ok(detail, `catalog.get({ id: ${id}, locale: ${lang} }) 应存在`)
      const input = buildLocalLibraryItem(detail)
      assert.equal(input.url, undefined, '站内相对路径不应写入外部 url 字段')
      assert.equal(input.path, `${prefix}/sites?project=${id}`)

      store.add(input)
    }

    // 模拟页面重载后重新读取本机库
    const reloaded = createLibrary(storage)
    const items = reloaded.state().items
    assert.equal(items.length, 3)
    for (const id of PROJECTS) {
      const saved = items.find(x => x.id === id)
      assert.ok(saved)
      assert.equal(saved.source, 'project')
      assert.equal(saved.path, `${prefix}/sites?project=${id}`)
      assert.equal(saved.url, undefined)
      assert.equal('code' in saved, false)
    }
  }
})

test('合法外部 HTTPS 来源保留，非法 URL 仍被校验拒绝，且正常内置组件回归通过', () => {
  const catalog = emptyCatalog()
  const storage = memoryStorage()
  const store = createLibrary(storage)

  // 正常内置组件回归
  const btn = catalog.get({ id: 'button', locale: 'zh' })
  assert.ok(btn)
  const btnInput = buildLocalLibraryItem(btn)
  const nextState = store.add(btnInput)
  const savedBtn = nextState.items.find(x => x.id === 'button')
  assert.ok(savedBtn)
  assert.equal(savedBtn.id, 'button')
  assert.equal(savedBtn.path, '/components/button')

  // 显式外部 HTTPS 保留
  const external = buildLocalLibraryItem({
    id: 'ext-1',
    title: 'External Reference',
    source: 'community',
    url: 'https://example.com/demo',
    path: '/components/ext-1',
  })
  assert.equal(external.url, 'https://example.com/demo')
  assert.equal(external.path, '/components/ext-1')

  // 非法 URL 不放宽校验，仍由 local-library 拒绝
  for (const badUrl of ['javascript:alert(1)', 'http://insecure.example/x', '//evil.example/x']) {
    const badInput = buildLocalLibraryItem({
      id: 'bad-url-1',
      title: 'Bad URL',
      source: 'community',
      url: badUrl,
    })
    assert.throws(() => store.add(badInput), /invalid url/i)
  }
})

test('sourceAvailable:false 时保留标记且不把说明文件写入可交付源码列表', () => {
  const storage = memoryStorage()
  const store = createLibrary(storage)

  const input = buildLocalLibraryItem({
    id: 'flow-no-src',
    title: 'Onboarding Flow',
    source: 'inspiration',
    url: 'https://mobbin.com/flows/demo',
    path: '/inspiration/onboarding',
    sourceAvailable: false,
    files: ['flow.md', 'README.md'],
    entryFile: 'flow.md',
  })

  const nextState = store.add(input)
  const saved = nextState.items.find(x => x.id === 'flow-no-src')
  assert.ok(saved)
  assert.equal(saved.sourceAvailable, false)
  assert.equal(saved.files, undefined)
  assert.equal(saved.entryFile, undefined)
  assert.equal(saved.url, 'https://mobbin.com/flows/demo')
})

test('同一条目再次保存为无源码时，重载后清除旧 README 文件信息并保留笔记', () => {
  const storage = memoryStorage()
  const store = createLibrary(storage)
  const detail = {
    id: 'legacy-readme',
    title: 'Reference',
    source: '21st',
    files: ['README.md'],
    file: 'README.md',
    entryFile: 'README.md',
  }
  store.add({ ...detail, note: '保留这条笔记' })

  const input = buildLocalLibraryItem({ ...detail, sourceAvailable: false })
  assert.deepEqual(input.files, [])
  assert.equal(input.file, '')
  assert.equal(input.entryFile, '')
  store.add(input)

  const items = createLibrary(storage).state().items
  assert.equal(items.length, 1)
  const [saved] = items
  assert.equal(saved.id, detail.id)
  assert.equal(saved.note, '保留这条笔记')
  assert.equal(saved.sourceAvailable, false)
  assert.equal(saved.files, undefined)
  assert.equal(saved.file, undefined)
  assert.equal(saved.entryFile, undefined)
})

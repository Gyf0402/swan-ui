import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES } from '../src/site/i18n.ts'

const wordsRuntime = {}
runInNewContext(
  stripTypeScriptTypes(readFileSync(new URL('../src/site/space/project-board-words.tsx', import.meta.url), 'utf8'))
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, ''),
  wordsRuntime,
)
const { boardCount, boardWords } = wordsRuntime

function flattenText(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenText).join('')
  return flattenText(node.children)
}

async function createExportFixture(overrides = {}) {
  const source = readFileSync(new URL('../src/site/space/project-board-types.tsx', import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, 'project-board-types.tsx', {
    jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'fragment' },
  })
  const slots = []
  const elements = []
  const cleanups = []
  let cursor = 0
  let effectsMounted = false

  const context = {
    URL, Blob, Intl, Date, Error, JSON, Math, Number, Object, Promise, RegExp, Set, Map, String, Boolean,
    navigator: { clipboard: undefined },
    window: { setTimeout() {}, addEventListener() {}, removeEventListener() {} },
    element(type, props, ...children) {
      if (typeof type === 'function') return type({ ...props, children })
      const el = { type, ...(props || {}), children }
      elements.push(el)
      return el
    },
    fragment: 'fragment',
    memo: fn => fn,
    GlassButton: 'button',
    GlassButtonGroup: 'group',
    GlassButtonGroupItem: 'group-item',
    GlassButtonGroupSeparator: 'separator',
    GlassTabs: 'tabs',
    Icon: 'icon',
    Dialog: 'dialog',
    Near: 'near',
    SitePreview: 'site-preview',
    TileArt: 'tile-art',
    collection: [],
    entryPath: () => '/',
    byExample: () => undefined,
    examplePath: () => '/',
    isSite: () => false,
    siteIdPattern: /^$/,
    useData: () => ({}),
    boardWords,
    boardCount,
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
      return [slots[index], next => {
        slots[index] = typeof next === 'function' ? next(slots[index]) : next
      }]
    },
    useRef(initial) {
      return slots[cursor++] ??= { current: initial }
    },
    useMemo(compute, deps) {
      const index = cursor++
      if (!slots[index] || deps.some((value, i) => !Object.is(value, slots[index].deps[i]))) {
        slots[index] = { deps, value: compute() }
      }
      return slots[index].value
    },
    useEffect(effect) {
      cursor++
      if (!effectsMounted) {
        const cleanup = effect()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      }
    },
    ...overrides,
  }

  runInNewContext(
    code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nglobalThis.ExportPanel = ExportPanel;',
    context,
  )

  return {
    context,
    render(props) {
      cursor = 0
      elements.length = 0
      const tree = context.ExportPanel(props)
      effectsMounted = true
      return tree
    },
    unmount() {
      while (cleanups.length) cleanups.pop()()
    },
    elements,
    findDialog: () => elements.find(el => el.type === 'dialog'),
    findTabs: () => elements.find(el => el.type === 'tabs'),
    findPre: () => elements.find(el => el.type === 'pre' && el.className === 'pb-export-pre'),
    findAlerts: () => elements.filter(el => el.role === 'alert'),
    outerButtons: () => elements.filter(el => el.type === 'group-item'),
    dialogButtons: () => {
      const footer = elements.find(el => el.type === 'footer')
      return (footer?.children || []).filter(child => child && typeof child === 'object')
    },
    textOf: flattenText,
  }
}

const makeExport = (tag = 'alpha') => ({
  format: 'swan-board-v1',
  boardId: 'board-' + tag,
  manifest: { title: 'Board ' + tag, items: [tag] },
  markdown: '# Board ' + tag + '\n\n- item: ' + tag,
  prompt: 'Prompt for ' + tag + ': build glass layout',
  counts: { sections: 2, resources: 3 },
})

const flush = () => new Promise(resolve => setImmediate(resolve))

test('外层提示词与预览弹窗内 JSON、Markdown、提示词复制反馈各自独立，关闭或切换格式后不残留', async () => {
  const writes = []
  const data = makeExport('studio')
  const panel = await createExportFixture()
  const props = {
    locale: 'zh',
    title: '预约页改版',
    load: async () => data,
    copy: async text => { writes.push(text); return true },
  }
  const words = boardWords('zh')

  const view = () => {
    panel.render(props)
    const [, , outerPrompt, openPreview] = panel.outerButtons()
    const dialog = panel.findDialog()
    const [innerCopy, innerClose] = panel.dialogButtons()
    const outerIcon = outerPrompt.children.find(child => child?.type === 'icon')
    return { outerPrompt, outerIcon, openPreview, dialog, innerCopy, innerClose, tabs: panel.findTabs(), pre: panel.findPre() }
  }

  // 复现路径：打开导出预览 -> 默认 JSON -> 复制 -> 关闭面板，外层「复制 AI 提示词」不得显示已复制
  view().openPreview.onClick()
  await flush()
  assert.ok(view().dialog)
  assert.equal(view().tabs.value, 'json')
  assert.equal(panel.textOf(view().pre), JSON.stringify(data.manifest, null, 2))
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  await view().innerCopy.onClick()
  await flush()
  assert.deepEqual(writes, [JSON.stringify(data.manifest, null, 2)])
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  assert.equal(view().outerIcon.name, 'works')

  // 切换格式到 Markdown 再切回 JSON，复制状态均不残留
  view().tabs.onValueChange('markdown')
  assert.equal(panel.textOf(view().pre), data.markdown)
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  view().tabs.onValueChange('json')
  assert.equal(panel.textOf(view().innerCopy), words.copy)

  // 复制 Markdown 与内层 AI 提示词，外层按钮始终保持独立未复制状态
  view().tabs.onValueChange('markdown')
  await view().innerCopy.onClick()
  await flush()
  assert.equal(writes.at(-1), data.markdown)
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  view().tabs.onValueChange('prompt')
  assert.equal(panel.textOf(view().innerCopy), words.exportPrompt)
  await view().innerCopy.onClick()
  await flush()
  assert.equal(writes.at(-1), data.prompt)
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  assert.equal(view().outerIcon.name, 'works')

  // 关闭面板后外层不残留，重新打开预览也不残留
  view().innerClose.onClick()
  assert.equal(view().dialog, undefined)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  assert.equal(view().outerIcon.name, 'works')

  view().openPreview.onClick()
  await flush()
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  view().dialog.onClose()
  assert.equal(view().dialog, undefined)

  // 外层复制 AI 提示词成功后显示已复制，打开预览时内层三种格式均不误显示已复制
  await view().outerPrompt.onClick()
  await flush()
  assert.equal(writes.at(-1), data.prompt)
  assert.equal(panel.textOf(view().outerPrompt), words.copied)
  assert.equal(view().outerIcon.name, 'check')

  view().openPreview.onClick()
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)
  for (const [tab, expected] of [['json', words.copy], ['markdown', words.copy], ['prompt', words.exportPrompt]]) {
    view().tabs.onValueChange(tab)
    assert.equal(panel.textOf(view().innerCopy), expected)
  }

  // 内层真正完成新的复制后，剪贴板内容已变为 JSON，外层旧的「已复制」标记同步清除
  view().tabs.onValueChange('json')
  await view().innerCopy.onClick()
  await flush()
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
})

test('复制被拒时各入口在五语下提示失败并保留重试，恢复后仅当前入口显示成功', async () => {
  for (const locale of LOCALES) {
    const words = boardWords(locale)
    const data = makeExport(locale)
    let mode = 'throw'
    const calls = []
    const panel = await createExportFixture()
    const props = {
      locale,
      title: 'Board ' + locale,
      load: async () => data,
      copy: async text => {
        calls.push(text)
        if (mode === 'throw') throw new Error('Clipboard permission denied')
        return mode === 'ok'
      },
    }
    const view = () => {
      panel.render(props)
      const [, , outerPrompt, openPreview] = panel.outerButtons()
      const [innerCopy] = panel.dialogButtons()
      return { outerPrompt, openPreview, innerCopy, tabs: panel.findTabs(), alerts: panel.findAlerts() }
    }

    // 外层复制被拒（抛错 -> 返回 false -> 成功后恢复）
    await view().outerPrompt.onClick()
    await flush()
    assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
    assert.equal(view().alerts.length, 1)
    assert.ok(panel.textOf(view().alerts[0]).includes(words.copyFailed))
    const retryOuter1 = view().alerts[0].children.find(child => child?.type === 'button')
    assert.equal(panel.textOf(retryOuter1), words.retry)

    mode = 'false'
    retryOuter1.onClick()
    await flush()
    assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
    assert.equal(view().alerts.length, 1)
    const retryOuter2 = view().alerts[0].children.find(child => child?.type === 'button')
    assert.ok(retryOuter2)

    mode = 'ok'
    retryOuter2.onClick()
    await flush()
    assert.equal(view().alerts.length, 0)
    assert.equal(panel.textOf(view().outerPrompt), words.copied)

    // 内层 JSON / Markdown / Prompt 分别被拒并保留重试
    view().openPreview.onClick()
    await flush()
    for (const [tab, expectedText, idleLabel] of [
      ['json', JSON.stringify(data.manifest, null, 2), words.copy],
      ['markdown', data.markdown, words.copy],
      ['prompt', data.prompt, words.exportPrompt],
    ]) {
      view().tabs.onValueChange(tab)
      mode = 'throw'
      await view().innerCopy.onClick()
      await flush()
      assert.equal(calls.at(-1), expectedText)
      assert.equal(panel.textOf(view().innerCopy), idleLabel)
      assert.equal(view().alerts.length, 1)
      assert.ok(panel.textOf(view().alerts[0]).includes(words.copyFailed))

      mode = 'false'
      const retryInner1 = view().alerts[0].children.find(child => child?.type === 'button')
      await retryInner1.onClick()
      await flush()
      assert.equal(panel.textOf(view().innerCopy), idleLabel)
      assert.equal(view().alerts.length, 1)

      mode = 'ok'
      const retryInner2 = view().alerts[0].children.find(child => child?.type === 'button')
      await retryInner2.onClick()
      await flush()
      assert.equal(view().alerts.length, 0)
      assert.equal(panel.textOf(view().innerCopy), words.copied)
    }
  }
})

test('延迟写入在切换格式、关闭面板、发起新复制、切换项目板或卸载后不会误报成功', async () => {
  const words = boardWords('zh')
  const boardA = makeExport('a')
  const boardB = makeExport('b')
  const pending = []
  const panel = await createExportFixture({
    navigator: {
      clipboard: {
        writeText(text) {
          const deferred = Promise.withResolvers()
          pending.push({ text, ...deferred })
          return deferred.promise
        },
      },
    },
  })

  let currentLoad = async () => boardA
  let currentTitle = '项目板甲'
  const view = () => {
    panel.render({ locale: 'zh', title: currentTitle, load: currentLoad })
    const [, , outerPrompt, openPreview] = panel.outerButtons()
    const [innerCopy, innerClose] = panel.dialogButtons()
    return { outerPrompt, openPreview, innerCopy, innerClose, dialog: panel.findDialog(), tabs: panel.findTabs(), alerts: panel.findAlerts() }
  }

  // 1. 外层提示词已成功的前提下打开预览：内层 JSON 发起延迟写入即清除同板旧成功态，切到 Markdown 再关闭后迟到成功也不残留
  const primeOuter1 = view().outerPrompt.onClick()
  await flush()
  pending.shift().resolve()
  await primeOuter1
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)

  view().openPreview.onClick()
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)
  const jsonTask = view().innerCopy.onClick()
  await flush()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].text, JSON.stringify(boardA.manifest, null, 2))
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  view().tabs.onValueChange('markdown')
  view().innerClose.onClick()
  pending.shift().resolve()
  await jsonTask
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  view().openPreview.onClick()
  await flush()
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  view().tabs.onValueChange('markdown')
  assert.equal(panel.textOf(view().innerCopy), words.copy)
  view().innerClose.onClick()

  // 2. 外层提示词已成功的前提下打开预览：在 JSON 页发起延迟写入后直接关闭弹窗，JSON 迟到成功时外层不误报已复制；若期间发起新的外层复制也不被迟到回调清掉
  const primeOuter2 = view().outerPrompt.onClick()
  await flush()
  pending.shift().resolve()
  await primeOuter2
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)

  view().openPreview.onClick()
  await flush()
  const jsonCloseTask = view().innerCopy.onClick()
  await flush()
  const slowJson = pending.shift()
  assert.equal(slowJson.text, JSON.stringify(boardA.manifest, null, 2))
  view().innerClose.onClick()
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  slowJson.resolve()
  await jsonCloseTask
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  view().openPreview.onClick()
  await flush()
  const staleJsonBeforeOuter = view().innerCopy.onClick()
  await flush()
  const hangingJson = pending.shift()
  view().innerClose.onClick()
  const freshOuter = view().outerPrompt.onClick()
  await flush()
  pending.shift().resolve()
  await freshOuter
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)
  hangingJson.resolve()
  await staleJsonBeforeOuter
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)

  // 3. 旧的慢写入不能覆盖新的失败状态，旧的慢失败也不能清除新的成功状态
  view().openPreview.onClick()
  await flush()
  const staleSuccess = view().innerCopy.onClick()
  await flush()
  const firstDeferred = pending.shift()
  const latestFailure = view().innerCopy.onClick()
  await flush()
  pending.shift().reject(new Error('denied'))
  await latestFailure
  await flush()
  assert.equal(view().alerts.length, 1)
  firstDeferred.resolve()
  await staleSuccess
  await flush()
  assert.equal(view().alerts.length, 1)
  assert.equal(panel.textOf(view().innerCopy), words.copy)

  const staleFailure = view().innerCopy.onClick()
  await flush()
  const slowReject = pending.shift()
  const latestOk = view().innerCopy.onClick()
  await flush()
  pending.shift().resolve()
  await latestOk
  await flush()
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  slowReject.reject(new Error('late error'))
  await staleFailure
  await flush()
  assert.equal(panel.textOf(view().innerCopy), words.copied)
  assert.equal(view().alerts.length, 0)

  // 4. 切换项目板（含切走再切回原板）清理全部复制反馈与弹窗，且旧项目板的迟到写入不串板
  view().innerClose.onClick()
  const outerDelayed = view().outerPrompt.onClick()
  await flush()
  const boardAPrompt = pending.shift()
  assert.equal(boardAPrompt.text, boardA.prompt)
  assert.equal(panel.textOf(view().outerPrompt), words.saving)

  currentLoad = async () => boardB
  currentTitle = '项目板乙'
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  boardAPrompt.resolve()
  await outerDelayed
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  const okB = view().outerPrompt.onClick()
  await flush()
  pending.shift().resolve()
  await okB
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)

  // 同名项目板仅切换 load，或切回原项目板甲，均不得残留「已复制到剪贴板」
  currentLoad = async () => boardA
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)
  const okA = view().outerPrompt.onClick()
  await flush()
  pending.shift().resolve()
  await okA
  await flush()
  assert.equal(panel.textOf(view().outerPrompt), words.copied)
  currentTitle = '项目板甲（改名）'
  assert.equal(panel.textOf(view().outerPrompt), words.exportPrompt)

  // 5. 组件卸载后迟到写入安全忽略
  const unmountCopy = view().outerPrompt.onClick()
  await flush()
  const afterUnmount = pending.shift()
  panel.unmount()
  afterUnmount.resolve()
  await unmountCopy
  await flush()
})

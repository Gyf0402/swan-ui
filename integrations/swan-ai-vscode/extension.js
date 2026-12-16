'use strict'

const {
  TARGETS,
  TARGET_NAMES,
  MAX_NOTE_LENGTH,
  MAX_QUERY_LENGTH,
} = require('./lib/constants.cjs')
const {
  ApiError,
  createClient,
  normalizePreviewUrl,
  normalizeSafeUrl,
} = require('./lib/api.cjs')
const {
  localeFrom,
  makeTranslator,
} = require('./lib/messages.cjs')
const {
  buildPrompt,
  buildBatchPrompt,
  integrationGuide,
  normalizeItem,
} = require('./lib/prompt.cjs')
const {
  LibraryError,
  addItem,
  clearItems,
  emptyLibrary,
  exportLibrary,
  mergeLibraries,
  moveItem,
  parseLibraryBackup,
  readStoredLibrary,
  removeItem,
  replaceLibrary,
  updateItem,
  writeStoredLibrary,
} = require('./lib/library.cjs')

const LANGUAGE_BY_EXTENSION = {
  tsx: 'typescriptreact',
  jsx: 'javascriptreact',
  ts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  css: 'css',
  html: 'html',
  htm: 'html',
  json: 'json',
  md: 'markdown',
  txt: 'plaintext',
  vue: 'vue',
  svelte: 'svelte',
}

function activate(context) {
  return activateWith(require('vscode'), context)
}

function deactivate() {}

function activateWith(vscode, context) {
  const state = { lastItem: null }

  function settings() {
    const config = vscode.workspace.getConfiguration('swanUi')
    const rawLocale = config.get('locale', 'auto')
    const locale = localeFrom(rawLocale, vscode.env?.language || '')
    const t = makeTranslator(locale)
    const targetValue = config.get('defaultTarget', 'codex')
    const target = TARGETS.includes(targetValue) ? targetValue : 'codex'
    const timeoutRaw = Number(config.get('requestTimeout', 8000))
    const timeoutMs = Number.isFinite(timeoutRaw) ? Math.max(1500, Math.min(30000, Math.floor(timeoutRaw))) : 8000
    const maxRaw = Number(config.get('maxResults', 12))
    const maxResults = Number.isFinite(maxRaw) ? Math.max(1, Math.min(30, Math.floor(maxRaw))) : 12
    return {
      apiUrl: String(config.get('apiUrl', '') || '').trim(),
      locale,
      t,
      target,
      timeoutMs,
      maxResults,
    }
  }

  function clientFor(current) {
    return createClient(current.apiUrl, { timeoutMs: current.timeoutMs })
  }

  function translateError(error, t) {
    if (error instanceof ApiError) {
      switch (error.code) {
        case 'not-configured': return t('apiNotConfigured')
        case 'invalid-url': return t('invalidApiUrl')
        case 'network': return t('apiNetwork')
        case 'timeout': return t('apiTimeout')
        case 'redirect': return t('apiRedirect')
        case 'http': return t('apiHttp', { status: error.status || '?', detail: error.detail || '' }).trim()
        case 'invalid-json': return t('apiInvalidJson')
        case 'too-large': return t('apiTooLarge')
        case 'source-too-large': return t('sourceTooLarge')
        default: return t('requestFailed')
      }
    }
    if (error instanceof LibraryError) {
      if (error.code === 'storage-failed') return t('libraryStorageError')
      if (error.code === 'too-large') return t('importTooLarge')
      if (error.code === 'too-many-items') return t('libraryFull')
      return t('invalidLibraryData')
    }
    return t('operationFailed')
  }

  async function openUntitled(content, language) {
    const document = await vscode.workspace.openTextDocument({ content, language })
    await vscode.window.showTextDocument(document, { preview: true })
    return document
  }

  async function clipboardCopy(text) {
    try {
      const result = await vscode.env.clipboard.writeText(text)
      if (result === false) return false
      return true
    } catch {
      return false
    }
  }

  async function readLibrary(current) {
    const result = await readStoredLibrary(context.globalState)
    if (result.corrupt || result.storageError) {
      await vscode.window.showErrorMessage(current.t('libraryStorageError'))
      return null
    }
    return result.library
  }

  async function showNotConfigured(current, message) {
    const choice = await vscode.window.showWarningMessage(message || current.t('apiNotConfigured'), current.t('openSettings'))
    if (choice === current.t('openSettings')) {
      try {
        await vscode.commands.executeCommand('workbench.action.openSettings', 'swanUi.apiUrl')
      } catch {
        // The setting remains reachable from VS Code Settings even if the host rejects the command.
      }
    }
    return choice
  }

  async function saveLibrary(current, library) {
    try {
      return await writeStoredLibrary(context.globalState, library)
    } catch (error) {
      await vscode.window.showErrorMessage(translateError(error, current.t))
      return null
    }
  }

  function localizeItem(raw) {
    const item = normalizeItem(raw)
    return item
  }

  async function hydrateItem(current, item) {
    if (!current.apiUrl) return item
    try {
      const detailed = normalizeItem(await clientFor(current).item({
        id: item.id,
        locale: current.locale,
        offset: 0,
        limit: 1,
      }))
      if (!detailed) return item
      return {
        ...item,
        ...detailed,
        preview: detailed.preview || item.preview,
        url: detailed.url || item.url,
      }
    } catch {
      return item
    }
  }

  async function pickTarget(current) {
    const ordered = [current.target, ...TARGETS.filter(target => target !== current.target)]
    const chosen = await vscode.window.showQuickPick(
      ordered.map(target => ({
        label: TARGET_NAMES[target],
        description: target === current.target
          ? ({ zh: '默认', en: 'Default', ja: '既定', ko: '기본값', tr: 'Varsayılan' }[current.locale] || 'Default')
          : target,
        target,
      })),
      { placeHolder: current.t('pickTarget'), ignoreFocusOut: true },
    )
    return chosen?.target
  }

  async function pickGuideKind(current) {
    const chosen = await vscode.window.showQuickPick([
      { label: current.t('actionInsertReact'), kind: 'react' },
      { label: current.t('actionInsertHtml'), kind: 'html' },
    ], { placeHolder: current.t('pickGuideKind'), ignoreFocusOut: true })
    return chosen?.kind
  }

  async function copyPromptForItem(current, item, targetInput) {
    const target = targetInput || await pickTarget(current)
    if (!target) return false
    const prompt = buildPrompt(item, {
      locale: current.locale,
      target,
      apiUrl: current.apiUrl,
    })
    if (await clipboardCopy(prompt)) {
      await vscode.window.showInformationMessage(current.t('copiedPrompt', {
        title: item.title,
        target: TARGET_NAMES[target],
      }))
      return true
    }
    await openUntitled(prompt, 'markdown')
    await vscode.window.showWarningMessage(current.t('copyFailed'))
    return false
  }

  async function copyBatchForItems(current, items, targetInput) {
    const target = targetInput || await pickTarget(current)
    if (!target) return false
    const prompt = buildBatchPrompt(items, {
      locale: current.locale,
      target,
      apiUrl: current.apiUrl,
    })
    if (await clipboardCopy(prompt)) {
      await vscode.window.showInformationMessage(current.t('copiedBatch', {
        count: items.length,
        target: TARGET_NAMES[target],
      }))
      return true
    }
    await openUntitled(prompt, 'markdown')
    await vscode.window.showWarningMessage(current.t('copyFailed'))
    return false
  }

  async function insertGuideForItem(current, item, kindInput) {
    const kind = kindInput || await pickGuideKind(current)
    if (!kind) return false
    const guide = integrationGuide(item, {
      locale: current.locale,
      target: current.target,
      apiUrl: current.apiUrl,
      kind,
    })
    await openUntitled(guide, 'markdown')
    await vscode.window.showInformationMessage(current.t('insertedGuide'))
    return true
  }

  async function addToPersonalLibrary(current, item) {
    const library = await readLibrary(current)
    if (!library) return false
    const enriched = await hydrateItem(current, item)
    const result = addItem(library, enriched)
    const saved = await saveLibrary(current, result.library)
    if (!saved) return false
    await vscode.window.showInformationMessage(current.t('libraryAdded', { title: enriched.title }))
    return true
  }

  async function openPreviewForItem(current, item) {
    let safe = normalizeSafeUrl(item.preview || '')
    if (!safe && item.path) {
      if (item.path.startsWith('/') && !item.path.startsWith('//')
          && !item.path.includes('\\') && current.apiUrl) {
        try {
          const base = new URL(current.apiUrl)
          const resolved = new URL(item.path, base)
          safe = resolved.origin === base.origin ? normalizePreviewUrl(resolved.href) : null
        } catch {
          safe = null
        }
      } else {
        safe = normalizePreviewUrl(item.path)
      }
    }
    if (!safe) {
      await vscode.window.showWarningMessage(current.t('previewUnavailable'))
      return false
    }
    try {
      const opened = await vscode.env.openExternal(vscode.Uri.parse(safe))
      if (opened === false) throw new Error('openExternal returned false')
      await vscode.window.showInformationMessage(current.t('previewOpened'))
      return true
    } catch {
      await vscode.window.showWarningMessage(current.t('previewUnavailable'))
      return false
    }
  }

  function languageForFile(file) {
    const extension = String(file || '').split('.').pop().toLowerCase()
    return LANGUAGE_BY_EXTENSION[extension] || 'plaintext'
  }

  async function openSourceForItem(current, item) {
    if (!current.apiUrl) {
      await showNotConfigured(current)
      return false
    }
    const client = clientFor(current)
    const detail = normalizeItem(await client.item({
      id: item.id,
      locale: current.locale,
      offset: 0,
      limit: 1,
    }))
    if (!detail || detail.sourceAvailable === false || !detail.files.length) {
      await vscode.window.showWarningMessage(current.t('sourceUnavailable'))
      return false
    }
    let file = detail.entryFile && detail.files.includes(detail.entryFile) ? detail.entryFile : detail.files[0]
    if (detail.files.length > 1) {
      const ordered = [file, ...detail.files.filter(entry => entry !== file)]
      const chosen = await vscode.window.showQuickPick(
        ordered.map(entry => ({ label: entry, file: entry })),
        { placeHolder: current.t('sourcePickFile'), ignoreFocusOut: true },
      )
      if (!chosen) return false
      file = chosen.file
    }
    let result
    if (typeof vscode.window.withProgress === 'function') {
      result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation?.Notification ?? 15, title: current.t('sourceLoading'), cancellable: false },
        () => client.source({ id: detail.id, locale: current.locale, file }),
      )
    } else {
      result = await client.source({ id: detail.id, locale: current.locale, file })
    }
    if (result.content.length > 400000) {
      await vscode.window.showWarningMessage(current.t('sourceTooLarge'))
      return false
    }
    await openUntitled(result.content, languageForFile(result.file))
    await vscode.window.showWarningMessage(current.t('sourceOpened') + ' ' + current.t('trustReminder'))
    return true
  }

  async function showItemActions(current, item, { saved = false } = {}) {
    state.lastItem = item
    const actions = [
      { label: current.t('actionCopyPrompt'), action: 'copy' },
      { label: current.t('actionInsertReact'), action: 'react' },
      { label: current.t('actionInsertHtml'), action: 'html' },
      { label: current.t('actionOpenPreview'), action: 'preview' },
      { label: current.t('actionOpenSource'), action: 'source' },
    ]
    if (!saved) actions.splice(3, 0, { label: current.t('actionAddLibrary'), action: 'add' })
    if (saved) {
      actions.push(
        { label: current.t('libraryMenuNote'), action: 'note' },
        { label: current.t('libraryMenuMove'), action: 'move' },
        { label: current.t('libraryMenuRemove'), action: 'remove' },
      )
    }
    const selected = await vscode.window.showQuickPick(actions, {
      placeHolder: current.t('chooseAction', { title: item.title }),
      ignoreFocusOut: true,
    })
    if (!selected) return false
    switch (selected.action) {
      case 'copy': return copyPromptForItem(current, item)
      case 'react': return insertGuideForItem(current, item, 'react')
      case 'html': return insertGuideForItem(current, item, 'html')
      case 'add': return addToPersonalLibrary(current, item)
      case 'preview': return openPreviewForItem(current, item)
      case 'source': return openSourceForItem(current, item)
      case 'note': return editLibraryNote(current, item)
      case 'move': return moveLibraryItem(current, item)
      case 'remove': return removeLibraryItem(current, item)
      default: return false
    }
  }

  async function editLibraryNote(current, item) {
    const note = await vscode.window.showInputBox({
      prompt: current.t('libraryNotePrompt', { title: item.title }),
      value: item.note || '',
      ignoreFocusOut: true,
      validateInput: value => String(value || '').length > MAX_NOTE_LENGTH
        ? current.t('libraryNotePrompt', { title: item.title })
        : null,
    })
    if (note === undefined) return false
    const tags = await vscode.window.showInputBox({
      prompt: current.t('libraryTagsPrompt'),
      value: item.tags.join(', '),
      ignoreFocusOut: true,
    })
    if (tags === undefined) return false
    const library = await readLibrary(current)
    if (!library) return false
    let updated
    try {
      updated = updateItem(library, item.id, { note, tags })
    } catch (error) {
      await vscode.window.showErrorMessage(translateError(error, current.t))
      return false
    }
    const saved = await saveLibrary(current, updated)
    if (!saved) return false
    const entry = saved.items.find(entry => entry.id === item.id)
    const message = entry && (entry.note || entry.tags.length)
      ? current.t('libraryNoteSaved', { title: item.title })
      : current.t('libraryNoteEmpty', { title: item.title })
    await vscode.window.showInformationMessage(message)
    return true
  }

  async function chooseLibraryItem(current, placeHolder) {
    const library = await readLibrary(current)
    if (!library) return null
    if (!library.items.length) {
      await vscode.window.showInformationMessage(current.t('libraryEmpty'))
      return null
    }
    const chosen = await vscode.window.showQuickPick(
      library.items.map((item, index) => ({
        label: `${index + 1}. ${item.title}`,
        description: [item.author, item.source].filter(Boolean).join(' · '),
        detail: item.note || item.tags.join(' · ') || item.license,
        item,
      })),
      { placeHolder, ignoreFocusOut: true },
    )
    return chosen?.item || null
  }

  async function moveLibraryItem(current, itemInput) {
    const item = itemInput || await chooseLibraryItem(current, current.t('libraryPickOne'))
    if (!item) return false
    const library = await readLibrary(current)
    if (!library) return false
    const index = library.items.findIndex(entry => entry.id === item.id)
    if (index < 0) return false
    const chosen = await vscode.window.showQuickPick([
      { label: current.t('moveUp'), move: 'up' },
      { label: current.t('moveDown'), move: 'down' },
      { label: current.t('moveTop'), move: 'top' },
      { label: current.t('moveBottom'), move: 'bottom' },
    ], { placeHolder: current.t('libraryMovePrompt', { title: item.title }), ignoreFocusOut: true })
    if (!chosen) return false
    const target = chosen.move === 'up' ? index - 1
      : chosen.move === 'down' ? index + 1
        : chosen.move === 'top' ? 0 : library.items.length - 1
    let moved
    try {
      moved = moveItem(library, item.id, target)
    } catch (error) {
      await vscode.window.showErrorMessage(translateError(error, current.t))
      return false
    }
    const saved = await saveLibrary(current, moved)
    if (!saved) return false
    await vscode.window.showInformationMessage(current.t('libraryMoved'))
    return true
  }

  async function removeLibraryItem(current, itemInput) {
    const item = itemInput || await chooseLibraryItem(current, current.t('libraryPickOne'))
    if (!item) return false
    const confirmation = await vscode.window.showWarningMessage(
      current.t('libraryRemoveConfirm', { title: item.title }),
      { modal: true },
      current.t('libraryRemoveButton'),
    )
    if (confirmation !== current.t('libraryRemoveButton')) return false
    const library = await readLibrary(current)
    if (!library) return false
    let removed
    try {
      removed = removeItem(library, item.id)
    } catch (error) {
      await vscode.window.showErrorMessage(translateError(error, current.t))
      return false
    }
    const saved = await saveLibrary(current, removed)
    if (!saved) return false
    await vscode.window.showInformationMessage(current.t('libraryRemoved', { title: item.title }))
    return true
  }

  async function batchCopyLibrary(current) {
    const library = await readLibrary(current)
    if (!library) return false
    if (!library.items.length) {
      await vscode.window.showInformationMessage(current.t('libraryEmpty'))
      return false
    }
    const chosen = await vscode.window.showQuickPick(
      library.items.map((item, index) => ({
        label: `${index + 1}. ${item.title}`,
        description: [item.author, item.source].filter(Boolean).join(' · '),
        item,
      })),
      {
        placeHolder: current.t('libraryPickItems'),
        canPickMany: true,
        ignoreFocusOut: true,
      },
    )
    if (!Array.isArray(chosen) || !chosen.length) return false
    if (chosen.length > 20) {
      await vscode.window.showErrorMessage(current.t('libraryBatchLimit', { count: 20 }))
      return false
    }
    return copyBatchForItems(current, chosen.map(entry => entry.item))
  }

  async function exportLibraryCommand(currentInput) {
    const current = currentInput || settings()
    const library = await readLibrary(current)
    if (!library) return false
    try {
      const exportSettings = { ...library.settings }
      if (!exportSettings.target) exportSettings.target = current.target
      const text = exportLibrary(library, { settings: exportSettings })
      const uri = await vscode.window.showSaveDialog({
        title: current.t('exportDialogTitle'),
        defaultUri: vscode.Uri.file('swan-ui-ai-library.json'),
        filters: { [current.t('exportFilter')]: ['json'] },
        saveLabel: current.t('exportDialogTitle'),
      })
      if (!uri) return false
      await vscode.workspace.fs.writeFile(uri, Buffer.from(text, 'utf8'))
      await vscode.window.showInformationMessage(current.t('exportDone', {
        path: uri.fsPath || uri.path || 'swan-ui-ai-library.json',
      }))
      return true
    } catch (error) {
      await vscode.window.showErrorMessage(current.t('exportFailed', {
        message: translateError(error, current.t),
      }))
      return false
    }
  }

  async function importLibraryCommand(currentInput) {
    const current = currentInput || settings()
    try {
      const picked = await vscode.window.showOpenDialog({
        title: current.t('importDialogTitle'),
        canSelectMany: false,
        openLabel: current.t('importDialogTitle'),
        filters: { [current.t('exportFilter')]: ['json'] },
      })
      const uri = Array.isArray(picked) ? picked[0] : null
      if (!uri) return false
      const stat = await vscode.workspace.fs.stat(uri)
      if (stat.size > 2 * 1024 * 1024) {
        await vscode.window.showErrorMessage(current.t('importTooLarge'))
        return false
      }
      const bytes = await vscode.workspace.fs.readFile(uri)
      if (bytes.byteLength > 2 * 1024 * 1024) {
        await vscode.window.showErrorMessage(current.t('importTooLarge'))
        return false
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      let incoming
      try {
        incoming = parseLibraryBackup(text)
      } catch (error) {
        await vscode.window.showErrorMessage(current.t('importInvalid', {
          message: translateError(error, current.t),
        }))
        return false
      }
      const existing = await readLibrary(current)
      if (!existing) return false
      let next
      if (!existing.items.length) {
        next = replaceLibrary(incoming)
      } else {
        const decision = await vscode.window.showWarningMessage(
          current.t('importDecisionTitle', {
            current: existing.items.length,
            incoming: incoming.items.length,
          }),
          { modal: true },
          current.t('importMerge'),
          current.t('importReplace'),
        )
        if (decision === current.t('importMerge')) {
          next = mergeLibraries(existing, incoming)
        } else if (decision === current.t('importReplace')) {
          next = replaceLibrary(incoming)
        } else {
          return false
        }
      }
      const saved = await saveLibrary(current, next)
      if (!saved) return false
      await vscode.window.showInformationMessage(current.t('importDone', { count: saved.items.length }))
      return true
    } catch (error) {
      await vscode.window.showErrorMessage(current.t('importFailed', {
        message: translateError(error, current.t),
      }))
      return false
    }
  }

  async function clearLibraryCommand(currentInput) {
    const current = currentInput || settings()
    const library = await readLibrary(current)
    if (!library) return false
    if (!library.items.length) {
      await vscode.window.showInformationMessage(current.t('libraryCleared'))
      return false
    }
    const confirmation = await vscode.window.showWarningMessage(
      current.t('libraryClearConfirm', { count: library.items.length }),
      { modal: true },
      current.t('libraryClearButton'),
    )
    if (confirmation !== current.t('libraryClearButton')) return false
    const saved = await saveLibrary(current, clearItems())
    if (!saved) return false
    await vscode.window.showInformationMessage(current.t('libraryCleared'))
    return true
  }

  async function openLibraryMenu(current) {
    let library = await readLibrary(current)
    if (!library) return
    if (!library.items.length) {
      await vscode.window.showInformationMessage(current.t('libraryEmpty'))
      return
    }
    for (;;) {
      library = await readLibrary(current)
      if (!library) return
      if (!library.items.length) {
        await vscode.window.showInformationMessage(current.t('libraryEmpty'))
        return
      }
      const choice = await vscode.window.showQuickPick([
        { label: current.t('libraryMenuDetails'), action: 'details' },
        { label: current.t('libraryMenuCopyBatch'), action: 'batch' },
        { label: current.t('libraryMenuMove'), action: 'move' },
        { label: current.t('libraryMenuNote'), action: 'note' },
        { label: current.t('libraryMenuRemove'), action: 'remove' },
        { label: current.t('libraryMenuExport'), action: 'export' },
        { label: current.t('libraryMenuImport'), action: 'import' },
        { label: current.t('libraryMenuClear'), action: 'clear' },
      ], {
        placeHolder: current.t('libraryMenuTitle', { count: library.items.length }),
        ignoreFocusOut: true,
      })
      if (!choice) return
      if (choice.action === 'details') {
        const item = await chooseLibraryItem(current, current.t('libraryPickOne'))
        if (item) await showItemActions(current, item, { saved: true })
      } else if (choice.action === 'batch') {
        await batchCopyLibrary(current)
      } else if (choice.action === 'move') {
        await moveLibraryItem(current)
      } else if (choice.action === 'note') {
        const item = await chooseLibraryItem(current, current.t('libraryPickOne'))
        if (item) await editLibraryNote(current, item)
      } else if (choice.action === 'remove') {
        await removeLibraryItem(current)
      } else if (choice.action === 'export') {
        await exportLibraryCommand(current)
      } else if (choice.action === 'import') {
        await importLibraryCommand(current)
      } else if (choice.action === 'clear') {
        await clearLibraryCommand(current)
        return
      }
    }
  }

  async function searchAndPick(current) {
    if (!current.apiUrl) {
      await showNotConfigured(current)
      return null
    }
    const query = await vscode.window.showInputBox({
      prompt: current.t('searchPrompt'),
      placeHolder: current.t('searchPlaceholder'),
      ignoreFocusOut: true,
      validateInput: value => {
        if (typeof value !== 'string') return current.t('queryInvalid')
        if (value.trim().length > MAX_QUERY_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
          return current.t('queryInvalid')
        }
        return null
      },
    })
    if (query === undefined) return null
    let response
    try {
      response = await clientFor(current).search({
        q: query,
        locale: current.locale,
        source: 'all',
        offset: 0,
        limit: current.maxResults,
      })
    } catch (error) {
      await vscode.window.showErrorMessage(current.t('searchFailed', {
        message: translateError(error, current.t),
      }))
      return null
    }
    const items = response.items.map(localizeItem).filter(Boolean)
    if (!items.length) {
      await vscode.window.showInformationMessage(current.t('searchNoResults'))
      return null
    }
    const picked = await vscode.window.showQuickPick(items.map(item => ({
      label: item.title,
      description: [item.author || item.project || item.source, item.license].filter(Boolean).join(' · '),
      detail: item.description,
      item,
    })), {
      placeHolder: current.t('pickSearchResult') + ' · ' + items.length + '/' + response.total,
      matchOnDescription: true,
      matchOnDetail: true,
      ignoreFocusOut: true,
    })
    if (!picked?.item) return null
    return hydrateItem(current, picked.item)
  }

  async function searchCommand() {
    const current = settings()
    const item = await searchAndPick(current)
    if (!item) return false
    return showItemActions(current, item)
  }

  async function chooseForCommand(intent) {
    const current = settings()
    const library = await readLibrary(current)
    if (!library) return false
    let item = null
    if (library.items.length && current.apiUrl) {
      const picked = await vscode.window.showQuickPick([
        { label: `$(search) ${current.t('searchPrompt')}`, mode: 'search' },
        ...library.items.map(entry => ({
          label: `$(library) ${entry.title}`,
          description: [entry.author, entry.source].filter(Boolean).join(' · '),
          detail: entry.note || entry.tags.join(' · '),
          mode: 'library',
          item: entry,
        })),
      ], {
        placeHolder: current.t('pickSourceMode'),
        matchOnDescription: true,
        matchOnDetail: true,
        ignoreFocusOut: true,
      })
      if (!picked) return false
      if (picked.mode === 'library') item = picked.item
      else item = await searchAndPick(current)
    } else if (library.items.length) {
      item = await chooseLibraryItem(current, current.t('libraryPickOne'))
    } else {
      item = await searchAndPick(current)
    }
    if (!item) return false
    if (intent === 'copy') return copyPromptForItem(current, item)
    if (intent === 'guide') {
      const kind = await pickGuideKind(current)
      if (!kind) return false
      return insertGuideForItem(current, item, kind)
    }
    return false
  }

  async function doctorCommand() {
    const current = settings()
    const library = await readStoredLibrary(context.globalState)
    const count = library.library.items.length
    const libraryStatus = library.corrupt || library.storageError
      ? current.t('libraryStorageError')
      : current.t('doctorLibrary', { count })
    if (!current.apiUrl) {
      const message = current.t('doctorTitle') + ': ' + current.t('doctorNotConfigured') +
        ' ' + libraryStatus
      await showNotConfigured(current, message)
      return { configured: false, reachable: false, count }
    }
    try {
      const client = clientFor(current)
      const overview = await client.overview()
      const message = current.t('doctorTitle') + ': ' + current.t('doctorOk', {
        total: overview.total,
        url: client.base().href,
      }) + ' ' + libraryStatus
      await vscode.window.showInformationMessage(message)
      return { configured: true, reachable: true, count, total: overview.total }
    } catch (error) {
      const message = current.t('doctorTitle') + ': ' + current.t('doctorFailed', {
        message: translateError(error, current.t),
      }) + ' ' + libraryStatus
      await vscode.window.showErrorMessage(message)
      return { configured: true, reachable: false, count }
    }
  }

  async function guarded(task) {
    try {
      return await task()
    } catch (error) {
      const current = settings()
      await vscode.window.showErrorMessage(translateError(error, current.t))
      return false
    }
  }

  const handlers = {
    'swanUi.search': () => guarded(searchCommand),
    'swanUi.copyPrompt': () => guarded(() => chooseForCommand('copy')),
    'swanUi.insertGuide': () => guarded(() => chooseForCommand('guide')),
    'swanUi.openLibrary': () => guarded(() => openLibraryMenu(settings())),
    'swanUi.exportLibrary': () => guarded(() => exportLibraryCommand()),
    'swanUi.importLibrary': () => guarded(() => importLibraryCommand()),
    'swanUi.clearLibrary': () => guarded(() => clearLibraryCommand()),
    'swanUi.doctor': () => guarded(doctorCommand),
  }

  for (const [name, handler] of Object.entries(handlers)) {
    const disposable = vscode.commands.registerCommand(name, handler)
    if (disposable && Array.isArray(context.subscriptions)) context.subscriptions.push(disposable)
  }
  return { handlers, state }
}

module.exports = { activate, deactivate, activateWith }

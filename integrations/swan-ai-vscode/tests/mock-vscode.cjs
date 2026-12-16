'use strict'

const path = require('node:path')

function clone(value) {
  return value === undefined ? undefined : structuredClone(value)
}

function createMockVscode(options = {}) {
  const state = {
    commands: new Map(),
    configuration: {
      apiUrl: '',
      defaultTarget: 'codex',
      locale: 'zh',
      requestTimeout: 2000,
      maxResults: 12,
      ...(options.configuration || {}),
    },
    quickPicks: [...(options.quickPicks || [])],
    inputs: [...(options.inputs || [])],
    quickPickCalls: [],
    inputCalls: [],
    notifications: [],
    documents: [],
    shownDocuments: [],
    clipboard: [],
    external: [],
    savedFiles: new Map(),
    writtenFiles: [],
    globals: new Map(Object.entries(options.globals || {})),
    fetchCalls: 0,
  }

  function setConfiguration(values) {
    Object.assign(state.configuration, values)
  }

  function normalizeButtons(optionsOrButton, rest) {
    if (optionsOrButton && typeof optionsOrButton === 'object') return rest
    return [optionsOrButton, ...rest].filter(value => value !== undefined)
  }

  async function notification(type, message, optionsOrButton, rest) {
    const buttons = normalizeButtons(optionsOrButton, rest)
    const record = { type, message, buttons, modal: !!(optionsOrButton && typeof optionsOrButton === 'object' && optionsOrButton.modal) }
    state.notifications.push(record)
    if (options.onMessage) return options.onMessage(record, state)
    if (options.confirm && buttons.length) return buttons[0]
    return undefined
  }

  const vscode = {
    ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
    Uri: {
      file(filePath) {
        const resolved = path.resolve(filePath)
        return { scheme: 'file', fsPath: resolved, path: resolved, toString: () => 'file://' + resolved.replace(/\\/g, '/') }
      },
      parse(value) {
        return { scheme: 'external', fsPath: value, path: value, toString: () => value }
      },
    },
    env: {
      language: options.language || 'zh-cn',
      clipboard: {
        async writeText(value) {
          if (options.clipboardError) throw new Error('clipboard unavailable')
          state.clipboard.push(value)
          return true
        },
      },
      async openExternal(uri) {
        if (options.openExternalError) throw new Error('browser unavailable')
        state.external.push(uri.toString())
        return options.openExternalResult !== false
      },
    },
    commands: {
      registerCommand(name, handler) {
        state.commands.set(name, handler)
        return { dispose() { state.commands.delete(name) } }
      },
      async executeCommand(name, ...args) {
        const handler = state.commands.get(name)
        if (!handler) throw new Error('Unknown command ' + name)
        return handler(...args)
      },
    },
    workspace: {
      getConfiguration(section) {
        if (section !== 'swanUi') throw new Error('Unexpected section')
        return {
          get(key, fallback) {
            return Object.prototype.hasOwnProperty.call(state.configuration, key)
              ? state.configuration[key]
              : fallback
          },
        }
      },
      async openTextDocument(arg) {
        const doc = {
          uri: { scheme: 'untitled', path: 'Untitled-' + (state.documents.length + 1), toString: () => 'untitled:' + state.documents.length },
          content: arg.content,
          languageId: arg.language,
          isUntitled: true,
        }
        state.documents.push(doc)
        return doc
      },
      fs: {
        async writeFile(uri, bytes) {
          const buffer = Buffer.from(bytes)
          state.savedFiles.set(uri.fsPath, buffer)
          state.writtenFiles.push({ uri, bytes: buffer })
        },
        async readFile(uri) {
          const value = state.savedFiles.get(uri.fsPath)
          if (!value) {
            const error = new Error('File not found')
            error.code = 'FileNotFound'
            throw error
          }
          return Buffer.from(value)
        },
        async stat(uri) {
          const value = state.savedFiles.get(uri.fsPath)
          if (!value) {
            const error = new Error('File not found')
            error.code = 'FileNotFound'
            throw error
          }
          return { type: 1, ctime: 0, mtime: 0, size: value.byteLength }
        },
      },
    },
    window: {
      async showTextDocument(doc) {
        state.shownDocuments.push(doc)
        return doc
      },
      async showInformationMessage(message, optionsOrButton, ...rest) {
        return notification('info', message, optionsOrButton, rest)
      },
      async showWarningMessage(message, optionsOrButton, ...rest) {
        return notification('warning', message, optionsOrButton, rest)
      },
      async showErrorMessage(message, optionsOrButton, ...rest) {
        return notification('error', message, optionsOrButton, rest)
      },
      async showQuickPick(items, pickOptions) {
        const call = { items, options: pickOptions }
        state.quickPickCalls.push(call)
        const next = state.quickPicks.shift()
        if (typeof next === 'function') return next(items, pickOptions, state)
        if (next === 'CANCEL') return undefined
        if (typeof next === 'string') {
          return Array.isArray(pickOptions?.picked) || pickOptions?.canPickMany
            ? items.filter(item => item.label === next)
            : items.find(item => item.label === next)
        }
        return next
      },
      async showInputBox(inputOptions) {
        state.inputCalls.push(inputOptions)
        const next = state.inputs.shift()
        return typeof next === 'function' ? next(inputOptions, state) : next
      },
      async showSaveDialog(saveOptions) {
        state.saveDialog = saveOptions
        const value = typeof options.saveUri === 'function' ? options.saveUri() : options.saveUri
        if (!value) return undefined
        return value.scheme ? value : vscode.Uri.file(value)
      },
      async showOpenDialog(openOptions) {
        state.openDialog = openOptions
        const value = typeof options.openUris === 'function' ? options.openUris() : options.openUris
        if (!value) return undefined
        return (Array.isArray(value) ? value : [value]).map(uri => uri.scheme ? uri : vscode.Uri.file(uri))
      },
      async withProgress(progressOptions, task) {
        state.progress = progressOptions
        return task({ report() {} }, { isCancellationRequested: false })
      },
    },
  }

  const globalState = {
    get(key) {
      return clone(state.globals.get(key))
    },
    async update(key, value) {
      if (options.globalUpdateError) throw new Error('global state unavailable')
      state.globals.set(key, clone(value))
    },
    keys() {
      return [...state.globals.keys()]
    },
  }

  return { vscode, state, globalState, setConfiguration }
}

module.exports = { createMockVscode }

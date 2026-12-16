'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { MESSAGES } = require('../lib/messages.cjs')

const root = path.resolve(__dirname, '..')

test('package manifest has zero runtime dependencies and explicit, safe activation', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'swan-ui-ai')
  assert.equal(pkg.publisher, 'swan-ui')
  assert.equal(pkg.main, './extension.js')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.devDependencies, undefined)
  assert.deepEqual(pkg.activationEvents, [
    'onCommand:swanUi.search',
    'onCommand:swanUi.doctor',
    'onCommand:swanUi.openLibrary',
    'onCommand:swanUi.exportLibrary',
    'onCommand:swanUi.importLibrary',
    'onCommand:swanUi.clearLibrary',
    'onCommand:swanUi.copyPrompt',
    'onCommand:swanUi.insertGuide',
  ])
  const commands = pkg.contributes.commands.map(command => command.command).sort()
  assert.deepEqual(commands, [...pkg.activationEvents].map(event => event.slice('onCommand:'.length)).sort())
  assert.equal(pkg.contributes.configuration.properties['swanUi.apiUrl'].default, '')
  assert.equal(pkg.contributes.configuration.properties['swanUi.defaultTarget'].default, 'codex')
  assert.deepEqual(pkg.contributes.configuration.properties['swanUi.locale'].enum, ['auto', 'zh', 'en', 'ko', 'ja', 'tr'])
})

test('all five NLS bundles have identical keys and every manifest placeholder resolves', () => {
  const files = ['package.nls.json', 'package.nls.zh-cn.json', 'package.nls.ja.json', 'package.nls.ko.json', 'package.nls.tr.json']
  const bundles = files.map(name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')))
  const baseKeys = Object.keys(bundles[0]).sort()
  for (const bundle of bundles) assert.deepEqual(Object.keys(bundle).sort(), baseKeys)
  const packageText = fs.readFileSync(path.join(root, 'package.json'), 'utf8')
  const placeholders = [...packageText.matchAll(/%([^%]+)%/g)].map(match => match[1])
  assert.ok(placeholders.length > 20)
  for (const key of placeholders) {
    for (const bundle of bundles) {
      assert.equal(typeof bundle[key], 'string', key)
      assert.ok(bundle[key].trim().length > 0, key)
    }
  }
})

test('runtime messages cover every key in every locale', () => {
  const keys = Object.keys(MESSAGES.en).sort()
  for (const locale of ['zh', 'ja', 'ko', 'tr']) {
    assert.deepEqual(Object.keys(MESSAGES[locale]).sort(), keys, locale)
    for (const key of keys) {
      assert.equal(typeof MESSAGES[locale][key], 'string', locale + ':' + key)
      assert.ok(MESSAGES[locale][key].trim(), locale + ':' + key)
    }
  }
})

test('extension has no telemetry, shell execution or startup side effects', () => {
  const source = fs.readFileSync(path.join(root, 'extension.js'), 'utf8')
  const api = fs.readFileSync(path.join(root, 'lib', 'api.cjs'), 'utf8')
  assert.doesNotMatch(source, /require\(['"](?:child_process|https|http)['"]\)/)
  assert.doesNotMatch(source + api, /telemetry|sentry|analytics\.track|posthog|mixpanel/i)
  assert.doesNotMatch(source + api, /execSync|spawnSync|execFile|child_process/)
  assert.doesNotMatch(api, /method:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/)
  // No module-level VS Code access or network action.
  const beforeActivate = source.slice(0, source.indexOf('function activate('))
  assert.doesNotMatch(beforeActivate, /require\(['"]vscode['"]\)|\bfetch\s*\(/)
})

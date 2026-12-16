import assert from 'node:assert/strict'
import test from 'node:test'
import { checkPullRequest } from './pull-request.mjs'

const added = filename => ({ filename, status: 'added' })
const modified = filename => ({ filename, status: 'modified' })
const manifest = added('components/switch/component.json')
const source = added('content/sources/hello.json')
const issue = { number: 7, state: 'open', body: '### 组件 slug\r\n\r\nswitch\r\n\r\n### 页面' }

// Exercise the actual API client with in-memory responses only.
async function fixture({ body, files = [manifest], peers = {}, issues = {}, offline = false, number = 20 } = {}) {
  const calls = []
  const repository = 'sample/swan-ui'
  const base = `https://api.github.com/repos/${repository}/`
  const token = 'fixture-value'
  const result = await checkPullRequest({
    repository, token,
    pr: { number, body, user: { login: 'User' }, changed_files: files?.length },
    existing: new Set(['existing']),
    async request(url, options) {
      calls.push({ url, options })
      const path = url.slice(base.length)
      if (offline) throw new Error(token)
      let value
      if (path.startsWith('pulls?')) {
        value = [number, ...Object.keys(peers).map(Number)].map(number => ({ number, state: 'open' }))
      } else if (path.startsWith('issues/')) {
        value = issues[path.slice(7)]
        if (value === null) throw new Error(token)
      } else {
        const [, id, page] = /^pulls\/(\d+)\/files\?per_page=100&page=(\d+)$/.exec(path)
        const all = Number(id) === number ? files : peers[id]
        value = all?.slice((page - 1) * 100, page * 100)
      }
      if (!value) return new Response(token, { status: 404 })
      return Response.json(value)
    },
  })
  assert.ok(calls.length)
  for (const { url, options } of calls) {
    assert.ok(url.startsWith(base))
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer ' + token)
  }
  assert.ok(!JSON.stringify(result).includes(token))
  return { ...result, paths: calls.map(call => call.url.slice(base.length)) }
}

test('only new manifests require an issue from the PR description', async () => {
  for (const body of [null, 'See #7', 'Closes acme/other#7', '<!-- Refs #7 -->', 'Refs #0']) {
    const result = await fixture({ body })
    assert.match(result.errors[0], /Closes/)
    assert.ok(!result.paths.some(path => path.startsWith('issues/')))
  }
  const fix = await fixture({
    files: [modified(manifest.filename), added('components/other/src/index.tsx'), source],
    body: 'Refs #7',
  })
  assert.deepEqual(fix.errors, [])
  assert.ok(!fix.paths.some(path => path.startsWith('issues/')))
})

test('accepts local issue keywords and only warns about another assignee', async () => {
  for (const keyword of ['Refs', 'closes', 'FIXES', 'Resolves:']) {
    const result = await fixture({
      body: `${keyword} #7`,
      issues: { 7: { ...issue, assignees: [{ login: 'Other' }] } },
    })
    assert.deepEqual(result.errors, [])
    assert.match(result.warnings[0], /分配/)
  }
  const unassigned = await fixture({ body: 'Refs #7', issues: { 7: { ...issue, body: null } } })
  assert.deepEqual(unassigned.errors, [])
  assert.deepEqual(unassigned.warnings, [])
})

test('closed, PR, missing, unavailable and mismatched issue references cannot satisfy a new component', async () => {
  for (const invalid of [
    { ...issue, state: 'closed' }, { ...issue, pull_request: {} },
    undefined, null, { ...issue, body: '### Slug\n\nother' },
  ]) {
    const result = await fixture({ body: 'Closes #7', issues: { 7: invalid } })
    assert.match(result.errors[0], /switch/)
    assert.match(result.warnings[0], /#7/)
  }
})

test('matches separate issue forms to components and ignores duplicate references', async () => {
  const files = [manifest, added('components/menu/component.json')]
  const issues = { 7: issue, 8: { number: 8, state: 'open', body: '### slug\n\nmenu' } }
  const partial = await fixture({ files, issues, body: 'Refs #7, Refs #7' })
  assert.match(partial.errors[0], /menu/)
  assert.equal(partial.paths.filter(path => path === 'issues/7').length, 1)
  const complete = await fixture({ files, issues, body: 'Refs #8\nCloses #7' })
  assert.deepEqual(complete.errors, [])
})

test('only newer PR is blocked for a shared new folder or an identical added source', async () => {
  for (const [file, peer] of [
    [added('components/new/README.md'), added('components/new/src/index.tsx')],
    [source, source],
  ]) {
    const result = await fixture({ files: [file], peers: { 12: [peer], 23: [peer] } })
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /PR #12.*github\.com\/sample\/swan-ui\/pull\/12/)
    assert.equal(result.warnings.length, 1)
    assert.match(result.warnings[0], /PR #23/)
  }
})

test('existing component, content, moved and page files only warn', async () => {
  const page = 'liquid-glass/src/routes/{-$locale}/index.tsx'
  const files = [added('components/existing/example.tsx'), source, modified(page)]
  const peer = [files[0], modified(source.filename), { filename: 'new.tsx', previous_filename: page, status: 'renamed' }]
  const result = await fixture({ files, peers: { 1: peer } })
  assert.deepEqual(result.errors, [])
  assert.ok(result.warnings[0].includes(page))
  assert.ok(result.warnings[0].includes(source.filename))
  assert.match(result.warnings[0], /existing/)
})

test('paginates current and peer files and limits comparisons to 12 other PRs', async () => {
  const files = [...Array.from({ length: 100 }, (_, i) => modified(`docs/${i}.md`)), source]
  const peers = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, i === 0 ? files : []]))
  const result = await fixture({ files, peers })
  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0], /hello\.json/)
  assert.ok(result.paths.includes('pulls/20/files?per_page=100&page=2'))
  assert.ok(result.paths.includes('pulls/1/files?per_page=100&page=2'))
  assert.ok(result.warnings.some(message => message.includes('12')))
  assert.ok(!result.paths.some(path => path.startsWith('pulls/13/')))
})

test('other PRs can be unavailable, the current change list must be verifiable', async () => {
  const result = await fixture({ files: [source], peers: { 1: null } })
  assert.equal(result.warnings.length, 1)
  assert.deepEqual(result.errors, [])
  const current = await fixture({offline:true})
  assert.match(current.errors[0],/文件列表/)
})

test('renamed manifests and multi-component PRs cannot skip a proposal', async () => {
  const moved = await fixture({files:[{...manifest,status:'renamed',previous_filename:'components/old/component.json'}]})
  assert.match(moved.errors[0],/Closes/)
  const multi = await fixture({files:[manifest,added('components/next/component.json')],body:'Refs #7',issues:{7:{...issue,body:null}}})
  assert.match(multi.errors[0],/next/)
})

test('keeps partial comparisons and warns at the file limit', async () => {
  const files = [source, ...Array.from({ length: 3000 }, (_, i) => modified(`docs/${i}.md`))]
  const result = await fixture({ files, peers: { 1: [source] } })
  assert.match(result.errors[0], /#20.*不完整/)
  assert.match(result.errors[1], /hello\.json/)
  assert.equal(result.paths.filter(path => path.startsWith('pulls/20/files')).length, 30)
})

test('limits issue lookups even for a long description', async () => {
  const body = Array.from({ length: 50 }, (_, i) => `Refs #${i + 1}`).join('\n')
  const result = await fixture({ body })
  assert.equal(result.paths.filter(path => path.startsWith('issues/')).length, 12)
  assert.match(result.warnings[0], /12/)
  assert.equal(result.errors.length, 1)
})

test('limits output and never echoes raw PR or Issue Markdown, paths or API errors', async () => {
  const raw = '\n::error::[untrusted](https://invalid.example)'
  const files = [manifest, ...Array.from({ length: 50 }, (_, i) => modified(`docs/${i}${raw}`))]
  const { errors, warnings } = await fixture({
    files, body: raw + ' Refs #7', peers: { 1: files },
    issues: { 7: { ...issue, body: '### slug\n' + raw } },
  })
  const messages = [...errors, ...warnings].join('')
  assert.ok(messages.length < 1000)
  assert.doesNotMatch(messages, /untrusted|::error::|\n/)
})

test('rejects invalid repository and PR identifiers before requesting anything', async () => {
  let called = false
  const request = async () => { called = true }
  for (const [repository, number] of [['a/..', 1], ['a/repo/next', 1], ['a/repo', '1/next']]) {
    await assert.rejects(checkPullRequest({ repository, pr: { number }, request }))
  }
  assert.equal(called, false)
})

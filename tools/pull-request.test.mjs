import assert from 'node:assert/strict'
import test from 'node:test'
import { checkPullRequest } from './pull-request.mjs'

const added = filename => ({ filename, status: 'added' })
const modified = filename => ({ filename, status: 'modified' })
const manifest = added('components/switch/component.json')
const source = added('content/sources/hello.json')
const issue = { number: 7, state: 'open', assignees: [{ login: 'Other' }, { login: 'uSeR' }], body: '### 组件 slug\r\n\r\nswitch\r\n\r\n### 页面' }

// Exercise the actual API client with in-memory responses only.
async function fixture({
  body = 'Refs #7', files = [manifest], peers = {}, metadata = {}, issues = { 7: issue },
  offline = false, number = 20, author = 'User', repository = 'sample/swan-ui',
  action, state = 'open', merged = false,
} = {}) {
  const calls = []
  const base = `https://api.github.com/repos/${repository}/`
  const token = 'fixture-value'
  const result = await checkPullRequest({
    repository, token, action,
    pr: { number, body, state, merged, user: { login: author }, head: { sha: 'a'.repeat(40) }, changed_files: files?.length },
    existing: new Set(['existing']),
    async request(url, options) {
      calls.push({ url, options })
      const path = url.slice(base.length)
      if (offline) throw new Error(token)
      let value
      if (path.startsWith('pulls?')) {
        const page = Number(new URL(url).searchParams.get('page'))
        value = [number, ...Object.keys(peers).map(Number)].map(number => ({ number, state: 'open', ...metadata[number] }))
          .slice((page - 1) * 100, page * 100)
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

test('every change requires a task in the description, including documentation and maintainer PRs', async () => {
  for (const files of [[], [manifest], [modified('README.md')], [source], [modified(manifest.filename)]]) {
    const result = await fixture({ files, body: null, repository: 'ithtelab/swan-ui', author: 'ithtelab' })
    assert.match(result.errors[0], /Closes/)
  }
  const fix = await fixture({ files: [modified('README.md')], body: 'Refs #7' })
  assert.deepEqual(fix.errors, [])
  assert.ok(fix.paths.includes('issues/7'))
})

test('ignores bare numbers, external references, template comments, code and quoted examples', async () => {
  for (const body of [
    'See #7', 'Refs #0', 'Refs #07', 'Refs acme/other#7', 'Refs acme/refs#7',
    'Closes https://github.com/acme/other/issues/7', 'Refs\n\n#7',
    '<!-- Closes #7 -->', '<!--\nRefs #7\n-->', '`Refs #7`', '``example `Closes #7` text``',
    '```md\nCloses #7\n```', '  ~~~\nRefs #7\n  ~~~~', '    Closes #7', '\tRefs #7',
    '- ```md\n  Closes #7\n  ```', '1. > Refs #7', '- - > Closes #7',
    '> Closes #7\n> Refs #7', '  >> Refs #7', '<code>Closes #7</code>',
    '<pre><code>Closes #7</code></pre>', '<blockquote>Refs #7</blockquote>',
  ]) {
    const result = await fixture({ body })
    assert.ok(result.errors.length, body)
    assert.ok(!result.paths.some(path => path.startsWith('issues/')), body)
  }
  const real = await fixture({ body: '<!-- Closes #123 -->\n> Closes #8\n```md\nCloses #9\n```\nRefs #7' })
  assert.deepEqual(real.errors, [])
  assert.deepEqual(real.paths.filter(path => path.startsWith('issues/')), ['issues/7'])
})

test('accepts local task keywords, case-insensitive assignment and multiple assignees', async () => {
  for (const body of [
    'Refs #7', 'closes #7', 'FIXES #7', 'Resolves: #7', 'Close #7', 'Fixed #7', 'resolved #7',
    'Closes Sample/Swan-UI#7', 'Refs https://github.com/sample/swan-ui/issues/7',
    '* Refs #7', '1. **Closes #7**', '引用 Refs：#7',
  ]) {
    const result = await fixture({ body })
    assert.deepEqual(result.errors, [], body)
    assert.deepEqual(result.warnings, [], body)
  }
})

test('examples never hide later closing tasks in the surrounding text', async () => {
  for (const example of [
    '```Closes #9```', '````md\n```\nRefs #9\n```\n````',
    '~~~md\nCloses #9\n~~~', '> Closes #9', '<!-- Refs #9 -->',
  ]) {
    const result = await fixture({ body: `Refs #7\n${example}\n\nCloses #8` })
    assert.match(result.errors.join(), /#8/)
    assert.ok(!result.paths.includes('issues/9'))
  }
})

test('requires a real assignment on an open local issue and never treats a label as assignment', async () => {
  for (const invalid of [
    { ...issue, state: 'closed' }, { ...issue, pull_request: {} }, { ...issue, number: 6 },
    { ...issue, repository_url: 'https://api.github.com/repos/other/swan-ui' },
    { ...issue, assignees: [] }, { ...issue, assignees: [{ login: 'Other' }] },
    { ...issue, assignees: undefined, labels: [{ name: 'claimed' }] }, undefined, null,
  ]) {
    for (const body of ['Refs #7', 'Closes #7']) {
      const result = await fixture({ files: [modified('README.md')], body, issues: { 7: invalid } })
      assert.ok(result.errors.length)
      assert.match([...result.errors, ...result.warnings].join(), /#7/)
    }
  }
  const own = await fixture({ author: 'ithtelab', repository: 'ithtelab/swan-ui', files: [source] })
  assert.ok(own.errors.length)
  const anonymous = await fixture({ author: null, files: [source] })
  assert.ok(anonymous.errors.length)
})

test('rejects retrospective assignments, including the old PR and its later task', async () => {
  const repository = 'ithtelab/swan-ui'
  const issues = { 7: issue, 13: { ...issue, number: 13 }, 17: { ...issue, number: 17 } }
  for (const body of ['Refs #17', 'Closes #13', 'Closes #17\nRefs #7']) {
    const late = await fixture({ number: 13, repository, body, issues })
    assert.match(late.errors.join(), /早于/)
  }
  const earlier = await fixture({ number: 13, repository, body: 'Closes #7', issues })
  assert.deepEqual(earlier.errors, [])
})

test('checks every closing task even after a successful match, and upgrades duplicate Refs', async () => {
  const issues = { 7: issue, 8: { ...issue, number: 8, assignees: [] }, 9: { ...issue, number: 9 } }
  for (const body of [
    'Closes #7\nFixes #8', 'Closes #7, #8', 'Resolves #7 and #8', 'Refs #8\nRefs #7\nCloses #8',
    'Closes #8\nRefs #8\nRefs #7', 'Refs #7\nClosed sample/swan-ui#8',
  ]) {
    const result = await fixture({ body, issues })
    assert.match(result.errors.join(), /#8.*指派/)
    assert.equal(result.paths.filter(path => path === 'issues/8').length, 1)
  }
  const both = await fixture({ body: 'Closes #7\nFixes #9', issues })
  assert.deepEqual(both.errors, [])
  assert.ok(both.paths.includes('issues/9'))
  for (const target of ['other/repo#8', '#0', '#007', '#999999999999999999']) {
    const invalid = await fixture({ body: `Refs #7\nCloses ${target}`, issues })
    assert.ok(invalid.errors.length)
    assert.deepEqual(invalid.paths.filter(path => path.startsWith('issues/')), ['issues/7'])
  }
})

test('allows supplementary references but rejects unverifiable closing tasks', async () => {
  for (const extra of [
    { ...issue, number: 8, state: 'closed' }, { ...issue, number: 8, pull_request: {} },
    { ...issue, number: 8, assignees: [{ login: 'Other' }] }, undefined, null,
  ]) {
    const issues = { 7: issue, 8: extra }
    const context = await fixture({ body: 'Refs #8\nCloses #7', issues })
    assert.deepEqual(context.errors, [])
    assert.match(context.warnings.join(), /#8/)
    const close = await fixture({ body: 'Refs #7\nCloses #8', issues })
    assert.match(close.errors.join(), /#8/)
  }
})

test('summary links only verified issues and covers both sides of a rename, once per module', async () => {
  const issues = { 7: issue, 8: { ...issue, number: 8, assignees: [] }, 9: { ...issue, number: 9 } }
  const { summary, errors } = await fixture({
    body: 'Refs #8\nCloses #7\nRefs #9\nRefs #7', issues,
    files: [manifest, modified('components/switch/README.md'), {
      filename: 'liquid-glass/src/site/copy.ts', previous_filename: 'prototype/src/copy.mjs', status: 'renamed',
    }],
    peers: { 1: [source] },
  })
  assert.deepEqual(errors, [])
  assert.match(summary, /协作检查通过/)
  assert.match(summary, /已核验 Issue.*\[#7\]\(https:\/\/github\.com\/sample\/swan-ui\/issues\/7\).*\[#9\]/)
  assert.equal(summary.match(/\/issues\/7\)/g).length, 1)
  assert.doesNotMatch(summary, /\/issues\/8|内容来源/)
  assert.equal(summary.match(/社区组件/g).length, 1)
  assert.match(summary, /社区组件.*slug.*node tools\/community\.mjs compile/)
  assert.match(summary, /站点前端.*窄屏.*pnpm --dir liquid-glass build/)
  assert.match(summary, /后端与 API.*权限.*npm --prefix prototype test/)
})

test('summary suggests repository commands for the affected areas only', async () => {
  const files = [
    source, ...[
      'integrations/swan-ai-cli/package.json', 'integrations/swan-ai-vscode/package.json', '.dockerignore',
      'docs/content.md', '.github/workflows/contributions.yml', 'tools/pull-request.mjs',
      'tools/pilot/roadmap/routes.mjs', '.gitignore',
    ].map(modified),
  ]
  const { summary } = await fixture({ files })
  assert.match(summary, /内容来源.*署名.*node tools\/community\.mjs check/)
  assert.match(summary, /命令行工具.*npm --prefix integrations\/swan-ai-cli test/)
  assert.match(summary, /VS Code 扩展.*npm --prefix integrations\/swan-ai-vscode test/)
  assert.match(summary, /部署与打包.*deploy\/pack\.py/)
  assert.match(summary, /文档与许可.*node tools\/repo-check\.mjs/)
  assert.match(summary, /GitHub Actions.*actionlint/)
  assert.match(summary, /协作与工具.*node --test tools\/\*\.test\.mjs/)
  assert.match(summary, /试点工具.*node --test tools\/pilot\//)
  assert.match(summary, /其他文件.*node tools\/repo-check\.mjs/)
  assert.doesNotMatch(summary, /站点前端|后端与 API|社区组件/)
})

test('summary explains the automatic claim on missing, late or unassigned tasks', async () => {
  for (const body of [null, 'Closes #21', 'Refs #7', 'Closes #7']) {
    const { summary, errors } = await fixture({ body, issues: { 7: { ...issue, assignees: [] } } })
    assert.ok(errors.length)
    assert.match(summary, /协作检查未通过/)
    assert.match(summary, /已核验 Issue.*无/)
    assert.match(summary, /整条.*`\/claim` 或 `认领`.*自动指派.*Assignees/)
    assert.doesNotMatch(summary, /等待维护者|\/issues\//)
    assert.match(summary, /node tools\/community\.mjs compile/)
  }
  const { summary } = await fixture({ offline: true })
  assert.match(summary, /文件列表获取失败/)
  assert.match(summary, /Files changed.*git diff --name-status/)
  assert.doesNotMatch(summary, /涉及模块|协作检查通过/)
})

test('unrelated or unassigned proposals cannot cover a new component', async () => {
  for (const extra of [
    { ...issue, number: 8, body: '### Slug\n\nother' }, { ...issue, number: 8, body: null },
    { ...issue, number: 8, assignees: [] },
  ]) {
    const result = await fixture({
      body: 'Refs #7\nRefs #8', issues: { 7: { ...issue, body: null }, 8: extra },
    })
    assert.match(result.errors.join(), /switch.*slug/)
  }
})

test('matches separate issue forms to components and ignores duplicate references', async () => {
  const files = [manifest, added('components/menu/component.json')]
  const issues = { 7: issue, 8: { ...issue, number: 8, body: '### slug\n\nmenu' } }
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

test('paginates current and peer files and also finds duplicates beyond the first 100 PRs', async () => {
  const files = [...Array.from({ length: 100 }, (_, i) => modified(`docs/${i}.md`)), source]
  const peers = Object.fromEntries(Array.from({ length: 105 }, (_, i) => [i + 1, i === 0 || i === 104 ? files : []]))
  const result = await fixture({ files, peers })
  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0], /hello\.json/)
  assert.ok(result.paths.includes('pulls/20/files?per_page=100&page=2'))
  assert.ok(result.paths.includes('pulls/1/files?per_page=100&page=2'))
  assert.ok(result.warnings.some(message => message.includes('#105') && message.includes('hello.json')))
  assert.ok(result.paths.includes('pulls/105/files?per_page=100&page=2'))
  assert.ok(result.paths.includes('pulls/13/files?per_page=100&page=1'))
})

test('other PRs can be unavailable, the current change list must be verifiable', async () => {
  const result = await fixture({ files: [source], peers: { 1: null } })
  assert.equal(result.warnings.length, 1)
  assert.deepEqual(result.errors, [])
  const current = await fixture({offline:true})
  assert.match(current.errors[0],/文件列表/)
})

test('renamed manifests and multi-component PRs cannot skip a proposal', async () => {
  const moved = await fixture({body:null,files:[{...manifest,status:'renamed',previous_filename:'components/old/component.json'}]})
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

test('warns about shared tasks with a comparison link even when paths differ', async () => {
  const peers = { 12: [modified('translation.md')], 13: [source], 14: [] }
  const metadata = {
    12: { body: 'Refs #7', head: { sha: 'b'.repeat(40) } },
    13: { body: '> Closes #7' }, 14: { body: '`Refs #7`' },
  }
  const result = await fixture({ peers, metadata, files: [modified('README.md')] })
  assert.deepEqual(result.errors, [])
  assert.equal(result.warnings.length, 1)
  assert.match(result.warnings[0], /PR #12.*#7.*\/compare\/b{40}\.\.\.a{40}.*协调/)
  const fallback = await fixture({ files: [], peers: { 12: [] }, metadata: { 12: { body: 'Closes #7' } } })
  assert.match(fallback.warnings.join(), /#7.*\/pull\/12\/files/)
})

test('limits distinct issue reads, allowing excess context but never unchecked closing tasks', async () => {
  const issues = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, { ...issue, number: i + 1 }]))
  const prefix = Array.from({ length: 12 }, (_, i) => `Refs #${i + 1}`).join('\n')
  for (const [tail, shouldFail] of [
    ['Refs #13', false], ['Closes #13', true], ['Refs #13\nFixes #13', true],
    ['Refs #13\nCloses #1', false],
  ]) {
    const result = await fixture({ issues, body: prefix + '\n' + tail })
    assert.equal(result.paths.filter(path => path.startsWith('issues/')).length, 12)
    assert.match(result.warnings[0], /12/)
    assert.equal(Boolean(result.errors.length), shouldFail)
    if (shouldFail) assert.match(result.errors.join(), /超出/)
  }
  const missing = await fixture({ body: prefix + '\nRefs #13', issues: { 13: issues[13] } })
  assert.ok(missing.errors.length)
  assert.ok(!missing.paths.includes('issues/13'))
})

test('limits output and never echoes raw PR or Issue Markdown, paths or API errors', async () => {
  const raw = '\n::error::[untrusted](https://invalid.example) | <b>injected</b> `spoof`\r\n'
  const files = [manifest, source, added(`components/${raw}/component.json`),
    ...Array.from({ length: 50 }, (_, i) => modified(`docs/${i}${raw}`))]
  const { errors, warnings, summary } = await fixture({
    files, body: raw + 'Refs #7', peers: { 1: files },
    metadata: { 1: { body: 'Refs #7' + raw, head: { sha: raw } } },
    issues: { 7: { ...issue, body: '### slug\n' + raw } },
  })
  const messages = [...errors, ...warnings].join('')
  assert.ok(messages.length < 1000)
  assert.doesNotMatch(messages, /untrusted|::error::|\n/)
  assert.doesNotMatch(summary, /untrusted|::error::|injected|spoof|switch|hello\.json|路径已省略/)
  assert.match(summary, /重复新增.*\/pull\/1\/files/)
  assert.match(summary, /同时修改.*核对是否冲突/)
  assert.match(summary, /同时关联任务 #7/)
})

test('summary limits conflict details without losing diagnostics or comparison links', async () => {
  const files = [source, modified('README.md')]
  const peers = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, files]))
  const { summary, errors, warnings } = await fixture({
    files, number: 60, peers, metadata: { 1: { head: { sha: 'b'.repeat(40) } } },
  })
  assert.equal(errors.length, 50)
  assert.equal(warnings.length, 50)
  assert.equal(summary.match(/重复新增/g).length, 4)
  assert.equal(summary.match(/同时修改/g).length, 4)
  assert.match(summary, /PR #1\].*重复新增.*\/compare\/b{40}\.\.\.a{40}/)
  assert.match(summary, /另有 46 项需处理/)
  assert.match(summary, /另有 46 项提醒/)
  assert.doesNotMatch(summary, /README|hello\.json|PR #50/)
  assert.ok(summary.length < 2500)
})

test('editing notes after merge preserves the original decision without reading auto-closed issues', async () => {
  const result = await checkPullRequest({
    repository: 'sample/swan-ui', action: 'edited',
    pr: { number: 96, state: 'closed', merged: true, body: 'Closes #85' },
    request() { assert.fail('post-merge metadata edits must not revalidate issue assignments') },
  })
  assert.match(result.skipped, /已合并/)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.warnings, [])
})

test('open edits, unmerged closures and ambiguous events still require an assigned open issue', async () => {
  for (const [action, state, merged] of [
    ['edited', 'open', false], ['edited', 'open', true], ['edited', 'closed', false],
    ['edited', 'closed', 'true'], ['synchronize', 'closed', true], ['opened', 'open', false],
    ['reopened', 'open', false], [undefined, 'closed', true],
  ]) {
    const r = await fixture({ action, state, merged, body: 'Closes #7', issues: { 7: { ...issue, state: 'closed' } } })
    assert.ok(r.paths.includes('issues/7'))
    assert.ok(r.errors.some(message => message.includes('开放的 Issue')))
  }
})

test('rejects invalid repository and PR identifiers before requesting anything', async () => {
  let called = false
  const request = async () => { called = true }
  for (const [repository, number] of [['a/..', 1], ['a/repo/next', 1], ['a/repo', '1/next']]) {
    await assert.rejects(checkPullRequest({ repository, pr: { number }, request }))
  }
  assert.equal(called, false)
})

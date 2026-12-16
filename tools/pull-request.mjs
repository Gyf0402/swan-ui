import { appendFile, readFile, readdir } from 'node:fs/promises'

const maxPeers = 12
const maxIssues = 12
const validNumber = n => Number.isSafeInteger(n) && n > 0

// Only render a small set of path characters in Actions logs and Markdown.
function sample(paths) {
  const names = [...paths].slice(0, 4).map(path =>
    /^[\p{L}\p{N}._/{}$-]{1,150}$/u.test(path) ? `\`${path}\`` : '（路径已省略）')
  return names.join('、') + (paths.size > names.length ? ` 等 ${paths.size} 项` : '')
}

function issueReferences(body) {
  const text = (body ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
  return [...new Set(Array.from(
    text.matchAll(/\b(?:closes|refs|fixes|resolves)\s*(?::\s*)?#([1-9]\d*)\b/gi),
    match => Number(match[1])
  ).filter(validNumber))]
}

function formSlug(body) {
  const lines = (body ?? '').split(/\r?\n/).map(line => line.trim())
  const heading = lines.findIndex(line => /^###\s.*slug/i.test(line))
  if (heading < 0) return
  const answer = lines.slice(heading + 1).find(Boolean)
  if (!answer || answer.startsWith('#') || answer === '_No response_') return
  return answer.replace(/^`|`$/g, '')
}

async function validateIssues(pr, manifests, get, warn, fail) {
  if (!manifests.size) return
  const numbers = issueReferences(pr.body)
  if (!numbers.length) {
    fail('新增组件请在 PR 描述中用 Closes #编号、Refs #编号、Fixes #编号 或 Resolves #编号 关联本仓库开放的 Issue。')
    return
  }
  if (numbers.length > maxIssues) warn(`只核对前 ${maxIssues} 个关联 Issue。`)
  const pending = new Set(manifests)
  for (const number of numbers.slice(0, maxIssues)) {
    let issue
    try {
      issue = await get(`issues/${number}`)
    } catch {
      warn(`无法读取 Issue #${number}，请检查编号或重试。`)
      continue
    }
    if (issue?.number !== number || issue.pull_request || issue.state !== 'open') {
      warn(`#${number} 不是开放的 Issue。`)
      continue
    }
    const slug = formSlug(issue.body)
    if (slug && !pending.has(slug)) {
      warn(`Issue #${number} 中的 slug 与待核对的组件目录不符。`)
      continue
    }
    if (issue.assignees?.length && !issue.assignees.some(a =>
      a.login.toLowerCase() === pr.user?.login?.toLowerCase())) {
      warn(`Issue #${number} 已分配给其他贡献者，请先协调分工。`)
    }
    if (slug) pending.delete(slug)
    else if (pending.size === 1) pending.clear()
    else warn(`Issue #${number} 缺少 slug。多组件请分开提 PR，或为每个组件关联带有 slug 的提案。`)
    if (!pending.size) return
  }
  fail(`请为 ${sample(pending)} 关联可核实的开放 Issue，若表单填写了 slug，请与组件目录名保持一致。`)
}

async function changes(number, get, existing, warn, expected) {
  const paths = new Set()
  const additions = new Set()
  const manifests = new Set()
  // GitHub exposes at most 3,000 files per PR. Retain partial results on failure.
  for (let page = 1; page <= 30; page++) {
    let files
    try {
      files = await get(`pulls/${number}/files?per_page=100&page=${page}`)
      if (!Array.isArray(files)) throw new Error()
    } catch {
      warn(`PR #${number} 的文件列表获取失败，部分变更未检查，请手动核对。`)
      break
    }
    for (const { filename, status, previous_filename } of files) {
      paths.add(filename)
      if (previous_filename) paths.add(previous_filename)
      if (!['added', 'renamed', 'copied'].includes(status)) continue
      const slug = /^components\/([^/]+)\//.exec(filename)?.[1]
      if (slug && !existing.has(slug)) additions.add(`components/${slug}/`)
      if (slug && !existing.has(slug) && filename === `components/${slug}/component.json`) manifests.add(slug)
      if (/^content\/sources\/[^/]+\.json$/.test(filename)) additions.add(filename)
    }
    const count = (page - 1) * 100 + files.length
    if (files.length < 100 || page === 30) {
      if (expected != null ? count !== expected : count === 3000) {
        warn(`PR #${number} 的文件列表可能不完整，请手动核对。`)
      }
      break
    }
  }
  return { paths, additions, manifests }
}

export async function checkPullRequest({ repository, token, pr, existing, request = fetch }) {
  if (!/^[a-z\d_-]+\/[a-z\d_.-]+$/i.test(repository) || /\/\.{1,2}$/.test(repository) ||
      !validNumber(pr?.number)) throw new Error('Invalid repository or PR number')

  const warnings = []
  const errors = []
  const warn = message => warnings.push(message)
  const fail = message => errors.push(message)
  const deadline = AbortSignal.timeout(90_000)
  async function get(path) {
    deadline.throwIfAborted()
    const response = await request(`https://api.github.com/repos/${repository}/${path}`, {
      method: 'GET',
      redirect: 'error',
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
    })
    if (!response.ok) throw new Error('GitHub request failed')
    return response.json()
  }

  const current = await changes(pr.number, get, existing, fail, pr.changed_files)
  await validateIssues(pr, current.manifests, get, warn, fail)
  if (current.paths.size) {
    let peers = []
    try {
      // Fetch one extra row for the current PR and one to detect truncation.
      const pulls = await get(`pulls?state=open&sort=created&direction=asc&per_page=${maxPeers + 2}`)
      peers = pulls.filter(p => validNumber(p.number) && p.number !== pr.number && p.state === 'open')
      if (peers.length > maxPeers) warn(`只比对最早创建的 ${maxPeers} 个其他开放 PR。`)
    } catch {
      warn('未能读取开放 PR 列表，请手动核对是否有重复工作。')
    }
    for (const peer of peers.slice(0, maxPeers)) {
      const other = await changes(peer.number, get, existing, warn, peer.changed_files)
      const link = `[PR #${peer.number}](https://github.com/${repository}/pull/${peer.number})`
      const duplicate = current.additions.intersection(other.additions)
      if (duplicate.size) {
        // Repository-local numbers are assigned in creation order, including drafts.
        const report = peer.number < pr.number ? fail : warn
        report(`与 ${link} 重复新增 ${sample(duplicate)}，请协调后保留一份提交。`)
      }
      const shared = current.paths.intersection(other.paths)
      for (const path of shared) {
        const dir = /^components\/[^/]+\//.exec(path)?.[0]
        if (duplicate.has(path) || duplicate.has(dir)) shared.delete(path)
      }
      if (shared.size) warn(`与 ${link} 同时修改 ${sample(shared)}，请核对是否冲突。`)
    }
  }
  return { warnings, errors }
}

async function main() {
  const { GITHUB_EVENT_PATH, GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_STEP_SUMMARY } = process.env
  const { pull_request: pr } = JSON.parse(await readFile(GITHUB_EVENT_PATH, 'utf8'))
  const existing = new Set(await readdir(new URL('../components/', import.meta.url)))
  const { warnings, errors } = await checkPullRequest({
    repository: GITHUB_REPOSITORY, token: GITHUB_TOKEN, pr, existing,
  })
  const lines = ['## 贡献协作检查', '']
  for (const message of errors) {
    console.log(`::error::${message}`)
    lines.push(`- **需处理** ${message}`)
  }
  for (const message of warnings) {
    console.log(`::warning::${message}`)
    lines.push(`- **提醒** ${message}`)
  }
  if (!errors.length && !warnings.length) lines.push('协作检查通过。')
  if (errors.length) process.exitCode = 1
  if (GITHUB_STEP_SUMMARY) await appendFile(GITHUB_STEP_SUMMARY, lines.join('\n') + '\n')
}

if (import.meta.main) {
  main().catch(() => {
    console.error('::error::无法完成协作检查，请核对 GitHub 事件、基础分支和工作流配置。')
    process.exitCode = 1
  })
}

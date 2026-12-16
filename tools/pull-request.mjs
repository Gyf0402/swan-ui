import { appendFile, readFile, readdir } from 'node:fs/promises'

const maxIssues = 12
const validNumber = n => Number.isSafeInteger(n) && n > 0
const claimHint = '请在开放的 Issue 下认领，整条评论只写 `/claim` 或 `认领`。自动指派后，在 Assignees 中看到自己即可动工。'

// Only render a small set of path characters in Actions annotations.
function sample(paths) {
  const names = [...paths].slice(0, 4).map(path =>
    /^[\p{L}\p{N}._/{}$-]{1,150}$/u.test(path) ? `\`${path}\`` : '（路径已省略）')
  return names.join('、') + (paths.size > names.length ? ` 等 ${paths.size} 项` : '')
}

// Keep existing, allowlisted path samples in annotations only. The job summary
// uses counts and fixed review advice, even for ordinary-looking filenames.
function reporter(messages) {
  return (message, paths) => messages.push({
    message, annotation: paths ? `${sample(paths)} · ${message}` : message,
  })
}

const reviewGuide = [
  [/^components\//, '社区组件', '核对提案 slug、键盘操作和窄屏预览', 'node tools/community.mjs compile'],
  [/^content\//, '内容来源', '核对公开原址、署名和重复记录', 'node tools/community.mjs check'],
  [/^liquid-glass\//, '站点前端', '复查五语文案、窄屏、暗色和键盘操作', 'pnpm --dir liquid-glass build'],
  [/^prototype\//, '后端与 API', '检查权限边界、接口兼容和失败响应', 'npm --prefix prototype test'],
  [/^integrations\/swan-ai-cli\//, '命令行工具', '复查参数和文件写入范围', 'npm --prefix integrations/swan-ai-cli test'],
  [/^integrations\/swan-ai-vscode\//, 'VS Code 扩展', '检查工作区和命令行为', 'npm --prefix integrations/swan-ai-vscode test'],
  [/^(?:deploy\/|Dockerfile$|compose\.yaml$|\.dockerignore$)/, '部署与打包', '核对发布清单，排除私有配置和数据', 'python3 -B -X utf8 deploy/pack.py'],
  [/^\.github\/workflows\//, 'GitHub Actions', '检查触发条件、令牌权限和失败提示', 'actionlint .github/workflows/*.yml'],
  [/^tools\/pilot\/(?:gallery|roadmap)\//, '试点工具', '复查案例和路线图数据', 'node --test tools/pilot/gallery/*.test.mjs tools/pilot/roadmap/*.test.mjs'],
  [/^(?:tools\/|\.github\/)/, '协作与工具', '复查输入校验、查重和异常处理', 'node --test tools/*.test.mjs'],
  [/^(?:docs\/|(?:integrations\/)?[^/]+\.md$|LICENSE$)/, '文档与许可', '核对相对链接和双语说明', 'node tools/repo-check.mjs'],
  [/.*/, '其他文件', '复查暂存内容和文件范围', 'node tools/repo-check.mjs'],
]

function reviewSummary(repository, paths, tasks, errors, warnings) {
  const links = [...tasks].map(n => `[#${n}](https://github.com/${repository}/issues/${n})`)
  const status = errors.length ? `协作检查未通过，需处理 ${errors.length} 项。` : '协作检查通过。'
  const lines = [
    status + (warnings.length ? `另有 ${warnings.length} 条提醒。` : ''),
    '', `**已核验 Issue**　${links.join('、') || '无'}`,
  ]
  for (const [label, messages] of [['需处理', errors], ['提醒', warnings]]) {
    if (!messages.length) continue
    lines.push('')
    const shown = messages.slice(0, 4)
    for (const { message } of shown) lines.push(`- **${label}** ${message}`)
    if (messages.length > shown.length) lines.push(`- 另有 ${messages.length - shown.length} 项${label}，详见步骤日志。`)
  }
  const areas = new Set()
  for (const path of paths) areas.add(reviewGuide.find(([pattern]) => pattern.test(path)))
  if (areas.size) {
    lines.push('', '| 涉及模块 | 复查重点 | 建议本地命令（仓库根目录） |', '| --- | --- | --- |')
    for (const [, name, focus, command] of areas) lines.push(`| ${name} | ${focus} | \`${command}\` |`)
  } else {
    lines.push('', '未获取到变更路径，请在 PR 的 Files changed 中核对范围，或更新本地 main 后运行 `git diff --name-status main...HEAD`。')
  }
  return lines.join('\n')
}

// Keep examples in the PR template, quotations and code out of the task list.
// This check runs on the reviewed base before dependencies are installed.
function description(body) {
  if (typeof body !== 'string') return ''
  const lines = body
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<(pre|code|blockquote)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .split(/\r?\n/)
  let fence
  const visible = []
  for (const raw of lines) {
    const line = raw.replace(/^ {0,3}(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)+/, '')
    if (fence) {
      if (fence.test(line)) fence = null
      continue
    }
    if (/^(?: {4}| {0,3}[\t>])/.test(line)) continue
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    // A backtick in the info string makes this an inline span, not a fence.
    if (marker && (marker[0] === '~' || !line.trimStart().slice(marker.length).includes('`'))) {
      fence = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`)
      continue
    }
    visible.push(line)
  }
  return visible.join('\n').replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, ' ')
}

function issueReferences(body, repository) {
  const text = description(body)
  const numbers = new Map()
  let invalidClose = false
  const keyword = /(?<![\w./-])(refs|close[sd]?|fix(?:es|ed)?|resolve[sd]?)[ \t]*[:：]?[ \t]*/gi
  const target = /(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/iy
  const separator = /[ \t]*(?:[,，、]|\band\b|和|及)[ \t]*/iy
  for (const match of text.matchAll(keyword)) {
    const closes = match[1].toLowerCase() !== 'refs'
    target.lastIndex = match.index + match[0].length
    let ref
    while ((ref = target.exec(text))) {
      const repo = ref[1] ?? ref[2] ?? repository
      const number = Number(ref[3])
      if (repo.toLowerCase() === repository.toLowerCase() && validNumber(number) && ref[3][0] !== '0') {
        // A later Closes must still be enforced after an earlier Refs.
        numbers.set(number, closes || numbers.get(number) === true)
      } else if (closes) {
        invalidClose = true
      }
      separator.lastIndex = target.lastIndex
      if (!separator.test(text)) break
      target.lastIndex = separator.lastIndex
    }
  }
  return { numbers, invalidClose }
}

function formSlug(body) {
  const lines = (body ?? '').split(/\r?\n/).map(line => line.trim())
  const heading = lines.findIndex(line => /^###\s.*slug/i.test(line))
  if (heading < 0) return
  const answer = lines.slice(heading + 1).find(Boolean)
  if (!answer || answer.startsWith('#') || answer === '_No response_') return
  return answer.replace(/^`|`$/g, '')
}

async function validateIssues(pr, repository, manifests, get, warn, fail) {
  const { numbers, invalidClose } = issueReferences(pr.body, repository)
  const verified = new Set()
  const pending = new Set(manifests)
  const author = pr.user?.login?.toLowerCase()
  if (invalidClose) fail('要关闭的任务必须是本仓库的有效 Issue，请核对仓库和编号。')
  if (!numbers.size) {
    fail(`请在 PR 描述中用 Closes #编号 或 Refs #编号 关联本仓库已指派给你的开放 Issue。${claimHint}`)
    return verified
  }
  const entries = [...numbers]
  if (entries.length > maxIssues) {
    warn(`只核对前 ${maxIssues} 个不同的关联 Issue。`)
    if (entries.slice(maxIssues).some(([, closes]) => closes)) {
      fail('要关闭的 Issue 超出了核对范围，请减少引用或拆分 PR。')
    }
  }

  for (const [number, closes] of entries.slice(0, maxIssues)) {
    // Supplementary references may be context. Every closing task must qualify.
    const report = closes ? fail : warn
    // Issues and PRs share a monotonically increasing number in one repository.
    if (number >= pr.number) {
      report(`Issue #${number} 必须早于 PR #${pr.number} 创建。请改用符合条件的 Issue，或在认领后另开 PR。${claimHint}`)
      continue
    }
    let issue
    try {
      issue = await get(`issues/${number}`)
    } catch {
      report(`无法读取 Issue #${number}，请检查编号或重试。`)
      continue
    }
    if (issue?.number !== number || issue.pull_request || issue.state !== 'open' ||
        (issue.repository_url && issue.repository_url.toLowerCase() !== `https://api.github.com/repos/${repository.toLowerCase()}`)) {
      report(`#${number} 不是本仓库开放的 Issue。`)
      continue
    }
    if (!author || !Array.isArray(issue.assignees) ||
        !issue.assignees.some(user => user?.login?.toLowerCase() === author)) {
      report(`Issue #${number} 未指派给 PR 作者。${claimHint}`)
      continue
    }
    verified.add(number)
    if (pending.size) pending.delete(formSlug(issue.body))
  }

  if (!verified.size) fail('请关联至少一个早于此 PR 创建、仍开放且已指派给 PR 作者的本仓库 Issue。')
  if (pending.size) {
    fail(`${pending.size} 个新组件缺少已指派给你的开放组件提案，提案中的 slug 须与组件目录名一致。`, pending)
  }
  return verified
}

function comparison(repository, pr, peer) {
  const sha = /^[a-f\d]{40}$/i
  if (sha.test(pr.head?.sha) && sha.test(peer.head?.sha)) {
    return `[对比改动](https://github.com/${repository}/compare/${peer.head.sha}...${pr.head.sha})`
  }
  return `[查看改动](https://github.com/${repository}/pull/${peer.number}/files)`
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

export async function checkPullRequest({ repository, token, pr, action, existing, request = fetch }) {
  if (!/^[a-z\d_-]+\/[a-z\d_.-]+$/i.test(repository) || /\/\.{1,2}$/.test(repository) ||
      !validNumber(pr?.number)) throw new Error('Invalid repository or PR number')

  // Editing release notes after a merge can fire another pull_request event.
  // GitHub has already closed linked issues. Only trust the event metadata.
  if (action === 'edited' && pr.state === 'closed' && pr.merged === true) {
    return { warnings: [], errors: [], skipped: 'PR 已合并，本次仅更新说明，保留合并前的认领检查结果。' }
  }

  const warnings = []
  const errors = []
  const warn = reporter(warnings)
  const fail = reporter(errors)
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
  const tasks = await validateIssues(pr, repository, current.manifests, get, warn, fail)
  if (current.paths.size || tasks.size) {
    const peers = new Map()
    try {
      for (let page = 1; ; page++) {
        const pulls = await get(`pulls?state=open&sort=created&direction=asc&per_page=100&page=${page}`)
        const before = peers.size
        for (const peer of pulls) {
          if (validNumber(peer.number) && peer.number !== pr.number && peer.state === 'open')
            peers.set(peer.number, peer)
        }
        if (pulls.length < 100) break
        if (peers.size === before) throw new Error('Repeated page')
      }
    } catch {
      warn('未能读取完整的开放 PR 列表，请手动核对是否有重复工作。')
    }
    for (const peer of peers.values()) {
      if (deadline.aborted) {
        warn('比对超时，请手动核对尚未比对的开放 PR。')
        break
      }
      const other = await changes(peer.number, get, existing, warn, peer.changed_files)
      const link = `[PR #${peer.number}](https://github.com/${repository}/pull/${peer.number})`
      const compare = comparison(repository, pr, peer)
      const { numbers } = issueReferences(peer.body, repository)
      const common = tasks.intersection(numbers)
      if (common.size) {
        const refs = [...common].map(number => `#${number}`).join('、')
        warn(`与 ${link} 同时关联任务 ${refs}，请${compare}并在原 Issue 下协调分工。`)
      }
      const duplicate = current.additions.intersection(other.additions)
      if (duplicate.size) {
        // Repository-local numbers are assigned in creation order, including drafts.
        const report = peer.number < pr.number ? fail : warn
        report(`与 ${link} 重复新增 ${duplicate.size} 项，请${compare}并协调保留一份提交。`, duplicate)
      }
      const shared = current.paths.intersection(other.paths)
      for (const path of shared) {
        const dir = /^components\/[^/]+\//.exec(path)?.[0]
        if (duplicate.has(path) || duplicate.has(dir)) shared.delete(path)
      }
      if (shared.size) warn(`与 ${link} 同时修改 ${shared.size} 个路径，请${compare}并核对是否冲突。`, shared)
    }
  }
  return {
    warnings: warnings.map(item => item.annotation),
    errors: errors.map(item => item.annotation),
    summary: reviewSummary(repository, current.paths, tasks, errors, warnings),
  }
}

async function main() {
  const { GITHUB_EVENT_PATH, GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_STEP_SUMMARY } = process.env
  const { action, pull_request: pr } = JSON.parse(await readFile(GITHUB_EVENT_PATH, 'utf8'))
  const existing = new Set(await readdir(new URL('../components/', import.meta.url)))
  const { warnings, errors, skipped, summary } = await checkPullRequest({
    repository: GITHUB_REPOSITORY, token: GITHUB_TOKEN, pr, action, existing,
  })
  for (const message of errors) console.log(`::error::${message}`)
  for (const message of warnings) console.log(`::warning::${message}`)
  if (skipped) console.log(skipped)
  if (errors.length) process.exitCode = 1
  if (GITHUB_STEP_SUMMARY) await appendFile(GITHUB_STEP_SUMMARY, `## 贡献协作检查\n\n${skipped ?? summary}\n`)
}

if (import.meta.main) {
  main().catch(() => {
    console.error('::error::无法完成协作检查，请核对 GitHub 事件、基础分支和工作流配置。')
    process.exitCode = 1
  })
}

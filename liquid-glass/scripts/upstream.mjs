// Only the original component sources are vendored. The site, translations,
// examples and installation metadata belong to Swan UI and stay under review.
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const base = resolve(import.meta.dirname, '..')
const manifest = 'upstream.json'
const repository = 'https://github.com/bilalgursen/liquid-glass'
const api = 'https://api.github.com/repos/bilalgursen/liquid-glass'
const sources = 'src/components/liquid-glass/'
// Local, independently authored counter. Keep its Git blob separate from
// the source manifest. A future upstream change needs a manual source review.
const publicCounter = {
  path:'glass-counter.tsx',
  upstream:'7c9d140e84b6d802d6784425e5b0268748efc027',
  local:'335605ab072f0ebd11ff56d0a25b3e5e98fda663',
}
const reviewPaths = ['LICENSE', 'package.json', 'pnpm-lock.yaml', 'src/docs/content.ts', 'src/docs/demos', 'src/site/doc-page.tsx']
const hash = /^[a-f0-9]{40}$/

function requireValid(condition, message) {
  if (!condition) throw new Error(message)
}

export function blob(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
}

function validate(data) {
  requireValid(data.repository === repository && hash.test(data.revision), '组件来源或版本无效')
  const paths = Object.keys(data.files)
  requireValid(paths.length > 0 && paths.length <= 500, '组件文件数量异常，请人工检查')
  const normalized = new Set()
  for (const path of paths) {
    const validName = /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.tsx?$/i.test(path)
    requireValid(validName && !normalized.has(path.toLowerCase()) && hash.test(data.files[path]),
      '发现未知文件或大小写冲突，请人工检查 ' + path)
    normalized.add(path.toLowerCase())
  }
  for (const path of reviewPaths) requireValid(hash.test(data.review[path]), '上游文件缺失 ' + path)
  return data
}

export function snapshot(revision, response) {
  requireValid(!response.truncated && Array.isArray(response.tree), '未能取得完整上游目录')
  const files = {}, review = {}
  for (const item of response.tree) {
    if (reviewPaths.includes(item.path)) review[item.path] = item.sha
    if (!item.path.startsWith(sources) || item.type === 'tree') continue
    requireValid(item.type === 'blob' && item.mode === '100644' && item.size < 2_000_000, '需人工核对上游文件 ' + item.path)
    files[item.path.slice(sources.length)] = item.sha
  }
  return validate({ repository, revision, files, review })
}

async function remote(url, raw=false) {
  const res = await fetch(url, { signal:AbortSignal.timeout(30000), redirect:'error' })
  requireValid(res.ok, '无法读取上游公开文件，HTTP ' + res.status)
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json()
}

// Check the whole chain to avoid following a redirected destination. Only the
// names listed by the two validated manifests are considered for replacement.
function local(root, name) {
  let dir = root
  for (const segment of (sources + name).split('/')) {
    dir = join(dir, segment)
    const info = lstatSync(dir, { throwIfNoEntry:false })
    if (!info) return null
    requireValid(!info.isSymbolicLink(), '跳过链接路径 ' + dir)
  }
  return readFileSync(dir)
}

function matches(bytes, expected) {
  if (!expected) return bytes === null
  if (!bytes) return false
  return blob(bytes) === expected || blob(Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n'))) === expected
}

export function inspect(root, previous, target) {
  validate(previous)
  validate(target)
  const changes = [], conflicts = []
  const manual = reviewPaths.filter(path => previous.review[path] !== target.review[path])
  const paths = new Set([...Object.keys(previous.files), ...Object.keys(target.files)])
  requireValid(new Set([...paths].map(x=>x.toLowerCase())).size === paths.size, '需人工处理文件名大小写变化')
  for (const path of paths) {
    const old = previous.files[path], next = target.files[path]
    if (path === publicCounter.path) {
      if (old !== publicCounter.upstream || !matches(local(root,path),publicCounter.local)) conflicts.push(path)
      if (old !== next) manual.push(sources+path)
      continue
    }
    if (!matches(local(root, path), old)) conflicts.push(path)
    if (old !== next) changes.push({ path, kind:!old ? '新增' : !next ? '移除' : '更新' })
  }
  return { changes, conflicts, manual }
}

export async function stage(root, previous, target, getFile) {
  const report = inspect(root, previous, target)
  requireValid(!report.conflicts.length, '本地文件与基线不符，未修改任何文件')
  requireValid(!report.manual.includes(sources+publicCounter.path),'上游计数器有变化，请先审阅公开版独立实现和许可')
  if (report.manual.includes('LICENSE')) {
    for (const path of ['LICENSE','public/LICENSE.txt']) {
      requireValid(matches(readFileSync(join(root, path)), target.review.LICENSE), '请先确认更新后的授权并同步 ' + path)
    }
  }
  const prepared = []
  for (const {path} of report.changes) {
    const sha = target.files[path]
    const content = sha ? await getFile(path) : null
    requireValid(!sha || blob(content) === sha, '下载内容校验失败 ' + path)
    prepared.push({ path, content })
  }
  return prepared
}

export async function apply(root, previous, target, getFile) {
  const prepared = await stage(root, previous, target, getFile)
  const lock = join(root, manifest)
  const priorLock = readFileSync(lock)
  requireValid(JSON.parse(priorLock).revision === previous.revision, '更新期间基线发生变化')
  const written = []
  let updatingLock = false
  try {
    for (const {path,content} of prepared) {
      const dest = join(root, sources, path)
      const before = local(root, path)
      requireValid(matches(before,previous.files[path]), '更新期间发现本地改动 ' + path)
      if (content) {
        mkdirSync(resolve(dest,'..'), {recursive:true})
        if (before) written.push({dest,before})
        writeFileSync(dest,content,{flag:before?'w':'wx'})
        if (!before) written.push({dest,before})
      } else {
        unlinkSync(dest)
        written.push({dest,before})
      }
    }
    requireValid(!inspect(root,target,target).conflicts.length, '更新后文件校验失败')
    updatingLock = true
    writeFileSync(lock,JSON.stringify(target,null,2)+'\n')
  } catch (error) {
    if (updatingLock) writeFileSync(lock,priorLock)
    for (const {dest,before} of written.reverse()) {
      if (before) writeFileSync(dest,before)
      else if (existsSync(dest)) unlinkSync(dest)
    }
    throw error
  }
}

async function main([command,...args]) {
  requireValid(['check','apply','verify'].includes(command), '请选择 check、apply 或 verify')
  const previous = validate(JSON.parse(readFileSync(join(base,manifest),'utf8')))
  const revision = command === 'verify' ? previous.revision : (await remote(api+'/commits/HEAD')).sha
  requireValid(hash.test(revision), '上游未返回有效提交')
  const target = revision === previous.revision ? previous : snapshot(revision,await remote(api+'/git/trees/'+revision+'?recursive=1'))
  const report = inspect(base,previous,target)
  const link = repository + '/compare/' + previous.revision + '...' + revision
  console.log('Liquid Glass UI · '+Object.keys(previous.files).length+' 个源码文件')
  console.log('当前基线 '+previous.revision)
  if (revision !== previous.revision) console.log('最新提交 '+revision+'\n查看差异 '+link)
  for (const {kind,path} of report.changes) console.log(kind+' '+sources+path)
  for (const path of report.manual) console.log('人工合并 '+path)
  for (const path of report.conflicts) console.log('本地改动 '+path)
  requireValid(!report.conflicts.length,'请先处理本地改动，保持原组件库完整')
  if (revision === previous.revision) return console.log('已校验上游基线与公开版独立实现的计数器')
  if (command === 'apply') {
    requireValid(args[0] === revision && args.includes('--reviewed'), '请确认差异及人工合并项，并传入最新完整提交号和 --reviewed')
    await apply(base,previous,target,async path=>{
      const sha=target.files[path]
      try {
        const file = await remote(api+'/git/blobs/'+sha)
        requireValid(file.sha===sha && file.encoding==='base64', '上游文件格式无效')
        return Buffer.from(file.content,'base64')
      } catch {
        // Some networks reach only one GitHub host. Both routes still go
        // through the same git-blob verification before any write.
        return remote('https://raw.githubusercontent.com/bilalgursen/liquid-glass/'+revision+'/'+sources+path,true)
      }
    })
    return console.log('已更新工作区。合并前请确认人工合并项并运行 pnpm upstream:verify。')
  }
  console.log('已检查，未写入源码。确认后运行 pnpm upstream:apply '+revision+' --reviewed')
  if (args.includes('--ci')) {
    console.log('::error::Liquid Glass UI 已更新，请查看差异 '+link)
    process.exitCode=2
  }
}

if (import.meta.main) main(process.argv.slice(2)).catch(error=>{
  console.error(error.message, error.cause?.message ?? '')
  process.exitCode=1
})

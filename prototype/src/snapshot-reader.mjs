import { createReadStream } from 'node:fs'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline'

// Only source text and locally packaged illustrations are useful to the catalogue.
// Reading a component must never require loading its module, its packages or its URL.
const source = /\.(?:[cm]?[jt]sx?|css|scss|sass|less)$/i
const manifest = /\.(?:jsonl?|ndjson)$/i
const picture = /\.(?:avif|webp|png|jpe?g|gif)$/i
const indexName = /^(?:index|components|registry|manifest)\.(?:jsonl?|ndjson)$/i
const privateName = /^(?:node_modules|__MACOSX|package(?:-lock)?|tsconfig|jsconfig|composer|config|credentials?|secrets?|api[-_]?keys?|tokens?|passwords?|cookies?|sessions?|id_rsa|id_ed25519|auth\.json|desktop\.ini)(?:\.|$)/i
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
const field = (row, ...keys) => keys.map(key => text(row?.[key])).find(Boolean) || ''
const display = v => text(v) || field(v, 'name', 'display_name', 'displayName', 'username', 'login', 'label', 'title', 'slug', 'id')
const unique = values => [...new Set(values.filter(Boolean))]
const slash = p => p.replaceAll('\\', '/')
const stem = p => basename(p, extname(p))

function localName(value) {
  if (typeof value !== 'string' || value.length > 1024) return ''
  const path = slash(value).replace(/^(?:\.\/)+/, '')
  const parts = path.split('/')
  if (/[:?*|<>"\x00-\x1f]/.test(path) ||
    parts.some(part => !part || part.startsWith('.') || /[. ]$/.test(part) || privateName.test(part) ||
      /^(?:aux|prn|con|nul|com\d|lpt\d)(?:\.|$)/i.test(part))) return ''
  return path
}

const urlOf = value => {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin + url.pathname
  } catch {}
  return ''
}

function strings(value) {
  if (Array.isArray(value)) return value.flatMap(item => strings(item?.tag ?? item))
  if (object(value)) return [display(value)]
  return text(value).split(/[,;|，]/).map(s => s.trim())
}

function flatten(row, depth = 0) {
  if (!object(row) || depth > 4) return {}
  const layers = ['meta', 'metadata', 'result', 'payload', 'data', 'registry', 'component', 'body']
  return Object.assign(Object.create(null), row, ...layers.filter(k => object(row[k])).map(k => flatten(row[k], depth + 1)))
}

// Known list envelopes and simple maps keyed by component slug.
function* rows(value, depth = 0) {
  if (depth > 4) return
  if (Array.isArray(value)) {
    for (const row of value) yield* rows(row, depth + 1)
  } else if (object(value)) {
    for (const key of ['components', 'items', 'entries', 'records', 'results', 'data']) {
      if (Array.isArray(value[key])) {
        yield* rows(value[key], depth + 1)
        return
      }
    }
    if (object(value.components) && !value.files && !value.code) {
      yield* rows(value.components, depth + 1)
    } else if (object(value.data) && (value.data.items || value.data.components || value.data.results)) {
      yield* rows(value.data, depth + 1)
    } else if (!value.id && !value.name && !value.title && !value.slug && Object.keys(value).length &&
      Object.keys(value).every(k => !['data', 'code', 'component', 'files', 'registry', 'meta', 'payload', 'result'].includes(k) && object(value[k]))) {
      for (const [slug, item] of Object.entries(value)) yield { slug, ...item }
    } else yield value
  } else if (typeof value === 'string' && (manifest.test(value) || source.test(value))) yield { path: value }
}

async function* readRows(path, warn) {
  if (/\.json$/i.test(path)) {
    const raw = await readFile(path, 'utf8')
    try { yield* rows(JSON.parse(raw.replace(/^\uFEFF/, ''))) }
    catch { warn('JSON 无法解析') }
    return
  }
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })
  let n = 0
  for await (const raw of lines) {
    n++
    if (!raw.trim()) continue
    try { yield* rows(JSON.parse(raw.trim())) }
    catch { warn('第 ' + n + ' 行无法解析') }
  }
}

function identity(row, fallback = '') {
  const user = row.user ?? row.author ?? row.owner ?? row.creator
  const author = field(row, 'username', 'author_username', 'user_name', 'authorName', 'author_name', 'owner_name') ||
    field(user, 'username', 'login', 'handle') || display(user)
  const slug = field(row, 'component_slug', 'componentSlug', 'slug', 'handle') || fallback
  const explicitId = field(row, 'component_id', 'componentId', 'id', 'uuid')
  const title = field(row, 'title', 'component_name', 'componentName', 'display_name', 'displayName', 'name') || slug || explicitId
  return { author, slug, title, explicitId, id: explicitId || slug || title }
}

function metadata(row, fallback) {
  const { id, title, author } = identity(row, fallback)
  const category = display(row.category ?? row.component_category ?? row.category_name ?? row.categoryName ?? row.categories?.[0])
  const tags = unique(['tags', 'categories', 'keywords', 'component_tags', 'labels'].flatMap(k => strings(row[k])))
  const dependencies = unique(['dependencies', 'devDependencies', 'registryDependencies', 'registry_dependencies', 'npm_dependencies'].flatMap(k =>
    object(row[k]) ? Object.keys(row[k]) : strings(row[k]))).filter(dep => /^@?[\w.-]+(?:\/[\w.-]+)*(?:@[\w.^~+-]+)?$/.test(dep))
  const url = ['component_url', 'componentUrl', 'url', 'page', 'link', 'homepage', 'source_url'].map(k => urlOf(row[k])).find(Boolean) || ''
  const license = display(row.license ?? row.license_type ?? row.licenseType ?? row.license_name)
  return { id, title, author, category, tags, dependencies, url, license, description: field(row, 'description', 'summary', 'intro', 'about') }
}

function refs(row) {
  return unique(['path', 'file', 'file_path', 'filePath', 'relative_path', 'relativePath', 'local_path', 'localPath',
    'data_file', 'dataFile', 'data_path', 'dataPath', 'component_path', 'componentPath', 'json_path', 'jsonPath',
    'source_file', 'sourceFile', 'source_path', 'sourcePath', 'registry_path', 'registryPath', 'data', 'component', 'src', 'source',
    'rel_path', 'relPath', 'component_file', 'componentFile', 'filename', 'fileName', 'json_file', 'jsonFile']
    .map(key => localName(row[key])))
}

function layout(file) {
  const parts = file.replace(/^(?:.*\/)?data\//, '').split('/')
  return {
    author: parts.length >= 2 ? parts[0] : '',
    slug: parts.length >= 3 ? parts[1] : stem(file),
    grouped: parts.length >= 3
  }
}

export async function readSnapshot(input) {
  const entry = await realpath(resolve(input))
  const directory = (await lstat(entry)).isDirectory()
  if (!directory && !manifest.test(entry)) throw new Error('请提供组件目录、JSON 或 JSONL 索引。')
  const root = directory ? entry : dirname(entry)
  const inventory = new Set()
  const consumed = new Set()
  const warnings = []
  let total = 0, skipped = 0
  function warn(info) {
    if (warnings.length < 20) warnings.push(info)
    else skipped++
  }
  const registryFiles = new Set()
  async function walk(rel = '', depth = 0) {
    if (depth > 16) return
    const contents = await readdir(resolve(root, rel), { withFileTypes: true })
    for (const d of contents) {
      const name = rel ? rel + '/' + d.name : d.name
      if (d.isSymbolicLink()) continue
      // A valid registry slug may also be the name of a UI feature such as
      // cookies. Only consider these in the structured registry reader.
      if (d.isFile() && /^data\/[^/]+\/[\w.-]+\.json$/i.test(name) && !d.name.startsWith('.')) registryFiles.add(name)
      if (!localName(d.name)) continue
      if (d.isDirectory()) await walk(name, depth + 1)
      else if (d.isFile() && (manifest.test(name) || source.test(name) || picture.test(name))) inventory.add(name)
    }
  }
  if (directory) await walk()

  // CollectUI v3 has more registry files than its historical JSONL index.
  // A registry response's path identifies its author and slug, even if the
  // embedded display name is shared across several design variants.
  const responses = [...new Set([...inventory, ...registryFiles])].filter(name => /^data\/[^/]+\/[^/]+\.json$/i.test(name))
  if (inventory.has('index.jsonl') && responses.length) {
    const candidate = await find(responses[0], '', manifest)
    const first = candidate && await readFile(candidate.path, 'utf8').then(raw => JSON.parse(raw)).catch(() => null)
    if (Array.isArray(first?.body?.files) && first.body.type?.startsWith('registry:')) {
      const items = []
      for (const name of responses.sort()) {
        const file = await find(name, '', manifest, true)
        if (!file) throw new Error('无法读取 ' + name)
        const raw = JSON.parse(await readFile(file.path, 'utf8'))
        const body = raw.body || raw
        if (!Array.isArray(body.files) || !body.name) { warn(name + ' 不是有效的注册表组件'); continue }
        const author = name.split('/')[1]
        const slug = stem(name)
        const meta = metadata(body, slug)
        const files = []
        for (const f of body.files ?? []) {
          // Embedded registry file names are only for display. Some have an
          // absolute prefix or include a CDN URL before the actual filename.
          const original = text(f.path).replace(/^\/+/, '')
          const path = localName(original) || basename(original)
          if (!path || typeof f.content !== 'string' || !f.content.trim()) {
            warn(name + ' 中的空白或无效源文件已跳过')
            continue
          }
          // These are labels for inline text. Never use them as filesystem paths.
          files.push({path, content:f.content})
        }
        const extras = {}
        for (const k of ['tailwind','cssVars','css','docs','meta']) if (body[k]) extras[k]=body[k]
        if (Object.keys(extras).length) files.push({path:'registry-config.json', content:JSON.stringify(extras,null,2)})
        if (body.meta?.['21st']?.spec === '21st.video/1') meta.category = 'video'
        if (body.type === 'registry:hook' || body.type === 'registry:lib') meta.category = 'code'
        const url = 'https://21st.dev/@' + encodeURIComponent(author) + '/components/' + encodeURIComponent(slug)
        items.push({ ...meta, author, id:slug, url, files })
      }
      return { items, total:responses.length, warnings }
    }
  }

  // Untrusted paths must stay inside the supplied snapshot even through junctions.
  async function find(name, base, test, registry = false) {
    const safe = registry && registryFiles.has(name) ? name : localName(name)
    if (!safe || !test.test(safe)) return
    for (const file of unique([base && base !== '.' ? base + '/' + safe : '', safe, 'data/' + safe])) {
      if (directory && !inventory.has(file) && !(registry && registryFiles.has(file))) continue
      const path = resolve(root, file)
      try {
        const actual = await realpath(path)
        const rel = relative(root, actual)
        if (!rel || rel.startsWith('..') || isAbsolute(rel) || relative(actual, path) !== '') continue
        const stat = await lstat(actual)
        if (!stat.isFile() || stat.nlink !== 1) continue
        if (stat.size > (manifest.test(file) ? 256 : 8) * 1024 * 1024) {
          warn('文件过大，已跳过 ' + file)
          continue
        }
        return { file, path: actual }
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) warn('无法读取 ' + file)
      }
    }
  }

  const records = new Map()
  const aliases = new Map()
  function save(row, meta, files, preview) {
    if (!meta.id || !meta.title || (!files.length && !meta.url && !meta.author && !meta.category && !meta.tags.length)) {
      warn('跳过无有效组件信息的记录')
      return
    }
    const { explicitId, slug } = identity(row)
    const name = (meta.author + '/' + (slug || meta.title)).toLowerCase()
    // Explicit identifiers distinguish variants that share a display name. A bare
    // source file may instead complete an existing metadata-only slug.
    const alias = aliases.get(name)
    const key = explicitId ? 'id:' + JSON.stringify([meta.author, explicitId]) : alias || name
    if (explicitId && alias === name && records.has(name) && !records.has(key)) {
      records.set(key, { ...records.get(name), id: explicitId })
      records.delete(name)
    }
    const previous = records.get(key)
    const item = previous || { ...meta, files: [] }
    if (previous) {
      for (const [k, v] of Object.entries(meta)) if (!previous[k]) previous[k] = v
      item.tags = unique([...item.tags, ...meta.tags])
      item.dependencies = unique([...item.dependencies, ...meta.dependencies])
    }
    if (preview && !item.preview) item.preview = preview
    for (const f of files) {
      if (!item.files.some(x => x.path === f.path || x.content === f.content)) item.files.push(f)
    }
    records.set(key, item)
    aliases.set(name, key)
  }

  async function component(data, origin, inherited = {}, depth = 0) {
    const row = { ...inherited, ...flatten(data) }
    const base = slash(dirname(origin))
    const paths = refs(row)
    const reference = paths.find(p => source.test(p))
    const { slug, author, explicitId, title } = identity(row)
    const lookup = localName(slug || title)
    if (depth === 0 && indexName.test(basename(origin)) && !row.files && !row.code) {
      for (const name of unique([author && lookup && author + '/' + lookup, lookup, explicitId])) {
        paths.push('data/' + name + '.json', 'data/' + name + '/index.json', 'data/' + name + '.tsx')
      }
    }
    if (depth < 3) {
      for (const ref of paths) {
        const json = await find(ref, base, manifest)
        if (!json || consumed.has(json.file)) continue
        const result = await parse(json, row, depth + 1)
        if (result) return
      }
    }
    const location = indexName.test(basename(origin)) && reference && !row.code && !row.files ? reference : origin
    const folder = layout(location)
    const fallback = indexName.test(basename(location)) && !folder.grouped ? '' : folder.slug
    const meta = metadata(row, fallback)
    if (!meta.author && fallback) meta.author = folder.author
    const files = new Map()
    const mainName = (localName(slug) || 'component') + '.tsx'
    const add = (name, content) => {
      const safe = localName(name)
      if (!safe || !source.test(safe) || typeof content !== 'string' || !content.trim() || content.includes('\0')) return
      if (!files.has(safe)) files.set(safe, content)
    }
    async function load(path, name = path) {
      const file = await find(path, base, source)
      if (!file) return
      const content = await readFile(file.path, 'utf8')
      consumed.add(file.file)
      add(name, content)
    }
    async function fileEntry(value, name = mainName, level = 0) {
      if (!value || level > 4) return
      if (Array.isArray(value)) {
        for (const part of value) await fileEntry(part, name, level + 1)
      } else if (object(value)) {
        const path = field(value, 'path', 'filename', 'fileName', 'file', 'target') ||
          (source.test(text(value.name)) ? text(value.name) : '')
        const content = value.content ?? value.code ?? value.source ?? value.text
        if (path && (!source.test(path) || !localName(path))) return
        if (content) await fileEntry(content, path || name, level + 1)
        else if (path && source.test(path)) await load(path)
        else {
          for (const [key, chunk] of Object.entries(value)) {
            if (source.test(key)) await fileEntry(chunk, key, level + 1)
            else if (['files', 'component', 'tsx', 'jsx', 'main'].includes(key)) await fileEntry(chunk, name, level + 1)
            else if (key === 'css') await fileEntry(chunk, 'styles.css', level + 1)
          }
        }
      } else if (typeof value === 'string') {
        if (value.length <= 1024 && source.test(value) && !value.includes('\n')) await load(value)
        else if (!/^https?:\/\//i.test(value) && !/^[^\n]*\.(?:json|jsonl|txt|md|env)$/i.test(value)) add(name, value)
      }
    }
    await fileEntry(row.files ?? row.source_files ?? row.sourceFiles)
    await fileEntry(row.component_code ?? row.componentCode ?? row.code ?? row.source_code ?? row.sourceCode ?? row.tsx)
    if (typeof row.component === 'string' && /[\n{};]/.test(row.component)) await fileEntry(row.component)
    if (typeof row.source === 'string' && /[\n{};]/.test(row.source)) await fileEntry(row.source)
    await fileEntry(row.demo_code ?? row.demoCode ?? row.demo?.code ?? row.demo?.demo_code, 'demo.tsx')
    await fileEntry(row.css ?? row.stylesheet, 'styles.css')
    for (const path of paths) if (source.test(path)) await load(path)
    if (!files.size && directory && fallback) {
      for (const name of folder.grouped ? [stem(origin) + '.tsx', 'index.tsx', 'component.tsx'] : [stem(origin) + '.tsx']) {
        await load(name)
        if (files.size) break
      }
    }
    let preview
    for (const ref of [row.preview, row.thumbnail, row.image, row.preview_path, row.previewPath, row.preview_image_url, row.preview_url,
      ...(fallback ? [stem(origin) + '.webp', stem(origin) + '.png'] : []),
      ...(folder.grouped ? ['preview.png', 'preview.webp'] : [])]) {
      const asset = await find(ref, base, picture)
      if (asset) { preview = asset.path; break }
    }
    total++
    save(row, meta, [...files].map(([path, content]) => ({ path, content })), preview)
  }

  async function parse(file, inherited, depth) {
    consumed.add(file.file)
    const start = total
    for await (const row of readRows(file.path, message => {
      warn(file.file + ' ' + message)
      total++
    })) await component(row, file.file, inherited, depth)
    return total > start
  }

  const manifests = directory ? [...inventory].filter(file => manifest.test(file)) : [basename(entry)]
  manifests.sort((a, b) => Number(indexName.test(basename(b))) - Number(indexName.test(basename(a))) ||
    a.split('/').length - b.split('/').length || a.localeCompare(b, 'en'))
  for (const name of manifests) {
    if (consumed.has(name)) continue
    const file = await find(name, '', manifest)
    if (file) await parse(file, {}, 0)
  }

  // Some exports contain one TSX file per component, with no manifest at all.
  const folders = new Map()
  for (const file of inventory) {
    if (consumed.has(file) || !source.test(file)) continue
    const {author, slug} = layout(file)
    const key = author + '/' + slug
    if (!folders.has(key)) folders.set(key, { slug, author, files: [] })
    folders.get(key).files.push(file)
  }
  for (const row of folders.values()) {
    if (row.files.some(file => /\.[jt]sx$/i.test(file))) await component(row, 'index.jsonl')
  }
  const items = [...records.values()]
  if (skipped) warnings.push('另有 ' + skipped + ' 条解析提示')
  const missing = items.filter(i => !i.files.length).length
  if (missing) warnings.push(missing + ' 个组件只有目录信息，未找到本地源码')
  return { items, total, warnings }
}

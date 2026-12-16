/** Local, deterministic catalogue. Reads the public sources, never a running site's data. */
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collection, entryPath } from '../liquid-glass/src/site/collection/catalog.ts'
import { categories } from '../liquid-glass/src/site/collection/classify.ts'
import { originals, examplePath } from '../liquid-glass/src/site/collection/showcase/manifest.ts'
import { PAGES } from '../liquid-glass/src/docs/directory.ts'
import { createSearchDocument, createSearchQuery } from '../liquid-glass/src/site/collection/search.ts'
import { projectIssue, writeProject, validPath } from '../liquid-glass/src/site/space/lab-project.ts'

const root = fileURLToPath(new URL('../',import.meta.url))
const slugPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const fold = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const values = field => typeof field === 'string' ? [field] : Object.values(field ?? {})
const assert = (ok, message) => { if (!ok) throw Error(message) }

function fileText(file, max = 384000) {
  const stat = lstatSync(file)
  assert(stat.isFile() && stat.size <= max, '请检查文件类型和大小 ' + relative(root,file))
  return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(file)).replaceAll('\r\n','\n')
}
const list = path => {
  assert(lstatSync(path).isDirectory(),'不接受目录链接 ' + relative(root,path))
  return readdirSync(path).sort()
}

function sources(path, current = '', files = []) {
  for (const child of list(join(path,current))) {
    const name = current + child
    const target = join(path,name)
    assert(name.length <= 150 && name.split('/').length <= 8,'目录层级或文件名过长')
    if (lstatSync(target).isDirectory()) sources(path,name+'/',files)
    else {
      assert(validPath(name) && files.length < 12, '不支持的文件或超过 12 个文件 ' + name)
      files.push({path:name, content:fileText(target)})
    }
  }
  return files
}

export function canonical(input) {
  const u = new URL(input)
  assert(u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.'),
    '请填写公开 HTTPS 地址')
  for (const key of [...u.searchParams.keys()]) {
    if (/^(utm_.*|gclid|fbclid|ref|ref_src|mc_[ce]id)$/i.test(key)) u.searchParams.delete(key)
    else assert(!/(?:token|password|auth|secret|signature|session|access_key)/i.test(key),
      '请移除私密或限时链接参数')
  }
  u.searchParams.sort()
  u.hash = ''
  u.hostname = u.hostname.replace(/^www\./,'')
  u.pathname = u.pathname.replace(/\/+$/,'')
  return u.href
}

export function validateMeta(data, slug, type) {
  const component = type === 'component'
  const extra = component ? ['entry','category','name'] : ['url','kind','checked']
  const keys = ['slug','title','summary','author','tags','license',...extra]
  assert(data && Object.keys(data).length === keys.length && keys.every(k=>Object.hasOwn(data,k)),
    '元数据字段应为 '+keys.join(', '))
  assert(data.slug === slug && slugPattern.test(slug) && slug.length <= 60,'目录或文件名必须与小写英文短横线 slug 一致')
  const text = (v,min,max) => typeof v === 'string' && v.trim() === v && v.length >= min && v.length <= max && !/[\p{Cc}<>]/u.test(v)
  assert(text(data.title,2,72) && text(data.author,1,80) && text(data.summary,12,260),'检查标题、作者及简介长度')
  assert(Array.isArray(data.tags) && data.tags.length >= 2 && data.tags.length <= 12 &&
    data.tags.every(t=>text(t,1,40) && fold(t)) && new Set(data.tags.map(fold)).size === data.tags.length,
    '需要 2 至 12 个互不重复的有效标签')
  if (component) {
    assert(data.license === 'MIT' && data.entry === 'index.tsx' && /^[A-Z][a-zA-Z0-9]+$/.test(data.name),
      '请使用 MIT、index.tsx 和大驼峰组件名')
    assert(Object.hasOwn(categories,data.category), '分类可选 '+Object.keys(categories).join(', '))
  } else {
    assert(['article','site','tool','component'].includes(data.kind) && data.license === 'link-only',
      '推荐链接应为 link-only 和已支持的类型')
    assert(text(data.url,8,512) && !/\s/.test(data.url),'请填写公开来源')
    canonical(data.url)
    const date = new Date(data.checked+'T00:00:00Z')
    assert(/^\d{4}-\d\d-\d\d$/.test(data.checked) && Number.isFinite(+date) &&
      date.toISOString().slice(0,10)===data.checked && +date <= Date.now()+86400000,'请提供已核实的日期')
  }
  return data
}

function entry(data) {
  const names = values(data.title)
  return {...data, label:data.title?.zh ?? names.find(Boolean), names,
    doc:createSearchDocument({title:names,slug:data.slug,author:data.author,
      keywords:[data.name ?? '', ...values(data.tags)], description:values(data.summary)})}
}

export function builtin() {
  const rows = collection.map(item=>{
    const meta=item.sample ?? item.scene ?? item.doc
    return entry({slug:item.slug, type:item.kind, title:item.title, path:entryPath(item),
      author:meta.author, tags:meta.keywords, summary:meta.summary ?? meta.description,
      links:[meta.url,meta.source,meta.page].filter(Boolean), name:meta.name})
  })
  for (const page of PAGES.filter(p=>p.group==='start')) rows.push(entry({type:'docs',
    slug:page.slug,title:page.title,path:'/docs/'+page.slug,summary:page.description}))
  for (const item of originals) rows.push(entry({type:'site',...item,slug:item.id,path:examplePath(item.id)}))
  return rows
}

export function find(rows, query) {
  const url = /^https:\/\//i.test(query) && canonical(query)
  const score=createSearchQuery(query)
  return rows.map(row=>({row,score:url ? (row.links?.some(u=>canonical(u)===url) ? 12000:0) :
    (row.slug===query || row.name && fold(row.name)===fold(query)) ? 11000:score(row.doc)}))
    .filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score || a.row.slug.localeCompare(b.row.slug))
}

function newComponent(base, slug) {
  const folder=join(base,'components',slug)
  const parts=list(folder)
  assert(parts.filter(name=>name!=='README.en.md').join('|')==='README.md|component.json|src',
    '组件目录只放 README.md、component.json、src/ 和可选的 README.en.md')
  const meta=validateMeta(JSON.parse(fileText(join(folder,'component.json'),12000)),slug,'component')
  assert(fileText(join(folder,'README.md')).trim().length>=80,'README 需要写清 API、用法与复验方式')
  if(parts.includes('README.en.md')) {
    assert(fileText(join(folder,'README.en.md')).trim().length>=80,'英文 README 需要写清 API、用法与复验方式')
  }
  const files=sources(join(folder,'src'))
  const project={entry:meta.entry, files}
  const issue=projectIssue(project)
  assert(!issue,'工作台无法导入此工程 '+issue)
  const code=files.find(f=>f.path===meta.entry)?.content
  const css=files.find(f=>f.path==='style.css')?.content
  assert(css?.includes('.swan-'+slug) && /import\s*['"]\.\/style\.css['"]/.test(code),
    '请引入 ./style.css 并使用作用域类 .swan-'+slug)
  assert(/export\s+default\s+(?:function\s+)?Demo\b/.test(code) &&
    new RegExp('export\\s+(?:function|const|class)\\s+'+meta.name+'\\b').test(code) &&
    new RegExp('export\\s+(?:interface|type)\\s+'+meta.name+'Props\\b').test(code),
    '入口需默认导出 Demo，并具名导出组件和 Props 类型')
  // Exact entry source after line-ending and boundary whitespace normalization.
  const fingerprint=createHash('sha256').update(code.trim()).digest('hex')
  return entry({...meta, type:'component',path:'components/'+slug,project,fingerprint})
}

export function conflicts(rows,candidate) {
  const keys=row=>[row.slug,row.name,...row.names].filter(Boolean).map(fold)
  const ids=new Set(keys(candidate))
  const urls=new Set(candidate.links?.map(canonical))
  for(const other of rows) {
    if (other.links?.some(url=>urls.has(canonical(url)))) return '来源重复 '+other.path
    if (candidate.fingerprint && other.fingerprint===candidate.fingerprint) return '入口代码重复 '+other.path
    if (keys(other).some(k=>ids.has(k))) return '同名或同标识，请直接改进 '+other.path
  }
}

export function inspect(base=root) {
  const rows=builtin(), hints=[]
  const receive=item=>{
    const error=conflicts(rows,item)
    assert(!error,error+'。请先联系维护者')
    const similar = new Set()
    for (const phrase of [item.label,...item.tags]) {
      for (const hit of find(rows,phrase).slice(0,3)) if(hit.score>=7800) similar.add(hit.row.path)
    }
    if (similar.size) hints.push(item.path+' 与 '+[...similar].slice(0,4).join('、')+' 相近，请人工比较交互差异')
    rows.push(item)
  }
  for (const group of ['components','content/sources']) {
    const dir=join(base,group)
    for (const name of list(dir)) {
      if (name==='README.md'||(group==='components' && name==='LICENSE')) continue
      try {
        if(group==='components') {
          assert(slugPattern.test(name),'目录名不符合规范')
          receive(newComponent(base,name))
        } else {
          assert(name.endsWith('.json'),'只接受 .json 推荐')
          const meta=validateMeta(JSON.parse(fileText(join(dir,name),12000)),name.slice(0,-5),'source')
          receive(entry({...meta, type:'source',path:group+'/'+name, links:[meta.url]}))
        }
      } catch(err) { throw Error(group+'/'+name+' · '+err.message) }
    }
  }
  checkSite(rows)
  return {rows,hints}
}

// Two different routes may use /search, but two records must not claim the same route.
function checkSite(rows) {
  const seen=new Set()
  for(const row of rows.filter(r=>r.path.startsWith('/'))){
    assert(!seen.has(row.path),'站内路径重复 '+row.path)
    seen.add(row.path)
    for(const locale of ['zh','en','ja','ko','tr']){
      assert(row.title[locale]?.trim() && row.summary[locale]?.trim(),'缺少标题或摘要 '+row.path+' '+locale)
    }
  }
}

export async function compile(row) {
  const {compileProject}=await import('../prototype/src/studio-project.mjs')
  try {
    const result=await compileProject(row.project)
    assert(result.modules.some(m=>m.key===row.entry),'未生成入口模块')
    return result
  } catch(e) {
    throw Error(row.path+' '+(e.issue ? JSON.stringify(e.issue) : e.message))
  }
}

async function main([command,...args]) {
  const {rows,hints}=inspect()
  const query=args.join(' ').trim()
  const projects=rows.filter(r=>r.project)
  if(command==='find') {
    assert(query,'请提供关键词或 HTTPS 地址')
    const matches=find(rows,query).slice(0,12)
    if (!matches.length) console.log('仓库公开目录未找到匹配。请再搜索开放 Issue 和 PR。')
    for(const {row} of matches) console.log('['+row.type+'] '+row.label+'  '+row.path)
    console.log('查看进行中的工作 https://github.com/ithtelab/swan-ui/issues?q=is%3Aopen+'+encodeURIComponent(query))
    return
  }
  if(command==='check'||command==='compile'){
    if(command==='compile') for(const item of projects) await compile(item)
    for(const hint of hints) console.log('提示 '+hint)
    console.log('通过 · '+rows.length+' 项公开索引 · '+projects.length+' 个共创组件 · '+rows.filter(r=>r.type==='source').length+' 个链接提案')
    return
  }
  if(command==='build'||command==='preview'){
    const item=projects.find(r=>r.slug===query)
    assert(item,'请选择已有的组件目录名')
    await compile(item)
    const out=join(root,'build')
    mkdirSync(out,{recursive:true})
    const json=join(out,item.slug+'.swan.json')
    writeFileSync(json,writeProject(item.project))
    console.log('导入工作台 '+relative(root,json).split(sep).join('/'))
    if(command==='preview'){
      const {renderProject}=await import('../prototype/src/studio-runtime.mjs')
      const result=await renderProject(item.project,null,(ok,msg)=>assert(ok,msg))
      assert(!result.issue,JSON.stringify(result.issue))
      // Equivalent to LiveFrame. The generated file never runs source in the parent origin.
      const inner=(result.prefix+result.runtime+result.suffix).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
      const file=join(out,item.slug+'.html')
      writeFileSync(file,'<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+item.slug+' · Swan UI</title><style>body{margin:0}iframe{display:block;border:none;width:100%;height:100dvh}</style><iframe title="'+item.slug+'" referrerpolicy="no-referrer" sandbox="allow-scripts" srcdoc="'+inner+'"></iframe></html>')
      console.log('打开本地预览 '+relative(root,file).split(sep).join('/'))
    }
    return
  }
  throw Error('用法 node tools/community.mjs find <关键词或链接> | check | compile | build <slug> | preview <slug>')
}

if (import.meta.main) main(process.argv.slice(2)).catch(error=>{ console.error('检查未通过 '+error.message);process.exitCode=1 })

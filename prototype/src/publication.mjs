import { createHash } from 'node:crypto'
import { collection, entryPath } from '../../liquid-glass/src/site/collection/catalog.ts'
import { categories, classify } from '../../liquid-glass/src/site/collection/classify.ts'
import { examplePath, originals } from '../../liquid-glass/src/site/collection/showcase/manifest.ts'
import { GLASS_AUTHOR } from '../../liquid-glass/src/site/i18n.ts'

const builtins = [
  ...collection.map(entry => ({
    id:entry.id, title:entry.title.zh, path:entryPath(entry),
    kind:entry.kind==='scene' ? 'inspiration' : 'component',
    source:entry.kind === 'scene' ? 'inspiration' : entry.kind,
    author:entry.kind === 'glass' ? GLASS_AUTHOR : entry.sample?.author || '天鹅 UI',
    category:entry.kind === 'scene' ? '设计流程' : categories[classify({title:entry.title.en, slug:entry.slug})]?.zh || '组件',
  })),
  ...originals.map(project => ({
    id:project.id, title:project.title.zh, path:examplePath(project.id),
    kind:'site', source:'project', author:project.author, category:project.category.zh, project,
  })),
]
const routes = new Map(builtins.map(r => [r.path, r.id]))
const plainPath = path => path.replace(/^\/(?:en|ja|ko|tr)(?=\/|$)/, '') || '/'

// The server only provides stores enabled by the deployment. The editor can
// narrow those stores, never activate a private source from the dashboard.
export function publication(ops, library, motion, studio, demo = false) {
  let version, hidden, builtinIds, list, lastComponents, lastSites, lastVersion, byId
  const revision = () => {
    const next = ops.revision()
    if (next !== version) {
      version = next
      hidden = ops.hidden()
      builtinIds = builtins.filter(item => hidden.has(item.id)).map(item => item.id)
    }
    return version
  }
  function visible(id) {
    revision()
    return !hidden.has(id) && (typeof id!=='string'||!id.startsWith('sw-')||!!studio?.has(id))
  }
  function filterIndex(source, prefix) {
    let prior, priorVersion, result
    function readIndex() {
      const body = source.index()
      const current = revision()
      if (body === prior && priorVersion === current) return result
      let filtered = body
      if ([...hidden].some(id => id.startsWith(prefix))) {
        filtered = JSON.stringify(JSON.parse(body).filter(item => !hidden.has(item.id)))
      }
      result = { body:filtered, etag:'"' + createHash('sha256').update(filtered).digest('base64url') + '"' }
      prior = body
      priorVersion = current
      return result
    }
    return {
      ...source,
      readIndex,
      index:() => readIndex().body,
      get:id => visible(id) ? source.get(id) : undefined,
      has:id => visible(id) && source.has(id),
      ...source.readTile&&{
        // Filter once, then read the in-memory map for the public slice. Avoid
        // per-record SQLite revision checks during a 7,000-row index refresh.
        annotateVisible(entries) {
          revision()
          for (const item of entries) {
            if(hidden.has(item.id))continue
            item.tile=source.tileTag(item.id,item.fingerprint)||null
            if(!item.tile)item.issue=source.tileIssue?.(item.id,item.fingerprint)
            delete item.fingerprint
          }
        },
        tileTag:(id,fingerprint)=>visible(id)?source.tileTag(id,fingerprint):undefined,
        tileIssue:(id,fingerprint)=>visible(id)?source.tileIssue?.(id,fingerprint):undefined,
        readTile:(id,key)=>visible(id)?source.readTile(id,key):undefined,
      },
      names:ids => source.names(ids.filter(visible)),
      ...source.image && {image:id => visible(id) ? source.image(id) : undefined},
      ...source.html && {html:id => visible(id) ? source.html(id) : undefined},
    }
  }
  function catalog() {
    const a = library.index(), b = motion.index()
    const current=revision()
    if (list && lastComponents === a && lastSites === b && lastVersion===current) return list
    list = [...builtins, ...(studio?.catalog()||[]), ...JSON.parse(a).map(item => ({
      id:item.id, title:item.title, source:'21st', author:item.author || '21st',
      category:categories[item.category]?.zh || '其他', path:'/components/21st?item=' + item.id,
      kind:'component',snapshot:item,
    })), ...JSON.parse(b).map(item => ({
      id:item.id, title:item.title, source:'motionsites', author:'MotionSites',
      category:item.category || item.type || '网站', path:'/sites?item=' + item.id,
      kind:'site',site:item,
    }))]
    byId=new Map(list.map(row=>[row.id,row]))
    lastComponents = a
    lastSites = b
    lastVersion = current
    return list
  }
  let sourceRows,live
  function liveCatalog() {
    const current=catalog()
    if(sourceRows!==current){
      sourceRows=current
      // One revision check for the whole list. The studio catalog already
      // omits disabled authors and consists of reviewed editions only.
      live=current.filter(r=>!hidden.has(r.id)&&!r.work?.hidden)
    }
    return live
  }
  return {
    visible, revision, catalog, liveCatalog, lookup(){catalog();return byId},
    creations:()=>studio?.index()||[], creation:id=>studio?.detail(id),
    library:filterIndex(library, '21st-'), motion:filterIndex(motion, 'ms-'),
    settings() {
      revision()
      return {...ops.config(), revision:version, hidden:builtinIds, demo:demo === true}
    },
    hiddenPath(path) {
      const id = routes.get(plainPath(path))
      return !!id && !visible(id)
    },
    sitemap(xml) {
      revision()
      if (!builtinIds.length) return xml
      return xml.replace(/<url>[\s\S]*?<\/url>/g, item => {
        const href = item.match(/<loc>([^<]+)<\/loc>/)?.[1]
        return href && this.hiddenPath(new URL(href).pathname) ? '' : item
      })
    },
  }
}

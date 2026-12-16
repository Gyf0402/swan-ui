import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { extname, dirname, join, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { classify } from '../../liquid-glass/src/site/collection/classify.ts'
import { readSnapshot } from './snapshot-reader.mjs'
import { withSnapshot } from './open-archive.mjs'
import { galleryTiles, tileHash } from './gallery-tiles.mjs'

export const libraryPath = join(import.meta.dirname, '../.data/library.db')
const mime = { '.png':'image/png', '.webp':'image/webp', '.gif':'image/gif', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.avif':'image/avif' }

export function openLibrary(file = libraryPath) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  const tiles=galleryTiles(file)
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS components(
      id TEXT PRIMARY KEY, summary TEXT NOT NULL, payload TEXT NOT NULL, type TEXT, image BLOB, active INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS imports(signature TEXT PRIMARY KEY, report TEXT NOT NULL) STRICT;`)
  const lookup = db.prepare('SELECT summary, payload FROM components WHERE id=? AND active=1')
  const check = db.prepare('SELECT 1 FROM components WHERE id=? AND active=1')
  const title = db.prepare("SELECT json_extract(summary, '$.title') AS title FROM components WHERE id=?")
  const image = db.prepare('SELECT type, image FROM components WHERE id=? AND active=1 AND image IS NOT NULL')
  const list = db.prepare('SELECT summary FROM components WHERE active=1 ORDER BY rowid')
  const info = db.prepare('SELECT report FROM imports WHERE signature=? ORDER BY rowid DESC LIMIT 1')
  const set = db.prepare(`INSERT INTO components VALUES (?, ?, ?, ?, ?, 1)
    ON CONFLICT(id) DO UPDATE SET summary=excluded.summary, payload=excluded.payload,
    type=excluded.type, image=excluded.image, active=1`)
  const version = db.prepare('PRAGMA data_version')
  let revision = -1
  let index
  function readIndex() {
    const current = version.get().data_version
    if (current !== revision) {
      const body = '[' + list.all().map(x => x.summary).join(',') + ']'
      const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"'
      index = { body, etag }
      revision = current
    }
    return index
  }
  return {
    close: () => db.close(),
    scanTiles:tiles.scan,
    tileTag:tiles.tag,
    tileIssue:tiles.issue,
    readTile:(id,key)=>tiles.read(id,key,lookup.get(id)?.payload),
    has: id => typeof id === 'string' && /^21st-[a-f0-9]{20}$/.test(id) && !!check.get(id),
    names(ids) {
      return Object.fromEntries([...new Set(ids)].filter(id => id.startsWith('21st-')).map(id => [id, title.get(id)?.title || id]))
    },
    get(id) {
      const row = lookup.get(id)
      return row && { ...JSON.parse(row.summary), ...JSON.parse(row.payload) }
    },
    image: id => image.get(id),
    index: () => readIndex().body,
    readIndex,
    imported: signature => !!info.get(signature),
    async import(input, signature) {
      return withSnapshot(resolve(input), async root => {
        const {items, warnings, total} = await readSnapshot(root)
        if (!items.length) throw new Error('未找到可导入的组件，现有目录已保留。')
        const report = { total, imported: 0, withCode: 0, previews: 0, categories: {}, warnings }
        const seen = new Set()
        db.exec('BEGIN IMMEDIATE')
        try {
          const prior=new Map(db.prepare("SELECT id,json_extract(summary,'$.importedAt') AS stamp FROM components").all().map(r=>[r.id,r.stamp]))
          const importedAt=Date.now()
          db.exec('UPDATE components SET active=0')
          for (const item of items) {
            const {author, title, url, description, tags, files, license, dependencies, preview} = item
            const id = '21st-' + createHash('sha256').update(JSON.stringify([author, item.id || title])).digest('hex').slice(0,20)
            if (seen.has(id)) { warnings.push('重复标识已跳过：' + title); continue }
            seen.add(id)
            const category = classify({ ...item, slug: item.id })
            const type = preview && mime[extname(preview).toLowerCase()]
            const bytes = type && (await stat(preview)).size <= 5_242_880 ? await readFile(preview) : null
            const summary = { id, title, author, category, tags:tags.slice(0,16), count:files.length, image:!!bytes }
            // Original rows may predate timestamp tracking. Never date them
            // today merely because a snapshot was refreshed.
            const stamp=prior.has(id)?prior.get(id):importedAt
            if(stamp)summary.importedAt=stamp
            const payload = { url, description, license, dependencies, files, originalCategory:item.category, sourceId:item.id }
            const raw=JSON.stringify(payload)
            summary.fingerprint=tileHash(raw)
            set.run(id, JSON.stringify(summary), raw, type ?? null, bytes)
            report.imported++
            if (files.length) report.withCode++
            if (bytes) report.previews++
            report.categories[category] = (report.categories[category] || 0) + 1
          }
          // Previously saved IDs keep their names and can be removed from personal lists.
          db.exec("UPDATE components SET image=NULL,payload='{}' WHERE active=0")
          db.prepare('INSERT OR REPLACE INTO imports VALUES (?,?)').run(signature, JSON.stringify(report))
          db.exec('COMMIT')
          tiles.scan(true)
          revision = -1
          return report
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      })
    },
  }
}

export async function fingerprint(path) {
  const info = await stat(path)
  return createHash('sha256').update(JSON.stringify([resolve(path),info.size,info.mtimeMs])).digest('hex')
}

if (import.meta.main) {
  const file = process.argv[2]
  if (!file) throw new Error('请指定 21st-components 压缩包、解压目录或索引文件')
  const library = openLibrary()
  try {
    console.log(JSON.stringify(await library.import(file, await fingerprint(file)), null, 2))
  } finally {
    library.close()
  }
}

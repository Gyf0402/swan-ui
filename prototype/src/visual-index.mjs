// The online reader never loads a preview, imported code, or the canvas library.
// The CLI reads only local WebP tiles and writes one disposable versioned cache.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, lstatSync } from 'node:fs'
import { readFile, writeFile, rename, unlink, readdir, lstat, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { galleryIndex, tileRoot } from './gallery-tiles.mjs'
import { describePixels, sampleSize, vectorSize, visualVersion } from '../../liquid-glass/src/site/collection/search-visual.ts'
import { declaredDetails, detailsVersion, flags } from '../../liquid-glass/src/site/collection/search-meta.ts'

const fileName = 'visual-v' + visualVersion + '.json'
const validTile = /^(21st-[a-f0-9]{20})-([a-f0-9]{24})\.webp$/
const validBytes = /^[a-zA-Z0-9+/]+$/
const validVector = text => typeof text === 'string' && text.length === vectorSize / 3 * 4 && validBytes.test(text)
const cacheFile = (root, details=false) => join(root, details ? 'details-v'+detailsVersion+'.json' : fileName)

function stamp(root,details=false) {
  if (!root) return ''
  const stat = lstatSync(cacheFile(root,details), {throwIfNoEntry:false})
  return stat?.isFile() && stat.size < 32*1024*1024 ? [stat.mtimeMs,stat.ino,stat.size].join('/') : ''
}

function read(root,details=false) {
  try {
    if (!stamp(root,details)) return {}
    const json = JSON.parse(readFileSync(cacheFile(root,details),'utf8'))
    if (json?.version !== (details ? detailsVersion : visualVersion)) return {}
    const rows = details ? json.rows : json.tiles
    return rows && typeof rows === 'object' ? rows : {}
  } catch { return {} }
}

async function writeCache(root,details,content) {
  const temp = join(root,'.visual-' + randomUUID() + '.tmp')
  try {
    await writeFile(temp,JSON.stringify(content),{flag:'wx',mode:0o600})
    await rename(temp,cacheFile(root,details))
  } finally { await unlink(temp).catch(()=>{}) }
}

// Compare the exact summary, including any source fingerprint. Old archives
// lack a fingerprint, but all subsequent imports include one.
const identity = row => createHash('sha256').update(JSON.stringify(row)).digest('base64url')
const pictures = new WeakMap(), facts = new WeakMap()
export function visualIndex(library, database, mode='image') {
  const details = mode === 'details'
  const cached = details ? facts : pictures
  const gallery = galleryIndex(library)
  const root = gallery.entries.length ? tileRoot(database) : undefined
  const revision = stamp(root,details)
  const old = cached.get(library)
  if (old?.gallery === gallery && old.revision === revision && old.root === root) return old.result
  const matches = []
  if (revision && details) {
    const rows = read(root,true)
    // galleryIndex annotates the public summaries with tile/issue and removes
    // fingerprints. Details caches are built from the raw SQLite summaries, so
    // compare against that same raw shape while still limiting the result to
    // the publication's visible entries.
    const visible = new Set(gallery.entries.map(entry => entry.id))
    for (const entry of JSON.parse(gallery.base.body)) {
      if (!visible.has(entry.id)) continue
      const record = rows[entry.id]
      if (Array.isArray(record) && record[0] === identity(entry) && Number.isSafeInteger(record[1]) &&
          record[1] > 0 && record[1] < 2**flags.length) matches.push([entry.id,record[1]])
    }
  } else if (revision) {
    const tiles = read(root)
    // Only this publication's live records, and only the exact tile fingerprint.
    // Obsolete IDs, hidden resources and disabled libraries cannot be enumerated.
    for (const {id,tile} of gallery.entries) {
      if (!tile) continue
      const entry = tiles[id + '-' + tile + '.webp']
      if (validVector(entry?.vector)) matches.push([id, tile, entry.vector])
    }
  }
  const body = JSON.stringify({version:details?detailsVersion:visualVersion, items:matches})
  const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"'
  const current = () => galleryIndex(library) === gallery && stamp(root,details) === revision
  const result = { body, etag, current }
  cached.set(library,{root,revision,gallery,result})
  return result
}

export async function indexVisualTiles(root, {replace=false}={}) {
  const {createCanvas, loadImage} = await import('@napi-rs/canvas')
  const names = (await readdir(root)).filter(name=>validTile.test(name)).sort()
  const old = replace ? {} : read(root)
  const tiles = Object.create(null)
  const canvas = createCanvas(sampleSize,sampleSize)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  let reused = 0, indexed = 0, skipped = 0
  for (const name of names) {
    try {
      const path = join(root,name)
      const stat = await lstat(path)
      if (!stat.isFile() || !stat.size || stat.size > 1_000_000) { skipped++; continue }
      const stamp = [stat.size,stat.mtimeMs].join('/')
      if (old[name]?.stamp === stamp && validVector(old[name].vector)) {
        tiles[name] = old[name]
        reused++
        continue
      }
      const bytes = await readFile(path)
      if (bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WEBP') {skipped++;continue}
      const picture = await loadImage(bytes)
      ctx.clearRect(0,0,sampleSize,sampleSize)
      ctx.drawImage(picture,0,0,sampleSize,sampleSize)
      const data = ctx.getImageData(0,0,sampleSize,sampleSize).data
      tiles[name] = { stamp, vector:Buffer.from(describePixels(data)).toString('base64') }
      indexed++
    } catch { skipped++ }
  }
  const removed = Object.keys(old).filter(name=>!tiles[name]).length
  if (indexed || removed || replace || !stamp(root)) {
    await writeCache(root,false,{version:visualVersion, tiles})
  }
  return { total:names.length, indexed, reused, removed, skipped }
}

export async function indexDeclaredDetails(database, root=tileRoot(database)) {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(database,{readOnly:true})
  const rows = Object.create(null)
  let total=0
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000')
    const list = db.prepare(`SELECT summary,
      json_extract(payload,'$.license') AS license,
      json_extract(payload,'$.dependencies') AS dependencies FROM components WHERE active=1`)
    for (const {summary,license,dependencies} of list.iterate()) {
      try {
        const row = JSON.parse(summary)
        if (!/^21st-[a-f0-9]{20}$/.test(row.id)) continue
        let packages = []
        try {
          const parsed = JSON.parse(dependencies || '[]')
          if (Array.isArray(parsed)) packages = parsed
        } catch { /* malformed package metadata stays unreported */ }
        rows[row.id] = [identity(row),declaredDetails(license,packages)]
        total++
      } catch { /* skip an unreadable summary without breaking the index */ }
    }
  } finally { db.close() }
  await mkdir(root,{recursive:true})
  await writeCache(root,true,{version:detailsVersion,rows})
  return total
}

if (import.meta.main) {
  const args=process.argv.slice(2)
  if (args.some(name=>!['--replace','--metadata'].includes(name))) throw new Error('usage: node src/visual-index.mjs [--replace] [--metadata]')
  const library=process.env.SWAN_LIBRARY || resolve(import.meta.dirname,'../.data/library.db')
  const path=tileRoot(library)
  if (!path) throw new Error('没有配置本地预览目录')
  const details=args.includes('--metadata') ? await indexDeclaredDetails(library,path) : undefined
  const report=await indexVisualTiles(path,{replace:args.includes('--replace')})
  console.log(JSON.stringify({...report,details}))
  if (report.skipped) process.exitCode=1
}

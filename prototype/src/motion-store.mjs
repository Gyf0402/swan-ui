import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

const run = promisify(execFile)
export const motionPath = join(import.meta.dirname, '../.data/motion.db')
const valid = id => typeof id === 'string' && /^ms-[a-f0-9]{20}$/.test(id)

export function openMotion(file = motionPath) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS motion (
      id TEXT PRIMARY KEY, summary TEXT NOT NULL, prompt TEXT NOT NULL, url TEXT NOT NULL, active INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS motion_html (id TEXT PRIMARY KEY, html TEXT NOT NULL) STRICT;`)
  const list = db.prepare('SELECT summary FROM motion WHERE active=1 ORDER BY rowid')
  const detail = db.prepare('SELECT summary,prompt,url FROM motion WHERE id=? AND active=1')
  const page = db.prepare('SELECT h.html FROM motion_html h JOIN motion m ON m.id=h.id WHERE h.id=? AND m.active=1')
  const present = db.prepare('SELECT 1 FROM motion WHERE id=? AND active=1')
  const title = db.prepare("SELECT json_extract(summary,'$.title') AS title FROM motion WHERE id=?")
  const version = db.prepare('PRAGMA data_version')
  let revision = -1, body
  return {
    index() {
      const current = version.get().data_version
      if (current !== revision) {
        body = '[' + list.all().map(row => row.summary).join(',') + ']'
        revision = current
      }
      return body
    },
    get(id) {
      if (!valid(id)) return
      const row = detail.get(id)
      return row && { ...JSON.parse(row.summary), prompt: row.prompt, url: row.url }
    },
    html: id => valid(id) ? page.get(id)?.html : undefined,
    has: id => valid(id) && !!present.get(id),
    names(ids) {
      return Object.fromEntries([...new Set(ids)].filter(valid).map(id => [id, title.get(id)?.title || id]))
    },
    close: () => db.close(),
  }
}

export async function importMotion(input, file = motionPath) {
  if (!input || !/\.zip$/i.test(input)) throw new Error('请指定已下载完成的 MotionSites ZIP 快照')
  if (file === ':memory:' || resolve(file) === resolve(input)) throw new Error('请选择独立的本地数据库文件')
  openMotion(file).close()
  const script = join(import.meta.dirname, 'motion-import.py')
  const { stdout } = await run(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-S', '-X', 'utf8', script, resolve(input), resolve(file)], { windowsHide: true, timeout: 600_000 }
  ).catch(error => {
    throw new Error(error.stderr?.trim() || '无法导入 MotionSites，请检查 Python 3 和压缩包完整性')
  })
  return JSON.parse(stdout)
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await importMotion(process.argv[2], process.argv[3]), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fingerprint } from './snapshot-store.mjs'

const run = promisify(execFile)
const roots = [join(import.meta.dirname, '../..'), join(import.meta.dirname, '../.data/imports')]
const archive = /^(?:collectui[-_.])?21st[-_]components(?:[._( -].*)?\.(?:zip|tar\.gz|tgz)$/i

// Only take explicitly named local exports from the project inbox, never a browser profile.
export function watchInbox(library, folders = roots) {
  let previous, handled, busy = false
  async function check() {
    if (busy) return
    busy = true
    try {
      const candidates = []
      for (const folder of folders) {
        const entries = await readdir(folder, {withFileTypes:true}).catch(() => [])
        for (const entry of entries) {
          if (!entry.isFile() || !archive.test(entry.name)) continue
          const path = join(folder,entry.name)
          const {mtimeMs} = await stat(path)
          candidates.push({path,mtimeMs})
        }
      }
      const input = candidates.sort((a,b) => b.mtimeMs-a.mtimeMs)[0]?.path
      if (!input) return
      const signature = await fingerprint(input)
      if (signature !== previous) { previous = signature; return }
      if (handled === signature || library.imported(signature)) return
      handled = signature
      const { stdout } = await run(process.execPath, [join(import.meta.dirname,'snapshot-store.mjs'),input],
        {windowsHide:true, timeout:600000})
      console.log('21st 导入完成', stdout)
    } catch (error) {
      console.error('21st 快照导入失败，已保留现有目录。', error.stderr?.slice(-500) || error.code || error.name)
    } finally { busy = false }
  }
  void check()
  const timer = setInterval(check, 5000)
  timer.unref()
  return () => clearInterval(timer)
}

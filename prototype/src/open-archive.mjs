import { execFile } from 'node:child_process'
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const extractor = join(import.meta.dirname, 'extract-archive.py')

/** The callback must finish reading any local source and preview files before it returns. */
export async function withSnapshot(inputPath, callback) {
  const file = resolve(inputPath)
  const info = await lstat(file)
  if (info.isDirectory() || (info.isFile() && /\.(?:jsonl?|ndjson)$/i.test(file))) return await callback(file)
  if (!info.isFile() || !/\.(?:zip|tgz|tar\.gz)$/i.test(file)) {
    throw new Error('请选择组件快照目录、JSON、JSONL、NDJSON、ZIP 或 TAR.GZ 文件')
  }
  if (info.size > 512 * 1024 ** 2) throw new Error('快照压缩包超过 512 MiB')

  const parent = await realpath(tmpdir())
  const work = await mkdtemp(join(parent, 'swan-snapshot-'))
  try {
    const { stdout } = await run(process.platform === 'win32' ? 'python' : 'python3',
      ['-I', '-S', '-X', 'utf8', extractor, file, work], { windowsHide: true, timeout: 300_000 }
    ).catch(error => {
      if (error.code === 'ENOENT') throw new Error('解压快照需要 Python 3，也可以直接选择解压好的目录')
      throw new Error(error.stderr?.trim() || '无法解压组件快照，请检查文件是否完整', { cause: error })
    })
    const root = await realpath(join(work, stdout.trim()))
    if (root !== work && !root.startsWith(work + sep)) {
      throw new Error('快照根目录超出临时目录')
    }
    return await callback(root)
  } finally {
    if (dirname(work) === parent && basename(work).startsWith('swan-snapshot-') && (await realpath(work)) === work) {
      await rm(work, { recursive: true, force: true, maxRetries: 4 })
    }
  }
}

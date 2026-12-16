import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { withSnapshot } from '../src/open-archive.mjs'

async function fixture(t) {
  const parent = resolve(tmpdir())
  const dir = await mkdtemp(join(parent, 'archive-test-'))
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), parent)
    assert.match(basename(dir), /^archive-test-/)
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  return dir
}

// Synthetic snapshots only. The sample script must be read as inert text.
function make(dir, name, items) {
  const path = join(dir, name)
  const script = `
import io, json, stat, sys, tarfile, zipfile
path, payload = sys.argv[1:]
if path.endswith('.zip'):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        for item in json.loads(payload):
            entry = zipfile.ZipInfo(item)
            if item == 'link.tsx':
                entry.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(entry, b'throw Error()')
else:
    with tarfile.open(path, 'w:gz') as archive:
        for item in json.loads(payload):
            entry = tarfile.TarInfo(item)
            if item == 'link.tsx':
                entry.type = tarfile.SYMTYPE
                entry.linkname = 'index.jsonl'
            else:
                entry.size = len(b'throw Error()')
            archive.addfile(entry, io.BytesIO(b'throw Error()'))
`
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-S', '-X', 'utf8', '-c', script, path, JSON.stringify(items)], { windowsHide: true })
  return path
}

test('目录与独立清单均按原路径传递，读取后仍保留', async t => {
  const dir = await fixture(t)
  assert.equal(await withSnapshot(dir, p => p), dir)
  for (const file of ['index.json', 'index.jsonl', 'index.ndjson']) {
    const path = join(dir, file)
    await writeFile(path, '{}')
    assert.equal(await withSnapshot(path, p => p), path)
    assert.equal(await readFile(path, 'utf8'), '{}')
  }
})

test('ZIP、TAR.GZ、TGZ 选取唯一外层索引，并在异步读取后删除临时文件', async t => {
  const dir = await fixture(t)
  for (const ext of ['zip', 'tar.gz', 'tgz']) {
    const file = make(dir, '快照.' + ext, ['外层/组件库/index.jsonl', '外层/组件库/data/index.json',
      '外层/组件库/data/示例.tsx', '外层/组件库/app.exe', '__MACOSX/index.json'])
    let root
    const text = await withSnapshot(file, async p => {
      root = p
      assert.equal(basename(p), '组件库')
      await assert.rejects(stat(join(p, 'app.exe')), { code: 'ENOENT' })
      return readFile(join(p, 'data', '示例.tsx'), 'utf8')
    })
    assert.equal(text, 'throw Error()')
    await assert.rejects(stat(root), { code: 'ENOENT' })
    assert.ok((await stat(file)).isFile())
  }
})

test('接收散装源码，回调报错也清理临时目录', async t => {
  const file = make(await fixture(t), 'plain.zip', ['data/components.tsx'])
  let root
  await assert.rejects(withSnapshot(file, async p => {
    root = p
    throw new Error('stop')
  }), /stop/)
  await assert.rejects(stat(root), { code: 'ENOENT' })
})

test('拒绝不合法路径、链接和多个独立快照，不进入回调', async t => {
  const dir = await fixture(t)
  const refuse = () => assert.fail('unexpected callback')
  for (const path of ['data/../component.tsx', 'D:\\bad.json', '/data/index.json', 'f.json:meta.json']) {
    await assert.rejects(withSnapshot(make(dir, 'unsafe.zip', [path]), refuse), /无效路径/)
  }
  for (const ext of ['zip', 'tgz']) {
    await assert.rejects(withSnapshot(make(dir, 'links.' + ext, ['link.tsx']), refuse), /链接/)
  }
  await assert.rejects(withSnapshot(make(dir, 'both.zip', ['a/index.jsonl', 'b/index.json']), refuse), /多个独立索引/)
})

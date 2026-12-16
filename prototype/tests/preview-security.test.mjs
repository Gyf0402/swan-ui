import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import { frames, policy } from '../src/preview-frame.mjs'
import { mediaStore } from '../src/preview-assets.mjs'

test('预览策略只允许本站受控资源，不保留远端资源白名单', () => {
  assert.doesNotMatch(policy, /https?:/i)
  assert.match(policy, /default-src 'none'/)
  assert.match(policy, /connect-src data: blob:(?:;|$)/)
  assert.match(policy, /img-src data: blob:(?:;|$)/)
  assert.match(policy, /media-src data: blob:(?:;|$)/)
  assert.match(policy, /font-src data: blob:(?:;|$)/)
  assert.match(policy, /form-action 'none'/)
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-eval'/)
})

test('默认缩略图入口不会注入第三方海报图片', async () => {
  const poster = 'https://assets.21st.dev/ascii-recipes/thumbnails/example.webp'
  const item = {
    category: 'backgrounds',
    files: [{ path: 'src/components/ui/ascii-art.tsx', content:
      `function AsciiArt(){return <img poster={"${poster}"}/>}` }],
  }
  const library = { get: () => item }
  const safe = await frames(library)(item, true)
  assert.doesNotMatch(safe, /assets\.21st\.dev/)
  const legacy = await frames(library, { poster: true })(item, true)
  assert.match(legacy, /assets\.21st\.dev/)
})

test('离线资源服务只提供登记图片与本地 HDR，视频和未知资源保持失败', async () => {
  const store = mediaStore({ dir: '.tmp/nonexistent-preview-assets', mode: 'local', registeredOnly: true, offline: true })
  const imageKey = store.register('https://assets.21st.dev/example.png')
  const videoKey = store.register('https://assets.21st.dev/example.mp4')
  const unknown = 'a'.repeat(64)
  const server = createServer((req, res) => store.serve(req, res, req.url))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    const image = await fetch(`${base}/preview-assets/${imageKey}.auto`)
    assert.equal(image.status, 200)
    assert.equal(image.headers.get('content-type'), 'image/png')
    assert.match(Buffer.from(await image.arrayBuffer()).subarray(1, 4).toString(), /PNG/)
    assert.equal((await fetch(`${base}/preview-assets/${videoKey}.auto`)).status, 404)
    assert.equal((await fetch(`${base}/preview-assets/${unknown}.auto`)).status, 404)
    assert.equal((await fetch(`${base}/preview-assets/hdri/unknown.hdr`)).status, 404)
    const hdr = await fetch(`${base}/preview-assets/hdri/dancing_hall_1k.hdr`)
    assert.equal(hdr.status, 200)
    assert.match(Buffer.from(await hdr.arrayBuffer()).subarray(0, 10).toString(), /^#\?RADIANCE/)
  } finally {
    server.close()
    await once(server, 'close')
  }
})

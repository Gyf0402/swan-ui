import { test } from 'node:test'
import assert from 'node:assert/strict'
import { siteCovers, siteCopyImage } from '../../liquid-glass/src/site/collection/site-cover.ts'

const local = '/preview-assets/' + 'a'.repeat(64)
const backup = local + '.auto'
const image = 'https://example.org/video.MP4?version=2'

test('the preview uses video elements for both pending and ready movie covers', () => {
  for (const ext of ['mp4', 'webm', 'auto']) {
    const localImage = local + '.' + ext
    const item = {image, localImage, backup}
    assert.deepEqual(siteCovers(item), [{url:localImage,video:true}])
    assert.equal(siteCopyImage(item), undefined)
  }
  assert.deepEqual(siteCovers({image,backup}), [{url:backup,video:true}])
})
test('image handoff uses cached bitmaps and cover selection never embeds an outside URL', () => {
  const localImage = local + '.webp'
  const item = {image,localImage,backup}
  assert.deepEqual(siteCovers(item), [{url:localImage,video:false}])
  assert.equal(siteCopyImage(item), localImage)
  assert.deepEqual(siteCovers({image,localImage:image}), [])
  assert.deepEqual(siteCovers({image:'https://example.org/pic.png?sample=1.mp4',backup}), [{url:backup,video:false}])
  assert.deepEqual(siteCovers({image:'',backup:'/preview-assets/other.svg'}), [])
})

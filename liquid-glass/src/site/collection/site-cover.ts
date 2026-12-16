type Media = { image: string; localImage?: string; backup?: string }
type Cover = { url: string; video: boolean }

const path = /^\/preview-assets\/([0-9a-f]{64})\.(auto|webp|png|jpe?g|gif|avif|mp4|webm)$/
const videoFile = /\.(?:mp4|webm|mov)(?:[?#]|$)/i

// The original URL identifies the type of a pending .auto resource. Only the
// same-origin cache may be loaded by the gallery. Do not retry the same hash
// under two names if a file is unavailable.
export function siteCovers(item: Media): Cover[] {
  const sources = new Map<string, Cover>()
  for (const url of [item.localImage, item.backup]) {
    const match = url?.match(path)
    if (!url || !match || sources.has(match[1])) continue
    const video = match[2] === 'auto' ? videoFile.test(item.image.split(/[?#]/, 1)[0]) : videoFile.test(url)
    sources.set(match[1], {url, video})
  }
  return Array.from(sources.values())
}

// The image handoff accepts static bitmaps only.
export function siteCopyImage(item: Media) {
  const cover = siteCovers(item)[0]
  if (cover && !cover.video && /\.(?:png|webp|jpe?g)$/.test(cover.url)) return cover.url
}

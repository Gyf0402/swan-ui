import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'

const types = {
  webp:'image/webp', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', avif:'image/avif',
  woff2:'font/woff2', woff:'font/woff', ttf:'font/ttf', otf:'font/otf',
  mp4:'video/mp4', webm:'video/webm', mp3:'audio/mpeg', glb:'model/gltf-binary',
}
const trusted = new Set([
  'images.higgs.ai','d8j0ntlcm91z4.cloudfront.net','d2ol7oe51mr4n9.cloudfront.net','framerusercontent.com',
  'pub-86dc5b5484314368ac5436a674b0d919.r2.dev', 'images.pexels.com','images.unsplash.com',
  'fonts.gstatic.com','assets.21st.dev','cdn.21st.dev','avatars.githubusercontent.com',
  'motionsites.ai','images.motionsites.ai','i.pravatar.cc','res.cloudinary.com','cdn.dribbble.com',
  'fifth-gentle-45902158.figma.site','polo-pecan-73837341.figma.site','soft-zoom-63098134.figma.site',
  'flick-award-65707097.figma.site','reel-ref-try-the-look.vercel.app',
])
const namePattern = /^([a-f0-9]{64})\.([a-z0-9]+)$/
const extensions = new Map(Object.entries(types).map(([ext,mime])=>[mime,ext]))
const address = /https:\/\/[a-z0-9.-]+\/(?:[^'"<>\s\x60\\(){}]+|\([\w.-]+\))+/gi
const sampleImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAACfUlEQVR42tXazW7iMBAH8L9HnPfrBqvdfYCu2vd/iYVDuZZWDSpSNxCp1R5n9uDg2okhTgiGyQlbmPk5ThxPjNn9ExEBIAAASP2hUaxr/KJ49ceL4tWHRffNwdFJtV4AUq0HQKr1IiDVegCkWv9xCSnVx29iRXoAkwvqZ58NvKOoZEB08/rO+fXTkA4verGTXtHN6xvn1E8/xel+QwDPlSRGpyvUA/jxxSRGp5xXTqI+qO+KTtdw3Uf1P7+alOiUc8ZM1yM5Ol1kxkzSA7++mc7odKXnHqnRKd+ztr8eCdFJtd5mZDnWOcP07VYSuYmzrNL8dU66flVKZ3TKvMYc8dyH+cD59cVOeulXpaREp/zr+7HOvXTfxGPrnytJ1D+UkhjdrCvOn1vV65wTrhxXNOuKL5UZ2pVCrzmnHd0UdgQumtcOjr7c8ESpfvnC7t2oYn0zI1OnBzBRpF9uGOGPQPYZmVJ9nZHp1YeLuaH6xZrPp7/f8BE9APO05cH6xZr94t13Gl3v10bTVPO05VH07gt3M8qmB2Aet9xXX9Njenvczk5aIy433EjlDukFMI8lj6t3P3IbHYpR9bAdSNTPHT1B747fUzqfHoBZlXw+vfjdOKq/f+H2S4BOPWTfgSP6RcEStu6rd1w7GiPq6xE4pG9M8Cfq7XETDsWJegDm4S9n07vizZQc/RS92A40GsxbE/y4+jhrkD6yU69LL3Y5bRvMYxP8les/duqV6gFM/hyY4FXo4VJKpXqvAzr1zb/bqNOjscmnTh9s8mnUH7yJtejrTT69+v0IqNW3duq16Vt/t9Gmb26zqtMHb+Y06lvPAW368DmgUB90QKMewH8DoRdiKh/XZAAAAABJRU5ErkJggg==','base64')
const hdrNames=new Set(['lebombo_1k.hdr','potsdamer_platz_1k.hdr','kiara_1_dawn_1k.hdr','forest_slope_1k.hdr',
  'st_fagans_interior_1k.hdr','dikhololo_night_1k.hdr','rooitou_park_1k.hdr','studio_small_03_1k.hdr',
  'venice_sunset_1k.hdr','empty_warehouse_01_1k.hdr','dancing_hall_1k.hdr'])
export const offlineHdriNames=[...hdrNames]
// A small, valid Radiance environment built locally. It gives PBR materials
// neutral studio reflections without downloading any author or CDN HDRI.
function sampleHdr(){
  const w=32,h=16,bytes=[...Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y '+h+' +X '+w+'\n')]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/(w-1),v=y/(h-1),sky=(1-v)*.85+.15
    const soft=Math.exp(-(((u-.26)/.12)**2)-(((v-.26)/.16)**2))*1.8
    const fill=Math.exp(-(((u-.72)/.18)**2)-(((v-.42)/.22)**2))*.55
    const r=(.24+sky*.34+soft+fill)*(1-v*.25)
    const g=(.29+sky*.38+soft+fill)*(1-v*.22)
    const b=(.36+sky*.44+soft+fill*.9)*(1-v*.15)
    const mx=Math.max(r,g,b),e=Math.ceil(Math.log2(Math.max(mx,1e-9)))+1,s=256/(2**e)
    bytes.push(Math.min(255,Math.floor(r*s)),Math.min(255,Math.floor(g*s)),Math.min(255,Math.floor(b*s)),e+128)
  }
  return Buffer.from(bytes)
}
const sampleHdrImage=sampleHdr()
export const defaultDir = resolve(process.env.SWAN_ASSET_DIR || join(import.meta.dirname,'../.data/preview-assets'))

function normalize(value) {
  try {
    const url = new URL(value.replaceAll('&amp;','&'))
    if (url.protocol!=='https:' || url.username || url.password || url.port || url.hash || url.href.length>2400) return
    if (!trusted.has(url.hostname)) return
    if (!/\.(?:woff2?|ttf|otf|png|webp|jpg|jpeg|gif|avif|webm|mp4|mp3|glb)$/i.test(url.pathname) &&
        !['images.higgs.ai','images.unsplash.com','avatars.githubusercontent.com','i.pravatar.cc'].includes(url.hostname)) return
    return url.href
  } catch { return }
}
export const keyFor = url => createHash('sha256').update(url).digest('hex')
export function extractMedia(text) {
  return [...new Set((text.match(address)||[]).map(normalize).filter(Boolean))]
}
function assetBase() {
  const base = process.env.SWAN_ASSET_BASE
  if (!base) return '/preview-assets/'
  const url=new URL(base)
  if (url.protocol!=='https:' || url.username || url.password || url.search || url.hash) throw Error('SWAN_ASSET_BASE 需要 HTTPS 静态目录')
  return url.href.replace(/\/?$/,'/')
}

// Only original archive references can be put in this catalog. HTTP requests supply hashes, never URLs.
export function mediaStore({dir=defaultDir,base=assetBase(),mode=process.env.SWAN_ASSET_MODE || 'auto',registeredOnly=false,offline=false}={}) {
  const known = new Map(), files = new Map(), pending = new Map()
  let lastScan=0
  function scan(){
    lastScan=Date.now()
    files.clear()
    if (existsSync(dir)) for (const file of readdirSync(dir)) {
      const parts=file.match(namePattern)
      if (parts && extensions.has(types[parts[2]])) files.set(parts[1],file)
    }
  }
  scan()
  function register(value) {
    if (!value) return
    const url=normalize(value)
    if (!url) return
    const key=keyFor(url)
    known.set(key,url)
    if (Date.now()-lastScan>30000) scan()
    return key
  }
  function link(value) {
    const key=register(value)
    if (!key || mode==='direct') return
    return files.has(key) ? base+files.get(key) : mode==='local' ? '/preview-assets/'+key+'.auto' : undefined
  }
  function localize(html) {
    const fallback = {}
    if (mode==='direct') return {html,fallback}
    html=html.replace(address,original=>{
      const key=register(original)
      if (!key) return original
      if (files.has(key)) return base+files.get(key)
      if (mode==='local') return '/preview-assets/'+key+'.auto'
      fallback[known.get(key)]='/preview-assets/'+key+'.auto'
      return original
    })
    return {html,fallback}
  }
  async function save(key, limit) {
    const url=known.get(key)
    if (!url) throw Error('unknown')
    const res=await fetch(url,{signal:AbortSignal.timeout(45000),redirect:'error',credentials:'omit'})
    const mime=res.headers.get('content-type')?.split(';')[0].toLowerCase()
    const ext=extensions.get(mime) || (mime==='application/octet-stream' && /\.glb($|\?)/i.test(url) ? 'glb' : null)
    if (!res.ok || !ext || Number(res.headers.get('content-length'))>limit) {
      await res.body?.cancel()
      throw Error(!res.ok?'HTTP '+res.status:!ext?'unsupported format':'size limit')
    }
    const chunks=[]
    let bytes=0
    for await (const chunk of res.body) {
      bytes+=chunk.byteLength
      if (bytes>limit) throw Error('size limit')
      chunks.push(chunk)
    }
    if (!bytes) throw Error('empty')
    const filename=key+'.'+ext
    const path=join(dir,filename)
    await mkdir(dir,{recursive:true})
    const temp=path+'.'+randomUUID()+'.part'
    try {
      await writeFile(temp,Buffer.concat(chunks))
      await rename(temp,path)
    } finally { await rm(temp,{force:true}) }
    files.set(key,filename)
    return {bytes,filename}
  }
  async function cache(key,limit=32*1024*1024) {
    if (files.has(key)) return {bytes:0,filename:files.get(key)}
    if (!pending.has(key)) {
      if (pending.size>=8) throw Error('busy')
      pending.set(key,save(key,limit).finally(()=>pending.delete(key)))
    }
    return pending.get(key)
  }
  async function serve(req,res,path) {
    const hdr=/^\/preview-assets\/hdri\/([a-z0-9_]+\.hdr)$/.exec(path)
    if(hdr&&hdrNames.has(hdr[1])&&['HEAD','GET'].includes(req.method)){
      res.writeHead(200,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Private-Network':'true',
        'Cross-Origin-Resource-Policy':'cross-origin','Content-Type':'application/octet-stream',
        'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=86400','Content-Length':sampleHdrImage.length})
      return res.end(req.method==='HEAD'?undefined:sampleHdrImage)
    }
    const parts=namePattern.exec(path.slice('/preview-assets/'.length))
    if (!parts || !['HEAD','GET'].includes(req.method)) return res.writeHead(404).end()
    const [,key,format]=parts
    if (registeredOnly && !known.has(key)) return res.writeHead(404).end()
    // The tile renderer never contacts third parties. An uncached image reference
    // resolves to a visibly neutral local sample instead of a network request.
    // Other media types fail normally, so unavailable video, audio, models and
    // fonts are never reported as successfully rendered.
    if (offline && format==='auto' && !files.has(key)) {
      const original=known.get(key)||''
      // A video/audio/model URL must not receive an image MIME type. That can
      // make a <video poster> look like the component itself succeeded.
      if (!/\.(?:png|webp|jpe?g|gif|avif)(?:$|[?#])/i.test(original)) return res.writeHead(404).end()
      const body=sampleImage
      res.writeHead(200,{'Access-Control-Allow-Origin':'*','Cross-Origin-Resource-Policy':'cross-origin',
        'Access-Control-Allow-Private-Network':'true',
        'Content-Type':'image/png','X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Length':body.length})
      return res.end(req.method==='HEAD'?undefined:body)
    }
    if (format==='auto' && known.has(key) && !files.has(key)) {
      try { await cache(key) } catch { return res.writeHead(502).end() }
    }
    const file=files.get(key)
    if (!file || (format!=='auto' && file!==parts[0])) return res.writeHead(404).end()
    const local=join(dir,file)
    const info=await stat(local).catch(()=>undefined)
    if (!info) return res.writeHead(404).end()
    const {size}=info
    // Sandbox frames have an opaque origin. Only public media files get these headers.
    res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Access-Control-Allow-Private-Network','true')
    res.setHeader('Cross-Origin-Resource-Policy','cross-origin')
    res.setHeader('Content-Type',types[file.split('.')[1]])
    res.setHeader('Cache-Control','public, max-age=86400')
    res.setHeader('Accept-Ranges','bytes')
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
    const start=range?Number(range[1]):0, end=range?.[2]?Math.min(Number(range[2]),size-1):size-1
    if (end<start || start>=size) return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
    if (range) res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
    res.writeHead(range?206:200,{'Content-Length':end-start+1})
    if (req.method==='HEAD') return res.end()
    await pipeline(createReadStream(local,{start,end}),res).catch(()=>res.destroy())
  }
  return {register,cache,link,localize,serve,files,base}
}

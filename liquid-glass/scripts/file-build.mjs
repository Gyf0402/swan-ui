import { build } from 'vite'
import { asyncGlass } from './async-glass.ts'
import { localizedDemos } from './localized-demos.ts'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const published = join(root, '.output/public')
const read = path => readFileSync(join(published, path), 'utf8')
const dest = resolve(root, '../prototype/dist')
const assets = readdirSync(join(published, 'assets'))
const css = read('assets/' + assets.find(f => /^styles-.*\.css$/.test(f)))
const fonts = read('fonts/fonts.css').replace(/url\(\.\/([^)]*)\)/g, (_, file) =>
  'url(data:font/woff2;base64,' + readFileSync(join(published, 'fonts', file)).toString('base64') + ')')
const licenses = ['LICENSE.txt', ...readdirSync(join(published, 'fonts')).filter(f => f.endsWith('.txt')).map(f=>'fonts/'+f)].map(read).join('\n')
const markdown = Object.fromEntries(readdirSync(published, {recursive:true})
  .filter(f => f.endsWith('.md') && !f.startsWith('fonts'))
  .map(f => ['/' + f.split(sep).join('/'), read(f)]))
const configuration = (entry, name, plugins) => ({
  configFile: false, root, publicDir: false,
  resolve: {
    alias: { '@': join(root, 'src'), '#': join(root, 'src') },
    dedupe: ['react', 'react-dom', '@hugeicons/core-free-icons', '@hugeicons/react'],
  },
  define: { 'process.env.NODE_ENV': '"production"', __SWAN_PUBLIC_ORIGIN__: JSON.stringify(process.env.SWAN_PUBLIC_ORIGIN || '') },
  plugins: [asyncGlass(), {
    // The file preview has the demos built in. Exclude all WebP variants
    // from this single-file build instead of inlining them as data URLs.
    name: 'offline-glass-demos',
    load(id) {
      const file = id.replaceAll('\\', '/')
      if (file.endsWith('/site/collection/glass-posters/index.ts')) {
        return 'export function glassPoster() {} export function renderPosterSource() { return true }'
      }
      if (file.endsWith('/site/collection/card-entry.tsx')) return 'export const deviceEntry = ""'
      // Standalone device previews boot the inlined app from srcdoc. There
      // is no external module URL to resolve in this IIFE.
      if (file.endsWith('/site/collection/device-entry.tsx')) {
        return readFileSync(id, 'utf8').replace('export const deviceEntry = import.meta.url', 'export const deviceEntry = ""')
      }
    },
  }, ...plugins],
  build: {
    write:false, target:'es2022', minify:true, reportCompressedSize:false,
    lib: {entry: join(root, 'scripts',entry), name, formats:['iife']},
    rolldownOptions: {output: {codeSplitting: false}},
  },
})
const preview = await build(configuration('file-preview.tsx', 'GlassPreview', [localizedDemos(), {
  name: 'file-shell', enforce: 'pre',
  load(id) {
    if (id.replaceAll('\\','/').endsWith('/src/routes/__root.tsx')) {
      return "import {createRootRoute, Outlet} from '@tanstack/react-router'; export const Route=createRootRoute({component:Outlet})"
    }
  },
}]))
const bundle = preview[0].output.find(o => o.type === 'chunk' && o.isEntry).code
const pageStyles = preview[0].output.filter(o => o.type === 'asset' && o.fileName.endsWith('.css')).map(o => o.source).join('\n')
const init = read('index.html').match(/<script[^>]*>(\(function\(\)\{try\{var t=localStorage[\s\S]*?)<\/script>/)?.[1]
if (!init) throw Error('Could not find the theme initialization script')
const safe = text => text.replace(/<\/script/gi, '<\\/script')
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('favicon.svg')).toString('base64')
const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#fbfbfc"><link rel="icon" href="${icon}">
<title>天鹅 UI</title><script>${safe(init)}</script>
<style>/* ${licenses.replaceAll('*/', '* /')} */\n${fonts}\n${css}\n${pageStyles}</style></head>
<body><div id="app"></div><script>window.glassDocs=${safe(JSON.stringify(markdown))}</script>
<script id="swan-offline-app">${safe(bundle)}</script></body></html>`
mkdirSync(dest, {recursive:true})
writeFileSync(join(dest,'index.html'), html)
console.log('Built standalone Liquid Glass preview', Buffer.byteLength(html), 'bytes')
// The account app shares the same gallery renderers and chunks as public pages.
const dashboard = read('dashboard.html')
if(!dashboard.includes('noindex')) throw new Error('Missing account route')
const dashboardUrl=new URL('/dashboard', process.env.SWAN_PUBLIC_ORIGIN || 'http://127.0.0.1:4186').href
const direct='<script>if(location.protocol==="file:")location.replace('+JSON.stringify(dashboardUrl)+'+location.hash)</script>'
writeFileSync(join(dest,'dashboard.html'), dashboard.replace('<head>','<head>'+direct))
console.log('Built account workspace', Buffer.byteLength(dashboard), 'bytes')

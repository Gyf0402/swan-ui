import { statSync } from 'node:fs'
import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig, type Plugin } from 'vite'

import { compactDirectory } from './scripts/compact-directory'
import { generateAiFiles } from './scripts/ai-files'
import { localizedDemos } from './scripts/localized-demos'
import { asyncGlass } from './scripts/async-glass'
import { PAGES } from './src/docs/content'
import { routes } from './src/site/collection/catalog'
import { readerPages } from './src/site/ai-pages'
import { LOCALES, SWAN_ORIGIN, localizedPath } from './src/site/i18n'

// Prerender and hydration must agree on whether the complete film is available.
const hasFilm = ['mp4', 'webp', ...LOCALES.map(locale => locale + '.vtt')].every(ext => {
  const file = statSync(join(import.meta.dirname, 'public/film/swan-ui.' + ext), { throwIfNoEntry: false })
  return file?.isFile() && file.size > 0
})

/** Shared page list for prerendering and the sitemap in all supported languages. */
const paths = LOCALES.flatMap((l) => ['/', '/docs', '/changelog', '/sponsors', '/404', '/sites', '/community', '/privacy', '/copyright', '/components/21st', ...routes, ...readerPages.map(key=>'/ai/'+key), ...PAGES.filter((p) => p.slug !== 'introduction').map((p) => `/docs/${p.slug}`)].map((p) => localizedPath(p, l)))

/** llms.txt, per-page Markdown, the shadcn registry and the skill reference (scripts/ai-files.ts). */
const aiFiles = (): Plugin => ({
  name: 'liquid-glass-ai-files',
  buildStart: () => generateAiFiles(),
  configureServer: () => generateAiFiles(),
})

export default defineConfig({
  define: {
    __SWAN_PUBLIC_ORIGIN__: JSON.stringify(SWAN_ORIGIN),
    __SWAN_HAS_FILM__: JSON.stringify(hasFilm),
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT ?? 0),
    strictPort: false,
  },
  resolve: { tsconfigPaths: true },
  // The mobile preview has its own React root. Keep shared rendering code
  // separate from the router entry so it never hydrates the iframe as a page.
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [{
                name: 'swan-render',
                test: /(?:node_modules[\\/]react-dom[\\/]|src[\\/]site[\\/]controls[\\/](?:hints|scroll|validation)\.tsx$)/,
              }],
            },
          },
        },
      },
    },
  },
  plugins: [
    compactDirectory(),
    aiFiles(),
    localizedDemos(),
    asyncGlass(),
    tailwindcss(),
    nitro({ rollupConfig: { external: [/^@sentry\//] } }),
    // Static site generation: every page in `paths` renders to real HTML under
    // `.output/public` and hydrates on the client. There is no server at runtime, so
    // components must keep `window`/`document` inside effects. `failOnError` fails the
    // build on error responses; scripts/verify-static-build.mjs catches render throws.
    tanstackStart({
      pages: [
        { path: '/dashboard', sitemap: { exclude: true } },
        { path: '/admin', sitemap: { exclude: true } },
        ...paths.map((path) => ({ path, ...(/\/(404|components\/21st)$/.test(path) && { sitemap: { exclude: true } }) })),
      ],
      prerender: {
        enabled: true,
        // `pages` above is the whole site. Following links added nothing to render, but every
        // link it met went into the sitemap: the changelog's #v… anchors and ?c= filters and
        // the .md files, 140 of its 178 addresses.
        crawlLinks: false,
        // /docs/button is written as docs/button.html, not docs/button/index.html: Cloudflare
        // Pages then serves the address the canonical link, the sitemap and the old domain's
        // redirects all name, instead of sending it on to /docs/button/. It also puts the 404
        // pages at /404.html and /tr/404.html, which is where Pages looks for them; without a
        // 404.html it answers every unknown address with the home page and a 200.
        autoSubfolderIndex: false,
        failOnError: true,
        filter: (page) => !page.path.includes('#') && !page.path.includes('?') && !page.path.endsWith('.md') && !page.path.endsWith('.txt') && !page.path.endsWith('.json'),
      },
      sitemap: { host: SWAN_ORIGIN },
    }),
    viteReact(),
  ],
})

// Use Shiki's JS engine inside the sandbox, without WebAssembly, network,
// or the multi-megabyte collection of unused editor grammars and themes.
import { createBundledHighlighter, createSingletonShorthands } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

const langs = {
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  python: () => import('shiki/langs/python.mjs'),
}
export const createHighlighter = createBundledHighlighter({
  engine: () => createJavaScriptRegexEngine(),
  langs: { ...langs, js:langs.javascript, ts:langs.typescript, sh:langs.shellscript, bash:langs.shellscript, shell:langs.shellscript },
  themes: {
    'github-dark': () => import('shiki/themes/github-dark.mjs'),
    'github-light': () => import('shiki/themes/github-light.mjs'),
    'github-dark-high-contrast': () => import('shiki/themes/github-dark-high-contrast.mjs'),
    'github-light-high-contrast': () => import('shiki/themes/github-light-high-contrast.mjs'),
  },
})
export const {codeToHtml} = createSingletonShorthands(createHighlighter)

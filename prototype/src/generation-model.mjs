import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { collection, entryPath } from '../../liquid-glass/src/site/collection/catalog.ts'
import { GLASS_AUTHOR } from '../../liquid-glass/src/site/i18n.ts'
import { projectIssue, writeProject } from '../../liquid-glass/src/site/space/lab-project.ts'
import { licenses, studioProject } from './studio-content.mjs'

export const digest = value => createHash('sha256').update(value).digest('hex')
export const locales = ['zh','en','ko','ja','tr']

// Only these MIT components are part of the mock's local reference library.
// Resolve filenames from the trusted build, never from a request or a draft.
const builtins = collection.filter(row => row.kind === 'glass' &&
  ['button','card','badge','input'].includes(row.id))
const paths = new Map(builtins.map(row => [row.id,
  new URL('../../liquid-glass/src/components/liquid-glass/glass-' + row.slug + '.tsx', import.meta.url)]))
const creator = id => typeof id === 'string' && /^sw-[a-f0-9]{20}$/.test(id)
// Keep the AI catalog's grant checks and limit this pilot to components.
const granted = work => work?.kind === 'component' && work.ai === true && !work.price && !work.hidden &&
  ['original','remix'].includes(work.origin) && work.license !== 'reference' && licenses.includes(work.license) &&
  ['code','html'].includes(work.format)
const describe = (row, locale) => paths.has(row.id)
  ? {id:row.id, title:row.title[locale] || row.title.en, author:GLASS_AUTHOR,
    license:'MIT', path:entryPath(row), edition:0}
  : {id:row.id, title:row.title, author:row.credit, license:row.license,
    path:'/community?item=' + row.id, edition:row.published}

export function references(publishing, locale) {
  return [...builtins, ...publishing.creations().filter(row => creator(row.id) && granted(row))]
    .filter(row => publishing.visible(row.id))
    .map(row => describe(row, locale))
}

export function reference(publishing, selection, check) {
  const {id, edition, locale} = selection
  const native = builtins.find(row => row.id === id)
  check((native || creator(id)) && publishing.visible(id), '材料未授权或已撤下。', 403)
  const row = native || publishing.creation(id)
  check(native || (granted(row) && row.id === id && row.code), '材料未授权或已撤下。', 403)
  const info = describe(row, locale)
  check(info.edition === edition, '材料版本已更新，请重新选择。', 409)
  const code = native ? readFileSync(paths.get(row.id), 'utf8') : row.code
  return {info, code, signature:digest(JSON.stringify([info,code]))}
}

// The model receives one explicitly selected component. Extract bounded values
// only. No imported module, original fragment, URL or name becomes executable.
function visualTokens(code) {
  const radius = code.match(/(?:border-radius\s*:\s*|rounded-\[)(\d{1,3})px/i)?.[1]
  const corners = radius ? Math.min(Number(radius), 48) : /rounded-full/.test(code) ? 999 : 12
  const accent = code.match(/#([\da-f]{6})\b/i)?.[1] || '3277d9'
  return {corners,accent}
}

export function mockSuggestion(projectCode, source, goal, check) {
  const project = studioProject(projectCode, check)
  const {corners,accent} = visualTokens(source.code)
  const rule = goal === 'focus'
    ? `:is(button, a, input, textarea, select, [tabindex]):focus-visible {
  outline: 3px solid color-mix(in srgb, #${accent} 55%, currentColor);
  outline-offset: 4px;
  border-radius: ${corners}px;
}
@media (forced-colors: active) {
  :focus-visible { outline-color: Highlight; }
}`
    : `:is(button, input, select, textarea) {
  border-radius: ${corners}px;
  padding: 0.65em 1.1em;
  border: 1px solid color-mix(in srgb, #${accent} 40%, currentColor);
  box-shadow: 0 3px 12px color-mix(in srgb, #${accent} 16%, transparent);
}`
  // Studio compiles every project stylesheet. Add one file, preserving all
  // existing files byte-for-byte, including an earlier suggestion.
  const taken = new Set(project.files.map(file => file.path.split('/')[0].toLowerCase()))
  let path = 'swan-suggestion.css'
  for (let n = 2; taken.has(path); n++) path = 'swan-suggestion-' + n + '.css'
  const file = {path, content:'/* Swan UI · ' + source.info.id + ' · ' + source.info.license + ' */\n' + rule + '\n'}
  const proposal = {entry:project.entry, files:[...project.files,file]}
  check(!projectIssue(proposal), '项目没有足够的文件或字符空间。', 400)
  return {code:writeProject(proposal), patch:{path, added:file.content}}
}

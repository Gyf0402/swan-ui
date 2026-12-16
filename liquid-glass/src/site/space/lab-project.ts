// Shared by Node's review / preview pipeline and the browser. Source projects
// live in the existing versioned code field, never in the public listing index.
export type SourceFile = { path:string; content:string }
export type Project = { entry:string; files:SourceFile[] }
export const sourceLimit=96000
export const projectLimit=128000
export const fileLimit=12
export const sourceAccept='.html,.htm,.css,.js,.mjs,.jsx,.ts,.tsx,.json,.zip'
const ext=/\.(?:html?|css|jsx?|mjs|tsx?|json)$/i
const label=/^[\p{L}\p{N}_@][\p{L}\p{M}\p{N}_.@ -]{0,63}$/u
export const htmlEntry=(path:string)=>/\.html?$/i.test(path)
export const validEntry=(path:string)=>/\.(?:html?|jsx?|mjs|tsx?)$/i.test(path)
export function validPath(path:string) {
  return typeof path==='string'&&path.length<=150&&path===path.normalize('NFC')&&ext.test(path)&&
    path.split('/').length<=8&&path.split('/').every(p=>label.test(p)&&!/[ .]$/.test(p)&&
      !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)|^(?:node_modules|package\.json|tsconfig\.json|jsconfig\.json|package-lock\.json|.*\.d\.ts)$/i.test(p))
}
// Keep relative imports intact. Ignore build output, dependency trees and
// project metadata. The caller only reads File contents after confirmation.
export function folderPath(raw:string) {
  const path=raw.split('/').slice(1).join('/').normalize('NFC')
  if(!validPath(path)||/(?:^|\/)(?:dist|build|coverage|out|vendor|target|__tests__|bower_components|__macosx)\//i.test(path))return ''
  // Match actual metadata names. Clock.tsx and CodeBlock.jsx are source files.
  if(/(?:^|\/)(?:npm-shrinkwrap|(?:yarn|pnpm|bun|package)-lock|(?:ts|js)config(?:\.[^/]+)?)\.json$/i.test(path))return ''
  if(/(?:^|\/)(?:[^/]+\.(?:config|spec|test|stories)|[^/]*credentials?|[^/]*secrets?|service-account[^/]*|firebase-adminsdk[^/]*)\.[^/.]+$/i.test(path))return ''
  return path
}
export function projectIssue({files,entry}:Project) {
  if(!Array.isArray(files)||!files.length||files.length>fileLimit)return 'count'
  if(typeof entry!=='string'||!validEntry(entry))return 'entry'
  let chars=0
  const seen=new Set<string>()
  for(const f of files){
    if(!f||!validPath(f.path))return 'filename'
    const key=f.path.toLowerCase()
    if(seen.has(key))return 'duplicate'
    seen.add(key)
    if(typeof f.content!=='string'||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(f.content))return 'binary'
    if((chars+=f.content.length)>sourceLimit)return 'tooBig'
  }
  // A file cannot also be a parent directory in a downloadable project.
  for(const path of seen){
    const parts=path.split('/')
    if(parts.some((_,i)=>i>0&&seen.has(parts.slice(0,i).join('/'))))return 'duplicate'
  }
  if(!files.some(f=>f.path===entry))return 'entry'
  if(writeProject({entry,files}).length>projectLimit)return 'tooBig'
  return null
}
export function writeProject({entry,files}:Project) {
  return JSON.stringify({swanStudio:1,entry,files:files.map(({path,content})=>({path,content}))})
}
export const isProjectCode=(source:string)=>/^\s*\{\s*"swanStudio"\s*:/.test(source)
export function readProject(source?:string|null):Project|null {
  if(!source||typeof source!=='string'||source.length>projectLimit||!isProjectCode(source))return null
  try{
    const data=JSON.parse(source)
    if(data?.swanStudio!==1||projectIssue(data))return null
    return {entry:data.entry,files:data.files.map(({path,content}:SourceFile)=>({path,content}))}
  }catch{return null}
}

export function primary(files:SourceFile[]){
  const names=files.map(f=>f.path)
  return names.find(s=>/^index\.html?$/i.test(s))??names.find(htmlEntry)??
    names.find(s=>/(?:^|\/)(?:main|index)\.(?:jsx?|mjs|tsx?)$/i.test(s))??
    names.find(s=>/(?:^|\/)app\.[tj]sx?$/i.test(s))??names.find(validEntry)??''
}
export function singleProject(content:string):Project{
  const entry=/^\s*(?:<!doctype\s+html|<(?:html|meta|style|div|section|body|head|article|main|button|span|script|header|footer|svg|p)\b)/i.test(content)
    ?'index.html':(/(?:^|\n)\s*(?:export |import )|<[A-Z]\w*\b|\bReact\b/.test(content)?'App.tsx':'main.js')
  return {entry,files:[{path:entry,content}]}
}

// Keep editor implementations independent of the persisted swanStudio format.
// Opening a standalone snippet never promotes it to a project until an explicit
// file operation. Never round-trip the untouched files through a textarea.
export interface EditorAdapter {
  open:(code:string,html:boolean)=>{project:Project;packed:boolean}
  serialize:(project:Project)=>{code:string}|{error:NonNullable<ReturnType<typeof projectIssue>>}
  replace:(project:Project,path:string,content:string)=>Project
}
export const editorAdapter:EditorAdapter={
  open(code,html){
    if(html)return {project:{entry:'index.html',files:[{path:'index.html',content:code}]},packed:false}
    const project=readProject(code)
    return {project:project??singleProject(code),packed:!!project}
  },
  serialize(project){
    const error=projectIssue(project)
    return error?{error}:{code:writeProject(project)}
  },
  replace(project,path,content){
    return {...project,files:project.files.map(f=>f.path===path?{...f,content}:f)}
  },
}

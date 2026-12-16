import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { compile } from 'tailwindcss'
import { compileProject, Problem } from './studio-project.mjs'

const require=createRequire(import.meta.url)
const hash=text=>createHash('sha256').update(text).digest('hex')
const runtimeCache=new Map()
let theme
const common=[
  "import * as R from 'react'",
  "import * as DOM from 'react-dom/client'",
  "import * as Core from 'react-dom'",
  "import * as J from 'react/jsx-runtime'",
  "import { clsx } from 'clsx'",
  "import { twMerge } from 'tailwind-merge'",
  "window.React=R",
  "const cn=(...args)=>twMerge(clsx(args))",
  "window.__studioRuntime={react:R,'react-dom/client':DOM,'react-dom':Core,'react/jsx-runtime':J,clsx:Object.assign(clsx,{clsx,default:clsx}),'tailwind-merge':{twMerge},'@/lib/utils':{cn,default:cn}}",
]
// The runtime build has a fixed entry, never the user's file tree or options.
// Only load the extra libraries if an allowed import is present.
function runtime(deps){
  if(!deps.length){
    const code='window.__studioRuntime=Object.create(null)'
    return {code,id:hash(code)}
  }
  const extra=[]
  if(deps.includes('motion/react')||deps.includes('framer-motion'))extra.push("import * as motion from 'motion/react'; Object.assign(window.__studioRuntime,{'motion/react':motion,'framer-motion':motion})")
  if(deps.includes('motion'))extra.push("import * as animate from 'motion'; window.__studioRuntime.motion=animate")
  if(deps.includes('lucide-react'))extra.push("import * as icons from 'lucide-react'; window.__studioRuntime['lucide-react']=icons")
  const tag=hash(extra.join('\n'))
  if(!runtimeCache.has(tag)){
    const task=build({stdin:{contents:[...common,...extra].join(';\n'),loader:'js',resolveDir:import.meta.dirname},
      bundle:true,write:false,legalComments:'inline',platform:'browser',target:'es2021',minify:true,
      format:'iife',logLevel:'silent',define:{'process.env.NODE_ENV':'"production"'}})
      .then(result=>{
        const code=result.outputFiles[0].text
        return {code,id:hash(code)}
      })
    runtimeCache.set(tag,task)
    task.catch(()=>runtimeCache.delete(tag))
  }
  return runtimeCache.get(tag)
}

async function utilities(files){
  // Build only ordinary utility tokens from class literals. Never process user
  // @config, @source, @plugin or arbitrary CSS as a Tailwind entry point.
  const values=new Set()
  for(const {path,content} of files){
    if(!/\.(?:html?|jsx?|mjs|tsx?)$/i.test(path))continue
    const literals=content.matchAll(/\b(?:className|class)\s*=\s*\{?\s*(["'\x60])([^\n"'\x60]{1,1300})\1/g)
    for(const [, ,body] of literals){
      for(const item of body.split(/\s+/)){
        if(values.size>=800)break
        if(/^[\w:/.\-#%[\]]{1,92}$/.test(item)&&!item.includes('//')&&!item.includes('@'))values.add(item)
      }
    }
  }
  if(![...values].some(v=>/^(flex|grid|block|hidden|relative|absolute|container|(?:bg|text|font|grid|items|justify|rounded|[mp][xytblr]?|gap|flex|w|h)-)/.test(v)))return ''
  theme??=readFileSync(require.resolve('tailwindcss/index.css'),'utf8')
  const builder=await compile(theme)
  return builder.build([...values])
}

// Only transferable data leaves this adapter. The host generates a fresh
// document, frame token and CSP nonce for each authorized request.
export async function buildProject(project) {
  try {
    const bundle=await compileProject(project)
    const [tailwind,kit]=await Promise.all([utilities(project.files),runtime(bundle.deps)])
    return {bundle,tailwind,kit}
  } catch (error) {
    if(error instanceof Problem)return {issue:error.issue}
    throw error
  }
}

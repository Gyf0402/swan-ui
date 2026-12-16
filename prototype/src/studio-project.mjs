import { posix } from 'node:path'
import { parse as html, serialize } from 'parse5'
import { parse } from '@babel/parser'
import { transform } from 'esbuild'
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping'
import { htmlEntry } from '../../liquid-glass/src/site/space/lab-project.ts'

// Only compile the caller's virtual files. Never pass user paths to a Node or
// esbuild resolver. Dependency names here point to a separate fixed runtime.
const imports = new Set(['react','react/jsx-runtime','react-dom','react-dom/client','motion','motion/react',
  'framer-motion','lucide-react','clsx','tailwind-merge','@/lib/utils'])
const exts=['.tsx','.ts','.jsx','.js','.mjs','.json','.css']
export class Problem extends Error{
  constructor(kind,file,line=1,column=1,message=''){
    super(kind)
    this.issue={kind,file,line,column,message:String(message).slice(0,240)}
  }
}

const nodeLine=n=>n?.sourceCodeLocation?.startLine??1
const external=/(?:^\/(?!\/)|^[.\p{L}\p{N}_@ -])/u
function resolvePath(from,spec,files,at,local=false) {
  if(!local&&imports.has(spec))return spec
  if(!external.test(spec)||/[#?\\:]|^\/\//.test(spec)||(!local&&!/^(\.\/|\.\.\/|@\/|\/)/.test(spec)))
    throw new Problem('module',from,at,1,spec)
  const target=spec.startsWith('/')?spec.slice(1):spec.startsWith('@/')?spec.slice(2):posix.join(posix.dirname(from),spec)
  const name=[target,...exts.flatMap(ext=>[target+ext,target+'/index'+ext])].find(key=>files.has(key))
  if(!name||htmlEntry(name))throw new Problem('module',from,at,1,spec)
  return name
}
function htmlParts(source,name,files) {
  const doc=html(source,{sourceCodeLocationInfo:true})
  const styles=[], scripts=[], parts=[]
  const forbidden=new Set(['iframe','object','embed','portal','base','noscript','frame','frameset','template',
    'foreignObject','animate','set','animateMotion','animateTransform','audio','video','source','track'])
  let count=0
  function visit(node,depth) {
    if(++count>2500 || depth>56)throw new Problem('large',name,nodeLine(node))
    const tag=node.tagName
    const line=nodeLine(node)
    if(['#comment','#documentType'].includes(node.nodeName))return false
    if(forbidden.has(tag))throw new Problem('unsafe',name,line,1,tag)
    const attr=k=>node.attrs?.find(a=>a.name===k)?.value
    if(tag==='meta'||tag==='title')return false
    if(tag==='link'){
      if(attr('rel')==='stylesheet'){
        const key=resolvePath(name,attr('href')||'',files,line,true)
        if(!/\.css$/i.test(key))throw new Problem('module',name,line,1,key)
        styles.push(key)
      }
      return false
    }
    if(tag==='script'||tag==='style'){
      const text=node.childNodes.map(n=>n.value).join('')
      if(tag==='style')parts.push(checkStyle(text,name,line))
      else if(attr('src')!==undefined) {
        const script=resolvePath(name,attr('src'),files,line,true)
        if(!/\.(?:[jt]sx?|mjs)$/i.test(script))throw new Problem('module',name,line,1,script)
        scripts.push(script)
      } else if(text.trim()) {
        if(!['module','text/javascript','application/javascript',undefined].includes(attr('type')))
          throw new Problem('unsafe',name,line,1,attr('type'))
        const key='#inline'+scripts.length+'.js'
        files.set(key,{path:key,content:text,ref:name,offset:(node.sourceCodeLocation?.startTag?.endLine||line)-1})
        scripts.push(key)
      }
      return false
    }
    if(tag==='input'&&['file','password','image'].includes(attr('type')?.toLowerCase()))throw new Problem('unsafe',name,line,1,'input')
    for(const {name:key,value} of node.attrs||[]){
      if(key==='style')checkStyle(value,name,line)
      if(/^on|^(?:action|formaction|srcset|srcdoc|autofocus|ping|target|is|nonce|http-equiv|download)$/i.test(key))
        throw new Problem('unsafe',name,line,1,key)
      if(key==='src'&&!/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(value)||
        key==='href'&&!value.startsWith('#'))throw new Problem('remote',name,line,1,key)
    }
    if(node.childNodes)node.childNodes=node.childNodes.filter(n=>visit(n,depth+1))
    return true
  }
  visit(doc,0)
  const body=doc.childNodes.find(n=>n.tagName==='html')?.childNodes.find(n=>n.tagName==='body')
  const markup=body?serialize(body):''
  const bodyClass=body?.attrs?.find(a=>a.name==='class')?.value||''
  const bodyStyle=body?.attrs?.find(a=>a.name==='style')?.value||''
  if(body?.attrs?.some(a=>a.name==='id'))throw new Problem('unsafe',name,nodeLine(body),1,'body id')
  return {markup,bodyClass,bodyStyle,parts,scripts,styles}
}
function checkStyle(text,file,line=1){
  if(/@import|@font-face|url\(\s*(['"]?)(?![#'"]|data:image\/(?:png|jpe?g|gif|webp);base64,)|<\s*\/?\s*(?:script|style)|(?:image-set|expression|paint)\s*\(/i.test(text))
    throw new Problem('remote',file,line,1,'CSS')
  return text
}

// Give common accidental loops a finite budget. This protects the editing
// experience; the actual trust boundary is the script-only opaque iframe.
const loops=new Set(['ForStatement','ForInStatement','ForOfStatement','WhileStatement','DoWhileStatement'])
const functions=new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod'])
const blocked=new Set(['open','fetch','XMLHttpRequest','WebSocket','WebTransport','EventSource','sendBeacon','Worker','SharedWorker',
  'importScripts','eval','Function','WebAssembly','location','parent','top','opener','postMessage','cookie','indexedDB','localStorage',
  'sessionStorage','navigator','documentURI','defaultView','window.open','RTCPeerConnection','webkitRTCPeerConnection'])
function guard(source,map,file,offset){
  const ast=parse(source,{sourceType:'script',allowReturnOutsideFunction:false,createImportExpressions:true})
  const edits=[],references=[],positions=Object.create(null)
  const lookup=line=>{
    if(!positions[line]){
      const column=firstColumn[line-1]||0
      const start=originalPositionFor(map,{line,column,bias:-1})
      const {line:original}=start.line?start:originalPositionFor(map,{line,column,bias:1})
      positions[line]=(original||1)+offset
    }
    return positions[line]
  }
  const firstColumn=source.split('\n').map(v=>Math.max(0,v.search(/\S/)))
  const stack=[[ast,0,null]]
  // "open", "top", and "parent" are also common local UI state names. Keep
  // browser globals unavailable without rejecting locally declared bindings.
  const localNames=new Set(),ambiguous=new Set(['open','top','parent'])
  const remember=binding=>{
    if(!binding)return
    if(binding.type==='Identifier'&&ambiguous.has(binding.name))localNames.add(binding.name)
    else if(binding.type==='ArrayPattern')binding.elements.forEach(remember)
    else if(binding.type==='ObjectPattern')binding.properties.forEach(p=>remember(p.value||p.argument))
    else if(binding.type==='AssignmentPattern')remember(binding.left)
  }
  const globals=[]
  let visited=0
  while(stack.length){
    const [n,level,owner]=stack.pop()
    if(!n||typeof n!=='object'||typeof n.type!=='string')continue
    if(level>200||++visited>56000)throw new Problem('large',file)
    const line=n.loc?.start.line||1
    if(n.type==='VariableDeclarator')remember(n.id)
    if(n.params)for(const binding of n.params)remember(binding)
    if(n.type==='ImportExpression'||n.type==='Import')
      throw new Problem('dynamic',file,lookup(line))
    if(n.type==='Identifier'){
      if(n.name==='__swanGuard'||n.name==='__swanGuardInput')throw new Problem('unsafe',file,lookup(line),1,n.name)
      const property=owner?.type==='ObjectProperty'&&owner.key===n&&!owner.computed
      const member=owner?.type==='MemberExpression'||owner?.type==='OptionalMemberExpression'
      const propertyStyle=member&&n===owner.property&&!owner.computed
      if(n.name==='require'&&owner?.type==='CallExpression'&&owner.callee===n){
        const [arg]=owner.arguments
        if(owner.arguments.length!==1||arg.type!=='StringLiteral')throw new Problem('dynamic',file,lookup(line))
        references.push({path:arg.value,line:lookup(line)})
      } else if(n.name==='require'&&!property&&!propertyStyle)throw new Problem('dynamic',file,lookup(line))
      if(blocked.has(n.name)&&!property){
        if(!ambiguous.has(n.name))throw new Problem('unsafe',file,lookup(line),1,n.name)
        if(!propertyStyle)globals.push([n.name,line])
      }
    }
    if(loops.has(n.type)){
      const statement=n.body
      edits.push([statement.start,'{__swanGuard();'],[statement.end,'}'])
    }
    if(functions.has(n.type)&&n.kind!=='constructor'&&n.body){
      if(n.body.type==='BlockStatement'){
        const at=n.body.directives?.length?n.body.directives.at(-1).end:n.body.start+1
        edits.push([at,'__swanGuard();'])
      }else{
        edits.push([n.body.start,'(__swanGuard(),'],[n.body.end,')'])
      }
    }
    for(const [key,child] of Object.entries(n)){
      if(['loc','start','end','type','extra','comments','trailingComments','leadingComments'].includes(key))continue
      if(Array.isArray(child))for(const entry of child)stack.push([entry,level+1,n])
      else if(child&&typeof child==='object')stack.push([child,level+1,n])
    }
  }
  for(const [name,line] of globals)if(!localNames.has(name))throw new Problem('unsafe',file,lookup(line),1,name)
  let code='',at=0
  for(const [index,value] of edits.sort((a,b)=>a[0]-b[0])){
    code+=source.slice(at,index)+value
    at=index
  }
  const lines=firstColumn.map((_,i)=>lookup(i+1))
  // A single pasted React function often lacks an export. Mount a named
  // component only if no exports or explicit root render were provided.
  const component=ast.program.body.flatMap(n=>{
    if(n.type==='FunctionDeclaration')return [n.id?.name]
    if(n.type==='VariableDeclaration')return n.declarations.filter(d=>
      d.init?.type==='ArrowFunctionExpression'||d.init?.type==='FunctionExpression').map(d=>d.id?.name)
    return []
  }).filter(key=>/^[A-Z][\w$]*$/.test(key))
  const main=component.find(key=>key==='App'||key==='Demo')||component[0]
  const fallback=main&&references.some(r=>r.path==='react/jsx-runtime')&&!/\bmodule\.exports\b|\.render\s*\(/.test(source)
    ?'\nmodule.exports.default='+main+';':''
  return {code:code+source.slice(at)+fallback,references,lines}
}
function compilerError(err,file,offset) {
  if(err instanceof Problem)return err
  const issue=err.errors?.[0]
  return new Problem('syntax',file,(issue?.location?.line||err.loc?.line||1)+offset,
    (issue?.location?.column||err.loc?.column||0)+1,issue?.text||'')
}

async function script(input){
  const {path,content,ref=path,offset=0}=input
  const ext=path.split('.').at(-1).toLowerCase()
  const loader=ext==='ts'?'ts':ext==='tsx'?'tsx':'jsx'
  try{
    // transform() takes only a string, never a project path or an entry point
    // on the server's filesystem. External source maps are deliberately ignored.
    const source=content.replace(/\/\/[#@]\s*source(?:Mapping)?URL\s*=.*$/gm,'')
    const result=await transform(source,{loader,format:'cjs',sourcefile:'source.'+loader,platform:'browser',
      target:'es2021',logLevel:'silent',legalComments:'none',jsx:'automatic',sourcemap:'external',sourcesContent:false,
      tsconfigRaw:{compilerOptions:{jsx:'react-jsx'}},define:{'process.env.NODE_ENV':'"production"'}})
    return guard(result.code,new TraceMap(result.map),ref,offset)
  }catch(error){throw compilerError(error,ref,offset)}
}
export async function compileProject(project) {
  const {entry}=project
  const files=new Map(project.files.map(f=>[f.path,f]))
  const markup=htmlEntry(entry)
    ?htmlParts(files.get(entry).content,entry,files)
    :{markup:'',bodyClass:'',bodyStyle:'',parts:[],scripts:[entry],styles:[]}
  const deps=new Set(),modules=[],css=[]
  if(files.size>26)throw new Problem('large',entry)
  // In a small studio project a stylesheet dropped next to the entry should
  // work with or without an explicit link. Duplicate imports are deduplicated.
  const styles=[...new Set([...markup.styles,...project.files.filter(f=>/\.css$/i.test(f.path)).map(f=>f.path)])]
  for(const key of styles){
    const content=checkStyle(files.get(key).content,key)
    try{
      css.push((await transform(content,{loader:'css',logLevel:'silent',legalComments:'none'})).code)
    }catch(error){throw compilerError(error,key,0)}
  }
  const todo=new Set(markup.scripts)
  if(htmlEntry(entry)&&!todo.size){
    const key=project.files.find(f=>/(?:^|\/)(?:main|index|app)\.(?:[jt]sx?|mjs)$/i.test(f.path))?.path
    if(key){todo.add(key);markup.scripts.push(key)}
  }
  for(const key of todo){
    const input=files.get(key)
    const path=input.ref||key
    const paths=Object.create(null)
    let result
    if(/\.json$/i.test(key)){
      try{JSON.parse(input.content)}catch{throw new Problem('syntax',path)}
      result={code:'module.exports=JSON.parse('+JSON.stringify(input.content)+')',lines:[1],references:[]}
    }else if(/\.css$/i.test(key))result={code:'',lines:[1],references:[]}
    else result=await script(input)
    for(const ref of result.references){
      const target=resolvePath(path,ref.path,files,ref.line)
      paths[ref.path]=target
      if(imports.has(target))deps.add(target)
      else todo.add(target)
    }
    if(markup.scripts.includes(key)&&/\b(?:module\.exports|exports\.|React\.)/.test(result.code))deps.add('react')
    modules.push({key,path,paths,lines:result.lines,code:result.code})
  }
  if(modules.reduce((n,m)=>n+m.code.length,0)>460000)throw new Problem('large',entry)
  return {entry,markup,modules,css:[...css,...markup.parts].join('\n'),deps:[...deps]}
}

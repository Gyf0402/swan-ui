// Inspect declarations only. No source is imported or executed in Node. The
// small schema sent to the isolated demo describes required example inputs.
import {parse} from '@babel/parser'
const key=n=>n?.name||n?.value
const denied=new Set(['constructor','prototype','__proto__','dangerouslySetInnerHTML','ref','innerHTML','key'])
const safe=k=>typeof k==='string'&&/^[a-zA-Z_$][\w$]{0,50}$/.test(k)&&!denied.has(k)
const members=new Set(['TSPropertySignature','TSMethodSignature'])
// Optional content is a second pass for otherwise empty primitives only.
// Never pass it blindly to widgets that already have working defaults.
const contentKey=/^(?:children|data|src|images|items|slides|text|title|label|value|placeholder|caption|description|words|options|links|suggestions|content|message|tags|progress|percent|defaultOpen|icon|image|name|avatars|steps|lines|on[A-Z].*)$/
const demoArrayKey=/^(?:data|categories|series|datasets|points|metrics|slices|rows|columns|items|options|steps|tasks|messages|quotes|testimonials|links|tabs|logos|features|cards|images|slides|words|lines|values|tags|levels)$/
const emptyDefault=n=>n?.type==='ArrayExpression'&&n.elements.length===0||
  n?.type==='ObjectExpression'&&n.properties.length===0||n?.type==='Identifier'&&n.name==='undefined'
function infer(source,fallback) {
  const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx','decorators-legacy'],errorRecovery:true}).program.body
  const types=new Map(),values=new Map(),names=new Map()
  const signature=Object.create(null)
  for(const raw of ast){
    const n=raw.declaration||raw
    const k=key(n.id)
    if(n.type==='TSTypeAliasDeclaration')types.set(k,n.typeAnnotation)
    if(n.type==='TSInterfaceDeclaration')types.set(k,n.body)
    if(n.type==='FunctionDeclaration'){
      if(k)values.set(k,n)
      if(raw.type==='ExportDefaultDeclaration')values.set('default',n)
    }
    if(n.type==='VariableDeclaration')for(const v of n.declarations)values.set(key(v.id),v)
    if(raw.type==='ExportDefaultDeclaration'){
      if(n.type==='Identifier')names.set('default',key(n))
      else if(n.type!=='FunctionDeclaration')values.set('default',n)
    }
    if(raw.type==='ExportNamedDeclaration')for(const v of raw.specifiers)names.set(key(v.exported),key(v.local))
  }
  let budget=0
  const shape=(n,depth=0)=>{
    if(!n||depth>11||budget++>430)return '?'
    const sub=v=>shape(v,depth+1)
    switch(n.type){
      case 'TSTypeAnnotation':case 'TSParenthesizedType':case 'TSTypeOperator':return shape(n.typeAnnotation,depth)
      case 'TSArrayType':return [sub(n.elementType)]
      case 'TSTupleType':return [sub(n.elementTypes[0])]
      case 'TSStringKeyword':return 'text'
      case 'TSBooleanKeyword':return 'bool'
      case 'TSNumberKeyword':return 'num'
      case 'TSLiteralType':return typeof n.literal.value==='string'&&/^[\w -]{1,46}$/.test(n.literal.value)?'='+n.literal.value:'?'
      case 'TSCallSignatureDeclaration':case 'TSFunctionType':case 'TSMethodSignature':return 'fn'
      case 'TSUnionType':{
        const normalized=n.types.map(sub)
        return normalized.find(k=>k==='text'||k==='num')||normalized.find(k=>k!=='?')||'?'
      }
      case 'TSIntersectionType':{
        const fields=n.types.map(sub).filter(x=>typeof x==='object'&&!Array.isArray(x))
        return fields.length?Object.assign(Object.create(null),...fields):'?'
      }
      case 'TSTypeReference':{
        const name=key(n.typeName.right||n.typeName)
        const args=n.typeParameters?.params||n.typeArguments?.params||[]
        if(name==='Array'||name==='ReadonlyArray')return [sub(args[0])]
        if(['Partial','Readonly','Omit','Pick','PropsWithChildren','Required'].includes(name))return sub(args[0])
        if(/^(ReactNode|ReactElement|Element|JSXElement)$/.test(name))return 'element'
        if(/(Icon|ComponentType|ElementType)$/.test(name||''))return 'glyph'
        if(name==='Date')return 'date'
        if(types.has(name))return sub(types.get(name))
        break
      }
      case 'TSTypeLiteral':case 'TSInterfaceBody':{
        const obj=Object.create(null)
        for(const m of (n.members||n.body||[]).slice(0,32)){
          const k=key(m.key)
          if(!safe(k)||!members.has(m.type)||m.optional&&(!fallback||depth>3||!contentKey.test(k)))continue
          obj[k]=sub(m.type==='TSMethodSignature'?m:m.typeAnnotation)
        }
        return obj
      }
    }
    return '?'
  }
  for(const [alias,name] of names)if(values.has(name))values.set(alias,values.get(name))
  for(const [name,decl] of values){
    if(!safe(name)||!(/^[A-Z]/.test(name)||name==='default'))continue
    let fn=decl.init||decl
    const declArgs=decl.id?.typeAnnotation?.typeAnnotation
    let ref=declArgs?.typeParameters?.params?.[0]||declArgs?.typeArguments?.params?.[0]
    for(let i=0;i<4&&fn;i++){
      if(fn.type==='CallExpression'){
        const generics=fn.typeParameters?.params||fn.typeArguments?.params
        if(generics?.length)ref=generics.at(-1)
        fn=fn.arguments[0]
      }else if(fn.type==='Identifier'){
        const v=values.get(fn.name)
        fn=v?.init||v
      }else break
    }
    if(!fn?.params)continue
    const param=fn.params[0]?.left??fn.params[0]
    const type=param?.typeAnnotation?.typeAnnotation||ref
    const schema=shape(type)
    const fields=schema&&typeof schema==='object'&&!Array.isArray(schema)?schema:Object.create(null)
    if(param?.type==='ObjectPattern'){
      for(const prop of param.properties){
        const k=key(prop.key)
        if(!safe(k))continue
        if(prop.value?.type==='AssignmentPattern'){
          // `data = []` often means "an example must provide chart rows", not
          // "this is an intentional empty state". Keep only typed, clearly
          // data-shaped fields so ordinary style defaults remain untouched.
          const keepDemo=emptyDefault(prop.value.right)&&demoArrayKey.test(k)&&fields[k]!==undefined
          if(!keepDemo){delete fields[k];continue}
        }
        else if(fallback&&contentKey.test(k)&&!fields[k])fields[k]='?'
        else if(!type||schema==='?') {
          // Do not override optional, stylistic props when a declaration is absent.
          if(/^(children|images|items|slides|logos|data|features|cards|links|tabs|text|words|title|message|quotes|label|options|steps|testimonials|src|image|messages|rows|columns|content|values|value|tasks|tags|on[A-Z].*)$/.test(k))
            fields[k]='?'
        }
      }
    }
    if(fallback&&param&&Object.keys(fields).length<30&&/\b(?:props|rest)\.children\b/.test(source.slice(fn.start,fn.end))){
      fields.children??='element'
    }
    if(Object.keys(fields).length)signature[name]=fields
    if(++budget>430)break
  }
  return signature
}
export function requiredInputs(item,fallback=false){
  const slug=item.sourceId?.split('/').pop()
  const candidates=item.files.filter(f=>(/\.[jt]sx?$/.test(f.path)||!f.path.split('/').at(-1).includes('.'))&&!f.path.endsWith('.d.ts'))
  const file=candidates.find(f=>f.path.split('/').pop().replace(/\.[jt]sx?$/,'')===slug)||candidates[0]
  if(!file||file.content.length>280000)return {}
  try{
    const schema=infer(file.content,fallback)
    return JSON.stringify(schema).length>10500?{}:schema
  }catch{return {}}
}

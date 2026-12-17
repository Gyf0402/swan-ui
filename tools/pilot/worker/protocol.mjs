import schema from '../../../packages/contracts/compiler/v1.schema.json' with {type:'json'}

// A small reader for the closed JSON shapes used by v1. All fields are
// required. The extra checks below need context beyond a single field.
function matches(rule,value){
  if(rule.$ref)return matches(schema.$defs[rule.$ref.slice('#/$defs/'.length)],value)
  if(rule.oneOf)return rule.oneOf.filter(option=>matches(option,value)).length===1
  if(Object.hasOwn(rule,'const'))return value===rule.const
  if(rule.enum)return rule.enum.includes(value)
  switch(rule.type){
    case 'integer':
      return Number.isSafeInteger(value)&&value>=rule.minimum&&value<=rule.maximum
    case 'string':
      return typeof value==='string'&&value.isWellFormed()&&
        (!rule.maxLength||Array.from(value).length<=rule.maxLength)&&
        (!rule.pattern||new RegExp(rule.pattern,'u').test(value))
    case 'array':
      return Array.isArray(value)&&value.length>=(rule.minItems??0)&&
        Object.keys(value).length===value.length&&value.every(item=>matches(rule.items,item))
    case 'object':
      return value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype&&
        Object.keys(value).length===rule.required.length&&
        rule.required.every(key=>Object.hasOwn(value,key)&&matches(rule.properties[key],value[key]))
    default:
      return false
  }
}

export function check(condition){
  if(!condition)throw new TypeError('Invalid compiler frame')
}

export function validateFrame(frame){
  check(matches(schema,frame))
  const {kind,message}=frame
  if(message.type==='dependency'||message.type==='dependencyResult')check(kind==='snapshot')
  if(message.type==='compile'){
    const {entry,files,dependencies}=message
    check(files.some(file=>file.path===entry))
    check(new Set(files.map(file=>file.path.toLowerCase())).size===files.length)
    check(kind==='snapshot'||dependencies.length===0)
    check(new Set(dependencies.map(dep=>dep.ref)).size===dependencies.length)
    check(new Set(dependencies.map(dep=>dep.name)).size===dependencies.length)
    for(const dep of dependencies)check((dep.group==='alias')===dep.name.startsWith('@/'))
  }
  return frame
}

const messages={
  busy:'工作台正在编译其他项目，请稍后重试。',
  timeout:'预览编译超时，请稍后重试。',
  unavailable:'预览编译暂不可用，请稍后重试。',
}

// Expected public behavior only. No HTTP handler, frame generation or CSP.
export function previewFailure(frame){
  const {kind,message}=validateFrame(frame)
  const {type,status,issue}=message
  check(type==='result'&&status!=='ok')
  if(kind==='snapshot')return {status:200,frameEvent:{type:'swan:unavailable',reason:'compile'}}
  if(status==='issue')return {status:200,body:{issue}}
  return {
    status:status==='busy'?429:503,
    headers:{'Retry-After':'1'},
    body:{error:messages[status]},
  }
}

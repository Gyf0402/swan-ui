// Support the declarative subset of registry-item themes in the sandbox.
// Never load a Tailwind configuration, plugin or JavaScript from the registry.
const map=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.entries(x).slice(0,256):[]
const ident=s=>/^[A-Za-z_][\w-]{0,80}$/.test(s)
const dash=s=>s.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())
const scalar=v=>(typeof v==='string'||typeof v==='number')&&String(v).length<1400&&!/[;{}<>\\@]|\/\*|url\s*\(|image-set\s*\(/i.test(v)
const props=o=>map(o).filter(([k,v])=>(ident(k)||k.startsWith('--')&&ident(k.slice(2)))&&scalar(v))
  .map(([k,v])=>(k.startsWith('--')?k:dash(k))+':'+v+';').join('')
const declaration=(sel,input)=>{
  const body=props(input)
  return body?sel+'{'+body+'}':''
}
const frames=(name,block)=>{
  if(!ident(name))return ''
  const steps=map(block).filter(([t])=>t.length<140&&t.split(',').every(s=>/^(?:from|to|[0-9]{1,3}(?:\.[0-9]+)?%)$/.test(s.trim())))
    .map(([t,v])=>declaration(t,v)).join('')
  return steps?'@keyframes '+name+'{'+steps+'}':''
}
const variables=input=>Object.fromEntries(map(input).map(([k,v])=>[k.startsWith('--')?k:'--'+k,v]))
export function registryStyles(item) {
  const file=item.files.find(f=>f.path==='registry-config.json')
  if(!file||file.content.length>200000)return ''
  let data
  try{data=JSON.parse(file.content)}catch{return ''}
  if(!data||typeof data!=='object')return ''
  const css=[],ext=data.tailwind?.config?.theme?.extend||{}
  const animate=new Map(map(ext.animation))
  const colors=new Map(map(ext.colors))
  const theme=variables(data.cssVars?.theme)
  for(const [k,v] of Object.entries(theme)) {
    if(k.startsWith('--animate-'))animate.set(k.slice(10),v)
    if(k.startsWith('--color-'))colors.set(k.slice(8),v)
  }
  css.push(declaration(':root',{...theme,...variables(data.cssVars?.light)}),declaration('.dark',variables(data.cssVars?.dark)))
  for(const [name,body] of map(ext.keyframes))css.push(frames(name,body))
  for(const [name,body] of map(data.css)) {
    if(name.startsWith('@keyframes '))css.push(frames(name.slice(11).trim(),body))
    else if(/^(?::root|\.[\w-]+)(?:::(?:before|after))?$/.test(name))css.push(declaration(name,body))
  }
  for(const [name,v] of animate)if(ident(name)&&scalar(v))css.push(declaration('.animate-'+name,{animation:v}))
  for(const [name,v] of colors)if(ident(name)&&scalar(v)){
    for(const [base,key] of [['bg','background-color'],['text','color'],['border','border-color'],['fill','fill'],['stroke','stroke']]){
      css.push(declaration('.'+base+'-'+name,{[key]:v}))
    }
  }
  const result=css.join('\n')
  return result.length<280000?result:''
}

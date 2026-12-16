import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Local Latin faces keep the layout stable even where Google Fonts isn't reachable.
// Only include weights/families referenced by the scene. Never rewrite its raw source.
const faces=new Map()
for(const name of ['DM Sans','Inter','Manrope','Montserrat','Outfit','Plus Jakarta Sans','Roboto','Sora','Space Grotesk','Anton','Poppins']){
  const slug=name.toLowerCase().replaceAll(' ','-')
  const variable=!['anton','poppins'].includes(slug)
  const folder=join(import.meta.dirname,'../node_modules',variable?'@fontsource-variable':'@fontsource',slug,'files')
  const weights=variable?['wght']:slug==='anton'?['400']:['400','600','700']
  const rules=weights.map(weight=>{
    const data=readFileSync(join(folder,slug+'-latin-'+weight+'-normal.woff2')).toString('base64')
    return '@font-face{font-family:"'+name+'";font-style:normal;font-weight:'+(variable?'100 900':weight)+';font-display:swap;src:url(data:font/woff2;base64,'+data+') format("woff2")}'
  })
  faces.set(name.toLowerCase(),rules.join('\n'))
}

export function localFonts(source) {
  if (!/fonts\.googleapis\.com|@font-face|font-family\s*:/.test(source)) return source
  const used=new Set()
  function remaining(url) {
    try{
      const params=new URL(url.replaceAll('&amp;','&')).searchParams
      const names=params.getAll('family').flatMap(v=>v.split('|')).map(s=>s.split(':')[0].toLowerCase())
      for (const name of names) if (faces.has(name)) used.add(name)
      return names.length===0 || names.some(n=>!faces.has(n))
    }catch{return true}
  }
  let output=source.replace(/<link\b[^>]*?\bhref=['"](https:\/\/fonts\.googleapis\.com\/css[^'"]*)['"][^>]*?>/gi,(tag,url)=>remaining(url)?tag:'')
  output=output.replace(/@import\s+(?:url\(\s*)?['"](https:\/\/fonts\.googleapis\.com\/css[^'"]*)['"]\s*\)?\s*;/gi,(original,url)=>remaining(url)?original:'')
  if (used.size===0) return source
  const css='<style>'+[...used].map(name=>faces.get(name)).join('\n')+'</style>'
  return output.replace(/<\/head>|<\/style>/i,tag=>tag==='</style>'?tag+css:css+tag)
}

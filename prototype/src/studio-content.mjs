import { parseFragment } from 'parse5'
import { domainToUnicode } from 'node:url'
import { previewScroll } from './preview-scroll.mjs'
import { categories } from '../../liquid-glass/src/site/collection/classify.ts'
import { isProjectCode, projectLimit, readProject, singleProject } from '../../liquid-glass/src/site/space/lab-project.ts'

export const limits={source:48000, payload:3900000, draft:50, pending:6}
export const kinds=['component','site','inspiration']
export const origins=['original','remix','find']
export const licenses=['reference','MIT','Apache-2.0','CC BY 4.0','CC0']
export const formats=['html','code','link']

export function studioProject(code,check) {
  check(typeof code==='string'&&!!code.trim()&&code.length<=projectLimit,'请提供有效的项目文件。')
  const record=isProjectCode(code)
  const project=record?readProject(code):singleProject(code)
  check(project&&(record||code.length<=limits.source),'请检查文件名、入口、大小和项目格式。')
  return project
}

// Browser previews are passive, opaque documents. They have no scripts, links,
// form submissions, external resources or access to the embedding page.
export const previewPolicy="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'self'; sandbox"
const plainTags=new Set(('main section div article aside header footer nav h1 h2 h3 h4 h5 h6 p b strong em span small a i u label input button select option textarea br hr ul ol li figure figcaption code pre kbd time s mark del sub sup summary details progress meter table tbody thead tfoot tr td th caption blockquote cite dl dt dd address style svg g path circle ellipse line rect polyline polygon defs linearGradient radialGradient stop mask clipPath text tspan title desc').split(' '))
const plainAttributes=new Set(('id class title aria-label aria-hidden role dir lang style name placeholder value type for readonly disabled checked selected multiple min max step rows cols open tabindex width height viewBox fill color fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity clip-path clip-rule mask transform opacity d x y cx cy r rx ry x1 x2 y1 y2 points offset stop-color stop-opacity gradientUnits preserveAspectRatio text-anchor font-size font-weight').split(' '))
const escape=(s)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const forbiddenCSS=/(?:@import|@font-face|(?:image-set|expression|paint)\s*\(|url\s*\((?!\s*(["']?)#[\w.:-]+\1\s*\))|<\/?style|\\(?:[0-9a-f]{1,6}|[\n\r]))/i
export function previewDocument(code,check) {
  check(typeof code==='string' && code.trim() && code.length<=limits.source,'请提供不超过 48,000 字符的 HTML 和 CSS')
  const parsed=parseFragment(code)
  let total=0, elements=0
  const build=(node,level)=>{
    check(++total<=1400 && level<46,'预览层级或节点过多，请精简代码')
    const tag=node.tagName
    if (node.nodeName==='#comment') return ''
    if (node.nodeName==='#text') return escape(node.value)
    check(plainTags.has(tag),'预览仅支持 HTML、内联 SVG 和 CSS，请移除不支持的标签或改用源码加封面。')
    if (tag==='style') {
      const css=node.childNodes.map(n=>n.value).join('')
      check(!forbiddenCSS.test(css),'预览不加载外部样式、图片或字体，请使用本地样式。')
      return '<style>'+css+'</style>'
    }
    elements++
    const attrs=[]
    for (const {name,value,namespace} of node.attrs) {
      check(!namespace && (plainAttributes.has(name)||/^data-[a-z0-9-]+$/.test(name)), '预览含不支持的属性，请移除跳转和事件，或使用源码加封面。')
      if (['style','fill','stroke','mask','clip-path'].includes(name)) check(!forbiddenCSS.test(value),'预览不加载外部资源')
      if (tag==='input' && name==='type') check(/^(?:text|radio|checkbox|range|button|number|date|search|color)$/i.test(value),'不支持此输入框类型')
      if (name==='tabindex') continue
      attrs.push(name+'="'+escape(value)+'"')
    }
    const start='<'+tag+(attrs.length?' '+attrs.join(' '):'')+'>'
    if (['br','hr','input'].includes(tag)) return start
    return start+node.childNodes.map(n=>build(n,level+1)).join('')+'</'+tag+'>'
  }
  const body=parsed.childNodes.map(n=>build(n,0)).join('')
  check(elements>0,'请添加可见的 HTML 元素')
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+previewPolicy.split('; frame-ancestors')[0]+'"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    previewScroll+'<style>*,*:before,*:after{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:system-ui,sans-serif}body{min-height:100vh;display:grid;place-items:center;background:#f3f4f6}button,input{font:inherit}</style></head><body>'+
    body+'<style>@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}</style></body></html>'
}

// Only accept a bounded, flattened RGB/RGBA PNG produced by the upload form.
// Never persist the original bytes, metadata, or a client-provided image URL.
export function canvasPngSize(bytes,check) {
  check(bytes.length>=50 && bytes.toString('hex',0,8)==='89504e470d0a1a0a' &&
    bytes.readUInt32BE(8)===13 && bytes.toString('ascii',12,16)==='IHDR','封面文件无效。')
  const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20)
  check(bytes[24]===8 && [2,6].includes(bytes[25]),'封面格式无效，请重新选择。')
  // Reject animation and compressed ancillary chunks before handing bytes to the decoder.
  for(let i=8;i<bytes.length;) {
    check(i+12<=bytes.length,'封面文件无效。')
    const size=bytes.readUInt32BE(i), tag=bytes.toString('latin1',i+4,i+8)
    check(i+12+size<=bytes.length && (i===8||['IDAT','IEND','sBIT','sRGB','gAMA','cHRM','pHYs','cICP'].includes(tag)), '封面包含不支持的内容。')
    i+=12+size
    if (tag==='IEND') {
      check(size===0&&i===bytes.length,'封面文件无效。')
      return [w,h]
    }
  }
  check(false,'封面文件无效。')
}

export async function canvasWebp(bytes,w,h,check) {
  const {createCanvas,loadImage}=await import('@napi-rs/canvas')
  try {
    const image=await loadImage(bytes)
    if (image.width!==w || image.height!==h) throw Error()
    const canvas=createCanvas(w,h)
    canvas.getContext('2d').drawImage(image,0,0)
    return await canvas.encode('webp',90)
  } catch { check(false,'无法读取封面，请重新选择图片。') }
}

export async function cleanCover(input,check) {
  if (input===undefined || input===null) return input
  check(typeof input==='string' && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(input) && input.length<3500000,'请重新选择封面。')
  const bytes=Buffer.from(input.slice(22),'base64')
  const [w,h]=canvasPngSize(bytes,check)
  check(w>=80 && h>=50 && w<=960 && h<=600,'封面尺寸无效，请重新选择。')
  return canvasWebp(bytes,w,h,check)
}

function link(value,check) {
  if (!value) return ''
  const u=URL.canParse(value)?new URL(value):null
  check(u && u.protocol==='https:' && !u.port && !u.username && !u.password &&
    u.hostname.includes('.') && !/^(?:\d+\.){3}\d+$/.test(u.hostname) &&
    !/\.(?:local|internal|localhost|lan)\.?$/i.test(u.hostname),'来源请填公开的 HTTPS 网页地址。')
  return u.href
}

function sourceLength(source) {
  if (!source) return 0
  let readable=source
  if (URL.canParse(source)) {
    const url=new URL(source)
    // IDNA and the optional root slash can expand previously accepted input.
    readable=url.protocol+'//'+domainToUnicode(url.hostname)+
      (url.pathname==='/'?'':url.pathname)+url.search+url.hash
  }
  // Decode each UTF-8 sequence separately. A malformed escape must not stop
  // adjacent valid Chinese text from being counted as its readable characters.
  return readable.replace(/%(?:[0-7][\da-f]|[cd][\da-f]%[89ab][\da-f]|e[\da-f](?:%[89ab][\da-f]){2}|f[0-4](?:%[89ab][\da-f]){3})/gi,encoded=>{
    try { return decodeURI(encoded) } catch { return encoded }
  }).length
}

export function workFields(input,submit,hasCover,check) {
  check(input && typeof input==='object' && !Array.isArray(input),'请提交作品内容。')
  const text=(k,n)=>{
    const s=input[k]??''
    check(typeof s==='string' && s.length<=n && !/[\x00-\x08\x0b-\x1f\x7f]/.test(s),'字段格式有误或超出字数限制。')
    return k==='code'?s:s.trim()
  }
  const choice=(key,options,def)=>{
    const value=input[key]??def
    check(options.includes(value),'不支持此作品类型或授权选项。')
    return value
  }
  const title=text('title',72),credit=text('credit',36),description=text('description',720)
  const kind=choice('kind',kinds,'component'), origin=choice('origin',origins,'original')
  const category=choice('category',Object.keys(categories),'other')
  // Six tags add at most five display spaces. Count the compact, deduplicated
  // form against the existing limit so the stored display form can be resaved.
  const tags=[...new Set(text('tags',140).split(/[\s,，、#]+/).filter(Boolean))]
  check(tags.join(',').length<=135,'字段格式有误或超出字数限制。')
  check(tags.length<=6 && tags.every(t=>t.length<=22),'最多 6 个标签，每个不超过 22 个字符。')
  // One UTF-16 character needs at most nine percent-encoded URL characters.
  // Bound transport size, then apply the original limit to the canonical URL.
  const originalLink=text('source',650*9)
  const source=origin==='remix' && /^\/community\?item=sw-[0-9a-f]{20}$/.test(originalLink)
    ?originalLink:link(originalLink,check)
  // Preserve canonical values already accepted by the original length limit.
  check(source.length<=650 || sourceLength(source)<=650,'字段格式有误或超出字数限制。')
  const author=origin==='original'?'':text('author',60)
  const changes=origin==='remix'?text('changes',440):''
  const format=origin==='find'?'link':choice('format',formats,'html')
  const license=origin==='find'?'reference':choice('license',licenses,'reference')
  const project=format==='code'&&typeof input.code==='string'&&isProjectCode(input.code)
  const code=format==='link'?'':text('code',project?projectLimit:limits.source)
  if(project){
    const {entry,files}=studioProject(code,check)
    if(submit)check(files.some(file=>file.path===entry&&file.content.trim()),'请填写入口文件。')
  }
  const ai=input.ai===true && origin!=='find' && license!=='reference'
  if (submit) {
    check(title && credit && description,'请填写作品名、公开署名和介绍。')
    check(!/[\r\n]/.test(credit+title+author),'标题和署名请写在一行。')
    check(input.rights===true,'请确认有权发布这些内容。')
    check(origin==='original'||(source&&author),'请标注原作者和原作链接。')
    check(origin!=='remix'||changes,'请写明二创改动。')
    check(format!=='link'||source,'请填写作品链接。')
    check(format==='link'||code.trim(),'请填写作品源码。')
    check(format==='html'||hasCover,'请上传作品封面。')
    if (format==='html') previewDocument(code,check)
  }
  return {kind,origin,title,description,credit,author,category,tags:tags.join(', '),source,changes,format,code,license,ai}
}

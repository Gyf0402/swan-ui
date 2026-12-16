import { itemUrl, fileUrl, type Asset } from './handoff'
import type { Locale } from '../i18n'
import type { AgentMenuProps } from './index'

export class Unavailable extends Error {}
async function fetchOne(url:string,signal:AbortSignal) {
  const response=await fetch(url,{mode:'same-origin',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal})
  if(response.status===403||response.status===404)throw new Unavailable()
  if(!response.ok)throw Error()
  return response
}
export async function describe(id:string,locale:Locale,signal:AbortSignal):Promise<Asset> {
  const r=await fetchOne(itemUrl(id,locale)+'&limit=1',signal)
  const item:Asset=await r.json()
  if(item.id!==id||!Array.isArray(item.files)||!item.files.includes(item.file))throw Error()
  return item
}
export async function source(id:string,locale:Locale,path:string,signal:AbortSignal) {
  const r=await fetchOne(fileUrl(id,locale,path),signal)
  if(!r.headers.get('Content-Type')?.startsWith('text/plain')||!r.headers.get('Content-Disposition')?.startsWith('attachment'))throw Error()
  return r.text()
}
export function download(content:Blob,name:string) {
  const url=URL.createObjectURL(content)
  const a=document.createElement('a')
  a.href=url
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export async function preview(input:NonNullable<AgentMenuProps['image']>,signal:AbortSignal) {
  let source:Blob
  if(typeof input==='function')source=await input()
  else {
    const url=new URL(input,location.origin)
    if(url.origin!==location.origin||url.username||url.password||!/^https?:$/.test(url.protocol))throw Error()
    const response=await fetchOne(url.href,signal)
    source=await response.blob()
  }
  signal.throwIfAborted()
  if(!/^image\/(png|jpeg|webp)$/i.test(source.type)||!source.size||source.size>12*1024*1024)throw Error()
  const pic=await createImageBitmap(source)
  try{
    signal.throwIfAborted()
    if(!pic.width||!pic.height||pic.width*pic.height>20000000)throw Error()
    const canvas=document.createElement('canvas')
    canvas.width=pic.width
    canvas.height=pic.height
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error()
    ctx.drawImage(pic,0,0)
    return await new Promise<Blob>((accept,reject)=>canvas.toBlob(v=>v?accept(v):reject(Error()),'image/png'))
  } finally {pic.close()}
}

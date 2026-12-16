import {createConcurrencyGate} from './request-limits.mjs'
import {canvasPngSize,canvasWebp} from './studio-content.mjs'

const jobs=createConcurrencyGate({maxActive:2,maxQueue:8,taskTimeoutMs:12000})
const webpPrefix='data:image/webp;base64,'
export const webpUrl=bytes=>bytes?webpPrefix+Buffer.from(bytes).toString('base64'):''
export const coverBytes=url=>url?.startsWith(webpPrefix)?Buffer.from(url.slice(webpPrefix.length),'base64'):null

// Only static canvas output. Check the actual frame as well as any declared
// canvas size before passing a buffer to the native decoder.
function webpSize(bytes) {
  if(bytes.length<26||bytes.toString('latin1',0,4)!=='RIFF'||bytes.readUInt32LE(4)!==bytes.length-8||
     bytes.toString('latin1',8,12)!=='WEBP')return
  let width,height,flags=0
  for(let i=12;i+8<=bytes.length;){
    const kind=bytes.toString('latin1',i,i+4),size=bytes.readUInt32LE(i+4),start=i+8
    i=start+size+(size&1)
    if(!size||i>bytes.length)return
    if(kind==='VP8X'&&start===20&&size===10){
      flags=bytes[start]
      if(flags&~0x30)return // Permit only alpha and a colour profile, never animation.
      width=1+bytes.readUIntLE(start+4,3)
      height=1+bytes.readUIntLE(start+7,3)
    }else if(kind==='ICCP'&&(flags&0x20)&&size<=16384){
      flags&=~0x20
    }else if(kind==='ALPH'&&(flags&0x10)){
      flags&=~0x10
    }else{
      if(i!==bytes.length)return
      let w,h
      if(kind==='VP8 '&&size>10&&bytes.readUIntBE(start+3,3)===0x9d012a){
        w=bytes.readUInt16LE(start+6)&0x3fff
        h=bytes.readUInt16LE(start+8)&0x3fff
      }else if(kind==='VP8L'&&size>5&&bytes[start]===0x2f){
        const bits=bytes.readUInt32LE(start+1)
        w=1+(bits&0x3fff)
        h=1+((bits>>>14)&0x3fff)
      }else return
      if(width&&(w!==width||h!==height))return
      return [w,h]
    }
  }
}

function jpegSize(bytes) {
  if(bytes.length<32||bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9)return
  let size
  for(let i=2;i+4<=bytes.length;){
    if(bytes[i]!==0xff)return
    const marker=bytes[i+1],length=bytes.readUInt16BE(i+2),start=i+4
    i+=2+length
    if(length<2||i>bytes.length-2)return
    if(marker===0xc0||marker===0xc2){
      if(size||length<11||bytes[start]!==8)return
      size=[bytes.readUInt16BE(start+3),bytes.readUInt16BE(start+1)]
    }else if(marker===0xda){
      if(i<bytes.length-2&&bytes.indexOf(Buffer.from([0xff,0xd9]),i)===bytes.length-2)return size
      return
    }else if(![0xc4,0xdb,0xdd,0xe0,0xe2].includes(marker))return
  }
}

export async function cleanProfileImage(input,kind,check) {
  if(input===undefined)return
  if(input===null||input==='')return null
  const avatar=kind==='avatar',label=avatar?'头像':'主页背景',limit=(avatar?256:768)*1024
  const valid=ok=>check(ok,label+'文件无效，请重新选择静态 JPG、WebP 或 PNG 图片。')
  const fits=ok=>check(ok,label+'过大，请压缩到 '+limit/1024+' KB 以内。',413)
  const header=typeof input==='string'&&/^data:image\/(png|webp|jpeg);base64,/.exec(input)
  valid(header)
  const data=input.slice(header[0].length)
  fits(data.length<=Math.ceil(limit/3)*4)
  const bytes=Buffer.from(data,'base64')
  fits(bytes.length<=limit)
  valid(bytes.length&&bytes.toString('base64')===data)
  const format=header[1]
  const size=format==='png'?canvasPngSize(bytes,valid):format==='webp'?webpSize(bytes):jpegSize(bytes)
  valid(size)
  const [width,height]=size
  // Old clients used a 960 × 600 PNG for the profile cover.
  const legacy=format==='png'&&width<=960&&height<=600
  check(width>=80&&height>=50&&(avatar?width<=512&&height<=512:legacy||width<=1920&&height<=480),
    label+'尺寸无效，推荐使用 '+(avatar?'512 × 512':'1920 × 480')+' 像素。')
  const image=await jobs.run(()=>canvasWebp(bytes,width,height,valid))
  fits(image.length<=limit)
  return image
}

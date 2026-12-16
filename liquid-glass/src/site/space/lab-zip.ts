import { fileLimit, primary, projectIssue, validPath, type Project } from './lab-project.ts'

// Local, text-only archives. No filesystem writes, build scripts or dependency
// installation. The manifest uses .txt so it can never shadow a source path.
export const zipLimit=512000
const manifest='SWAN-PROJECT.txt'
const manifestLimit=16384
const entryLimit=64
const maxExpanded=320000
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1
  return i
})
function crc32(bytes:Uint8Array){
  let crc=-1
  for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8)
  return (crc^-1)>>>0
}
function check(ok:unknown):asserts ok{
  if(!ok)throw Error('Invalid project archive')
}
export type Attribution={
  title:string; credit:string; author:string; source:string; license:string
  changes:string; notice:string
}

// ZIP 2.0, STORE, UTF-8 names. At this scale the raw UTF-8 plus both
// directories fit comfortably within the import cap.
export function projectZip(project:Project,info:Attribution){
  check(!projectIssue(project))
  const record=JSON.stringify({swanStudio:1,entry:project.entry,title:info.title,credit:info.credit,
    originalAuthor:info.author,source:info.source,changes:info.changes,license:info.license,notice:info.notice},null,2)
  const entries=[...project.files,{path:manifest,content:record}].map(({path,content})=>{
    const name=encoder.encode(path),data=encoder.encode(content)
    check(decoder.decode(data)===content)
    return {name,data,crc:crc32(data),offset:0}
  })
  check(entries.at(-1)!.data.length<=manifestLimit)
  const size=entries.reduce((sum,{name,data})=>sum+76+2*name.length+data.length,22)
  check(size<=zipLimit)
  const bytes=new Uint8Array(size)
  const view=new DataView(bytes.buffer)
  let at=0
  function put16(n:number){view.setUint16(at,n,true);at+=2}
  function put32(n:number){view.setUint32(at,n,true);at+=4}
  function append(data:Uint8Array){bytes.set(data,at);at+=data.length}
  function header({data,name,crc}:typeof entries[number]){
    put16(20);put16(0x800);put16(0);put16(0);put16(33)
    put32(crc);put32(data.length);put32(data.length);put16(name.length);put16(0)
  }
  for(const row of entries){
    row.offset=at
    put32(0x04034b50);header(row);append(row.name);append(row.data)
  }
  const start=at
  for(const row of entries){
    put32(0x02014b50);put16(20);header(row)
    put16(0);put16(0);put16(0);put32(0);put32(row.offset);append(row.name)
  }
  const length=at-start
  put32(0x06054b50);put16(0);put16(0);put16(entries.length);put16(entries.length)
  put32(length);put32(start);put16(0)
  return bytes
}

// Limit expansion while streaming, even when the advertised size is false.
async function inflate(data:Uint8Array<ArrayBuffer>,size:number){
  const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const result=new Uint8Array(size)
  let offset=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      check(offset+value.byteLength<=size)
      result.set(value,offset);offset+=value.byteLength
    }
    check(offset===size)
    return result
  }finally{await reader.cancel().catch(()=>{})}
}
type Entry={path:string;start:number;end:number;size:number;crc:number;method:number}
export async function readZip(input:ArrayBuffer):Promise<Project>{
  check(input.byteLength>=22&&input.byteLength<=zipLimit)
  const bytes=new Uint8Array(input)
  const view=new DataView(input)
  const u16=(i:number)=>view.getUint16(i,true)
  const u32=(i:number)=>view.getUint32(i,true)
  const name=(i:number,n:number)=>decoder.decode(bytes.subarray(i,i+n))
  let trailer=bytes.length-22
  const first=Math.max(0,trailer-65535)
  while(trailer>=first&&(u32(trailer)!==0x06054b50||trailer+22+u16(trailer+20)!==bytes.length))trailer--
  check(trailer>=first&&u32(trailer+4)===0)
  const count=u16(trailer+10),central=u32(trailer+16)
  check(count>0&&count<=entryLimit&&count===u16(trailer+8)&&central+u32(trailer+12)===trailer)
  const entries:Entry[]=[]
  const intervals:{from:number;to:number}[]=[]
  const paths=new Set<string>(),parents=new Set<string>(),files=new Set<string>()
  let pos=central,total=0
  for(let i=0;i<count;i++){
    check(pos+46<=trailer&&u32(pos)===0x02014b50&&u16(pos+34)===0)
    const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),size=u32(pos+24)
    const length=u16(pos+28),offset=u32(pos+42),attributes=u32(pos+38)
    check((flags&~0x80e)===0&&(method===0||method===8)&&length>0&&length<=450)
    check((total+=size)<=maxExpanded&&packed<=zipLimit&&(method===8||packed===size))
    const path=name(pos+46,length),directory=path.endsWith('/'),type=(attributes>>>28)&15
    check((type===0||type===(directory?4:8))&&!(attributes&0x400))
    const key=(directory?path.slice(0,-1):path).toLowerCase()
    if(directory)check(size===0&&validPath(path+'a.js'))
    else if(path===manifest)check(size<=manifestLimit)
    else check(validPath(path))
    check(!paths.has(key))
    paths.add(key)
    const parts=key.split('/')
    for(let k=1;k<parts.length;k++)parents.add(parts.slice(0,k).join('/'))
    if(!directory){
      files.add(key)
      check(files.size<=fileLimit+1)
    }
    // Validate local headers and descriptors before opening any stream.
    check(offset+30<=central&&u32(offset)===0x04034b50&&u16(offset+6)===flags&&u16(offset+8)===method)
    check(u16(offset+26)===length&&name(offset+30,length)===path)
    const start=offset+30+length+u16(offset+28),end=start+packed
    let after=end
    if(flags&8){
      const at=end+(u32(end)===0x08074b50?4:0)
      check(u32(at)===crc&&u32(at+4)===packed&&u32(at+8)===size)
      after=at+12
    }else check(u32(offset+14)===crc&&u32(offset+18)===packed&&u32(offset+22)===size)
    check(after<=central)
    intervals.push({from:offset,to:after})
    entries.push({path,start,end,size,crc,method})
    pos+=46+length+u16(pos+30)+u16(pos+32)
  }
  check(pos===trailer&&![...files].some(path=>parents.has(path)))
  intervals.sort((a,b)=>a.from-b.from)
  check(intervals.every(({from},i)=>from===(i?intervals[i-1].to:0))&&intervals.at(-1)?.to===central)
  const source:Project['files']=[]
  let entry:string|undefined
  for(const {path,start,end,size,crc,method} of entries){
    const data=bytes.subarray(start,end)
    const raw=method===8?await inflate(data,size):data
    check(crc32(raw)===crc)
    if(path.endsWith('/'))continue
    const content=decoder.decode(raw)
    if(path===manifest){
      const metadata=JSON.parse(content)
      check(metadata?.swanStudio===1&&typeof metadata.entry==='string')
      entry=metadata.entry
    }else source.push({path,content})
  }
  const project={entry:entry??primary(source),files:source}
  check(!projectIssue(project))
  return project
}

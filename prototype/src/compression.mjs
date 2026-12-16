import {gzip} from 'node:zlib'
import {promisify} from 'node:util'

const compress=promisify(gzip)
const threshold=1536
const eligible=/^(?:text\/(?:html|plain|css|javascript|markdown)|application\/(?:json|javascript|xml)|image\/svg\+xml)\b/i
export function canGzip(accepted=''){
  const offers=new Map()
  for(const part of accepted.toLowerCase().split(',')){
    const [name,q]=part.split(';').map(t=>t.trim())
    const match=/^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(q)
    offers.set(name,q?(match?Number(match[1]):0):1)
  }
  return (offers.get('gzip')??offers.get('*')??0)>0
}

// Keyed only for immutable build assets and hash-validated search indexes.
// Account and operational API responses, cookies and range requests never use this path.
export function publicTransfer(limit=18*1024*1024){
  let bytes=0
  const cached=new Map(),pending=new Map()
  async function encode(key,body){
    if(key&&cached.has(key)){
      const value=cached.get(key)
      cached.delete(key)
      cached.set(key,value)
      return value
    }
    if (key&&pending.has(key))return pending.get(key)
    const task=compress(body,{level:4})
    if(key)pending.set(key,task)
    try{
      const result=await task
      if(key&&result.length<=limit){
        cached.set(key,result)
        bytes+=result.length
        while(cached.size>240||bytes>limit){
          const first=cached.keys().next().value
          bytes-=cached.get(first).length
          cached.delete(first)
        }
      }
      return result
    }finally{if(key)pending.delete(key)}
  }
  return async function serve(req,res,body,mime,key,status=200,guard){
    let content=body
    res.setHeader('Content-Type',mime)
    if(status===200&&!req.headers.range&&eligible.test(mime)&&Buffer.byteLength(body)>=threshold){
      res.setHeader('Vary','Accept-Encoding')
      if(canGzip(req.headers['accept-encoding']))content=await encode(key,body)
    }
    if(res.destroyed||res.writableEnded)return
    if(guard)guard()
    if(content!==body)res.setHeader('Content-Encoding','gzip')
    res.writeHead(status,{'Content-Length':Buffer.byteLength(content)})
    res.end(req.method==='HEAD'?undefined:content)
  }
}

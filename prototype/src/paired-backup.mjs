// Offline operator tool. Never open a destination that already exists and
// never export live sessions, SMTP keys, or third-party library databases.
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { checkAccountCopy, copyAccounts } from './account-backup.mjs'
import {
  BackupSigningError, BACKUP_KEY_ENV, generateBackupKey, loadBackupKey,
  signManifest, verifyManifestSignature,
} from './backup-signing.mjs'
import { checkOperationsCopy, copyStore } from './operations.mjs'

const format='swan-pair-v1'
const pair=['accounts.snapshot','operations.snapshot']
const live=['swan.db','ops.db']
const manifest='manifest.json'
const usage='node src/paired-backup.mjs backup <账户库> <运营库> <新目录> [--key-file <密钥>] [--strict] | verify <备份目录> [--key-file <密钥>] [--strict] | restore <备份目录> <新目录> [--key-file <密钥>] [--strict] | keygen <新密钥文件>'
const info=path=>lstatSync(path,{throwIfNoEntry:false})
class PairError extends Error {
  constructor(message,code=null){super(message);this.code=code}
}
function ensure(ok,message,code=null){if(!ok)throw new PairError(message,code)}
function signingError(error){
  if(error instanceof PairError)return error
  if(error instanceof BackupSigningError)return new PairError(error.message,error.code)
  return null
}
function policy(options={}){
  const key=Object.hasOwn(options,'key')?options.key:loadBackupKey({keyFile:options.keyFile,env:process.env})
  const strict=!!options.strict
  if(strict&&!key)throw new PairError('未配置备份签名密钥，严格模式已阻断操作。','backup_signature_key_required')
  return {key,strict}
}

function fileURI(path,mode){
  const uri=pathToFileURL(resolve(path))
  uri.searchParams.set('mode',mode)
  return uri.href
}

function digest(path){
  const hash=createHash('sha256')
  const buffer=Buffer.allocUnsafe(1024*512)
  const fd=openSync(path,'r')
  try{
    let read
    while((read=readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,read))
    return hash.digest('hex')
  }finally{closeSync(fd)}
}

function flushDirectory(path){
  if(process.platform==='win32')return
  const fd=openSync(path,'r')
  try{fsyncSync(fd)}finally{closeSync(fd)}
}

function validateCopies(accounts,operations,restored){
  for(const path of [accounts,operations]){
    ensure(info(path)?.isFile()&&['-wal','-shm','-journal'].every(suffix=>!info(path+suffix)),
      '需要两份独立的完整数据库副本，请勿使用正在运行的库。')
  }
  const ops=new DatabaseSync(operations,{readOnly:true})
  try{
    ops.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    checkOperationsCopy(ops,restored)
    ensure(!ops.prepare('PRAGMA foreign_key_check').get(),'运营库关联检查失败。')
  }finally{ops.close()}
  const db=new DatabaseSync(accounts,{readOnly:true})
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    checkAccountCopy(db,restored)
    db.prepare('ATTACH DATABASE ? AS ops').run(fileURI(operations,'ro'))
    // Older installations may lack some features. Historical audits and
    // redacted purchases intentionally outlive the originating member.
    const tables=new Set(db.prepare("SELECT name FROM ops.sqlite_schema WHERE type='table'").all().map(row=>row.name))
    const links=[
      ['people','id'],['works','owner'],['feedback','owner'],['inbox','owner'],
      ['emails','owner'],['consents','owner'],['profiles','owner'],['albums','owner'],
      ['follows','follower'],['follows','target'],['badges','owner'],['cases','owner'],
    ]
    for(const [table,column] of links){
      if(!tables.has(table))continue
      ensure(!db.prepare('SELECT 1 FROM ops.'+table+' AS x WHERE NOT EXISTS '
        +'(SELECT 1 FROM main.accounts a WHERE a.id=x.'+column+') LIMIT 1').get(),
        '账户和运营记录不匹配，请核对数据库来源。')
    }
    if(tables.has('feedback_notes')){
      ensure(!db.prepare('SELECT 1 FROM ops.feedback_notes AS n WHERE NOT EXISTS '
        +'(SELECT 1 FROM ops.feedback f WHERE f.id=n.thread) LIMIT 1').get(),'存在缺少反馈主记录的会话。')
    }
  }finally{db.close()}
}

function verify(dir,resolved){
  const file=join(dir,manifest)
  ensure(info(dir)?.isDirectory()&&info(file)?.isFile()&&info(file).size<=8192,'未找到完整的成对备份清单。')
  let record
  try{record=JSON.parse(readFileSync(file,'utf8'))}catch{ensure(false,'不支持的备份清单。')}
  ensure(record?.format===format&&typeof record.created==='string'&&Number.isFinite(Date.parse(record.created))
    &&new Date(record.created).toISOString()===record.created&&typeof record.batch==='string'
    &&/^[0-9a-f-]{36}$/.test(record.batch)&&record.sha256
    &&pair.every(name=>/^[0-9a-f]{64}$/.test(record.sha256[name]||'')),'不支持的备份清单。')
  const verification=verifyManifestSignature(record,resolved)
  for(const name of pair){
    const path=join(dir,name)
    ensure(info(path)?.isFile()&&digest(path)===record.sha256[name],'文件缺失、损坏或混用了不同批次的备份。')
  }
  validateCopies(...pair.map(name=>join(dir,name)),false)
  return {
    ...record,verification,
    compatibilityOnly:verification.mode==='compatibility_only',
    warning:verification.warning,
  }
}

function writePair(dir,files,copy,resolved){
  ensure(!info(dir),'目标已占用，请指定全新目录。')
  mkdirSync(dir,{mode:0o700})
  const [a,o]=files.map(name=>join(dir,name))
  try{
    const record=copy(a,o)
    const restored=files===live
    validateCopies(a,o,restored)
    if(!restored){
      const sha256=Object.fromEntries(files.map(name=>[name,digest(join(dir,name))]))
      const unsigned={...record,sha256}
      const signed=resolved.key?signManifest(unsigned,resolved.key):unsigned
      // Last file is the commit marker. An interrupted copy cannot pass verify.
      writeFileSync(join(dir,manifest),JSON.stringify(signed,null,2)+'\n',
        {flag:'wx',mode:0o600,flush:true})
      const verified=verify(dir,resolved)
      flushDirectory(dir)
      flushDirectory(dirname(dir))
      return verified
    }
    flushDirectory(dir)
    flushDirectory(dirname(dir))
    return record
  }catch(error){
    // Only our own new directory, no recursive removal, no pre-existing paths.
    for(const name of [...files,manifest]){
      try{unlinkSync(join(dir,name))}catch{}
    }
    try{rmdirSync(dir)}catch{}
    throw error
  }
}

function capture(accounts,operations,a,o){
  const left=info(accounts),right=info(operations)
  ensure(left?.isFile()&&right?.isFile()&&(left.dev!==right.dev||left.ino!==right.ino),
    '请给出两份不同的、已存在的数据库。')
  const lock=new DatabaseSync(':memory:')
  try{
    lock.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000')
    lock.prepare('ATTACH DATABASE ? AS accountSource').run(fileURI(accounts,'rw'))
    lock.prepare('ATTACH DATABASE ? AS opsSource').run(fileURI(operations,'rw'))
    // Reserve both files in application order before taking either snapshot.
    // The original copy routines can still read committed rows, including WAL.
    lock.exec('BEGIN IMMEDIATE')
    const record={format,batch:randomUUID(),created:new Date().toISOString()}
    copyAccounts(['backup',accounts,a])
    copyStore(operations,o,false)
    return record
  }finally{
    try{if(lock.isTransaction)lock.exec('ROLLBACK')}finally{lock.close()}
  }
}

export function pairedBackup([action,...args],options={}){
  try{
    if(action==='keygen'&&args.length===1&&args[0])return generateBackupKey({keyFile:args[0]})
    if(args.some(p=>!p||p===':memory:'))throw new PairError(usage)
    const [x,y,z]=args.map(p=>resolve(p))
    const resolved=policy(options)
    if(action==='backup'&&args.length===3)
      return writePair(z,pair,(a,o)=>capture(x,y,a,o),resolved)
    if(action==='verify'&&args.length===1)return verify(x,resolved)
    if(action==='restore'&&args.length===2){
      const record=verify(x,resolved)
      return writePair(y,live,(a,o)=>{
        copyAccounts(['restore',join(x,pair[0]),a])
        copyStore(join(x,pair[1]),o,true)
        ensure(pair.every(name=>digest(join(x,name))===record.sha256[name]),'恢复期间源文件已改变。')
        return record
      },resolved)
    }
    throw new PairError(usage)
  }catch(error){
    const known=signingError(error)
    if(known)throw known
    throw error
  }
}

function parseArguments(argv){
  const args=[],options={}
  for(let i=0;i<argv.length;i++){
    const token=argv[i]
    if(token==='--strict')options.strict=true
    else if(token==='--key-file'){
      const value=argv[++i]
      if(!value||value.startsWith('--'))throw new PairError(usage)
      options.keyFile=value
    }else if(token.startsWith('--'))throw new PairError(usage)
    else args.push(token)
  }
  return {args,options}
}

if(import.meta.main){
  try{
    const {args,options}=parseArguments(process.argv.slice(2))
    const action=args[0]
    if(action==='keygen'&&args.length===1&&!args[1]&&options.keyFile){
      args.push(options.keyFile)
      delete options.keyFile
    }
    const record=pairedBackup(args,options)
    if(action==='keygen'){
      console.log('备份签名密钥已生成 · keyId '+record.keyId+' · 文件权限 '+record.fileMode)
      process.exit(0)
    }
    const label={backup:'成对备份完成',verify:'备份校验通过',restore:'已恢复到新目录，所有用户需重新登录'}
    console.log(label[action]+' · '+record.created+' · '+record.batch)
    if(record.verification?.mode==='compatibility_only')
      console.error('警告：当前为 compatibility_only 模式（'+record.verification.warning+'）。严格发布请配置 '+BACKUP_KEY_ENV+' 或 --key-file 并使用 --strict。')
    if(action!=='verify')console.log('发件密钥、证书、配置与独立素材库请另行保管。')
  }catch(error){
    console.error(error instanceof PairError?error.message:
      error.errcode===5?'数据库正忙，请暂停写入后重新执行。':'校验或复制失败，请检查文件类型、磁盘空间、目录权限与硬链接支持。')
    process.exitCode=1
  }
}

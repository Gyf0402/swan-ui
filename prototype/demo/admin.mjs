// Local synthetic walkthrough only. Excluded from the Docker context and release ZIP.
import { randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openOperations } from '../src/operations.mjs'
import { publication } from '../src/publication.mjs'
import { seedStudio } from './creators.mjs'
import { seedPlatform } from './platform.mjs'

const ms = 86400000
const now = Date.now()
const names = [
  '演示站长','林墨','陈小树','周弥','夜航船','Aria','方格','小夏','蓝山','Rin',
  '南风','晴子','Nico','张小北','麦麦','余乐','Luna','白昼','Miko','演示创作者',
  '阿泽','猫巷','Momo','森屿','云端','Ada','木子','雾岛','胡桃','Yuki','山海','圆圆',
  'Zoe','明天见','原野','青雨','Jonas','月白','小度','季风','艾米','若水','路飞鸟',
]
const demoPassword = randomBytes(24).toString('hex')
const creatorPassword = randomBytes(24).toString('hex')

function seed(db, opsFile) {
  const ops = openOperations({db,file:opsFile})
  const empty = {index:() => '[]'}
  const {catalog} = publication(ops,empty,empty)
  const ids = catalog().map(row => row.id).filter(id => !['badge','scene-settings'].includes(id))
  const add = db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)')
  const times = db.prepare('UPDATE ops.people SET created=?,lastLogin=? WHERE id=?')
  const accounts = names.map((name,i) => {
    const id = randomUUID()
    const salt = randomBytes(16)
    const value = i!==0 && i!==19 ? randomBytes(64) : scryptSync(i===0?demoPassword:creatorPassword,salt,64,{N:65536,r:8,p:2,maxmem:128*1024*1024})
    const start = 3*i % (ids.length - 10)
    const saved = i ? ids.slice(start,start+i*7%11) : ['card','button','sweep']
    const state = {saved, recent:[], resources:['glass','studio'], preferences:{}}
    add.run(id,name.toLowerCase(),name,salt,value,JSON.stringify(state))
    ops.signIn(id,true)
    const age = i ? ((i*19)%72) + 0.03*i : 90
    times.run(Math.round(now-age*ms),Math.round(now-((i*53)%200)/320*age*ms),id)
    return {id,name}
  })
  const [owner,editor] = accounts
  ops.bootstrap(owner.id)
  function change(entity,data,actor = owner) {
    ops.handle({actor,path:'/api/admin/'+entity,method:'PATCH',data,catalog})
  }
  // Vite renders pages on demand. Page views require the static build's HTML index.
  change('settings',{registration:false,analytics:import.meta.main,announcement:''})
  seedStudio(db,ops,accounts,ids,now)
  seedPlatform(db,ops,accounts,now)
  for (const i of [1,3,12]) change('users',{id:accounts[i].id,role:'editor'})
  for (const i of [8,15,22]) change('users',{id:accounts[i].id,disabled:true})
  change('resources',{ids:['scene-settings','sample-tier-pricing'],published:false},editor)
  change('resources',{ids:['sample-tier-pricing'],published:true},editor)
  change('users',{id:accounts[15].id,disabled:false})
  change('resources',{ids:['badge'],published:false},editor)
  const lastId = db.prepare('SELECT max(id) AS id FROM ops.audit').get().id
  db.prepare('UPDATE ops.audit SET time=?-(?-id)*2100000').run(now-180000,lastId)
  seedTraffic(db, now)
}

function seedTraffic(db, time) {
  const addViews = db.prepare('INSERT INTO ops.pageviews VALUES(?,?,?,?,?)')
  const usage = db.prepare('INSERT INTO ops.engagement VALUES(?,?,?,?)')
  // Day-of-week multipliers from Sunday through Saturday (Beijing).
  const browse = [1.10,.95,1.01,.96,.92,1.04,1.16]
  const build = [.64,1.06,1.20,1.10,1.15,.93,.72]
  const learn = [.84,1.15,1.06,1.19,.98,.85,.89]
  const pages = [
    // path, daily baseline at start/end, weekly pattern, mobile fraction, entry fraction
    ['/',                  610,860,browse,.43,.69],
    ['/components',        410,780,build, .21,.17],
    ['/sites',             260,450,browse,.52,.28],
    ['/docs/ai',            72,320,learn, .16,.48],
    ['/inspiration',       196,248,browse,.62,.22],
    ['/components/sweep',  135,175,build, .32,.12],
    ['/components/button', 152,115,build, .19,.10],
    ['/docs',               68, 96,learn, .11,.35],
  ]
  // Short, page-specific bursts for gallery features, a release and an AI tutorial.
  const campaigns = [
    {ago:63, lift:{'/sites':1.3, '/inspiration':.86, '/':.14}},
    {ago:38, lift:{'/components':.54, '/components/sweep':1.7, '/docs':.7}},
    {ago:17, lift:{'/docs/ai':1.35, '/docs':.5, '/':.25}},
    {ago: 2, lift:{'/':.44, '/sites':.80, '/inspiration':.54}},
  ]
  // Fixed seed keeps the charts stable between demo restarts on the same day.
  let seed = 4196
  const jitter = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 31) - 1
  for (let ago=89; ago>=0; ago--) {
    const date = new Date(time + 8*3600000 - ago*ms)
    const day = date.toISOString().slice(0,10)
    const weekday = date.getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    const siteDemand = 1 + jitter()*.095
    const baselineActions={
      home:{open:106,feature:38,recommend:6},components:{found:153,empty:17,open:260,copy:49,prompt:29,recommend:5,related_view:112,related_open:32,fresh_view:35,fresh_open:12},
      sites:{found:51,empty:12,open:102,prompt:17,copy:13,related_view:54,related_open:12},inspiration:{found:35,empty:7,open:86,prompt:19,related_view:40,related_open:8},
      community:{found:44,empty:9,open:98,copy:15,feature:26,share:9,related_view:49,related_open:19,fresh_view:18,fresh_open:6},docs:{setup:27,copy:58}
    }
    for(const [area,events] of Object.entries(baselineActions))for(const [event,avg] of Object.entries(events)){
      const growth=1-ago/250
      usage.run(day,area,event,Math.max(1,Math.round(avg*growth*siteDemand*(1+Math.sin(ago*.62+avg)*.23))))
    }
    for (const [path,first,last,week,mobile,entry] of pages) {
      let lift = 0
      for (const event of campaigns) {
        const multiplier = [1,.43,.14][event.ago-ago] ?? 0
        lift += multiplier * (event.lift[path] ?? 0)
      }
      const baseline = first + (last-first) * (1-ago/89)
      const volume = Math.round(baseline * week[weekday] * siteDemand * (1+lift) * (1+jitter()*.16))
      const share = mobile + jitter()*.05 + (weekend ? .08 : 0) + lift*.04
      const mobileViews = Math.round(volume * share)
      for (const [device,views] of [['mobile',mobileViews],['desktop',volume-mobileViews]]) {
        // External campaigns bring additional landings to the featured page.
        const rate = entry + (device === 'mobile' ? .06 : 0) + lift*.18 + jitter()*.045
        addViews.run(day,path,device,views,Math.round(views*rate))
      }
    }
  }
}

// Invoked once per local process. The dev server takes a free port, while
// the stand-alone walkthrough serves an existing static build on 4196.
export async function startDemo({ developmentReady, siteBridge } = {}) {
  if (process.env.NODE_ENV === 'production') throw Error('演示服务仅限本地开发。')
  const built = import.meta.main || !!siteBridge
  const site = join(import.meta.dirname, '../../liquid-glass', built ? '.output/public' : 'public')
  if (built && !existsSync(join(site, 'index.html'))) {
    throw Error('请先运行 pnpm --dir liquid-glass build，或使用 node tools/dev.mjs 直接开发。')
  }

  // Allow only these two opt-in local modes. Never inherit database paths,
  // network destinations, credentials, or billing flags into the demo.
  const mockGeneration = process.env.SWAN_GENERATION === 'mock'
  const compileWorker = process.env.SWAN_COMPILE_MODE === 'worker'
  for (const name of Object.keys(process.env)) if (name.startsWith('SWAN_')) delete process.env[name]
  if (mockGeneration) process.env.SWAN_GENERATION = 'mock'
  if (compileWorker) process.env.SWAN_COMPILE_MODE = 'worker'
  const root = mkdtempSync(join(tmpdir(), 'swan-local-demo-'))
  const database = join(root, 'users.db')
  const opsFile = join(root, 'ops.db')
  process.env.SWAN_ASSET_DIR = join(root, 'assets')
  process.env.SWAN_TILE_DIR = join(root, 'tiles')
  process.env.SWAN_ASSET_MODE = 'local'
  const cleanup = () => rmSync(root, {recursive:true, force:true, maxRetries:3})
  let server
  try {
    const { createSwanServer } = await import('../server.mjs')
    server = createSwanServer({
      walkthrough(role) {
        if (role === 'creator') return {name:names[19], password:creatorPassword}
        if (role === 'operator') return {name:names[0], password:demoPassword}
      },
      database, opsFile, site, dist:site, cookieName:'swan_demo', publicOrigin:'', demo:true,
      developmentReady: built ? undefined : developmentReady, demoBridge: siteBridge,
      libraryFile:':memory:', motionFile:':memory:', webSources:'', publicSources:'', autoSources:false,
    })
    const db = new DatabaseSync(database)
    try { seed(db, opsFile) } finally { db.close() }
    server.listen(import.meta.main ? 4196 : 0, '127.0.0.1')
    await once(server, 'listening')
    server.once('close', cleanup)
    return server
  } catch (error) {
    if (server) await new Promise(resolve => server.close(resolve))
    cleanup()
    throw error
  }
}

if (import.meta.main) {
  const server = await startDemo()
  console.log('天鹅 UI · http://127.0.0.1:4196/dashboard · 演示数据，每次启动重置')
  process.once('SIGINT', () => server.close())
  process.once('SIGTERM', () => server.close())
}

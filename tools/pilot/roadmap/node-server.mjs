// Entry point for the disposable reference server. Environment is set before imports.
import { dirname, join } from 'node:path'

const roadmap = process.argv[2]
if (!roadmap) throw Error('Run compare.mjs')
const dir = dirname(roadmap)
for (const key of Object.keys(process.env)) if (/^SWAN_/i.test(key)) delete process.env[key]
process.env.NODE_ENV = 'test'
process.env.SWAN_ASSET_DIR = join(dir, 'assets')

const { createSwanServer } = await import('../../../prototype/server.mjs')
const server = createSwanServer({
  roadmap, database: ':memory:', opsFile: ':memory:', libraryFile: ':memory:', motionFile: ':memory:',
  dist: dir, site: join(dir, 'public'), autoSources: false, demo: false,
})
server.listen(4553, '127.0.0.1', () => console.log('http://127.0.0.1:4553/api/roadmap'))
process.once('SIGTERM', () => server.close())

import { stat } from 'node:fs/promises'
import { join } from 'node:path'

// These are the routes printed by tools/dev.mjs. Avoid rendering pages or
// calling the API proxy recursively during a readiness probe.
const entries = [
  'router.tsx', 'routes/__root.tsx', 'routes/{-$locale}/index.tsx',
  'routes/{-$locale}/components.index.tsx', 'routes/{-$locale}/community.tsx',
  'routes/dashboard.tsx', 'routes/admin.tsx',
]

export async function devReady(vite, root) {
  if (!vite?.httpServer?.listening) return false
  try {
    const files = await Promise.all(entries.map(file => stat(join(root, 'src', file))))
    return files.every(file => file.isFile() && file.size > 0)
  } catch {
    return false
  }
}
